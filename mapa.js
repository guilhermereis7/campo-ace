// Mapa do bairro: satélite (só com sinal) ou ruas (com cache offline), contornos dos quarteirões e imóveis.
import { ordemQuart } from './logic.js';
import { COR_SIT, cicloAtual, corImovel, endereco, indice, linkGoogle } from './quarteirao.js';
import { ruasDoContorno, estimarPosicao, naBorda, posicoesNoTrecho, resumoEndereco, resumoQuarteirao } from './registro.js';
import { TIPO_NOME, iconesFlags, notaTxt } from './ficha.js';
import { normalizar, unirRuas } from './modelo.js';

const SAT = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const RUAS = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const LIMITE_TILES = 500; // shortcut: limite fixo de download; política do OSM proíbe baixar áreas grandes em zoom alto

let mapa, sat, ruas, contornos, pontos, reposicionar = null, ctxAtual;
let edicao = null; // { qid, pts, camada }: contorno sendo ajustado

function criar() {
  mapa = L.map('map', { maxZoom: 20 }).setView([-29.706, -51.12], 15);
  // satélite da Esri só online: os termos não permitem guardar as imagens (o service worker não intercepta esse endereço)
  sat = L.tileLayer(SAT, { maxZoom: 20, maxNativeZoom: 19, attribution: 'Imagens © Esri, Maxar, Earthstar Geographics' });
  ruas = L.tileLayer(RUAS, { maxZoom: 20, maxNativeZoom: 19, crossOrigin: true, attribution: '© OpenStreetMap' });
  (navigator.onLine ? sat : ruas).addTo(mapa);
  L.control.layers({ 'Satélite': sat, 'Ruas': ruas }).addTo(mapa);
  addEventListener('offline', () => { if (mapa.hasLayer(sat)) { mapa.removeLayer(sat); ruas.addTo(mapa); } });
  contornos = L.featureGroup().addTo(mapa);
  pontos = L.layerGroup().addTo(mapa);
  mapa.on('click', async e => {
    const im = ctxAtual.S.imoveis[reposicionar];
    if (!im) return;
    reposicionar = null;
    mapa.getContainer().classList.remove('reposicionando');
    await ctxAtual.salvar('imoveis', { ...im, lat: e.latlng.lat, lng: e.latlng.lng, acc: null, posEst: false });
    ctxAtual.toast('Posição salva');
    desenhar(false);
  });
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-pos]');
    if (!b) return;
    reposicionar = b.dataset.pos;
    mapa.getContainer().classList.add('reposicionando'); // contornos e pontos deixam o toque passar para o mapa
    mapa.closePopup();
    ctxAtual.toast('Agora toque no mapa onde fica o imóvel');
  });
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-edit]');
    if (b) editar(b.dataset.edit);
  });
}

// ---------- ajuste do contorno: arrastar pontos, criar no meio de um lado, apagar ----------
function editar(qid) {
  const q = ctxAtual.S.quarteiroes[qid];
  if (!q) return;
  mapa.closePopup();
  if (edicao) edicao.camada.remove();
  const c = mapa.getCenter(), d = 0.00015; // sem contorno: começa com um quadrado no centro da tela
  const pts = q.contorno?.length > 2 ? q.contorno.map(p => [...p])
    : [[c.lat - d, c.lng - d], [c.lat - d, c.lng + d], [c.lat + d, c.lng + d], [c.lat + d, c.lng - d]];
  edicao = { qid, pts, camada: L.layerGroup().addTo(mapa) };
  if (location.hash !== '#mapa') location.hash = '#mapa'; else { barra(); desenhar(false); }
  desenharEdicao();
  mapa.fitBounds(L.latLngBounds(pts), { padding: [40, 40], maxZoom: 19 });
}

// Ímã: ponto solto a menos de 14 px de um canto de outro quarteirão gruda nele (divisas iguais).
function ima(ll) {
  const p = mapa.latLngToContainerPoint(ll);
  let melhor = null, dist = 14;
  for (const q of Object.values(ctxAtual.S.quarteiroes)) {
    if (q.id === edicao.qid || !q.contorno) continue;
    for (const v of q.contorno) {
      const dd = p.distanceTo(mapa.latLngToContainerPoint(v));
      if (dd < dist) { dist = dd; melhor = v; }
    }
  }
  return melhor ? [...melhor] : [ll.lat, ll.lng];
}

function desenharEdicao() {
  const { pts, camada } = edicao;
  camada.clearLayers();
  const poli = L.polygon(pts, { color: '#1a56db', weight: 3, fillOpacity: 0.15, interactive: false }).addTo(camada);
  pts.forEach((p, i) => {
    const prox = pts[(i + 1) % pts.length], meio = [(p[0] + prox[0]) / 2, (p[1] + prox[1]) / 2];
    L.marker(meio, { icon: L.divIcon({ className: 'meio', iconSize: [18, 18] }), title: 'criar ponto' })
      .on('click', () => { pts.splice(i + 1, 0, meio); desenharEdicao(); }).addTo(camada);
  });
  pts.forEach((p, i) => {
    L.marker(p, { draggable: true, icon: L.divIcon({ className: 'vert', iconSize: [26, 26] }), title: 'arraste; toque para apagar' })
      .on('drag', e => { pts[i] = [e.latlng.lat, e.latlng.lng]; poli.setLatLngs(pts); })
      .on('dragend', e => { pts[i] = ima(e.target.getLatLng()); desenharEdicao(); })
      .on('click', () => {
        if (pts.length <= 3) return ctxAtual.toast('O contorno precisa de pelo menos 3 pontos');
        if (confirm('Apagar este ponto?')) { pts.splice(i, 1); desenharEdicao(); }
      }).addTo(camada);
  });
}

function fecharEdicao() {
  edicao?.camada.remove();
  edicao = null;
  barra();
  desenhar(false);
}

// Salvar: ruas recalculadas pelo contorno (≥ 25 m junto à borda) + incluídas à mão + as que já têm imóveis.
async function salvarEdicao() {
  const { S, salvar, toast } = ctxAtual;
  const q = S.quarteiroes[edicao.qid];
  const geo = S.bairros?.[q.bairroId]?.ruasGeo || S.bairro?.ruasGeo;
  const ruas = unirRuas(geo ? ruasDoContorno(edicao.pts, geo) : q.ruas, q.ruasManuais || [],
    Object.values(S.imoveis).filter(i => i.quarteiraoId === q.id).map(i => i.rua));
  await salvar('quarteiroes', { ...q, contorno: edicao.pts, contornoEditado: true, ruas });
  fecharEdicao();
  toast(`Contorno do Q${q.num} salvo · ruas: ${ruas.join(', ') || 'nenhuma'}`);
}

function barra() {
  const { view, esc, S } = ctxAtual;
  if (!edicao) {
    view.innerHTML = `<div class="barra"><button id="baixar">Baixar mapa (ruas) desta área</button></div>`;
    view.querySelector('#baixar').addEventListener('click', e => baixarArea(e.target));
    return;
  }
  view.innerHTML = `<div class="barra edicao"><p><b>Ajustando o contorno do Q${esc(S.quarteiroes[edicao.qid].num)}.</b>
    Arraste os pontos grandes até as esquinas. Toque num ponto pequeno para criar um ponto. Toque num ponto grande para apagá-lo.</p>
    <div class="g2"><button class="prim" id="salvarc">Salvar contorno</button><button id="cancelc">Cancelar</button></div></div>`;
  view.querySelector('#salvarc').addEventListener('click', salvarEdicao);
  view.querySelector('#cancelc').addEventListener('click', fecharEdicao);
}

// Imóveis sem posição salva: interpola pelo nº entre casas marcadas da rua; sem referência, espalha pelo trecho
// da rua junto ao quarteirão. Só para mostrar (não grava): melhora sozinha quando outras casas ganham posição.
function estimativas(S) {
  const todos = Object.values(S.imoveis), saida = {}, semRef = {};
  for (const im of todos) {
    if (im.lat != null) continue;
    const q = S.quarteiroes[im.quarteiraoId];
    if (!(q?.contorno?.length > 2)) continue;
    const e = estimarPosicao(todos.filter(i => i.bairroId === im.bairroId), im.rua, im.numero);
    if (e) saida[im.id] = naBorda(q.contorno, e.lat, e.lng);
    else (semRef[q.id + '|' + normalizar(im.rua)] ??= []).push(im);
  }
  for (const ims of Object.values(semRef)) {
    const q = S.quarteiroes[ims[0].quarteiraoId];
    const geo = S.bairros?.[q.bairroId]?.ruasGeo || S.bairro?.ruasGeo || [];
    Object.assign(saida, posicoesNoTrecho(q.contorno, geo, ims[0].rua, ims));
  }
  return saida;
}

const notasTxt = r => ['limpeza', 'seguranca', 'moradores'].map(c =>
  `<li>${{ limpeza: 'Limpeza', seguranca: 'Segurança', moradores: 'Moradores' }[c]}: ${notaTxt(c, r[c])}</li>`).join('');

// Endereço: Q + rua e nº; tipo, médias das notas, marcadores e coletas de todas as visitas.
function popupEndereco(im, q) {
  const { S, esc } = ctxAtual;
  const r = resumoEndereco(Object.values(S.visitas).filter(v => v.imovelId === im.id));
  return `<div class="pop"><b class="popt">Q${esc(q?.num ?? '?')} · ${esc(endereco(im))}</b>
    <p>${esc(im.tipo)} — ${esc(TIPO_NOME[im.tipo] || '')}</p><ul>${notasTxt(r)}</ul>
    <p>${iconesFlags(im, esc)} <span title="amostras coletadas">🧪 ${r.coletas} ${r.coletas === 1 ? 'coleta' : 'coletas'}</span></p></div>`;
}

// Quarteirão: número grande, imóveis por tipo, tempo estimado (depois da 1ª conclusão), médias e dificuldade.
function popupQuarteirao(q, ims) {
  const { S, esc } = ctxAtual;
  const concluidos = Object.values(S.situacoes).filter(s => s.quarteiraoId === q.id && s.concluidoEm).map(s => s.ciclo);
  const r = resumoQuarteirao(ims, Object.values(S.visitas), d => S.dias[d]?.ciclo, concluidos);
  const tempo = r.minutos == null ? '<i>disponível depois da primeira conclusão</i>'
    : r.minutos >= 60 ? `${Math.floor(r.minutos / 60)} h ${r.minutos % 60} min` : `${r.minutos} min`;
  return `<div class="pop"><div class="qgrande">Q${esc(q.num)}</div>
    <p><b>${r.total} ${r.total === 1 ? 'imóvel' : 'imóveis'}</b>${q.imoveisCroqui ? ` · croqui: ${esc(q.imoveisCroqui)}` : ''}</p>
    <ul>${Object.entries(r.porTipo).sort((a, b) => b[1] - a[1]).map(([t, k]) => `<li>${esc(TIPO_NOME[t] || t)}: ${k}</li>`).join('')}</ul>
    <p>Tempo estimado: ${tempo}</p><ul>${notasTxt(r)}</ul>
    <p>Dificuldade: ${esc(q.dificuldade || 'não informada')}</p></div>`;
}

function desenhar(enquadrar) {
  const { S, esc } = ctxAtual;
  const ciclo = cicloAtual(S);
  const ix = indice(S);
  contornos.clearLayers();
  pontos.clearLayers();
  for (const q of Object.values(S.quarteiroes)) {
    if (!q.contorno || q.id === edicao?.qid) continue;
    L.polygon(q.contorno, { color: COR_SIT[ix.situacao(q.id, ciclo)], weight: 3, fillOpacity: 0.1 })
      .bindTooltip(esc(q.num), { permanent: true, direction: 'center', className: 'qnum' })
      .bindPopup(() => popupQuarteirao(q, ix.imoveis(q.id)) + `
        <a class="btn prim" href="#q/${esc(q.id)}">Trabalhar neste quarteirão</a>
        <button class="link" data-edit="${esc(q.id)}">Ajustar contorno</button>`)
      .addTo(contornos);
  }
  const est = estimativas(S);
  for (const im of Object.values(S.imoveis)) {
    const [lat, lng] = im.lat != null ? [im.lat, im.lng] : est[im.id] || [];
    if (lat == null) continue;
    const estimado = im.posEst || im.lat == null;
    const v = ix.ultima(im.id);
    const q = S.quarteiroes[im.quarteiraoId];
    L.circleMarker([lat, lng], { radius: 8, color: '#000', weight: 2, dashArray: estimado ? '3 3' : null, fillColor: corImovel(im, v), fillOpacity: 0.95 })
      .bindPopup(() => popupEndereco(im, q) + `${estimado ? '<p><i>Posição estimada pelo nº — toque em Reposicionar para acertar</i></p>' : ''}
        <a href="#end/${esc(im.id)}">Ver</a> · <button class="link" data-pos="${esc(im.id)}">Reposicionar</button> ·
        <a href="${esc(linkGoogle(im.rua, im.numero, S.bairros?.[im.bairroId] || S.bairro))}" target="_blank" rel="noopener">Ver no Google Maps</a>`)
      .addTo(pontos);
  }
  if (enquadrar && contornos.getLayers().length) mapa.fitBounds(contornos.getBounds(), { padding: [10, 10] });
  const sem = Object.values(S.quarteiroes).filter(q => !q.contorno).sort((a, b) => ordemQuart(a.num, b.num));
  document.querySelector('#semcont').innerHTML = sem.length
    ? 'Sem contorno: ' + sem.map(q => `<a href="#q/${esc(q.id)}">Q${esc(q.num)}</a> <button class="link" data-edit="${esc(q.id)}">desenhar</button>`).join(' · ')
    : (Object.keys(S.quarteiroes).length ? 'Amarelo: não iniciado · laranja: em andamento · verde: concluído.' : 'Carregue o bairro na aba Dados.');
}

async function baixarArea(btn) {
  if (mapa.getZoom() < 13) return alert('Aproxime mais o mapa (um bairro na tela) antes de baixar.');
  const b = mapa.getBounds();
  const urls = [];
  for (let zz = Math.max(13, mapa.getZoom()); zz <= 19; zz++) {
    const p1 = mapa.project(b.getNorthWest(), zz).divideBy(256).floor();
    const p2 = mapa.project(b.getSouthEast(), zz).divideBy(256).floor();
    for (let x = p1.x; x <= p2.x; x++) for (let y = p1.y; y <= p2.y; y++) urls.push(RUAS.replace('{z}', zz).replace('{x}', x).replace('{y}', y));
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
  btn.textContent = 'Baixar mapa (ruas) desta área';
  ctxAtual.toast(falha ? `Baixado ${ok}, falharam ${falha} (sem internet?)` : `Mapa de ruas salvo para usar offline (${ok} partes)`);
}

export function telaMapa(ctx) {
  ctxAtual = ctx;
  const primeira = !mapa;
  if (primeira) criar();
  barra();
  requestAnimationFrame(() => { mapa.invalidateSize(); desenhar(primeira); });
}
