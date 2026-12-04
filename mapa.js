// Mapa do bairro: satélite (só com sinal) ou ruas (com cache offline), contornos dos quarteirões e imóveis.
import { ordemQuart } from './logic.js';
import { COR_SIT, cicloAtual, corImovel, endereco, indice } from './quarteirao.js';

const SAT = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const RUAS = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const LIMITE_TILES = 500; // shortcut: limite fixo de download; política do OSM proíbe baixar áreas grandes em zoom alto

let mapa, sat, ruas, contornos, pontos, reposicionar = null, ctxAtual;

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
    await ctxAtual.salvar('imoveis', { ...im, lat: e.latlng.lat, lng: e.latlng.lng, acc: null, posEst: false });
    ctxAtual.toast('Posição salva');
    desenhar(false);
  });
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-pos]');
    if (!b) return;
    reposicionar = b.dataset.pos;
    mapa.closePopup();
    ctxAtual.toast('Agora toque no mapa onde fica o imóvel');
  });
}

function desenhar(enquadrar) {
  const { S, esc, br } = ctxAtual;
  const ciclo = cicloAtual(S);
  const ix = indice(S);
  contornos.clearLayers();
  pontos.clearLayers();
  for (const q of Object.values(S.quarteiroes)) {
    if (!q.contorno) continue;
    const n = ix.imoveis(q.id).length;
    L.polygon(q.contorno, { color: COR_SIT[ix.situacao(q.id, ciclo)], weight: 3, fillOpacity: 0.1 })
      .bindTooltip(esc(q.num), { permanent: true, direction: 'center', className: 'qnum' })
      .bindPopup(`<b>Q${esc(q.num)}</b> · Croqui: ${q.imoveisCroqui ?? '?'} imóveis · Cadastrados: ${n}<br>
        <a class="btn prim" href="#q/${esc(q.id)}">Trabalhar neste quarteirão</a>`)
      .addTo(contornos);
  }
  for (const im of Object.values(S.imoveis)) {
    if (im.lat == null) continue;
    const v = ix.ultima(im.id);
    const q = S.quarteiroes[im.quarteiraoId];
    L.circleMarker([im.lat, im.lng], { radius: 8, color: '#000', weight: 2, dashArray: im.posEst ? '3 3' : null, fillColor: corImovel(im, v), fillOpacity: 0.95 })
      .bindPopup(() => `<b>${esc(endereco(im))}</b><br>Q${esc(q?.num ?? '?')} · ${esc(im.tipo)}${v ? ` · última visita ${br(v.data)}` : ''}${im.posEst ? '<br><i>Posição estimada pelo nº</i>' : ''}<br>
        <a href="#visita/nova/${esc(im.id)}">Visitar</a> · <button class="link" data-pos="${esc(im.id)}">Reposicionar</button> ·
        <a href="https://www.google.com/maps?q=${im.lat},${im.lng}" target="_blank" rel="noopener">Abrir no Google Maps</a>`)
      .addTo(pontos);
  }
  if (enquadrar && contornos.getLayers().length) mapa.fitBounds(contornos.getBounds(), { padding: [10, 10] });
  const sem = Object.values(S.quarteiroes).filter(q => !q.contorno).sort((a, b) => ordemQuart(a.num, b.num));
  document.querySelector('#semcont').innerHTML = sem.length
    ? 'Sem contorno: ' + sem.map(q => `<a href="#q/${esc(q.id)}">Q${esc(q.num)}</a>`).join(' · ')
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
  ctx.view.innerHTML = `<div class="barra"><button id="baixar">Baixar mapa (ruas) desta área</button></div>`;
  const primeira = !mapa;
  if (primeira) criar();
  ctx.view.querySelector('#baixar').addEventListener('click', e => baixarArea(e.target));
  requestAnimationFrame(() => { mapa.invalidateSize(); desenhar(primeira); });
}
