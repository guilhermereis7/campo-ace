import {
  DEP, TIPOS, ATIVIDADES, hojeISO, turno, mecanico, larvicida, tratado, inspecionado,
  amostra, proxDeVisitas, parseQuarteiroes, ordemQuart, folhas, totais, concluidosPorFolha,
} from './logic.js';

const LEGENDA = {
  A1: "Caixa d'água elevada (consumo humano)", A2: 'Outros armazenamentos baixos (consumo humano)',
  B: 'Pequenos depósitos móveis', C: 'Depósitos fixos', D1: 'Pneus e materiais rodantes',
  D2: 'Lixo, sucata, entulho', E: 'Depósitos naturais (bromélias etc.)',
};
const CFG0 = { municipio: 'Novo Hamburgo', codMun: '13409', categoria: 'BIR', zona: 'URBANA', tipoLoc: '1-sede', linhasFolha: 18, proxAmostra: 1, ultimoBackup: '' };
const TILE = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const LIMITE_TILES = 500; // shortcut: limite fixo de download; política do OSM proíbe baixar áreas grandes em zoom alto

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const br = iso => (iso ? iso.split('-').reverse().join('/') : '');
const gramas = g => (Number(g) ? String(g).replace('.', ',') : '');
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 2800);
}
addEventListener('unhandledrejection', e => toast('Erro: ' + (e.reason?.message || e.reason)));

// ---------- banco (IndexedDB): um registro por casa, gravado na hora ----------
const STORES = { visitas: 'id', dias: 'data', quarts: 'key', meta: 'k' };
let db;
const abrir = () => new Promise((ok, err) => {
  const r = indexedDB.open('campo-ace', 1);
  r.onupgradeneeded = () => { for (const [s, k] of Object.entries(STORES)) r.result.createObjectStore(s, { keyPath: k }); };
  r.onsuccess = () => ok(r.result); r.onerror = () => err(r.error);
});
const tx = (stores, mode, fn) => new Promise((ok, err) => {
  const t = db.transaction(stores, mode);
  const req = fn(t);
  t.oncomplete = () => ok(req?.result); t.onerror = t.onabort = () => err(t.error);
});
const getAll = s => tx(s, 'readonly', t => t.objectStore(s).getAll());
const put = (s, obj) => tx(s, 'readwrite', t => t.objectStore(s).put(obj));
const del = (s, key) => tx(s, 'readwrite', t => t.objectStore(s).delete(key));

const S = { visitas: [], dias: {}, quarts: {}, cfg: { ...CFG0 } };
let diaSel = hojeISO();
let carry = null; // dados copiados para a próxima casa
let fix = null; // última posição do GPS
let gpsWatch = null;

async function ler() {
  const [vs, ds, qs, ms] = await Promise.all(Object.keys(STORES).map(getAll));
  S.visitas = vs.sort((a, b) => a.criado - b.criado);
  S.dias = Object.fromEntries(ds.map(d => [d.data, d]));
  S.quarts = Object.fromEntries(qs.map(q => [q.key, q]));
  S.cfg = { ...CFG0, ...ms.find(m => m.k === 'cfg')?.v };
}
const salvarCfg = () => put('meta', { k: 'cfg', v: S.cfg });
const doDia = data => S.visitas.filter(v => v.data === data);
const linhas = () => Math.max(1, Number(S.cfg.linhasFolha) || 18);
const unicos = arr => [...new Set(arr.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
const ruas = () => unicos(S.visitas.map(v => v.logradouro));
const localidades = () => unicos(Object.values(S.dias).map(d => d.nomeLoc));
const ultimoDia = () => Object.values(S.dias).sort((a, b) => b.data.localeCompare(a.data))[0];
const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const opts = list => list.map(x => `<option value="${esc(x)}">`).join('');
const backupAtrasado = () => S.visitas.length && (!S.cfg.ultimoBackup || (Date.now() - new Date(S.cfg.ultimoBackup)) / 864e5 > 7);
const qKey = (ciclo, estrato, num) => `${ciclo}|${estrato}|${num}`;

// ---------- rotas ----------
const view = $('#view');
function rota() {
  const [r, arg] = (location.hash.slice(1) || 'hoje').split('/');
  const aba = r === 'casa' ? 'hoje' : r;
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + aba));
  $('#mapwrap').hidden = r !== 'mapa';
  view.className = r;
  const d = S.dias[diaSel];
  $('#sub').textContent = `· ${br(diaSel).slice(0, 5)}${d ? ' · ' + d.nomeLoc + ' · ciclo ' + d.ciclo : ''}`;
  if (r === 'casa') gpsLigar(); else gpsDesligar();
  ({ hoje: telaHoje, casa: () => telaCasa(arg), folha: telaFolha, mapa: telaMapa, quart: telaQuart, dados: telaDados }[r] || telaHoje)();
  window.scrollTo(0, 0);
}
const ir = h => (location.hash === h ? rota() : (location.hash = h));
view.addEventListener('change', e => {
  if (e.target.id === 'dsel') { diaSel = e.target.value || hojeISO(); rota(); }
});

// ---------- GPS: liga só na tela da casa, nunca trava o salvar ----------
function gpsLigar() {
  if (gpsWatch != null || !navigator.geolocation) return;
  gpsWatch = navigator.geolocation.watchPosition(
    p => { fix = { lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy), t: Date.now() }; },
    () => {}, { enableHighAccuracy: true, maximumAge: 15000 });
}
function gpsDesligar() {
  if (gpsWatch != null) navigator.geolocation.clearWatch(gpsWatch);
  gpsWatch = null;
}
function gpsDepois(v) {
  navigator.geolocation?.getCurrentPosition(p => {
    if (v.lat != null) return;
    Object.assign(v, { lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy) });
    put('visitas', v);
  }, () => {}, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
}

// ---------- Hoje ----------
function resumoCasa(v) {
  const end = `${esc(v.logradouro)}, ${esc(v.numero)}${v.seq ? ' seq ' + esc(v.seq) : ''}${v.compl ? ' compl ' + esc(v.compl) : ''}`;
  const pend = v.pend ? ` <span class="pend ${v.pend}">${v.pend === 'F' ? 'Fechado' : 'Recusado'}</span>` : '';
  return `Q${esc(v.quarteirao)} · ${end} · ${esc(v.tipo)}${pend}`;
}

function telaHoje() {
  const d = S.dias[diaSel];
  const vs = doDia(diaSel);
  const ult = ultimoDia();
  const b = d || { codLoc: ult?.codLoc || '', nomeLoc: ult?.nomeLoc || '', ciclo: ult?.ciclo || '', atividade: ult?.atividade || ATIVIDADES[0] };
  view.innerHTML = `
    ${backupAtrasado() ? `<p class="aviso">Último backup: ${S.cfg.ultimoBackup ? br(S.cfg.ultimoBackup) : 'nunca'}. <a href="#dados">Fazer backup</a></p>` : ''}
    <label class="linha">Dia <input type="date" id="dsel" value="${diaSel}"></label>
    ${d ? `<div class="card cab"><b>${esc(d.codLoc)} ${esc(d.nomeLoc)}</b><br>Ciclo ${esc(d.ciclo)} · Atividade ${esc(d.atividade)}
      <button class="link" id="editcab">editar</button></div>` : ''}
    <form id="cab" class="card" ${d ? 'hidden' : ''}>
      <h2>${d ? 'Cabeçalho do dia' : 'Começar o dia ' + br(diaSel)}</h2>
      <label>Código da localidade <input name="codLoc" value="${esc(b.codLoc)}" inputmode="numeric"></label>
      <label>Nome da localidade (bairro/estrato) <input name="nomeLoc" value="${esc(b.nomeLoc)}" list="locs" required></label>
      <label>Ciclo/ano <input name="ciclo" value="${esc(b.ciclo)}" placeholder="ex.: 1/2026" required></label>
      <label>Atividade <select name="atividade">${ATIVIDADES.map(a => `<option ${a === b.atividade ? 'selected' : ''}>${a}</option>`).join('')}</select></label>
      <p class="fixo">${esc(S.cfg.municipio)} – ${esc(S.cfg.codMun)} · ${esc(S.cfg.categoria)} · ${esc(S.cfg.zona)} · ${esc(S.cfg.tipoLoc)}</p>
      <button class="prim grande">${d ? 'Salvar cabeçalho' : 'Começar'}</button>
    </form>
    <datalist id="locs">${opts(localidades())}</datalist>
    ${d ? `<a class="btn prim grande" href="#casa/nova">+ Nova casa</a>
      <h2>${vs.length} casa(s) · ${Math.ceil(vs.length / linhas())} folha(s)</h2>
      <ol class="lista" reversed>${vs.slice().reverse().map(v => `<li><a href="#casa/${v.id}">${resumoCasa(v)}</a></li>`).join('')}</ol>` : ''}`;
  $('#editcab')?.addEventListener('click', () => { $('#cab').hidden = false; });
  $('#cab').addEventListener('submit', async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    for (const k in f) f[k] = f[k].trim();
    const dia = { ...d, ...f, data: diaSel };
    await put('dias', dia);
    S.dias[diaSel] = dia;
    await oferecerCopiaCiclo(dia.ciclo);
    rota();
  });
}

async function oferecerCopiaCiclo(ciclo) {
  const qs = Object.values(S.quarts);
  if (qs.some(q => q.ciclo === ciclo)) return;
  const anteriores = Object.values(S.dias).sort((a, b) => b.data.localeCompare(a.data)).map(d => d.ciclo);
  const ant = anteriores.find(c => c !== ciclo && qs.some(q => q.ciclo === c));
  if (!ant) return;
  const lista = qs.filter(q => q.ciclo === ant);
  if (!confirm(`Ciclo novo (${ciclo}). Copiar a lista de ${lista.length} quarteirões do ciclo ${ant}, com tudo zerado?`)) return;
  for (const q of lista) {
    const novo = { key: qKey(ciclo, q.estrato, q.num), ciclo, estrato: q.estrato, num: q.num, concluidoEm: null };
    await put('quarts', novo);
    S.quarts[novo.key] = novo;
  }
}

// ---------- Registro de imóvel ----------
const seg = (nome, lista, val) => `<div class="seg" data-seg="${nome}">${lista.map(([v, l]) =>
  `<button type="button" data-v="${v}" class="${v === val ? 'on' : ''}">${l}</button>`).join('')}</div>`;
const cnt = (k, rotulo, val) => `<div class="cnt"><span>${rotulo}</span>
  <button type="button" data-k="${k}" data-d="-1" aria-label="menos ${rotulo}">−</button>
  <output data-o="${k}">${Number(val) || 0}</output>
  <button type="button" data-k="${k}" data-d="1" aria-label="mais ${rotulo}">+</button></div>`;
const getP = (o, p) => p.split('.').reduce((a, k) => a?.[k], o);
function setP(o, p, v) { const ks = p.split('.'); const last = ks.pop(); ks.reduce((a, k) => (a[k] ||= {}), o)[last] = v; }

function telaCasa(id) {
  const orig = S.visitas.find(v => v.id === id);
  if (id !== 'nova' && !orig) return ir('#hoje');
  if (!orig && !S.dias[diaSel]) { toast('Comece o dia primeiro'); return ir('#hoje'); }
  const anterior = doDia(diaSel).at(-1);
  const f = orig ? structuredClone(orig) : {
    id: null, data: diaSel,
    quarteirao: carry?.quarteirao ?? anterior?.quarteirao ?? '', logradouro: carry?.logradouro ?? anterior?.logradouro ?? '',
    numero: carry?.numero ?? '', seq: carry?.seq ?? '', compl: carry?.compl ?? '',
    tipo: 'R', hora: turno(), pend: '', dep: {}, insp: true,
    tubitos: 0, amIni: '', amFim: '', elim: 0, mecQtde: 0, larvGramas: '', larvQtde: 0,
  };
  carry = null;
  view.innerHTML = `
  <form id="casa" autocomplete="off">
    <h2>${orig ? 'Editar casa' : 'Nova casa'} <small class="fixo">${br(f.data)}</small></h2>
    <div class="g3">
      <label>Quarteirão <input name="quarteirao" value="${esc(f.quarteirao)}"></label>
      <label class="span2">Logradouro <input name="logradouro" list="ruas" value="${esc(f.logradouro)}"></label>
    </div>
    <div class="g3">
      <label>Nº <input name="numero" value="${esc(f.numero)}" placeholder="ou S/N"></label>
      <label>Seq. <input name="seq" inputmode="numeric" value="${esc(f.seq)}"></label>
      <label>Compl. <input name="compl" inputmode="numeric" value="${esc(f.compl)}"></label>
    </div>
    <p class="rot">Tipo do imóvel</p>${seg('tipo', TIPOS.map(t => [t, t]), f.tipo)}
    <p class="rot">Hora de entrada</p>${seg('hora', [['M', 'M (manhã)'], ['T', 'T (tarde)']], f.hora)}
    <p class="rot">Pendência</p>${seg('pend', [['', 'Nenhuma'], ['F', 'Fechado'], ['R', 'Recusado']], f.pend)}
    <fieldset id="trab" ${f.pend ? 'disabled' : ''}>
      <p class="rot">Depósitos inspecionados <button type="button" class="link" id="leg">legenda</button></p>
      <ul class="leg" id="legenda" hidden>${DEP.map(k => `<li><b>${k}</b> ${LEGENDA[k]}</li>`).join('')}</ul>
      <div class="cnts">${DEP.map(k => cnt('dep.' + k, k, f.dep?.[k])).join('')}</div>
      <label class="chk"><input type="checkbox" name="insp" ${f.insp && !f.pend ? 'checked' : ''}> Imóvel inspecionado</label>
      <p class="rot">Amostra</p>
      ${cnt('tubitos', 'Tubitos', f.tubitos)}
      <div class="g2">
        <label>Inicial <input name="amIni" inputmode="numeric" value="${esc(f.amIni)}"></label>
        <label>Final <input name="amFim" inputmode="numeric" value="${esc(f.amFim)}"></label>
      </div>
      <p class="rot">Depósitos eliminados</p>
      ${cnt('elim', 'Eliminados', f.elim)}
      <p class="rot">Mecânico <span class="tag" id="b99"></span></p>
      ${cnt('mecQtde', 'Dep. tratados', f.mecQtde)}
      <p class="rot">Larvicida <span class="tag" id="bL2"></span></p>
      <label>Qtde. (gramas) <input name="larvGramas" inputmode="decimal" value="${esc(gramas(f.larvGramas))}"></label>
      ${cnt('larvQtde', 'Dep. tratados', f.larvQtde)}
      <p><span class="tag" id="btrat"></span></p>
    </fieldset>
    <div class="acoes">
      <button class="prim grande" data-acao="prox">Salvar e próxima casa</button>
      <div class="g2"><button data-acao="seq">+ Seq (calçada)</button><button data-acao="compl">+ Compl (pátio)</button></div>
      <button data-acao="voltar">Salvar e voltar</button>
      ${orig ? '<button type="button" class="perigo" id="excluir">Excluir esta casa</button>' : ''}
      <a class="btn" href="#hoje">Cancelar</a>
    </div>
  </form>
  <datalist id="ruas">${opts(ruas())}</datalist>`;

  const form = $('#casa');
  const el = form.elements;
  const atualizar = () => {
    $('#b99').textContent = mecanico(f) ? '99 ✓' : '';
    $('#bL2').textContent = larvicida(f) ? 'L2 ✓' : '';
    $('#btrat').textContent = tratado(f) ? 'Imóvel tratado ✓' : '';
  };
  const recalcAmostra = () => {
    const ini = f.amIni === '' ? S.cfg.proxAmostra : Number(f.amIni);
    ({ ini: f.amIni, fim: f.amFim } = amostra(ini, f.tubitos));
    el.amIni.value = f.amIni; el.amFim.value = f.amFim;
  };
  atualizar();

  form.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.k) {
      const k = b.dataset.k;
      const v = Math.max(0, (Number(getP(f, k)) || 0) + Number(b.dataset.d));
      setP(f, k, v);
      form.querySelector(`[data-o="${k}"]`).textContent = v;
      if (k === 'tubitos') recalcAmostra();
      atualizar();
    } else if (b.dataset.v !== undefined) {
      const nome = b.parentElement.dataset.seg;
      f[nome] = b.dataset.v;
      b.parentElement.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
      if (nome === 'pend') { f.insp = !f.pend; el.insp.checked = f.insp; $('#trab').disabled = !!f.pend; atualizar(); }
    } else if (b.id === 'leg') {
      $('#legenda').hidden = !$('#legenda').hidden;
    }
  });
  form.addEventListener('input', e => {
    const n = e.target.name;
    if (n === 'insp') f.insp = e.target.checked;
    if (n === 'amIni') { f.amIni = e.target.value.trim(); if (f.amIni !== '' && f.tubitos > 0) recalcAmostra(); }
    if (n === 'amFim') f.amFim = e.target.value.trim();
  });
  $('#excluir')?.addEventListener('click', async () => {
    if (!confirm(`Excluir a casa ${orig.logradouro}, ${orig.numero}?`)) return;
    await del('visitas', orig.id);
    S.visitas = S.visitas.filter(v => v.id !== orig.id);
    toast('Casa excluída');
    ir('#hoje');
  });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const acao = e.submitter?.dataset.acao || 'prox';
    for (const k of ['quarteirao', 'logradouro', 'numero', 'seq', 'compl', 'amIni', 'amFim', 'larvGramas']) f[k] = el[k].value.trim();
    if (!f.numero) { toast('Informe o nº (ou S/N)'); el.numero.focus(); return; }
    f.larvGramas = f.larvGramas.replace(',', '.');
    if (f.pend) Object.assign(f, { dep: {}, insp: false, tubitos: 0, amIni: '', amFim: '', elim: 0, mecQtde: 0, larvGramas: '', larvQtde: 0 });
    const nova = !f.id;
    if (nova) {
      f.id = novoId(); f.criado = Date.now();
      if (fix && Date.now() - fix.t < 60000) Object.assign(f, { lat: fix.lat, lng: fix.lng, acc: fix.acc });
    }
    try {
      await put('visitas', f);
    } catch (err) {
      toast('ERRO ao salvar: ' + err.message); return;
    }
    const i = S.visitas.findIndex(v => v.id === f.id);
    if (i >= 0) S.visitas[i] = f; else S.visitas.push(f);
    if (Number(f.amFim) >= S.cfg.proxAmostra) { S.cfg.proxAmostra = Number(f.amFim) + 1; await salvarCfg(); }
    if (nova && f.lat == null) gpsDepois(f);
    toast(`Salvo: ${f.logradouro}, ${f.numero}${nova && f.lat == null ? ' (sem GPS ainda)' : ''}`);
    const base = { quarteirao: f.quarteirao, logradouro: f.logradouro };
    if (acao === 'seq') carry = { ...base, numero: f.numero, compl: f.compl, seq: (Number(f.seq) || 0) + 1 };
    if (acao === 'compl') carry = { ...base, numero: f.numero, compl: (Number(f.compl) || 0) + 1, seq: '' };
    if (acao === 'prox') carry = base;
    if (!orig) diaSel = f.data;
    ir(acao === 'voltar' ? '#hoje' : '#casa/nova');
  });
}

// ---------- Passar a limpo ----------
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

function telaFolha() {
  const d = S.dias[diaSel];
  const vs = doDia(diaSel);
  const fs = folhas(vs, linhas());
  const concl = Object.values(S.quarts).filter(q => q.concluidoEm === diaSel && q.ciclo === d?.ciclo).map(q => q.num).sort(ordemQuart);
  const cpf = concluidosPorFolha(fs, concl);
  const cab = d ? `<p class="cabf">Data <b>${br(d.data)}</b> · Localidade <b>${esc(d.codLoc)} ${esc(d.nomeLoc)}</b> · Ciclo/ano <b>${esc(d.ciclo)}</b>
    · Atividade <b>${esc(d.atividade)}</b> · ${esc(S.cfg.municipio)} – ${esc(S.cfg.codMun)} · Categoria ${esc(S.cfg.categoria)} · Zona ${esc(S.cfg.zona)} · Tipo ${esc(S.cfg.tipoLoc)}</p>` : '';
  view.innerHTML = `<label class="linha">Dia <input type="date" id="dsel" value="${diaSel}"></label>
    ${!vs.length ? '<p>Nenhuma casa registrada neste dia.</p>' : fs.map((f, i) => {
      const t = totais(f);
      return `<section class="folha"><h2>Folha nº ${i + 1} de ${fs.length}</h2>${cab}${tabela(f, t)}
        ${verso(t, cpf[i], `Verso da folha ${i + 1} — Resumo do trabalho de campo`)}</section>`;
    }).join('')}
    ${fs.length > 1 ? `<section class="folha"><h2>Total do dia inteiro (referência)</h2>${verso(totais(vs), concl, 'Dia inteiro')}</section>` : ''}`;
}

// ---------- Mapa ----------
let mapa, pontos, filtroMapa = 'dia', reposicionar = null;
const cor = v => (v.pend === 'R' ? '#c00000' : v.pend === 'F' ? '#f28c00' : v.tipo === 'TB' || !v.insp ? '#808080' : '#0a8f3c');

function criarMapa() {
  mapa = L.map('map').setView(fix ? [fix.lat, fix.lng] : [-29.687, -51.128], 15);
  L.tileLayer(TILE, { maxZoom: 19, crossOrigin: true, attribution: '© OpenStreetMap' }).addTo(mapa);
  pontos = L.layerGroup().addTo(mapa);
  mapa.on('click', async e => {
    const v = S.visitas.find(x => x.id === reposicionar);
    if (!v) return;
    reposicionar = null;
    Object.assign(v, { lat: e.latlng.lat, lng: e.latlng.lng, acc: null });
    await put('visitas', v);
    toast('Posição salva');
    desenhar(false);
  });
}

function popup(v) {
  const st = v.pend === 'F' ? 'Fechado' : v.pend === 'R' ? 'Recusado' : inspecionado(v) ? 'Inspecionado' : 'Sem inspeção';
  return `<b>${esc(v.logradouro)}, ${esc(v.numero)}</b>${v.seq ? ' seq ' + esc(v.seq) : ''}${v.compl ? ' compl ' + esc(v.compl) : ''}<br>
    Q${esc(v.quarteirao)} · ${esc(v.tipo)} · ${br(v.data)} · ${st}${tratado(v) ? ' · tratado' : ''}${v.tubitos ? ` · ${v.tubitos} tubito(s)` : ''}<br>
    <a href="#casa/${v.id}">Editar</a> · <button class="link" data-pos="${v.id}">Reposicionar</button> ·
    <a href="https://www.google.com/maps?q=${v.lat},${v.lng}" target="_blank" rel="noopener">Google Maps</a>`;
}

function desenhar(enquadrar = true) {
  const ciclo = S.dias[diaSel]?.ciclo;
  const vs = S.visitas.filter(v => filtroMapa === 'tudo' || (filtroMapa === 'dia' ? v.data === diaSel : S.dias[v.data]?.ciclo === ciclo));
  pontos.clearLayers();
  const com = vs.filter(v => v.lat != null);
  for (const v of com) {
    L.circleMarker([v.lat, v.lng], { radius: 10, color: '#000', weight: 2, fillColor: cor(v), fillOpacity: 0.95 })
      .bindPopup(() => popup(v)).addTo(pontos);
  }
  if (enquadrar && com.length) mapa.fitBounds(L.latLngBounds(com.map(v => [v.lat, v.lng])), { maxZoom: 18, padding: [30, 30] });
  const sem = vs.filter(v => v.lat == null);
  $('#semgps').innerHTML = sem.length
    ? `${sem.length} casa(s) sem localização (toque e depois toque no mapa): ` + sem.map(v => `<button class="link" data-pos="${v.id}">${esc(v.logradouro)}, ${esc(v.numero)}</button>`).join(' ')
    : `${com.length} casa(s) no mapa. Verde inspecionado, laranja fechado, vermelho recusado, cinza TB/sem inspeção.`;
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-pos]');
  if (!b) return;
  reposicionar = b.dataset.pos;
  mapa?.closePopup();
  toast('Agora toque no mapa onde fica a casa');
});

async function baixarArea(btn) {
  if (mapa.getZoom() < 13) return alert('Aproxime mais o mapa (um bairro na tela) antes de baixar.');
  const b = mapa.getBounds();
  const urls = [];
  for (let zz = mapa.getZoom(); zz <= 18; zz++) {
    const p1 = mapa.project(b.getNorthWest(), zz).divideBy(256).floor();
    const p2 = mapa.project(b.getSouthEast(), zz).divideBy(256).floor();
    for (let x = p1.x; x <= p2.x; x++) for (let y = p1.y; y <= p2.y; y++) urls.push(TILE.replace('{z}', zz).replace('{x}', x).replace('{y}', y));
  }
  if (urls.length > LIMITE_TILES) return alert(`Área grande demais (${urls.length} partes, limite ${LIMITE_TILES}). Aproxime o mapa e baixe por pedaços.`);
  const cache = await caches.open('tiles');
  let ok = 0, falha = 0;
  btn.disabled = true;
  for (const u of urls) {
    try {
      if (!(await cache.match(u))) {
        const r = await fetch(u, { mode: 'cors' });
        if (!r.ok) throw new Error(r.status);
        await cache.put(u, r);
      }
      ok++;
    } catch { falha++; }
    btn.textContent = `Baixando ${ok + falha}/${urls.length}…`;
  }
  btn.disabled = false;
  btn.textContent = 'Baixar mapa desta área';
  toast(falha ? `Baixado ${ok}, falharam ${falha} (sem internet?)` : `Mapa da área salvo para usar offline (${ok} partes)`);
}

function telaMapa() {
  const ciclo = S.dias[diaSel]?.ciclo;
  if (filtroMapa === 'ciclo' && !ciclo) filtroMapa = 'dia';
  view.innerHTML = `<div class="barra">
      <select id="filtro"><option value="dia">Só o dia</option>${ciclo ? `<option value="ciclo">Ciclo ${esc(ciclo)}</option>` : ''}<option value="tudo">Tudo</option></select>
      <input type="date" id="dsel" value="${diaSel}">
      <button id="baixar">Baixar mapa desta área</button>
    </div><p class="nota" id="semgps"></p>`;
  $('#filtro').value = filtroMapa;
  $('#filtro').addEventListener('change', e => { filtroMapa = e.target.value; desenhar(); });
  if (!mapa) criarMapa();
  $('#baixar').addEventListener('click', e => baixarArea(e.target));
  requestAnimationFrame(() => { mapa.invalidateSize(); desenhar(); });
}

// ---------- Quarteirões ----------
let cicloQ = '';
function telaQuart() {
  const ciclos = unicos([...Object.values(S.dias).map(d => d.ciclo), ...Object.values(S.quarts).map(q => q.ciclo)]);
  cicloQ = cicloQ || S.dias[diaSel]?.ciclo || ultimoDia()?.ciclo || ciclos[0] || '';
  const m = {};
  for (const q of Object.values(S.quarts)) if (q.ciclo === cicloQ) m[q.key] = { ...q };
  for (const v of S.visitas) {
    const d = S.dias[v.data];
    if (!d || d.ciclo !== cicloQ || !v.quarteirao) continue;
    const key = qKey(cicloQ, d.nomeLoc, v.quarteirao);
    (m[key] ||= { key, ciclo: cicloQ, estrato: d.nomeLoc, num: String(v.quarteirao), concluidoEm: null }).trab = true;
  }
  const porEstrato = {};
  for (const q of Object.values(m)) (porEstrato[q.estrato] ||= []).push(q);
  view.innerHTML = `
    <label>Ciclo/ano <input id="cicloQ" list="ciclos" value="${esc(cicloQ)}"></label>
    <datalist id="ciclos">${opts(ciclos)}</datalist>
    <form id="addq" class="card">
      <h3>Cadastrar quarteirões do ciclo</h3>
      <label>Estrato (bairro) <input name="estrato" list="locs" value="${esc(S.dias[diaSel]?.nomeLoc || '')}" required></label>
      <label>Números (ex.: 1 2 3 10-15) <input name="nums" required></label>
      <button class="prim">Adicionar</button>
    </form>
    <datalist id="locs">${opts(localidades())}</datalist>
    ${Object.keys(porEstrato).sort().map(est => {
      const qs = porEstrato[est].sort((a, b) => ordemQuart(a.num, b.num));
      const nc = qs.filter(q => q.concluidoEm).length;
      return `<h3>${esc(est)} — ${nc}/${qs.length} concluídos</h3><ul class="qs">${qs.map(q => {
        const st = q.concluidoEm ? 'concluido' : q.trab ? 'andamento' : 'nao';
        const txt = q.concluidoEm ? `concluído em ${br(q.concluidoEm)}` : q.trab ? 'em andamento' : 'não iniciado';
        return `<li class="st-${st}"><b>${esc(q.num)}</b><span>${txt}</span>
          <button data-conc="${esc(q.key)}">${q.concluidoEm ? 'Reabrir' : 'Concluir'}</button>
          ${!q.trab && !q.concluidoEm ? `<button class="perigo" data-rm="${esc(q.key)}" aria-label="remover">×</button>` : ''}</li>`;
      }).join('')}</ul>`;
    }).join('') || '<p class="nota">Nenhum quarteirão neste ciclo ainda.</p>'}`;

  $('#cicloQ').addEventListener('change', e => { cicloQ = e.target.value.trim(); telaQuart(); });
  $('#addq').addEventListener('submit', async e => {
    e.preventDefault();
    const estrato = e.target.estrato.value.trim();
    if (!cicloQ) return toast('Informe o ciclo/ano');
    for (const num of parseQuarteiroes(e.target.nums.value)) {
      const key = qKey(cicloQ, estrato, num);
      if (S.quarts[key]) continue;
      S.quarts[key] = { key, ciclo: cicloQ, estrato, num, concluidoEm: null };
      await put('quarts', S.quarts[key]);
    }
    telaQuart();
  });
  view.querySelectorAll('[data-conc]').forEach(b => b.addEventListener('click', async () => {
    const q = S.quarts[b.dataset.conc] || (({ trab, ...r }) => r)(m[b.dataset.conc]);
    q.concluidoEm = q.concluidoEm ? null : hojeISO();
    await put('quarts', q);
    S.quarts[q.key] = q;
    telaQuart();
  }));
  view.querySelectorAll('[data-rm]').forEach(b => b.addEventListener('click', async () => {
    await del('quarts', b.dataset.rm);
    delete S.quarts[b.dataset.rm];
    telaQuart();
  }));
}

// ---------- Dados: backup e configurações ----------
function baixarArquivo(file) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = file.name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

async function exportar() {
  S.cfg.ultimoBackup = hojeISO();
  const dados = { app: 'campo-ace', versao: 1, exportadoEm: new Date().toISOString(), cfg: S.cfg,
    dias: Object.values(S.dias), visitas: S.visitas, quarts: Object.values(S.quarts) };
  const file = new File([JSON.stringify(dados)], `campo-ace-backup-${hojeISO()}.json`, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: file.name }); }
    catch (e) { if (e.name === 'AbortError') return; baixarArquivo(file); }
  } else baixarArquivo(file);
  await salvarCfg();
  telaDados();
}

async function importar(file) {
  let d;
  try { d = JSON.parse(await file.text()); } catch { return alert('Arquivo inválido (não é JSON).'); }
  const ok = d?.app === 'campo-ace' && Array.isArray(d.visitas) && Array.isArray(d.dias) && Array.isArray(d.quarts)
    && d.visitas.every(v => typeof v?.id === 'string' && typeof v.data === 'string')
    && d.dias.every(x => typeof x?.data === 'string') && d.quarts.every(q => typeof q?.key === 'string');
  if (!ok) return alert('Este arquivo não é um backup do Campo ACE.');
  if (!confirm(`Substituir TODOS os dados deste celular (${S.visitas.length} casas) pelos do backup (${d.visitas.length} casas)?`)) return;
  const cfg = { ...CFG0, ...d.cfg };
  cfg.proxAmostra = proxDeVisitas(d.visitas, 1);
  await tx(Object.keys(STORES), 'readwrite', t => {
    for (const s of Object.keys(STORES)) t.objectStore(s).clear();
    d.visitas.forEach(v => t.objectStore('visitas').put(v));
    d.dias.forEach(x => t.objectStore('dias').put(x));
    d.quarts.forEach(q => t.objectStore('quarts').put(q));
    t.objectStore('meta').put({ k: 'cfg', v: cfg });
  });
  await ler();
  toast(`Backup restaurado: ${S.visitas.length} casas`);
  telaDados();
}

async function telaDados() {
  const persistente = await navigator.storage?.persisted?.();
  const c = S.cfg;
  const campo = (k, rot, extra = '') => `<label>${rot} <input name="${k}" value="${esc(c[k])}" ${extra}></label>`;
  view.innerHTML = `
    <h2>Backup</h2>
    <p>${S.visitas.length} casas em ${Object.keys(S.dias).length} dia(s). Último backup: <b>${c.ultimoBackup ? br(c.ultimoBackup) : 'nunca'}</b>.</p>
    <button class="prim grande" id="exp">Exportar backup (arquivo)</button>
    <label class="btn grande" for="imp">Importar backup…</label>
    <input type="file" id="imp" accept=".json,application/json" hidden>
    <p class="nota">Os dados ficam só neste celular. Guarde o arquivo de backup no Drive ou no WhatsApp.
      Armazenamento protegido contra limpeza: <b>${persistente ? 'sim' : 'não garantido'}</b>.</p>
    <h2>Configurações</h2>
    <form id="cfg" class="card">
      <div class="g2">${campo('municipio', 'Município')}${campo('codMun', 'Código', 'inputmode="numeric"')}</div>
      <div class="g3">${campo('categoria', 'Categoria')}${campo('zona', 'Zona')}${campo('tipoLoc', 'Tipo')}</div>
      <div class="g2">${campo('linhasFolha', 'Linhas por folha', 'type="number" min="1"')}${campo('proxAmostra', 'Próximo nº de amostra', 'type="number" min="1"')}</div>
      <button class="prim">Salvar configurações</button>
    </form>`;
  $('#exp').addEventListener('click', exportar);
  $('#imp').addEventListener('change', e => e.target.files[0] && importar(e.target.files[0]));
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

// ---------- início ----------
db = await abrir();
await ler();
navigator.storage?.persist?.();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
addEventListener('hashchange', rota);
rota();
