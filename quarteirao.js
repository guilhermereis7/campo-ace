// Lista do quarteirão (imóveis), aba Quarteirões e cálculos usados também pelo mapa.
import { hojeISO, ordemQuart, parseQuarteiroes, cicloDaData } from './logic.js';
import { normalizar, quarteiraoId } from './modelo.js';
import { del } from './db.js';

export const DIFICULDADES = ['fácil', 'normal', 'difícil', 'muito difícil'];
export const COR_SIT = { nao: '#ffd400', andamento: '#ff8c00', concluido: '#19a34a' };

// Ciclo do dia de hoje; sem dia aberto, o do último dia trabalhado.
export const cicloAtual = S => S.dias[hojeISO()]?.ciclo || cicloDaData(hojeISO());

// Busca do endereço no Google Maps (abre o site/app do Google; nada do Google é guardado no app).
export const linkGoogle = (rua, numero, b) => 'https://www.google.com/maps/search/?api=1&query=' +
  encodeURIComponent([`${rua}, ${numero}`, b?.nome, b?.municipio].filter(Boolean).join(', '));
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
// Linha de imóvel: endereço, tipo e sigla da última visita (✓ = hoje).
const linhaImovel = ({ esc, br }, ix, hoje, im, txt = endereco(im)) => {
  const v = ix.ultima(im.id);
  return `<li><a href="#visita/nova/${esc(im.id)}">${esc(txt)} · ${esc(im.tipo)}${v
    ? ` <span class="pend ${esc(v.situacao)}">${esc(v.situacao)}</span> ${br(v.data).slice(0, 5)}${v.data === hoje ? ' ✓' : ''}` : ''}</a></li>`;
};
const numeroTxt = im => `nº ${im.numero}${im.seq ? ' seq ' + im.seq : ''}${im.compl ? ' compl ' + im.compl : ''}`;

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
  view.innerHTML = `<h2>${esc(rua)}</h2>
    <p class="nota">Quarteirão ${esc(q.num)} · ${ims.length} imóvel(is) nesta rua</p>
    <a class="btn prim grande" href="#imovel/novo/${esc(id)}">+ Novo imóvel</a>
    <ul class="lista imoveis">${ims.map(im => linhaImovel(ctx, ix, hoje, im, numeroTxt(im))).join('')
      || '<li class="nota">Nenhum imóvel nesta rua ainda.</li>'}</ul>
    <a class="btn grande" href="#q/${esc(id)}">Nova rua</a>`;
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
