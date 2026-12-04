// Lista do quarteirão (imóveis), aba Quarteirões e cálculos usados também pelo mapa.
import { hojeISO, ordemQuart, parseQuarteiroes, cicloDaData } from './logic.js';
import { normalizar, quarteiraoId } from './modelo.js';
import { del } from './db.js';
import { painel, intervaloPeriodo } from './registro.js';
import { LEGENDA, TIPO_NOME } from './ficha.js'; // usados só ao desenhar (import circular seguro)

export const DIFICULDADES = ['fácil', 'normal', 'difícil', 'muito difícil'];
export const COR_SIT = { nao: '#ffd400', andamento: '#ff8c00', concluido: '#19a34a' };

// Ciclo do dia de hoje; sem dia aberto, o do último dia trabalhado.
export const cicloAtual = S => S.dias[hojeISO()]?.ciclo || cicloDaData(hojeISO());

// Busca do endereço no Google Maps (abre o site/app do Google; nada do Google é guardado no app).
export const linkGoogle = (rua, numero, b) => 'https://www.google.com/maps/search/?api=1&query=' +
  encodeURIComponent([`${rua}, ${numero}`, b?.nome, b?.municipio].filter(Boolean).join(', '));
export const endereco = im => `${im.rua}, ${im.numero}`;
// o endereço como a placa azul da esquina: rua e número grande; linha = texto já escapado
export const placa = (esc, im) => `<div class="placa"><div><b>${esc(im.rua)}</b><strong>${esc(im.numero)}</strong></div></div>`;

// Índices calculados uma vez por tela: imóveis por quarteirão e última visita por imóvel.
export function indice(S) {
  const porQ = new Map(), ultima = new Map();
  for (const im of Object.values(S.imoveis)) {
    if (!porQ.has(im.quarteiraoId)) porQ.set(im.quarteiraoId, []);
    porQ.get(im.quarteiraoId).push(im);
  }
  for (const v of Object.values(S.visitas)) {
    const u = ultima.get(v.imovelId);
    if (!u || v.data > u.data || (v.data === u.data && v.criado > u.criado)) ultima.set(v.imovelId, v);
  }
  const imoveis = qid => porQ.get(qid) || [];
  const situacao = (qid, ciclo) => {
    if (S.situacoes[`${ciclo}|${qid}`]?.concluidoEm) return 'concluido';
    const ids = new Set(imoveis(qid).map(i => i.id));
    return Object.values(S.visitas).some(v => ids.has(v.imovelId) && S.dias[v.data]?.ciclo === ciclo) ? 'andamento' : 'nao';
  };
  return { imoveis, ultima: id => ultima.get(id), situacao };
}

// Cor do ponto do imóvel pela última visita (como na v1).
export const corImovel = (im, v) => (!v ? '#ffffff' : v.situacao === 'R' ? '#c00000' : v.situacao === 'F' ? '#f28c00'
  : im.tipo === 'TB' ? '#808080' : '#0a8f3c');

const ordemImovel = (a, b) => a.rua.localeCompare(b.rua, 'pt-BR') || ordemQuart(String(a.numero), String(b.numero));

// Rua em que o agente está trabalhando neste quarteirão (o Novo imóvel já vem com ela).
export const ruaAtual = qid => localStorage.getItem('rua:' + qid) || '';
export const marcarRua = (qid, rua) => localStorage.setItem('rua:' + qid, rua);

// Rua incluída à mão: fica guardada em ruasManuais para não sumir quando o contorno ou o arquivo do bairro mudar.
const incluirRua = (salvar, q, rua) => salvar('quarteiroes', { ...q, ruas: [...q.ruas, rua], ruasManuais: [...(q.ruasManuais || []), rua] });

// Rua fora da lista do quarteirão: confirma e, se o agente quiser, inclui na lista.
export async function confirmarRua({ S, salvar }, qid, rua) {
  const q = S.quarteiroes[qid];
  if (!rua || q.ruas.some(r => normalizar(r) === normalizar(rua))) return true;
  if (!confirm(`A rua "${rua}" não está listada no quarteirão ${q.num}. Deseja continuar?`)) return false;
  if (confirm(`Incluir "${rua}" na lista de ruas do quarteirão ${q.num}?`)) await incluirRua(salvar, q, rua);
  return true;
}

const hrefRua = (qid, rua) => `#rua/${qid}/${encodeURIComponent(rua)}`;
export const irRua = (ir, qid, rua) => ir(hrefRua(qid, rua));
// Linha de imóvel: endereço, tipo e sigla da última visita (etiqueta "hoje").
const linhaImovel = ({ esc, br }, ix, hoje, im, txt = endereco(im)) => {
  const v = ix.ultima(im.id);
  return `<li><a href="#end/${esc(im.id)}">${esc(txt)} · ${esc(im.tipo)}${v
    ? ` <span class="pend ${esc(v.situacao)}">${esc(v.situacao)}</span> ${br(v.data).slice(0, 5)}${v.data === hoje ? ' <span class="tag">hoje</span>' : ''}` : ''}</a></li>`;
};
const numeroTxt = im => `nº ${im.numero}`;

// Quarteirão: dificuldade, ruas (cada uma com os imóveis visitados no ciclo) e busca.
export function telaQuarteirao(ctx, id) {
  const { S, view, ir, esc, salvar } = ctx;
  const q = S.quarteiroes[id];
  if (!q) return ir('#mapa');
  const ix = indice(S);
  const ims = ix.imoveis(id).sort(ordemImovel);
  const hoje = hojeISO(), ciclo = cicloAtual(S);
  const ruas = [...q.ruas];
  for (const im of ims) if (!ruas.some(r => normalizar(r) === normalizar(im.rua))) ruas.push(im.rua);
  const daRua = r => ims.filter(im => normalizar(im.rua) === normalizar(r));
  const noCiclo = im => { const v = ix.ultima(im.id); return v && S.dias[v.data]?.ciclo === ciclo; };
  view.innerHTML = `<h2>Quarteirão ${esc(q.num)}</h2>
    <p class="nota">Croqui: ${esc(q.imoveisCroqui ?? '?')} imóveis · Cadastrados: ${ims.length}</p>
    ${q.dificuldade ? `<p class="nota">Dificuldade: <b>${esc(q.dificuldade)}</b></p>` : `<div class="card aviso"><b>Qual a dificuldade deste quarteirão?</b>
      <div class="g2">${DIFICULDADES.map(d => `<button type="button" data-dif="${esc(d)}">${esc(d)}</button>`).join('')}</div></div>`}
    <p class="rot">Escolha a rua</p>
    <ul class="ruasq">${ruas.map(r => `<li><a class="btn" href="${esc(hrefRua(id, r))}">${esc(r)} <small>(${daRua(r).length})</small></a>
      <ul class="lista imoveis">${daRua(r).filter(noCiclo).map(im => linhaImovel(ctx, ix, hoje, im, numeroTxt(im))).join('')}</ul></li>`).join('')
      || '<li class="nota">Nenhuma rua listada.</li>'}</ul>
    <button type="button" id="addrua">+ Adicionar rua</button>
    <input type="search" id="busca" placeholder="Buscar rua ou nº" aria-label="Buscar imóvel">
    <ul class="lista imoveis" id="ims"></ul>`;
  view.querySelector('#busca').addEventListener('input', e => {
    const f = normalizar(e.target.value);
    view.querySelector('#ims').innerHTML = !f ? '' : ims.filter(im => normalizar(endereco(im)).includes(f))
      .map(im => linhaImovel(ctx, ix, hoje, im)).join('') || '<li class="nota">Nada encontrado.</li>';
  });
  view.querySelectorAll('[data-dif]').forEach(b => b.addEventListener('click', async () => {
    await salvar('quarteiroes', { ...q, dificuldade: b.dataset.dif });
    telaQuarteirao(ctx, id);
  }));
  view.querySelector('#addrua').addEventListener('click', async () => {
    const nova = (prompt('Nome da rua') || '').trim();
    if (!nova) return;
    if (!ruas.some(r => normalizar(r) === normalizar(nova))) await incluirRua(salvar, q, nova);
    irRua(ir, id, nova);
  });
}

// Rua: novo imóvel nesta rua, imóveis dela e "Nova rua" (volta ao quarteirão).
export function telaRua(ctx, id, rua) {
  const { S, view, ir, esc } = ctx;
  const q = S.quarteiroes[id];
  if (!q || !rua) return ir('#mapa');
  marcarRua(id, rua); // o Novo imóvel já vem nesta rua
  const ix = indice(S), hoje = hojeISO();
  const ims = ix.imoveis(id).filter(im => normalizar(im.rua) === normalizar(rua)).sort(ordemImovel);
  view.innerHTML = `${placa(esc, { rua, numero: '' })}
    <p class="nota">${ims.length} imóvel(is) nesta rua</p>
    <a class="btn prim grande" href="#imovel/novo/${esc(id)}">+ Novo imóvel</a>
    <ul class="lista imoveis">${ims.map(im => linhaImovel(ctx, ix, hoje, im, numeroTxt(im))).join('')
      || '<li class="nota">Nenhum imóvel nesta rua ainda.</li>'}</ul>
    <a class="btn grande" href="#q/${esc(id)}">Nova rua</a>`;
}

// ---------- painel (dashboard) da aba Quarteirões ----------
let periodo = 'ciclo', de = '', ate = '', ordem = 'num', editando = null;
const PERIODOS = { hoje: 'Hoje', ontem: 'Ontem', ciclo: 'Ciclo atual', '30d': 'Últimos 30 dias', '90d': 'Últimos 90 dias',
  '6m': 'Últimos 6 meses', ano: 'Este ano', datas: 'De uma data até outra', tudo: 'Tudo' };
const ORDENS = { num: 'Número', nao: 'Não iniciados primeiro', andamento: 'Em andamento primeiro', concluido: 'Concluídos primeiro',
  difMais: 'Mais difíceis primeiro', difMenos: 'Mais fáceis primeiro' };
const siglas = c => Object.entries(c).sort((a, b) => b[1] - a[1]).map(([t, v]) => `${t} ${v}`).join(' · ');
const num = x => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const tile = (rot, val, sub = '') => `<div class="tile"><span>${rot}</span><b>${val}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
// Lista de barras: um tom só (verde do app), número ao lado; o nome completo aparece ao parar o dedo/mouse.
const barras = (esc, itens) => {
  const max = Math.max(1, ...itens.map(i => i.v));
  return `<ul class="barras">${itens.map(i => `<li title="${esc(i.nome)}"><span>${esc(i.rot)}</span>
    <i><em style="width:${(i.v / max) * 100}%"></em></i><b>${num(i.v)}</b></li>`).join('')}</ul>`;
};

function painelHtml(S, esc, ciclo) {
  const hoje = hojeISO();
  const iv = intervaloPeriodo(periodo, hoje, de, ate);
  const filtro = periodo === 'ciclo' ? v => S.dias[v.data]?.ciclo === ciclo : iv ? v => v.data >= iv[0] && v.data <= iv[1] : () => true;
  const p = painel(Object.values(S.visitas).filter(v => !S.bairro || !v.bairroId || v.bairroId === S.bairro.id).filter(filtro), S.imoveis);
  const ims = Object.values(S.imoveis).filter(i => !S.bairro || i.bairroId === S.bairro.id);
  const porTipo = {};
  for (const i of ims) porTipo[i.tipo] = (porTipo[i.tipo] || 0) + 1;
  const croqui = Object.values(S.quarteiroes).reduce((s, q) => s + (Number(q.imoveisCroqui) || 0), 0);
  const d = p.depositos, km = p.distanciaM >= 1000 ? `${num(p.distanciaM / 1000)} km` : `${Math.round(p.distanciaM)} m`;
  const tp = p.tipos;
  return `<div class="periodo"><label>Período <select id="periodo">${Object.entries(PERIODOS).map(([k, t]) =>
      `<option value="${k}" ${k === periodo ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    ${periodo === 'datas' ? `<div class="datas"><label>De <input type="date" id="de" value="${de || hoje}"></label>
      <label>Até <input type="date" id="ate" value="${ate || hoje}"></label></div>` : ''}
    ${iv && periodo !== 'hoje' ? `<p class="nota">${iv[0] === iv[1] ? iv[0].split('-').reverse().join('/') : `${iv[0].split('-').reverse().join('/')} a ${iv[1].split('-').reverse().join('/')}`}</p>` : ''}</div>
    <section class="bloco"><h3>Imóveis visitados</h3><div class="tiles">${tile('Visitados', num(p.visitas.total), siglas(tp.total))}
      ${tile('Inspecionados', num(p.visitas.inspecionados), siglas(tp.inspecionados))}
      ${tile('Fechados', num(p.visitas.fechados), siglas(tp.fechados))}${tile('Recusados', num(p.visitas.recusados), siglas(tp.recusados))}</div></section>
    <section class="bloco"><h3>Coletas</h3><div class="tiles">${tile('Coletas', num(p.coletas.coletas))}${tile('Larvas', num(p.coletas.larvas))}
      ${tile('Pupas', num(p.coletas.pupas))}${tile('Endereços com coleta', num(p.coletas.enderecosComColeta))}</div></section>
    <section class="bloco"><h3>Imóveis do bairro</h3><div class="tiles">${tile('Total', num(croqui))}${tile('Cadastrados', num(ims.length))}</div>
      ${ims.length ? barras(esc, Object.entries(porTipo).sort((a, b) => b[1] - a[1]).map(([t, v]) => ({ rot: t, nome: TIPO_NOME[t] || t, v }))) : ''}
      <p class="nota">Bairro inteiro, em qualquer período. Total: soma dos quarteirões; cadastrados: os já registrados no app.</p></section>
    <section class="bloco"><h3>Depósitos</h3><div class="tiles">${tile('Inspecionados', num(d.inspecionados))}${tile('Eliminados', num(d.eliminados))}
      ${tile('Tratamento mecânico', num(d.mecanico))}${tile('Com larvicida', num(d.larvicida))}${tile('Larvicida (g)', num(d.gramas))}</div>
      ${barras(esc, Object.entries(d.porTipo).map(([k, v]) => ({ rot: k, nome: LEGENDA[k], v })))}</section>
    <section class="bloco"><h3>Distância percorrida</h3><div class="tiles">${tile('Caminhado (estimado)', km)}</div>
      <p class="nota">Linha reta entre os imóveis visitados em cada dia, na ordem das visitas; só os com posição de GPS ou marcada à mão.</p></section>`;
}

export function telaQuarteiroes(ctx) {
  const { S, view, esc, br, salvar, toast } = ctx;
  const ciclo = cicloAtual(S);
  const ix = indice(S);
  const sitDe = Object.fromEntries(Object.values(S.quarteiroes).map(q => [q.id, ix.situacao(q.id, ciclo)]));
  const dif = q => (q.dificuldade ? DIFICULDADES.indexOf(q.dificuldade) : -1);
  const chave = { num: () => 0, nao: q => sitDe[q.id] !== 'nao', andamento: q => sitDe[q.id] !== 'andamento',
    concluido: q => sitDe[q.id] !== 'concluido', difMais: q => -dif(q), difMenos: q => (q.dificuldade ? dif(q) : 99) }[ordem];
  const qs = Object.values(S.quarteiroes).sort((a, b) => (chave(a) - chave(b)) || ordemQuart(a.num, b.num));
  const sits = qs.map(q => sitDe[q.id]);
  const nc = sits.filter(s => s === 'concluido').length;
  view.innerHTML = `<h2>Painel</h2>${painelHtml(S, esc, ciclo)}
    <h2>Quarteirões${ciclo ? ` · ciclo ${esc(ciclo)}` : ''}</h2>
    ${ciclo ? `<p>${nc}/${qs.length} concluídos · ${sits.filter(s => s === 'andamento').length} em andamento · ${sits.filter(s => s === 'nao').length} não iniciados</p>`
      : '<p class="nota">Comece o dia na aba Hoje para acompanhar o ciclo.</p>'}
    <label class="ordem">Ordenar por <select id="ordem">${Object.entries(ORDENS).map(([k, t]) => `<option value="${k}" ${k === ordem ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <ul class="qs">${qs.map((q, i) => {
      if (editando === q.id) return `<li><form id="editq" class="card qedit"><h3>Editar quarteirão ${esc(q.num)}</h3>
        <label>Número <input name="num" value="${esc(q.num)}" required></label>
        <label>Quantidade de imóveis <input name="tot" type="number" min="0" inputmode="numeric" value="${esc(q.imoveisCroqui ?? '')}"></label>
        <label>Dificuldade <select name="dif"><option value="">—</option>${DIFICULDADES.map(d => `<option ${d === q.dificuldade ? 'selected' : ''}>${d}</option>`).join('')}</select></label>
        <div class="linha"><button class="prim">Salvar</button><button type="button" id="cancq">Cancelar</button></div></form></li>`;
      const sit = S.situacoes[`${ciclo}|${q.id}`];
      const txt = { concluido: `concluído em ${br(sit?.concluidoEm)}`, andamento: 'em andamento', nao: 'não iniciado' }[sits[i]];
      const removivel = q.origem === 'local' && !ix.imoveis(q.id).length;
      return `<li class="st-${sits[i]}"><b><a href="#q/${esc(q.id)}">${esc(q.num)}</a></b><span>${txt}${q.contorno ? '' : ' · sem contorno'}</span>
        <select data-dif="${esc(q.id)}" aria-label="dificuldade do quarteirão ${esc(q.num)}"><option value="">dificuldade</option>${DIFICULDADES.map(d =>
          `<option ${d === q.dificuldade ? 'selected' : ''}>${d}</option>`).join('')}</select>
        ${ciclo ? `<button data-conc="${esc(q.id)}">${sits[i] === 'concluido' ? 'Reabrir' : 'Concluir'}</button>` : ''}
        <button data-edq="${esc(q.id)}" aria-label="editar quarteirão ${esc(q.num)}">✎</button>
        ${removivel ? `<button class="perigo" data-rm="${esc(q.id)}" aria-label="remover quarteirão ${esc(q.num)}">×</button>` : ''}</li>`;
    }).join('') || '<li class="nota">Nenhum quarteirão. Carregue o bairro na aba Dados.</li>'}</ul>
    ${S.bairro ? `<form id="addq" class="card"><h3>+ Quarteirão sem contorno</h3>
      <label>Números (ex.: 80 81 90-92) <input name="nums" required></label><button class="prim">Adicionar</button></form>` : ''}`;
  const re = () => { const y = scrollY; telaQuarteiroes(ctx); scrollTo(0, y); };
  view.querySelector('#periodo').addEventListener('change', e => { periodo = e.target.value; re(); });
  view.querySelector('#de')?.addEventListener('change', e => { de = e.target.value; re(); });
  view.querySelector('#ate')?.addEventListener('change', e => { ate = e.target.value; re(); });
  view.querySelector('#ordem').addEventListener('change', e => { ordem = e.target.value; re(); });
  view.querySelectorAll('[data-edq]').forEach(b => b.addEventListener('click', () => { editando = b.dataset.edq; re(); }));
  view.querySelector('#cancq')?.addEventListener('click', () => { editando = null; re(); });
  view.querySelector('#editq')?.addEventListener('submit', async e => {
    e.preventDefault();
    const q = S.quarteiroes[editando], f = e.target, novo = f.num.value.trim();
    // o id não muda (imóveis e situações apontam para ele); só o número mostrado
    if (Object.values(S.quarteiroes).some(o => o.id !== q.id && normalizar(String(o.num)) === normalizar(novo)))
      return toast(`Já existe o quarteirão ${novo}`);
    await salvar('quarteiroes', { ...q, num: novo, imoveisCroqui: f.tot.value === '' ? null : Number(f.tot.value), dificuldade: f.dif.value || null });
    editando = null;
    toast('Quarteirão salvo');
    re();
  });
  view.querySelectorAll('[data-conc]').forEach(b => b.addEventListener('click', async () => {
    const qid = b.dataset.conc, key = `${ciclo}|${qid}`;
    await salvar('situacoes', { key, ciclo, quarteiraoId: qid, concluidoEm: S.situacoes[key]?.concluidoEm ? null : hojeISO() });
    telaQuarteiroes(ctx);
  }));
  view.querySelectorAll('select[data-dif]').forEach(s => s.addEventListener('change', () =>
    salvar('quarteiroes', { ...S.quarteiroes[s.dataset.dif], dificuldade: s.value || null })));
  view.querySelectorAll('[data-rm]').forEach(b => b.addEventListener('click', async () => {
    await del('quarteiroes', b.dataset.rm);
    delete S.quarteiroes[b.dataset.rm]; delete S.todos?.quarteiroes[b.dataset.rm];
    telaQuarteiroes(ctx);
  }));
  view.querySelector('#addq')?.addEventListener('submit', async e => {
    e.preventDefault();
    let n = 0;
    for (const num of parseQuarteiroes(e.target.nums.value)) {
      const id = quarteiraoId(S.bairro.id, num);
      if (S.quarteiroes[id] || Object.values(S.quarteiroes).some(o => String(o.num) === String(num))) continue;
      await salvar('quarteiroes', { id, bairroId: S.bairro.id, num, imoveisCroqui: null, contorno: null, ruas: [], dificuldade: null, origem: 'local' });
      n++;
    }
    toast(`${n} quarteirão(ões) adicionado(s)`);
    telaQuarteiroes(ctx);
  });
}
