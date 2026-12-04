// Regras do registro de imóvel e visita (puro). Testes em test/registro.test.mjs
import { normalizar } from './modelo.js';

const n = x => Number(x) || 0;

// Mesmo endereço já visitado hoje: próxima sequência e complemento entre as visitas do dia (vazio conta 0).
export function proximoDoDia(visitasHoje) {
  if (!visitasHoje.length) return { existe: false, seq: 1, compl: 1 };
  return { existe: true, seq: Math.max(...visitasHoje.map(v => n(v.seq))) + 1, compl: Math.max(...visitasHoje.map(v => n(v.compl))) + 1 };
}

// Números do registro do endereço: visitas contadas por dia, coletas (visitas com amostra), amostras, médias e unidades.
export function resumoEndereco(visitas) {
  const media = c => { const xs = visitas.map(v => v[c]).filter(x => x != null); return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null; };
  return { visitas: new Set(visitas.map(v => v.data)).size, coletas: visitas.filter(v => v.amostras?.length).length,
    amostras: visitas.reduce((s, v) => s + (v.amostras?.length || 0), 0),
    limpeza: media('limpeza'), seguranca: media('seguranca'), moradores: media('moradores'),
    complementos: Math.max(0, ...visitas.map(v => n(v.compl))), casas: Math.max(0, ...visitas.map(v => n(v.seq))) };
}

export const proximaAmostra = (cfgProx, visitas) =>
  visitas.reduce((m, v) => Math.max(m, ...(v.amostras || []).map(x => n(x) + 1)), n(cfgProx));

export const faixaAmostras = a => a.length
  ? { ini: Math.min(...a), fim: Math.max(...a), tubitos: a.length }
  : { ini: '', fim: '', tubitos: 0 };

export const passoGramas = (g, dir) => Math.max(0, Math.round((n(g) + 0.5 * dir) * 2) / 2);

// Linha no formato da v1, usada por totais() e pela folha.
export function linhaDaVisita(v, im, q) {
  const base = { quarteirao: q?.num ?? '', logradouro: im.rua, numero: im.numero, seq: v.seq ?? im.seq ?? '', compl: v.compl ?? im.compl ?? '',
    tipo: im.tipo, hora: v.hora };
  if (v.situacao !== 'I') return { ...base, pend: v.situacao, insp: false, dep: {}, amIni: '', amFim: '', tubitos: 0,
    elim: 0, mecQtde: 0, larvQtde: 0, larvGramas: 0 };
  const f = faixaAmostras(v.amostras || []);
  return { ...base, pend: '', insp: v.insp !== false, dep: v.dep || {}, amIni: f.ini, amFim: f.fim, tubitos: f.tubitos, elim: n(v.elim),
    mecQtde: v.mec ? n(v.mecQtde) : 0, larvQtde: v.larv ? n(v.larvQtde) : 0, larvGramas: v.larv ? n(v.larvGramas) : 0 };
}

export function validarImovel(im) {
  if (!String(im.rua ?? '').trim()) return 'Escolha a rua';
  if (!String(im.numero ?? '').trim()) return 'Informe o nº (ou S/N)';
  if (!im.tipo) return 'Escolha o tipo do imóvel';
  return null;
}

// Posição estimada pelo nº: interpola entre as casas marcadas (GPS ou à mão) mais próximas da mesma rua,
// de preferência do mesmo lado (par/ímpar). Fora do intervalo conhecido ou sem nº: null.
export function estimarPosicao(imoveis, rua, numero) {
  const num = x => parseInt(String(x), 10);
  const alvo = num(numero), r = normalizar(rua);
  if (Number.isNaN(alvo)) return null;
  const base = imoveis.filter(i => i.lat != null && !i.posEst && normalizar(i.rua) === r && !Number.isNaN(num(i.numero)));
  for (const lista of [base.filter(i => num(i.numero) % 2 === alvo % 2), base]) {
    const abaixo = lista.filter(i => num(i.numero) <= alvo).sort((a, b) => num(b.numero) - num(a.numero))[0];
    const acima = lista.filter(i => num(i.numero) >= alvo).sort((a, b) => num(a.numero) - num(b.numero))[0];
    if (!abaixo || !acima) continue;
    const t = num(acima.numero) === num(abaixo.numero) ? 0 : (alvo - num(abaixo.numero)) / (num(acima.numero) - num(abaixo.numero));
    return { lat: abaixo.lat + (acima.lat - abaixo.lat) * t, lng: abaixo.lng + (acima.lng - abaixo.lng) * t };
  }
  return null;
}

// ---------- contorno do quarteirão (plano local em metros, suficiente para um bairro) ----------
const plano = ([la0, lo0]) => {
  const kx = 111320 * Math.cos(la0 * Math.PI / 180), ky = 110540;
  return { m: ([la, lo]) => [(lo - lo0) * kx, (la - la0) * ky], ll: ([x, y]) => [la0 + y / ky, lo0 + x / kx] };
};
const pertoNoSegmento = (p, a, b) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return [a[0] + t * dx, a[1] + t * dy];
};
const lados = c => c.map((p, i) => [p, c[(i + 1) % c.length]]);
const pertoNaBorda = (ls, p) => ls.map(([a, b]) => pertoNoSegmento(p, a, b))
  .reduce((m, q) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); return d < m.d ? { q, d } : m; }, { d: Infinity });

// Ponto do imóvel na beira da rua (borda do quarteirão mais próxima), onde fica o portão.
export function naBorda(contorno, lat, lng) {
  const P = plano(contorno[0]);
  return P.ll(pertoNaBorda(lados(contorno.map(P.m)), P.m([lat, lng])).q);
}

// Sem casa de referência na rua: espalha os imóveis dela, em ordem de nº, pelo trecho da rua junto ao quarteirão.
// shortcut: não se sabe de que ponta a numeração começa; a interpolação (estimarPosicao) substitui quando houver 2 casas marcadas.
export function posicoesNoTrecho(contorno, ruasGeo, rua, imoveis, tol = 15) {
  const P = plano(contorno[0]), ls = lados(contorno.map(P.m)), r = normalizar(rua), trecho = [];
  for (const { nome, linha } of ruasGeo) {
    if (normalizar(nome) !== r) continue;
    const pts = linha.map(P.m);
    for (let i = 0; i + 1 < pts.length; i++) {
      const [a, b] = [pts[i], pts[i + 1]], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])));
      for (let k = 0; k <= n; k++) {
        const t = k / n, perto = pertoNaBorda(ls, [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
        if (perto.d <= tol) trecho.push(perto.q);
      }
    }
  }
  if (!trecho.length) return {};
  const acum = [0];
  for (let i = 1; i < trecho.length; i++) acum.push(acum[i - 1] + Math.hypot(trecho[i][0] - trecho[i - 1][0], trecho[i][1] - trecho[i - 1][1]));
  const num = x => { const n = parseInt(String(x), 10); return Number.isNaN(n) ? Infinity : n; };
  const da = imoveis.filter(i => normalizar(i.rua) === r).sort((a, b) => num(a.numero) - num(b.numero));
  const saida = {};
  da.forEach((im, k) => {
    const alvo = acum.at(-1) * (k + 1) / (da.length + 1), i = Math.max(1, acum.findIndex(d => d >= alvo));
    const t = acum[i] === acum[i - 1] ? 0 : (alvo - acum[i - 1]) / (acum[i] - acum[i - 1]), [p, q] = [trecho[i - 1], trecho[i] || trecho[0]];
    saida[im.id] = P.ll([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
  });
  return saida;
}

// Ruas do quarteirão: as que acompanham a borda por min metros ou mais (esquina só encosta na ponta).
// Mesma regra de ruas_do_quarteirao() em tools/croqui/croqui.py.
export function ruasDoContorno(contorno, ruasGeo, tol = 15, min = 25) {
  const P = plano(contorno[0]), ls = lados(contorno.map(P.m)), comp = {};
  for (const { nome, linha } of ruasGeo) {
    const pts = linha.map(P.m);
    for (let i = 0; i + 1 < pts.length; i++) {
      const [a, b] = [pts[i], pts[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(l / 2));
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n;
        if (pertoNaBorda(ls, [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]).d <= tol) comp[nome] = (comp[nome] || 0) + l / n;
      }
    }
  }
  return Object.keys(comp).filter(n => comp[n] >= min).sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

// Resumo do quarteirão: imóveis por tipo, média das notas dos endereços e tempo para concluir. O tempo só existe
// depois de um ciclo concluído: em cada dia de trabalho, do primeiro ao último registro + um intervalo médio
// (o tempo da primeira casa); média dos ciclos concluídos. Visitas de colegas (deOutro) não entram no tempo.
export function resumoQuarteirao(imoveis, visitas, cicloDe, concluidos) {
  const ids = new Set(imoveis.map(i => i.id)), vs = visitas.filter(v => ids.has(v.imovelId));
  const porTipo = {};
  for (const im of imoveis) porTipo[im.tipo] = (porTipo[im.tipo] || 0) + 1;
  const media = c => {
    const xs = imoveis.map(im => resumoEndereco(vs.filter(v => v.imovelId === im.id))[c]).filter(x => x != null);
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  };
  const tempos = concluidos.map(ciclo => {
    const dias = {};
    for (const v of vs) if (!v.deOutro && cicloDe(v.data) === ciclo) (dias[v.data] ??= []).push(n(v.criado));
    return Object.values(dias).reduce((s, ts) => {
      const span = Math.max(...ts) - Math.min(...ts);
      return s + (ts.length > 1 ? span + span / (ts.length - 1) : 0);
    }, 0) / 60000;
  }).filter(m => m > 0);
  return { total: imoveis.length, porTipo, limpeza: media('limpeza'), seguranca: media('seguranca'), moradores: media('moradores'),
    minutos: tempos.length ? Math.round(tempos.reduce((a, b) => a + b, 0) / tempos.length) : null };
}

// Fichas de informação das amostras (papel FAD_02_NH), na ordem do papel e do nº da amostra. O agente preenche só
// depósito, código, larvas, pupas e observações (amostraInfo da visita); o resto vem do endereço, do dia e do agente.
export function fichasAmostras(visitas, { imoveis, quarteiroes, bairros }) {
  return visitas.flatMap(v => {
    const im = imoveis[v.imovelId] || {}, b = bairros[im.bairroId] || {};
    const casa = [im.numero, v.seq && `seq ${v.seq}`, v.compl && `compl ${v.compl}`].filter(Boolean).join(' ');
    return (v.amostras || []).map(num => {
      const a = v.amostraInfo?.[num] || {};
      return { numero: num, municipio: b.municipio || '', bairro: b.nome || '', estrato: b.estrato || '',
        quart: quarteiroes[im.quarteiraoId]?.num ?? '', casa, rua: im.rua || '', tipo: im.tipo || '',
        deposito: a.deposito || '', codigo: a.codigo || '', larvas: n(a.larvas), pupas: n(a.pupas),
        agente: v.agente || '', data: v.data, obs: a.obs || '' };
    });
  }).sort((a, b) => a.numero - b.numero);
}
