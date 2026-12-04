import { DEP, TIPOS, ATIVIDADES, hojeISO, mecanico, larvicida, tratado, inspecionado, proxDeVisitas, ordemQuart, folhas, totais, concluidosPorFolha, cicloDaData } from './logic.js';
import { migrarV1, mesclarArquivo, unificarEnderecos } from './modelo.js';
import { fichasAmostras, proximaAmostra, linhaDaVisita } from './registro.js';
import { abrir, del, getAll, put, putMany, substituirTudo, V2 } from './db.js';
import { telaMapa } from './mapa.js';
import { telaQuarteirao, telaQuarteiroes, telaRua, endereco } from './quarteirao.js';
import { telaFicha, gpsLigar, gpsDesligar, SIT_NOME } from './ficha.js';
import { telaEndereco } from './endereco.js';

const CFG0 = { agente: '', categoria: 'BIR', zona: 'URBANA', tipoLoc: '1-sede', linhasFolha: 18, proxAmostra: 1, ultimoBackup: '' };

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const br = iso => (iso ? iso.split('-').reverse().join('/') : '');
const gramas = g => (Number(g) ? String(g).replace('.', ',') : '');
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 2800);
}
addEventListener('unhandledrejection', e => toast('Erro: ' + (e.reason?.message || e.reason)));

// ---------- estado em memória (mapas por id) ----------
const S = { cfg: { ...CFG0 }, dias: {}, bairro: null, bairros: {}, quarteiroes: {}, imoveis: {}, visitas: {}, situacoes: {}, marcadores: {},
  todos: { quarteiroes: {}, marcadores: {} } };
const porId = (lista, k = 'id') => Object.fromEntries(lista.map(x => [x[k], x]));
// S.quarteiroes e S.marcadores mostram só o bairro em que se está trabalhando; S.todos guarda os de todos os bairros do celular
const listas = () => ({ bairros: Object.values(S.bairros), quarteiroes: Object.values(S.todos.quarteiroes),
  imoveis: Object.values(S.imoveis), visitas: Object.values(S.visitas), situacoes: Object.values(S.situacoes),
  marcadores: Object.values(S.todos.marcadores) });
const doBairro = (mapa, b) => Object.fromEntries(Object.entries(mapa).filter(([, x]) => !b || !x.bairroId || x.bairroId === b.id));

async function recarregar() {
  const [bs, qs, is, vs, ss, mk, ds, ms] = await Promise.all([...Object.keys(V2), 'dias', 'meta'].map(getAll));
  Object.assign(S, { bairros: porId(bs), quarteiroes: porId(qs), imoveis: porId(is), visitas: porId(vs),
    situacoes: porId(ss, 'key'), marcadores: porId(mk), dias: porId(ds, 'data') });
  S.cfg = { ...CFG0, ...ms.find(m => m.k === 'cfg')?.v };
  S.bairro = S.bairros[S.cfg.bairroId] || bs[0] || null; // bairro em que se está trabalhando (troca na aba Dados)
  S.todos = { quarteiroes: S.quarteiroes, marcadores: S.marcadores };
  S.quarteiroes = doBairro(S.todos.quarteiroes, S.bairro);
  S.marcadores = doBairro(S.todos.marcadores, S.bairro);
}
const salvarCfg = () => put('meta', { k: 'cfg', v: S.cfg });
async function salvar(store, obj) {
  await put(store, obj);
  S[store][store === 'situacoes' ? obj.key : obj.id] = obj;
  if (S.todos[store]) S.todos[store][obj.id] = obj;
}

// Dados da v1 viram v2 uma única vez; v1_linhas e v1_quarts ficam guardados.
async function migrarSePreciso() {
  const ms = await getAll('meta');
  if (ms.some(m => m.k === 'migradoV1')) return;
  const linhas = await getAll('v1_linhas');
  if (linhas.length) {
    const r = migrarV1({ linhas, dias: await getAll('dias'), quarts: await getAll('v1_quarts'), cfg: ms.find(m => m.k === 'cfg')?.v || {} });
    await putMany('bairros', [r.bairro]);
    for (const s of ['quarteiroes', 'imoveis', 'visitas', 'situacoes']) await putMany(s, r[s]);
  }
  await put('meta', { k: 'migradoV1', v: true });
}

// Um registro por endereço: junta imóveis de seq/compl antigos (e de backups de colegas) no endereço.
async function unificar() {
  const r = unificarEnderecos({ imoveis: Object.values(S.imoveis), visitas: Object.values(S.visitas) });
  if (!r.mudou) return;
  await putMany('visitas', r.visitas); // visitas primeiro: nunca ficam apontando para um imóvel apagado
  await putMany('imoveis', r.imoveis);
  for (const id of r.remover) await del('imoveis', id);
  await recarregar();
}

// Soma um arquivo (bairro ou backup v2) ao que já está no celular; nunca apaga.
async function somarArquivo(arq) {
  const r = mesclarArquivo(listas(), arq);
  for (const s of Object.keys(V2)) await putMany(s, r[s]);
  if (arq.tipo === 'bairro' && (!S.cfg.bairroId || arq.trocar)) { S.cfg.bairroId = arq.bairro.id; await salvarCfg(); }
  await recarregar();
  await unificar();
}

// ---------- rotas ----------
const view = $('#view');
let diaSel = hojeISO(); // dia mostrado em Hoje e Folha; visitas novas entram nele
const ctx = { S, view, ir: h => (location.hash === h ? rota() : (location.hash = h)), toast, esc, br, salvar, recarregar,
  salvarCfg, dia: () => diaSel };
const TELAS = {
  hoje: telaHoje, folha: telaFolha, dados: telaDados, mapa: telaMapa, q: telaQuarteirao, quart: telaQuarteiroes, rua: (c, qid, r) => telaRua(c, qid, decodeURIComponent(r || '')),
  imovel: (c, _novo, qid) => telaFicha(c, 'novo', qid),
  end: telaEndereco,
  visita: (c, a, b) => (a === 'nova' ? telaFicha(c, 'visita', b) : telaFicha(c, 'editar', a)),
};
view.addEventListener('change', e => {
  if (e.target.id === 'dsel') { diaSel = e.target.value || hojeISO(); rota(); }
});
function rota() {
  const [r, ...args] = (location.hash.slice(1) || 'hoje').split('/');
  const aba = { q: 'mapa', rua: 'mapa', imovel: 'mapa', visita: 'mapa', end: 'mapa' }[r] || r;
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + aba));
  $('#mapwrap').hidden = r !== 'mapa';
  view.className = r;
  const d = S.dias[diaSel];
  // nas telas da rua e do imóvel o cabeçalho diz em que quarteirão o agente está
  const qid = r === 'q' || r === 'rua' ? args[0] : r === 'imovel' ? (args[0] === 'novo' ? args[1] : S.imoveis[args[0]]?.quarteiraoId)
    : r === 'end' ? S.imoveis[args[0]]?.quarteiraoId
    : r === 'visita' ? S.imoveis[args[0] === 'nova' ? args[1] : S.visitas[args[0]]?.imovelId]?.quarteiraoId : null;
  const q = qid && S.quarteiroes[qid];
  $('#sub').textContent = `· ${q ? `Quarteirão ${q.num} · ` : ''}${br(diaSel).slice(0, 5)}${!q && S.bairro ? ' · ' + S.bairro.nome : ''}${d ? ' · ciclo ' + d.ciclo : ''}`;
  if (r === 'imovel' || r === 'visita') gpsLigar(); else gpsDesligar();
  (TELAS[r] || telaHoje)(ctx, ...args);
  window.scrollTo(0, 0);
}

// ---------- Dados: backup, bairro e configurações ----------
function baixarArquivo(file) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = file.name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

async function exportar() {
  S.cfg.ultimoBackup = hojeISO();
  const dados = { app: 'campo-ace', tipo: 'backup', versao: 2, exportadoEm: new Date().toISOString(), cfg: S.cfg,
    dias: Object.values(S.dias), ...listas() };
  const file = new File([JSON.stringify(dados)], `campo-ace-backup-${hojeISO()}.json`, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: file.name }); }
    catch (e) { if (e.name === 'AbortError') return; baixarArquivo(file); }
  } else baixarArquivo(file);
  await salvarCfg();
  telaDados();
}

const lerJSON = async file => { try { return JSON.parse(await file.text()); } catch { return null; } };
const ehLista = (d, ks) => ks.every(k => Array.isArray(d[k]));

async function restaurar(file) {
  const d = await lerJSON(file);
  let novo;
  if (d?.app === 'campo-ace' && d.versao === 2 && d.tipo === 'backup' && ehLista(d, ['bairros', 'quarteiroes', 'imoveis', 'visitas', 'situacoes', 'dias'])) { // backup antigo não tem marcadores
    novo = { ...d, cfg: { ...CFG0, ...d.cfg } };
    novo.cfg.proxAmostra = proximaAmostra(novo.cfg.proxAmostra, d.visitas);
  } else if (d?.app === 'campo-ace' && d.versao === 1 && ehLista(d, ['visitas', 'dias', 'quarts'])) {
    const r = migrarV1({ linhas: d.visitas, dias: d.dias, quarts: d.quarts, cfg: d.cfg || {} });
    novo = { ...r, bairros: [r.bairro], dias: d.dias, cfg: { ...CFG0, ...d.cfg, proxAmostra: proxDeVisitas(d.visitas, 1) } };
  } else return alert('Este arquivo não é um backup do Campo ACE.');
  if (!confirm(`Substituir TODOS os dados deste celular (${Object.keys(S.visitas).length} visitas) pelos do backup (${novo.visitas.length} visitas)?`)) return;
  await substituirTudo({ ...novo, meta: [{ k: 'cfg', v: novo.cfg }] });
  await recarregar();
  await unificar();
  toast(`Backup restaurado: ${Object.keys(S.visitas).length} visitas`);
  telaDados();
}

async function importarBairro(file) {
  const d = await lerJSON(file);
  try { await somarArquivo(d || {}); } catch (e) { return alert(e.message); }
  toast(`Arquivo somado: ${Object.keys(S.quarteiroes).length} quarteirões`);
  rota();
}

async function carregarBairro(arquivo) {
  try {
    const r = await fetch('bairros/' + arquivo);
    if (!r.ok) throw new Error('não encontrado');
    const a = await r.json();
    // adicionar bairro não apaga nada: sem pergunta; os outros continuam guardados e a troca fica na aba Dados
    await somarArquivo({ ...a, trocar: a.bairro?.id !== S.bairro?.id });
    toast(`Trabalhando em ${S.bairro?.nome}: ${Object.keys(S.quarteiroes).length} quarteirões`);
  } catch (e) { alert('Não foi possível carregar o bairro (' + e.message + '). Precisa de internet na primeira vez.'); }
  rota();
}

async function telaDados() {
  const persistente = await navigator.storage?.persisted?.();
  const disp = await fetch('bairros/index.json').then(r => r.json()).catch(() => []);
  const c = S.cfg;
  const nv = Object.keys(S.visitas).length;
  const campo = (k, rot, extra = '') => `<label>${rot} <input name="${k}" value="${esc(c[k])}" ${extra}></label>`;
  view.innerHTML = `
    <h2>Bairro</h2>
    <p>${S.bairro ? `Trabalhando em <b>${esc(S.bairro.nome)} ${esc(S.bairro.codigo)}</b> · ${Object.keys(S.quarteiroes).length} quarteirões · ${Object.values(S.imoveis).filter(i => i.bairroId === S.bairro.id).length} imóveis` : 'Nenhum bairro carregado.'}</p>
    ${Object.values(S.bairros).filter(b => b.id !== S.bairro?.id).map(b => `<button class="grande" data-trocar="${esc(b.id)}">Trabalhar em ${esc(b.nome)} (${esc(b.codigo)})</button>`).join('')}
    ${disp.map(b => `<button class="prim grande" data-bairro="${esc(b.arquivo)}">Carregar ${esc(b.nome)} (${esc(b.codigo)})</button>`).join('')}
    <label class="btn grande" for="impb">Importar arquivo do bairro (soma)…</label>
    <input type="file" id="impb" accept=".json,application/json" hidden>
    <h2>Backup</h2>
    <p>${nv} visitas em ${Object.keys(S.dias).length} dia(s). Último backup: <b>${c.ultimoBackup ? br(c.ultimoBackup) : 'nunca'}</b>.</p>
    <button class="prim grande" id="exp">Exportar backup (arquivo)</button>
    <label class="btn grande" for="imp">Restaurar backup (substitui tudo)…</label>
    <input type="file" id="imp" accept=".json,application/json" hidden>
    <p class="nota">Os dados ficam só neste celular. Guarde o arquivo de backup no Drive ou no WhatsApp.
      Armazenamento protegido contra limpeza: <b>${persistente ? 'sim' : 'não garantido'}</b>.</p>
    <h2>Configurações</h2>
    <form id="cfg" class="card">
      ${campo('agente', 'Seu nome (agente)', 'autocomplete="name"')}
      <div class="g3">${campo('categoria', 'Categoria')}${campo('zona', 'Zona')}${campo('tipoLoc', 'Tipo')}</div>
      <div class="g2">${campo('linhasFolha', 'Linhas por folha', 'type="number" min="1"')}${campo('proxAmostra', 'Próximo nº de coleta', 'type="number" min="1"')}</div>
      <button class="prim">Salvar configurações</button>
    </form>`;
  view.querySelectorAll('[data-bairro]').forEach(b => b.addEventListener('click', () => carregarBairro(b.dataset.bairro)));
  view.querySelectorAll('[data-trocar]').forEach(b => b.addEventListener('click', async () => {
    S.cfg.bairroId = b.dataset.trocar; await salvarCfg(); await recarregar();
    toast(`Trabalhando em ${S.bairro.nome}`); rota();
  }));
  $('#impb').addEventListener('change', e => e.target.files[0] && importarBairro(e.target.files[0]));
  $('#exp').addEventListener('click', exportar);
  $('#imp').addEventListener('change', e => e.target.files[0] && restaurar(e.target.files[0]));
  $('#cfg').addEventListener('submit', async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    for (const k in f) f[k] = f[k].trim();
    f.linhasFolha = Math.max(1, parseInt(f.linhasFolha) || 18);
    f.proxAmostra = Math.max(1, parseInt(f.proxAmostra) || 1);
    Object.assign(S.cfg, f);
    await salvarCfg();
    toast('Configurações salvas');
  });
}

// ---------- Folha (formulário oficial) ----------
const X = b => (b ? 'X' : '');
const z = x => (Number(x) ? x : '');
const COLS = [
  { h: 'Quart.', f: v => v.quarteirao },
  { h: 'Nome do logradouro', f: v => v.logradouro, c: 'logr' },
  { h: 'Nº', f: v => v.numero },
  { h: 'Seq.', f: v => v.seq },
  { h: 'Compl.', f: v => v.compl },
  { h: 'Tipo', f: v => v.tipo },
  { h: 'Hora', f: v => v.hora },
  { h: 'Visita', f: () => 'N' },
  { h: 'Pend.', f: v => v.pend },
  ...DEP.map(k => ({ g: 'Depósitos inspecionados', h: k, f: v => z(v.dep?.[k]), t: t => t.dep[k] })),
  { h: 'Imóvel insp.', f: v => X(inspecionado(v)), t: t => t.insp },
  { g: 'Amostra', h: 'Inicial', f: v => v.amIni },
  { g: 'Amostra', h: 'Final', f: v => v.amFim },
  { g: 'Amostra', h: 'Qtde. tubitos', f: v => z(v.tubitos), t: t => t.tubitos },
  { h: 'Dep. elim.', f: v => z(v.elim), t: t => t.elim },
  { h: 'Imóvel trat.', f: v => X(tratado(v)), t: t => t.trat },
  { g: 'Mecânico', h: 'Tipo 99', f: v => X(mecanico(v)), t: t => t.mec },
  { g: 'Mecânico', h: 'Qtde. dep. trat.', f: v => z(v.mecQtde), t: t => t.mecQtde },
  { g: 'Larvicida', h: 'Tipo L2', f: v => X(larvicida(v)), t: t => t.larv },
  { g: 'Larvicida', h: 'Qtde. (g)', f: v => gramas(v.larvGramas), t: t => gramas(t.larvGramas) || 0 },
  { g: 'Larvicida', h: 'Qtde. dep. trat.', f: v => z(v.larvQtde), t: t => t.larvQtde },
];

function tabela(rows, t) {
  let r1 = '', r2 = '';
  for (let i = 0; i < COLS.length;) {
    const g = COLS[i].g;
    if (!g) { r1 += `<th rowspan="2">${COLS[i].h}</th>`; i++; continue; }
    let j = i;
    while (j < COLS.length && COLS[j].g === g) r2 += `<th>${COLS[j++].h}</th>`;
    r1 += `<th colspan="${j - i}">${g}</th>`;
    i = j;
  }
  const corpo = rows.map((v, i) => `<tr><td>${i + 1}</td>${COLS.map(c => `<td${c.c ? ` class="${c.c}"` : ''}>${esc(c.f(v))}</td>`).join('')}</tr>`).join('');
  const tot = `<tr class="tot"><td colspan="10">TOTAL</td>${COLS.slice(9).map(c => `<td>${c.t ? esc(c.t(t)) : ''}</td>`).join('')}</tr>`;
  return `<div class="rolar"><table class="ff"><thead><tr><th rowspan="2">Linha</th>${r1}</tr><tr>${r2}</tr></thead><tbody>${corpo}${tot}</tbody></table></div>`;
}

const mini = (titulo, cab, vals) => `<table class="mini">${titulo ? `<tr><th colspan="${cab.length}">${titulo}</th></tr>` : ''}
  <tr>${cab.map(h => `<th>${h}</th>`).join('')}</tr><tr>${vals.map(v => `<td>${esc(v)}</td>`).join('')}</tr></table>`;

function verso(t, concl, titulo) {
  return `<div class="verso"><h3>${titulo}</h3>
    ${mini('Nº de imóveis trabalhados por tipo', [...TIPOS, 'Total'], [...TIPOS.map(k => t.tipos[k]), t.imoveis])}
    ${mini('Nº de imóveis', ['Trat. mecânico', 'Trat. larvicida', 'Inspecionados', 'Recuperados', 'Perifocal'], [t.mec, t.larv, t.insp, 0, ''])}
    ${mini('', ['Nº tubitos'], [t.tubitos])}
    ${mini('Pendências', ['Recusa', 'Fechados'], [t.recusa, t.fechado])}
    ${mini('Depósitos inspecionados por tipo', [...DEP, 'Total'], [...DEP.map(k => t.dep[k]), t.depTotal])}
    ${mini('', ['Dep. eliminados'], [t.elim])}
    ${mini('Mecânico', ['Tipo', 'Qtde. dep. trat.'], [t.mec ? '99' : '', t.mecQtde])}
    ${mini('Larvicida', ['Tipo', 'Qtde. (g)', 'Qtde. dep. trat.'], [t.larv ? 'L2' : '', gramas(t.larvGramas) || 0, t.larvQtde])}
    ${mini('Quarteirões', ['Trabalhados', 'Concluídos'], [
      `${t.quarteiroes.length}${t.quarteiroes.length ? ' (' + t.quarteiroes.join(', ') + ')' : ''}`,
      `${concl.length}${concl.length ? ' (' + concl.join(', ') + ')' : ''}`])}
  </div>`;
}

// Visitas de um dia em ordem de registro, já como linhas da folha.
const visitasDoDia = data => Object.values(S.visitas).filter(v => v.data === data && !v.deOutro).sort((a, b) => a.criado - b.criado);
const linhaDe = v => {
  const im = S.imoveis[v.imovelId] || { rua: '?', numero: '', seq: '', compl: '', tipo: '' };
  return linhaDaVisita(v, im, S.quarteiroes[im.quarteiraoId]);
};
const linhasFolha = () => Math.max(1, Number(S.cfg.linhasFolha) || 18);
const backupAtrasado = () => Object.keys(S.visitas).length
  && (!S.cfg.ultimoBackup || (Date.now() - new Date(S.cfg.ultimoBackup)) / 864e5 > 7);

// ---------- Hoje ----------
async function telaHoje() {
  const d = S.dias[diaSel];
  const ult = Object.values(S.dias).sort((a, b) => b.data.localeCompare(a.data))[0];
  const b = d || { ciclo: cicloDaData(diaSel), atividade: ATIVIDADES.includes(ult?.atividade) ? ult.atividade : ATIVIDADES[0] };
  const vs = visitasDoDia(diaSel);
  const qsHoje = [...new Set(vs.map(v => S.imoveis[v.imovelId]?.quarteiraoId).filter(Boolean))]
    .map(id => S.quarteiroes[id]).filter(Boolean).sort((x, y) => ordemQuart(x.num, y.num));
  // bairro vindo só da v1 não tem contornos: continua oferecendo o arquivo do bairro
  const semMapa = !Object.values(S.quarteiroes).some(q => q.bairroId === S.bairro?.id && q.contorno);
  const disp = !semMapa ? [] : await fetch('bairros/index.json').then(r => r.json()).catch(() => []);
  view.innerHTML = `
    ${backupAtrasado() ? `<p class="aviso">Último backup: ${S.cfg.ultimoBackup ? br(S.cfg.ultimoBackup) : 'nunca'}. <a href="#dados">Fazer backup</a></p>` : ''}
    ${S.bairro ? `<p class="card cab"><b>${esc(S.bairro.nome)}</b> · localidade ${esc(S.bairro.codigo)}</p>` : ''}
    ${!semMapa ? '' : `
      <p class="card aviso">${S.bairro ? 'O mapa do bairro ainda não está neste celular.' : 'Nenhum bairro neste celular.'}</p>
      ${disp.map(x => `<button class="prim grande" data-bairro="${esc(x.arquivo)}">Carregar ${esc(x.nome)} (${esc(x.codigo)})</button>`).join('')}
      <label class="btn grande" for="impb">Importar arquivo do bairro</label>
      <input type="file" id="impb" accept=".json,application/json" hidden>`}
    <label class="linha">Dia <input type="date" id="dsel" value="${diaSel}"></label>
    ${d ? `<div class="card cab">Ciclo/ano <b>${esc(d.ciclo)}</b> · Atividade <b>${esc(d.atividade)}</b>
      <button class="link" id="editcab">editar</button></div>` : ''}
    <form id="cab" class="card" ${d ? 'hidden' : ''}>
      <h2>${d ? 'Cabeçalho do dia' : 'Começar o dia ' + br(diaSel)}</h2>
      <label>Ciclo/ano <input name="ciclo" value="${esc(b.ciclo)}" placeholder="ex.: 6/2026" required></label>
      <label>Atividade <select name="atividade">${ATIVIDADES.map(a => `<option ${a === b.atividade ? 'selected' : ''}>${a}</option>`).join('')}</select></label>
      <button class="prim grande">${d ? 'Salvar cabeçalho' : 'Começar'}</button>
    </form>
    ${d && S.bairro ? `<a class="btn prim grande" href="#mapa">Escolher quarteirão no mapa</a>
      ${qsHoje.length ? `<p>Quarteirões de hoje: ${qsHoje.map(q => `<a href="#q/${esc(q.id)}">Q${esc(q.num)}</a>`).join(' · ')}</p>` : ''}
      <h2>${vs.length} visita(s) · ${Math.ceil(vs.length / linhasFolha())} folha(s)</h2>
      <ol class="lista" reversed>${vs.slice().reverse().map(v => {
        const im = S.imoveis[v.imovelId];
        const q = im && S.quarteiroes[im.quarteiraoId];
        return `<li><a href="#visita/${esc(v.id)}">Q${esc(q?.num ?? '?')} · ${esc(im ? endereco(im) : '?')} · ${esc(im?.tipo)}
          <span class="pend ${v.situacao}">${SIT_NOME[v.situacao]}</span></a></li>`;
      }).join('')}</ol>` : ''}`;
  view.querySelector('#editcab')?.addEventListener('click', () => { view.querySelector('#cab').hidden = false; });
  view.querySelectorAll('[data-bairro]').forEach(x => x.addEventListener('click', () => carregarBairro(x.dataset.bairro)));
  view.querySelector('#impb')?.addEventListener('change', e => e.target.files[0] && importarBairro(e.target.files[0]));
  view.querySelector('#cab').addEventListener('submit', async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const dia = { ...d, ciclo: f.ciclo.trim(), atividade: f.atividade, data: diaSel,
      codLoc: S.bairro?.codigo || '', nomeLoc: S.bairro?.nome || '' };
    await put('dias', dia);
    S.dias[diaSel] = dia;
    rota();
  });
}

// ---------- Folha do dia ----------
function telaFolha() {
  const d = S.dias[diaSel];
  const vs = visitasDoDia(diaSel).map(linhaDe);
  const fs = folhas(vs, linhasFolha());
  const concl = Object.values(S.situacoes).filter(s => s.concluidoEm === diaSel && s.ciclo === d?.ciclo)
    .map(s => S.quarteiroes[s.quarteiraoId]?.num).filter(Boolean).sort(ordemQuart);
  const cpf = concluidosPorFolha(fs, concl);
  const bb = S.bairro || {};
  const cab = d ? `<p class="cabf">Data <b>${br(d.data)}</b> · Localidade <b>${esc(bb.codigo)} ${esc(bb.nome)}</b> · Ciclo/ano <b>${esc(d.ciclo)}</b>
    · Atividade <b>${esc(d.atividade)}</b> · ${esc(bb.municipio)} – ${esc(bb.codMun)} · Categoria ${esc(S.cfg.categoria)} · Zona ${esc(S.cfg.zona)} · Tipo ${esc(S.cfg.tipoLoc)}</p>` : '';
  view.innerHTML = `<label class="linha">Dia <input type="date" id="dsel" value="${diaSel}"></label>
    ${!vs.length ? '<p>Nenhuma visita registrada neste dia.</p>' : fs.map((f, i) => {
      const t = totais(f);
      return `<section class="folha"><h2>Folha nº ${i + 1} de ${fs.length}</h2>${cab}${tabela(f, t)}
        ${verso(t, cpf[i], `Verso da folha ${i + 1} — Resumo do trabalho de campo`)}</section>`;
    }).join('')}
    ${fs.length > 1 ? `<section class="folha"><h2>Total do dia inteiro (referência)</h2>${verso(totais(vs), concl, 'Dia inteiro')}</section>` : ''}
    ${fichasDoDia()}`;
}

// Fichas de informação das coletas do dia, na ordem do papel, para passar a limpo.
function fichasDoDia() {
  const fs = fichasAmostras(visitasDoDia(diaSel), S);
  if (!fs.length) return '';
  const l = (rot, val) => `<p><span>${rot}</span> <b>${esc(val === '' || val == null ? '—' : String(val))}</b></p>`;
  return `<section class="fichas"><h2>Fichas das coletas (${fs.length})</h2>${fs.map(f => `<div class="card ficham">
    ${l('Nº da coleta:', f.numero)}${l('Município:', f.municipio)}${l('Bairro:', f.bairro)}${l('Estrato:', f.estrato)}
    <div class="g2">${l('Quart.:', f.quart)}${l('Casa nº:', f.casa)}</div>${l('Rua:', f.rua)}${l('Tipo de imóvel:', f.tipo)}
    ${l('Depósito:', f.deposito)}${l('Código do depósito:', f.codigo)}<div class="g2">${l('Nº de larva:', f.larvas)}${l('Nº pupa:', f.pupas)}</div>
    ${l('Agente:', f.agente)}${l('Data:', br(f.data))}${f.obs ? l('Observações:', f.obs) : ''}</div>`).join('')}</section>`;
}

// ---------- início ----------
await abrir();
await migrarSePreciso();
await recarregar();
await unificar();
// bairro carregado antes de o arquivo trazer o traçado das ruas: soma a versão nova (dados locais ficam); até 4 s
if (S.bairro && !S.bairro.ruasGeo) await Promise.race([new Promise(ok => setTimeout(ok, 4000)),
  fetch('bairros/index.json').then(r => r.json()).then(l => l.find(b => b.codigo === S.bairro.codigo))
    .then(b => b && fetch('bairros/' + b.arquivo)).then(r => r?.ok && r.json()).then(a => a && somarArquivo(a)).catch(() => {})]);
navigator.storage?.persist?.();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
addEventListener('hashchange', rota);
rota();
