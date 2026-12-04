// Regras do registro de imóvel e visita (puro). Testes em test/registro.test.mjs
import { normalizar } from './modelo.js';

const n = x => Number(x) || 0;

// Mesmo endereço (rua e nº normalizados): próximo seq e compl em ordem; vazio conta 0.
export function proximoSeqCompl(imoveis, rua, numero) {
  const r = normalizar(rua), nu = normalizar(numero);
  const mesmos = imoveis.filter(i => normalizar(i.rua) === r && normalizar(i.numero) === nu);
  if (!mesmos.length) return { existe: false, seq: 1, compl: 1 };
  return { existe: true, seq: Math.max(...mesmos.map(i => n(i.seq))) + 1, compl: Math.max(...mesmos.map(i => n(i.compl))) + 1 };
}

export const proximaAmostra = (cfgProx, visitas) =>
  visitas.reduce((m, v) => Math.max(m, ...(v.amostras || []).map(x => n(x) + 1)), n(cfgProx));

export const faixaAmostras = a => a.length
  ? { ini: Math.min(...a), fim: Math.max(...a), tubitos: a.length }
  : { ini: '', fim: '', tubitos: 0 };

export const passoGramas = (g, dir) => Math.max(0, Math.round((n(g) + 0.5 * dir) * 2) / 2);

// Linha no formato da v1, usada por totais() e pela folha.
export function linhaDaVisita(v, im, q) {
  const base = { quarteirao: q?.num ?? '', logradouro: im.rua, numero: im.numero, seq: im.seq, compl: im.compl,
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
