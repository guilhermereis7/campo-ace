// Ficha do imóvel e da visita: cadastro (rua do quarteirão, nº, seq/compl automáticos, tipo), situação e inspeção.
import { DEP, TIPOS, turno } from './logic.js';
import { normalizar } from './modelo.js';
import { fichasAmostras, proximoDoDia, proximaAmostra, faixaAmostras, passoGramas, validarImovel, estimarPosicao, naBorda } from './registro.js';
import { endereco, placa, linkGoogle, ruaAtual, marcarRua, confirmarRua, irRua } from './quarteirao.js';
import { del } from './db.js';

export const TIPO_NOME = { R: 'Residencial', C: 'Comércio', TB: 'Terreno baldio', PE: 'Ponto estratégico', O: 'Outro' };
export const SIT_NOME = { I: 'Inspecionado', F: 'Fechado', R: 'Recusado' };
// Sugestões para o campo Depósito da ficha da amostra (texto livre).
const DEP_SUGEST = ['Garrafa', 'Pneu', 'Vaso de planta', 'Prato de vaso', 'Balde', 'Panela', 'Bacia', "Caixa d'água", 'Calha', 'Ralo', 'Lona', 'Entulho', 'Lixo', 'Bebedouro de animal', 'Bromélia'];
export const LEGENDA = {
  A1: "Caixa d'água elevada (consumo humano)", A2: 'Outros armazenamentos baixos (consumo humano)',
  B: 'Pequenos depósitos móveis', C: 'Depósitos fixos', D1: 'Pneus e materiais rodantes',
  D2: 'Lixo, sucata, entulho', E: 'Depósitos naturais (bromélias etc.)',
};
// Marcadores do endereço (viram ícones com legenda na etapa de design).
export const FLAGS = { cachorro: 'Cachorro', ingreme: 'Terreno acidentado / íngreme', focos: 'Imóvel propenso a focos', outro: 'Outro' };
// Ícone de cada marcador; a legenda aparece ao parar o dedo/mouse em cima (title).
export const FLAG_ICONE = { cachorro: '🐕', ingreme: '⛰️', focos: '🦟', outro: '❗' };
export const iconesFlags = (im, esc) => (im.flags || []).filter(f => FLAGS[f]).map(f =>
  `<span class="flag" title="${esc(f === 'outro' && im.flagOutro ? 'Outro: ' + im.flagOutro : FLAGS[f])}">${FLAG_ICONE[f]}</span>`).join(' ');
// Média de nota com a legenda da nota mais próxima: "3,5 (normal)".
export const notaTxt = (c, x) => (x == null ? '—' : `${x.toFixed(1).replace('.', ',')} (${NOTAS[c][Math.round(x) - 1]})`);
export const NOTAS = {
  limpeza: ['muito ruim', 'ruim', 'normal', 'bom', 'excelente'],
  seguranca: ['muito perigoso', 'perigoso', 'atenção', 'normal', 'tranquilo'],
  moradores: ['difícil', 'complicado', 'normal', 'gente boa', 'receptivos'],
};
// marcadores da versão anterior (segMotivos): "perigoso" fica de fora, a nota de segurança cobre
const flagsDe = im => im.flags ?? (im.segMotivos || []).map(m => ({ 'íngreme': 'ingreme', cachorro: 'cachorro', outro: 'outro' })[m]).filter(Boolean);
const n = x => Number(x) || 0;
const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const virgula = g => String(g).replace('.', ',');

// ---------- GPS: liga só na ficha, nunca trava o salvar ----------
let fix = null, gpsWatch = null;
export function gpsLigar() {
  if (gpsWatch != null || !navigator.geolocation) return;
  gpsWatch = navigator.geolocation.watchPosition(
    p => { fix = { lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy), t: Date.now() }; },
    () => {}, { enableHighAccuracy: true, maximumAge: 15000 });
}
export function gpsDesligar() {
  if (gpsWatch != null) navigator.geolocation.clearWatch(gpsWatch);
  gpsWatch = null;
}
// Ponto na beira da rua (borda do quarteirão), onde fica o portão; sem contorno, fica onde está.
const naRua = (q, lat, lng) => (q?.contorno?.length > 2 ? naBorda(q.contorno, lat, lng) : [lat, lng]);
function gpsDepois({ S, salvar }, id) {
  navigator.geolocation?.getCurrentPosition(p => {
    const im = S.imoveis[id];
    if (!im || (im.lat != null && !im.posEst)) return;
    const [lat, lng] = naRua(S.quarteiroes[im.quarteiraoId], p.coords.latitude, p.coords.longitude);
    salvar('imoveis', { ...im, lat, lng, acc: Math.round(p.coords.accuracy), posEst: false });
  }, () => {}, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
}

const cnt = (k, rotulo, val) => `<div class="cnt"><span>${rotulo}</span>
  <button type="button" data-k="${k}" data-d="-1" aria-label="menos ${rotulo}">−</button>
  <output data-o="${k}">${n(val)}</output>
  <button type="button" data-k="${k}" data-d="1" aria-label="mais ${rotulo}">+</button></div>`;
const nota = (nome, val) => `<div class="seg notas" data-seg="${nome}">${NOTAS[nome].map((txt, k) =>
  `<button type="button" data-v="${k + 1}" class="${k + 1 === val ? 'on' : ''}">${k + 1}<small>${txt}</small></button>`).join('')}</div>`;

export function telaFicha(ctx, modo, id) {
  const { S, view, ir, toast, esc, br, salvar } = ctx;
  let im, orig = null;
  if (modo === 'novo') {
    const qn = S.quarteiroes[id];
    if (!qn) return ir('#mapa');
    im = { id: null, bairroId: qn.bairroId, quarteiraoId: qn.id, rua: ruaAtual(qn.id), numero: '', tipo: 'R',
      lat: null, lng: null, acc: null, seguranca: null, flags: [], flagOutro: "", moradores: null, obs: "", criado: null };
  } else if (modo === 'visita') im = S.imoveis[id];
  else { orig = S.visitas[id]; im = orig && S.imoveis[orig.imovelId]; }
  const q = im && S.quarteiroes[im.quarteiraoId];
  if (!im || !q) return ir('#hoje');
  const dia = S.dias[orig ? orig.data : ctx.dia()];
  if (!dia) { toast('Comece o dia primeiro'); return ir('#hoje'); }
  im = structuredClone(im);
  const v = orig ? structuredClone(orig) : { situacao: null, dep: {}, amostras: [], elim: 0, tratado: false, mec: false, mecQtde: 0,
    larv: false, larvQtde: 0, larvGramas: 0, limpeza: null, achado: '' };
  let dupPendente = false;
  const ruaOrig = im.rua; // rua da tela do quarteirão já foi confirmada lá

  view.innerHTML = `<form id="ficha" autocomplete="off">
    <h2>${modo === 'novo' ? 'Novo imóvel' : modo === 'editar' ? 'Editar visita' : 'Visita'} <small class="fixo">${br(dia.data)}</small></h2>
    ${placa(esc, { rua: im.rua || 'Rua', numero: im.numero || 'S/N' })}
    ${modo === 'novo' ? '' : `<p class="nota">${esc(im.tipo)} · ${esc(TIPO_NOME[im.tipo] || '')} ·
      <button type="button" class="link" id="editcad">editar cadastro</button> · <a class="link" data-google target="_blank" rel="noopener" href="#">Ver no Google Maps</a></p>`}
    <section id="cad" ${modo === 'novo' ? '' : 'hidden'}>
      ${modo === 'novo' && im.rua ? `<p id="ruafixa" class="nota">Rua errada? <button type="button" class="link" id="trocarua">trocar</button></p>` : ''}
      <label ${modo === 'novo' && im.rua ? 'hidden' : ''} id="ruacampo">Rua <input name="rua" value="${esc(im.rua)}" placeholder="Digite o começo do nome"></label>
      <div id="sugest" class="sugest"></div>
      <label>Nº <input name="numero" value="${esc(im.numero)}" placeholder="ou S/N"></label>
      <p><a class="link" data-google target="_blank" rel="noopener" href="#">Ver no Google Maps</a></p>
      <label>Tipo <select name="tipo">${TIPOS.map(t => `<option value="${t}" ${t === im.tipo ? 'selected' : ''}>${t} — ${TIPO_NOME[t]}</option>`).join('')}</select></label>
    </section>
    <div id="dup" class="card aviso" hidden></div>
    <p class="nota" id="sc"></p>
    <p class="rot">Situação</p>
    <div class="seg sit">
      <button type="button" data-sit="F" class="${v.situacao === 'F' ? 'on' : ''}">Fechado</button>
      <button type="button" data-sit="R" class="${v.situacao === 'R' ? 'on' : ''}">Recusado</button>
      <button type="button" data-sit="I" class="${v.situacao === 'I' ? 'on' : ''}">Inspecionar</button>
    </div>
    <fieldset id="insp" ${v.situacao === 'I' ? '' : 'hidden'}>
      <p class="rot">Depósitos inspecionados <button type="button" class="link" id="leg">legenda</button></p>
      <ul class="leg" id="legenda" hidden>${DEP.map(k => `<li><b>${k}</b> ${LEGENDA[k]}</li>`).join('')}</ul>
      <div class="cnts dep">${DEP.map(k => cnt('dep.' + k, k, v.dep?.[k])).join('')}</div>
      <p class="rot">Coletas</p>
      <div class="cnt"><span>Quantidade</span>
        <button type="button" id="amMenos" aria-label="remover a última coleta">−</button>
        <output id="amQt">0</output>
        <button type="button" id="amMais" aria-label="acrescentar coleta">+</button></div>
      <p class="nota" id="amInfo"></p>
      <ul class="amlista" id="amLista"></ul>
      <p class="rot">Depósitos eliminados</p>
      ${cnt('elim', 'Quantidade', v.elim)}
      <p class="rot">Tratamento</p>
      <label class="chk"><input type="checkbox" id="mec" ${v.mec ? 'checked' : ''}> Tratamento mecânico</label>
      <div id="mecbox" class="sub" ${v.mec ? '' : 'hidden'}>${cnt('mecQtde', 'Depósitos tratados', v.mecQtde)}</div>
      <label class="chk"><input type="checkbox" id="larv" ${v.larv ? 'checked' : ''}> Tratamento com larvicida</label>
      <div id="larvbox" class="sub" ${v.larv ? '' : 'hidden'}>${cnt('larvQtde', 'Depósitos tratados', v.larvQtde)}
        <div class="cnt"><span>Gramas</span>
          <button type="button" data-g="-1" aria-label="menos meio grama">−</button>
          <output id="gTxt">${virgula(n(v.larvGramas))}</output>
          <button type="button" data-g="1" aria-label="mais meio grama">+</button></div></div>
      <p class="rot">Nota de limpeza</p>${nota('limpeza', v.limpeza)}
      <p class="rot">Nota de segurança</p>${nota('seguranca', v.seguranca)}
      <p class="rot">Nota dos moradores</p>${nota('moradores', v.moradores)}
      <p class="rot">Marcadores do endereço</p>
      <div class="motivos">${Object.entries(FLAGS).map(([k, txt]) =>
        `<label class="chk"><input type="checkbox" name="flag" value="${k}" ${flagsDe(im).includes(k) ? 'checked' : ''}> ${txt}</label>`).join('')}</div>
      <label id="flagOutroBox" ${flagsDe(im).includes('outro') ? '' : 'hidden'}>O que significa "Outro"? <input name="flagOutro" value="${esc(im.flagOutro || '')}"></label>
      <label>Observação (opcional) <textarea name="achado" rows="3">${esc(v.achado)}</textarea></label>
      <button type="button" class="prim grande" id="salvar">Salvar</button>
    </fieldset>
    <div class="acoes">
      ${orig ? '<button type="button" class="perigo" id="excluir">Excluir esta visita</button>' : ''}
      <a class="btn" href="${im.rua ? `#rua/${esc(q.id)}/${encodeURIComponent(im.rua)}` : `#q/${esc(q.id)}`}">Cancelar</a>
    </div>
  <div id="amFicha" class="amficha" hidden></div>
    <datalist id="depsug">${DEP_SUGEST.map(d => `<option value="${d}">`).join('')}</datalist>
  </form>`;

  const form = view.querySelector('#ficha');
  const el = form.elements;
  const $ = s => form.querySelector(s);
  const scTxt = () => { $('#sc').textContent = [v.seq && `Sequência ${v.seq}`, v.compl && `Complemento ${v.compl}`].filter(Boolean).join(' · '); };
  const proxAm = () => Math.max(proximaAmostra(S.cfg.proxAmostra, Object.values(S.visitas).filter(x => !x.deOutro)), ...v.amostras.map(a => a + 1));
  const amostras = () => {
    const f = faixaAmostras(v.amostras);
    $('#amQt').textContent = f.tubitos;
    $('#amInfo').textContent = (f.tubitos ? `Inicial ${f.ini} · Final ${f.fim} · ` : '') + `Próxima: ${proxAm()}`;
    $('#amLista').innerHTML = v.amostras.map(num => {
      const a = v.amostraInfo?.[num];
      const txt = a?.codigo ? [a.codigo, a.deposito, `${a.larvas} larva(s)`, `${a.pupas} pupa(s)`].filter(Boolean).join(' · ') : 'falta preencher a ficha';
      return `<li><button type="button" data-am="${num}">Coleta ${num} · ${esc(txt)}</button></li>`;
    }).join('');
  };
  scTxt();
  amostras();
  if (modo === 'novo' && im.rua) el.numero.focus();

  // Ficha de informação da coleta, na ordem do papel: o agente preenche depósito, código, larvas, pupas e observações.
  let amAberta = null; // { num, nova }
  const abrirAmostra = (num, nova) => {
    amAberta = { num, nova };
    const f = fichasAmostras([{ ...v, imovelId: '_', amostras: [num], agente: orig?.agente ?? (S.cfg.agente || ''), data: dia.data }],
      { imoveis: { _: { ...im, rua: el.rua.value.trim() || im.rua, numero: el.numero.value.trim() || im.numero, tipo: el.tipo.value } },
        quarteiroes: S.quarteiroes, bairros: S.bairros })[0];
    const lin = (rot, val) => `<p><span>${rot}</span> <b>${esc(val || '—')}</b></p>`;
    $('#amFicha').innerHTML = `<h3>Ficha da coleta</h3>
      ${lin('Nº da coleta:', String(num))}${lin('Município:', f.municipio)}${lin('Bairro:', f.bairro)}${lin('Estrato:', f.estrato)}
      <div class="g2">${lin('Quart.:', f.quart)}${lin('Casa nº:', f.casa)}</div>${lin('Rua:', f.rua)}${lin('Tipo de imóvel:', f.tipo)}
      <label>Depósito <input name="amDep" list="depsug" value="${esc(f.deposito)}" placeholder="garrafa, pneu, panela…"></label>
      <label>Código do depósito <select name="amCod"><option value="">escolha</option>${DEP.map(k =>
        `<option value="${k}" ${k === f.codigo ? 'selected' : ''}>${k} — ${LEGENDA[k]}</option>`).join('')}</select></label>
      <div class="g2"><label>Nº de larva <input name="amLarvas" type="number" min="0" inputmode="numeric" value="${f.larvas}"></label>
        <label>Nº pupa <input name="amPupas" type="number" min="0" inputmode="numeric" value="${f.pupas}"></label></div>
      ${lin('Agente:', f.agente)}${lin('Data:', br(f.data))}
      <label>Observações <input name="amObs" value="${esc(f.obs)}"></label>
      <button type="button" class="prim" id="amSalvar">Salvar coleta</button>
      <button type="button" id="amCancelar">${nova ? 'Cancelar' : 'Voltar'}</button>`;
    $('#amFicha').hidden = false;
    $('#amFicha').scrollTop = 0;
  };
  const fecharAmostra = () => { $('#amFicha').hidden = true; amAberta = null; amostras(); };
  const salvarAmostra = () => {
    const cod = el.amCod.value;
    if (!cod) return toast('Escolha o código do depósito');
    const { num, nova } = amAberta;
    v.amostraInfo = { ...v.amostraInfo, [num]: { deposito: el.amDep.value.trim(), codigo: cod,
      larvas: Math.max(0, parseInt(el.amLarvas.value) || 0), pupas: Math.max(0, parseInt(el.amPupas.value) || 0), obs: el.amObs.value.trim() } };
    if (nova) v.amostras.push(num);
    fecharAmostra();
  };

  // Novo imóvel com endereço já registrado: vira nova visita nele. Mesmo endereço já visitado hoje: sequência ou complemento.
  const hojeAqui = () => Object.values(S.visitas).filter(x => x.imovelId === im.id && x.data === dia.data && !x.deOutro && x.id !== orig?.id)
    .sort((a, b2) => (b2.criado || 0) - (a.criado || 0));
  const checarDup = () => {
    if (modo === 'novo') {
      const r = normalizar(el.rua.value), nu = normalizar(el.numero.value);
      const ja = r && nu && Object.values(S.imoveis).find(i => i.bairroId === im.bairroId && normalizar(i.rua) === r && normalizar(i.numero) === nu);
      if (ja) { toast('Endereço já registrado: nova visita nele'); ir(`#visita/nova/${ja.id}`); }
      return !!ja;
    }
    if (modo !== 'visita') return false;
    const r = proximoDoDia(hojeAqui());
    dupPendente = r.existe && !v.seq && !v.compl;
    $('#dup').hidden = !dupPendente;
    if (dupPendente) {
      $('#dup').innerHTML = `<b>Este endereço já foi visitado hoje.</b> Esta visita é:
        <div class="g2"><button type="button" data-sc="seq" data-n="${r.seq}">Sequência ${r.seq}</button>
        <button type="button" data-sc="compl" data-n="${r.compl}">Complemento ${r.compl}</button></div>
        <button type="button" id="mesmo">Abrir a visita de hoje</button>`;
    }
    scTxt();
    return false;
  };
  checarDup();
  // Sugestões de rua: cada pedaço digitado casa com o começo de uma palavra, sem acento ("be" → Bento Gonçalves).
  const todas = q.ruas; // só as ruas do quarteirão; outra rua pede confirmação ao gravar
  const sugerir = () => {
    const t = normalizar(el.rua.value).split(' ').filter(Boolean);
    const m = t.length ? todas.filter(r => { const ws = normalizar(r).split(' '); return t.every(p => ws.some(w => w.startsWith(p))); }) : [];
    const exato = m.length === 1 && normalizar(m[0]) === normalizar(el.rua.value);
    $('#sugest').innerHTML = !t.length || exato ? ''
      : m.slice(0, 6).map(r => `<button type="button" data-rua="${esc(r)}">${esc(r)}</button>`).join('')
        || '<p class="nota">Esta rua não está na lista do quarteirão.</p>';
  };
  el.rua.addEventListener('input', sugerir);
  // a placa acompanha o que o agente digita
  const placaTxt = () => { $('.placa b').textContent = el.rua.value || im.rua || 'Rua'; $('.placa strong').textContent = el.numero.value || 'S/N'; };
  el.rua.addEventListener('input', placaTxt);
  el.numero.addEventListener('input', placaTxt);
  el.numero.addEventListener('change', checarDup);
  el.rua.addEventListener('change', checarDup);

  const ler = () => {
    im.rua = el.rua.value.trim(); im.numero = el.numero.value.trim(); im.tipo = el.tipo.value;
    im.flags = [...form.querySelectorAll('[name=flag]:checked')].map(c => c.value);
    im.flagOutro = im.flags.includes('outro') ? el.flagOutro.value.trim() : '';
    v.achado = el.achado.value.trim();
  };

  let salvando = false; // toque duplo grava uma vez só
  const gravar = async sit => { if (salvando) return; salvando = true; try { await gravarJa(sit); } finally { salvando = false; } };
  async function gravarJa(sit) {
    ler();
    const erro = validarImovel(im);
    if (erro) { $('#cad').hidden = false; toast(erro); return; }
    if (modo === 'novo' && checarDup()) return; // o change do nº pode não ter disparado (toque direto no botão)
    if (normalizar(im.rua) !== normalizar(ruaOrig) && !(await confirmarRua(ctx, q.id, im.rua))) return;
    if (dupPendente) { toast('Escolha: Sequência, Complemento ou abra a visita de hoje'); return; }
    const novo = !im.id;
    if (novo) {
      im.id = novoId(); im.criado = Date.now();
      if (fix && Date.now() - fix.t < 60000) {
        const [lat, lng] = naRua(q, fix.lat, fix.lng);
        Object.assign(im, { lat, lng, acc: fix.acc, posEst: false });
      }
      else { // sem GPS: estima pelo nº entre as casas já marcadas da rua; o GPS substitui quando chegar
        const e = estimarPosicao(Object.values(S.imoveis).filter(i => i.bairroId === im.bairroId), im.rua, im.numero);
        if (e) { const [lat, lng] = naRua(q, e.lat, e.lng); Object.assign(im, { lat, lng, acc: null, posEst: true }); }
      }
    }
    await salvar('imoveis', im);
    if (modo === 'novo') marcarRua(q.id, im.rua); // o próximo imóvel já vem nesta rua
    const insp = sit === 'I';
    const visita = { ...v, id: orig?.id || novoId(), bairroId: im.bairroId, imovelId: im.id, data: dia.data,
      criado: orig?.criado || Date.now(), agente: orig?.agente ?? (S.cfg.agente || ''), atividade: orig?.atividade || dia.atividade,
      hora: orig?.hora || turno(), situacao: sit,
      ...(insp ? { tratado: v.mec || v.larv, mec: v.mec, larv: v.larv }
        : { dep: {}, amostras: [], elim: 0, tratado: false, mec: false, mecQtde: 0, larv: false, larvQtde: 0, larvGramas: 0, limpeza: null }) };
    await salvar('visitas', visita);
    const prox = Math.max(0, ...visita.amostras) + 1;
    if (prox > n(S.cfg.proxAmostra)) { S.cfg.proxAmostra = prox; await ctx.salvarCfg(); }
    if (novo && (im.lat == null || im.posEst)) gpsDepois(ctx, im.id);
    toast(`Salvo: ${endereco(im)} · ${SIT_NOME[sit]}${novo && im.lat == null ? ' (sem GPS ainda)' : novo && im.posEst ? ' (posição estimada)' : ''}`);
    irRua(ir, q.id, im.rua); // volta para a rua, pronto para o próximo imóvel
  }

  form.addEventListener('click', e => {
    const g = e.target.closest('[data-google]');
    if (g) g.href = linkGoogle($('[name=rua]').value || im.rua, $('[name=numero]').value || im.numero, S.bairros?.[im.bairroId] || S.bairro);
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.sit) {
      if (b.dataset.sit !== 'I') return gravar(b.dataset.sit);
      v.situacao = 'I';
      form.querySelectorAll('[data-sit]').forEach(x => x.classList.toggle('on', x === b));
      $('#insp').hidden = false;
    } else if (b.dataset.k) {
      const ks = b.dataset.k.split('.');
      const alvo = ks.length > 1 ? (v[ks[0]] ||= {}) : v;
      const k = ks.at(-1);
      alvo[k] = Math.max(0, n(alvo[k]) + Number(b.dataset.d));
      form.querySelector(`[data-o="${b.dataset.k}"]`).textContent = alvo[k];
    } else if (b.dataset.g) {
      v.larvGramas = passoGramas(v.larvGramas, Number(b.dataset.g));
      $('#gTxt').textContent = virgula(v.larvGramas);
    } else if (b.dataset.v) {
      const nome = b.parentElement.dataset.seg;
      v[nome] = Number(b.dataset.v); // as três notas são da visita; o endereço mostra a média
      b.parentElement.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    } else if (b.dataset.rua) {
      el.rua.value = b.dataset.rua;
      $('#sugest').innerHTML = '';
      checarDup();
      el.numero.focus();
    } else if (b.dataset.sc) {
      v[b.dataset.sc] = b.dataset.n;
      dupPendente = false;
      $('#dup').hidden = true;
      scTxt();
    } else if (b.id === 'mesmo') {
      ir(`#visita/${hojeAqui()[0].id}`);
    } else if (b.id === 'amMais') abrirAmostra(proxAm(), true);
    else if (b.id === 'amMenos' && v.amostras.length && confirm(`Remover a coleta ${v.amostras.at(-1)}?`)) {
      const num = v.amostras.pop();
      if (v.amostraInfo) delete v.amostraInfo[num];
      amostras();
    } else if (b.dataset.am) abrirAmostra(Number(b.dataset.am), false);
    else if (b.id === 'amSalvar') salvarAmostra();
    else if (b.id === 'amCancelar') fecharAmostra();
    else if (b.id === 'leg') $('#legenda').hidden = !$('#legenda').hidden;
    else if (b.id === 'editcad') $('#cad').hidden = false;
    else if (b.id === 'trocarua') ir(`#q/${q.id}`);
    else if (b.id === 'salvar') gravar('I');
    else if (b.id === 'excluir') {
      if (!confirm(`Excluir a visita de ${br(orig.data)} em ${endereco(im)}?`)) return;
      del('visitas', orig.id).then(() => { delete S.visitas[orig.id]; toast('Visita excluída'); irRua(ir, q.id, im.rua); });
    }
  });
  form.addEventListener('change', e => {
    const id2 = e.target.id;
    if (e.target.name === 'flag' && e.target.value === 'outro') $('#flagOutroBox').hidden = !e.target.checked;
    if (id2 === 'mec') { v.mec = e.target.checked; $('#mecbox').hidden = !v.mec; }
    if (id2 === 'larv') { v.larv = e.target.checked; $('#larvbox').hidden = !v.larv; }
  });
  form.addEventListener('submit', e => e.preventDefault());
}
