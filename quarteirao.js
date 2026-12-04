// Lista do quarteirão (imóveis), aba Quarteirões e cálculos usados também pelo mapa.
import { hojeISO, ordemQuart, parseQuarteiroes, cicloDaData } from './logic.js';
import { normalizar, quarteiraoId } from './modelo.js';
import { del } from './db.js';

export const DIFICULDADES = ['fácil', 'normal', 'difícil', 'muito difícil'];
export const COR_SIT = { nao: '#ffd400', andamento: '#ff8c00', concluido: '#19a34a' };
const SIT_TXT = { I: 'Inspecionado', F: 'Fechado', R: 'Recusado' };

// Ciclo do dia de hoje; sem dia aberto, o do último dia trabalhado.
export const cicloAtual = S => S.dias[hojeISO()]?.ciclo || cicloDaData(hojeISO());

export const endereco = im => `${im.rua}, ${im.numero}${im.seq ? ' seq ' + im.seq : ''}${im.compl ? ' compl ' + im.compl : ''}`;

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

const ordemImovel = (a, b) => a.rua.localeCompare(b.rua, 'pt-BR') || ordemQuart(String(a.numero), String(b.numero))
  || ordemQuart(String(a.seq), String(b.seq)) || ordemQuart(String(a.compl), String(b.compl));

// Rua em que o agente está trabalhando neste quarteirão (o Novo imóvel já vem com ela).
export const ruaAtual = qid => localStorage.getItem('rua:' + qid) || '';
export const marcarRua = (qid, rua) => localStorage.setItem('rua:' + qid, rua);

// Rua fora da lista do quarteirão: confirma e, se o agente quiser, inclui na lista.
export async function confirmarRua({ S, salvar }, qid, rua) {
  const q = S.quarteiroes[qid];
  if (!rua || q.ruas.some(r => normalizar(r) === normalizar(rua))) return true;
  if (!confirm(`A rua "${rua}" não está listada no quarteirão ${q.num}. Deseja continuar?`)) return false;
  if (confirm(`Incluir "${rua}" na lista de ruas do quarteirão ${q.num}?`)) await salvar('quarteiroes', { ...q, ruas: [...q.ruas, rua] });
  return true;
}

export function telaQuarteirao(ctx, id) {
  const { S, view, ir, esc, br, salvar } = ctx;
  const q = S.quarteiroes[id];
  if (!q) return ir('#mapa');
  const ix = indice(S);
  const ims = ix.imoveis(id).sort(ordemImovel);
  const hoje = hojeISO();
  const rua = ruaAtual(id);
  view.innerHTML = `<h2>Quarteirão ${esc(q.num)}</h2>
    <p class="nota">Croqui: ${q.imoveisCroqui ?? '?'} imóveis · Cadastrados: ${ims.length}${q.ruas.length ? ' · ' + q.ruas.map(esc).join(', ') : ''}</p>
    <div id="topo">${q.dificuldade ? `<p class="nota">Dificuldade: <b>${esc(q.dificuldade)}</b></p>` : `<div class="card aviso"><b>Qual a dificuldade deste quarteirão?</b>
      <div class="g2">${DIFICULDADES.map(d => `<button type="button" data-dif="${esc(d)}">${esc(d)}</button>`).join('')}</div></div>`}
    <p class="rot">Rua</p>
    <div class="ruas">${q.ruas.map(r => `<button type="button" data-rsel="${esc(r)}" class="${normalizar(r) === normalizar(rua) ? 'on' : ''}">${esc(r)}</button>`).join('')}
      <button type="button" id="outra">Outra rua…</button></div></div>
    <a class="btn prim grande" href="#imovel/novo/${esc(id)}">+ Novo imóvel${rua ? ` · ${esc(rua)}` : ''}</a>
    <input type="search" id="busca" placeholder="Buscar rua ou nº" aria-label="Buscar imóvel">
    <ul class="lista imoveis" id="ims"></ul>`;
  const lista = (filtro = '') => {
    const f = normalizar(filtro);
    const vis = ims.filter(im => !f || normalizar(endereco(im)).includes(f));
    view.querySelector('#ims').innerHTML = vis.map(im => {
      const v = ix.ultima(im.id);
      const sit = v ? ` · ${SIT_TXT[v.situacao] || ''} ${br(v.data).slice(0, 5)}${v.data === hoje ? ' ✓' : ''}` : '';
      return `<li><a href="#visita/nova/${esc(im.id)}">${esc(endereco(im))} · ${esc(im.tipo)}${sit}</a></li>`;
    }).join('') || `<li class="nota">${ims.length ? 'Nada encontrado.' : 'Nenhum imóvel cadastrado ainda.'}</li>`;
  };
  lista();
  view.querySelector('#busca').addEventListener('input', e => lista(e.target.value));
  view.querySelector('#topo').addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.dif) await salvar('quarteiroes', { ...q, dificuldade: b.dataset.dif });
    else if (b.dataset.rsel) marcarRua(id, b.dataset.rsel);
    else if (b.id === 'outra') {
      const nova = (prompt('Nome da rua') || '').trim();
      if (!nova || !(await confirmarRua(ctx, id, nova))) return;
      marcarRua(id, nova);
    } else return;
    telaQuarteirao(ctx, id);
  });
}

export function telaQuarteiroes(ctx) {
  const { S, view, esc, br, salvar, toast } = ctx;
  const ciclo = cicloAtual(S);
  const ix = indice(S);
  const qs = Object.values(S.quarteiroes).sort((a, b) => ordemQuart(a.num, b.num));
  const sits = qs.map(q => ix.situacao(q.id, ciclo));
  const nc = sits.filter(s => s === 'concluido').length;
  view.innerHTML = `<h2>Quarteirões${ciclo ? ` · ciclo ${esc(ciclo)}` : ''}</h2>
    ${ciclo ? `<p>${nc}/${qs.length} concluídos</p>` : '<p class="nota">Comece o dia na aba Hoje para acompanhar o ciclo.</p>'}
    <ul class="qs">${qs.map((q, i) => {
      const sit = S.situacoes[`${ciclo}|${q.id}`];
      const txt = { concluido: `concluído em ${br(sit?.concluidoEm)}`, andamento: 'em andamento', nao: 'não iniciado' }[sits[i]];
      const removivel = q.origem === 'local' && !ix.imoveis(q.id).length;
      return `<li class="st-${sits[i]}"><b><a href="#q/${esc(q.id)}">${esc(q.num)}</a></b><span>${txt}${q.contorno ? '' : ' · sem contorno'}</span>
        <select data-dif="${esc(q.id)}" aria-label="dificuldade do quarteirão ${esc(q.num)}"><option value="">dificuldade</option>${DIFICULDADES.map(d =>
          `<option ${d === q.dificuldade ? 'selected' : ''}>${d}</option>`).join('')}</select>
        ${ciclo ? `<button data-conc="${esc(q.id)}">${sits[i] === 'concluido' ? 'Reabrir' : 'Concluir'}</button>` : ''}
        ${removivel ? `<button class="perigo" data-rm="${esc(q.id)}" aria-label="remover quarteirão ${esc(q.num)}">×</button>` : ''}</li>`;
    }).join('') || '<li class="nota">Nenhum quarteirão. Carregue o bairro na aba Dados.</li>'}</ul>
    ${S.bairro ? `<form id="addq" class="card"><h3>+ Quarteirão sem contorno</h3>
      <label>Números (ex.: 80 81 90-92) <input name="nums" required></label><button class="prim">Adicionar</button></form>` : ''}`;
  view.querySelectorAll('[data-conc]').forEach(b => b.addEventListener('click', async () => {
    const qid = b.dataset.conc, key = `${ciclo}|${qid}`;
    await salvar('situacoes', { key, ciclo, quarteiraoId: qid, concluidoEm: S.situacoes[key]?.concluidoEm ? null : hojeISO() });
    telaQuarteiroes(ctx);
  }));
  view.querySelectorAll('select[data-dif]').forEach(s => s.addEventListener('change', () =>
    salvar('quarteiroes', { ...S.quarteiroes[s.dataset.dif], dificuldade: s.value || null })));
  view.querySelectorAll('[data-rm]').forEach(b => b.addEventListener('click', async () => {
    await del('quarteiroes', b.dataset.rm);
    delete S.quarteiroes[b.dataset.rm];
    telaQuarteiroes(ctx);
  }));
  view.querySelector('#addq')?.addEventListener('submit', async e => {
    e.preventDefault();
    let n = 0;
    for (const num of parseQuarteiroes(e.target.nums.value)) {
      const id = quarteiraoId(S.bairro.id, num);
      if (S.quarteiroes[id]) continue;
      await salvar('quarteiroes', { id, bairroId: S.bairro.id, num, imoveisCroqui: null, contorno: null, ruas: [], dificuldade: null, origem: 'local' });
      n++;
    }
    toast(`${n} quarteirão(ões) adicionado(s)`);
    telaQuarteiroes(ctx);
  });
}
