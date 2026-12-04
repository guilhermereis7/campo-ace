// Registro do endereço ("Ver"): tipo, números das visitas, marcadores e a lista de visitas (data, situação, seq/compl, amostras).
import { TIPOS } from './logic.js';
import { resumoEndereco } from './registro.js';
import { endereco, linkGoogle } from './quarteirao.js';
import { FLAGS, NOTAS, SIT_NOME, TIPO_NOME } from './ficha.js';

const um = x => x.toFixed(1).replace('.', ',');

export function telaEndereco(ctx, id) {
  const { S, view, ir, esc, br, salvar, toast } = ctx;
  const im = S.imoveis[id];
  const q = im && S.quarteiroes[im.quarteiraoId];
  if (!im || !q) return ir('#mapa');
  const vs = Object.values(S.visitas).filter(v => v.imovelId === id)
    .sort((a, b) => b.data.localeCompare(a.data) || (b.criado || 0) - (a.criado || 0));
  const r = resumoEndereco(vs);
  const nota = c => r[c] == null ? '—' : `${um(r[c])} (${NOTAS[c][Math.round(r[c]) - 1]})`;
  const flags = (im.flags || []).map(f => f === 'outro' && im.flagOutro ? `Outro: ${im.flagOutro}` : FLAGS[f]).filter(Boolean);
  view.innerHTML = `<h2>${esc(endereco(im))}</h2>
    <p class="nota">Quarteirão ${esc(q.num)} · <a href="#rua/${esc(q.id)}/${encodeURIComponent(im.rua)}">voltar à rua</a> ·
      <a href="${esc(linkGoogle(im.rua, im.numero, S.bairros?.[im.bairroId] || S.bairro))}" target="_blank" rel="noopener">Ver no Google Maps</a></p>
    <label>Tipo do imóvel <select id="tipo">${TIPOS.map(t => `<option value="${t}" ${t === im.tipo ? 'selected' : ''}>${t} — ${TIPO_NOME[t]}</option>`).join('')}</select></label>
    <div class="card resumo">
      <p>Visitado <b>${r.visitas}</b> ${r.visitas === 1 ? 'vez' : 'vezes'} · <b>${r.coletas}</b> ${r.coletas === 1 ? 'coleta' : 'coletas'}${
        r.complementos ? ` · <b>${r.complementos}</b> complemento(s)` : ''}${r.casas ? ` · condomínio com <b>${r.casas}</b> casa(s)` : ''}</p>
      <p>Limpeza ${nota('limpeza')} · Segurança ${nota('seguranca')} · Moradores ${nota('moradores')}</p>
      <p>Marcadores: ${flags.length ? flags.map(esc).join(' · ') : 'nenhum'}</p>
    </div>
    <a class="btn prim grande" href="#visita/nova/${esc(id)}">+ Nova visita</a>
    <h3>Visitas</h3>
    <ul class="lista visitas">${vs.map(v => `<li><a href="#visita/${esc(v.id)}">${br(v.data)}
      <span class="pend ${esc(v.situacao)}">${esc(v.situacao)}</span> ${esc(SIT_NOME[v.situacao] || '')}${
      v.seq ? ` · Seq ${esc(v.seq)}` : ''}${v.compl ? ` · Compl ${esc(v.compl)}` : ''}${
      v.amostras?.length ? ` · <span class="amostra" title="amostras coletadas">🧪 ${v.amostras.length}</span>` : ''}${
      v.deOutro ? ' · <i>colega</i>' : ''}</a></li>`).join('') || '<li class="nota">Nenhuma visita ainda.</li>'}</ul>`;
  view.querySelector('#tipo').addEventListener('change', async e => {
    const t = e.target.value;
    if (!confirm(`Alterar o tipo deste endereço para ${t} — ${TIPO_NOME[t]}?`)) { e.target.value = im.tipo; return; }
    await salvar('imoveis', { ...im, tipo: t });
    toast('Tipo alterado');
    telaEndereco(ctx, id);
  });
}
