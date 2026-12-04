// Regras puras (sem DOM nem banco), testadas em test/logic.test.mjs
export const DEP = ['A1', 'A2', 'B', 'C', 'D1', 'D2', 'E'];
export const TIPOS = ['R', 'C', 'TB', 'PE', 'O'];
export const ATIVIDADES = ['2-LI+T', '3-PE', '6-PVE'];

const n = x => Number(x) || 0;

export const hojeISO = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// 6 ciclos por ano, um a cada 2 meses: jan–fev = 1 … nov–dez = 6 ('AAAA-MM-DD' → '6/2026')
export const cicloDaData = iso => `${Math.ceil(Number(iso.slice(5, 7)) / 2)}/${iso.slice(0, 4)}`;
export const turno = (d = new Date()) => (d.getHours() < 12 ? 'M' : 'T');

export const mecanico = v => !v.pend && n(v.mecQtde) > 0;
export const larvicida = v => !v.pend && n(v.larvQtde) > 0;
export const tratado = v => mecanico(v) || larvicida(v);
export const inspecionado = v => !v.pend && !!v.insp;

// Numeração contínua: o agente só informa a quantidade de tubitos.
export function amostra(prox, tubitos) {
  const q = n(tubitos);
  if (q <= 0) return { ini: '', fim: '' };
  return { ini: prox, fim: prox + q - 1 };
}

// Próximo nº depois de um backup restaurado: maior Final + 1.
export const proxDeVisitas = (visitas, padrao = 1) =>
  visitas.reduce((m, v) => Math.max(m, n(v.amFim) + 1), padrao);

// "1 2 3, 10-12 5A" -> ['1','2','3','10','11','12','5A']
export function parseQuarteiroes(txt) {
  const out = [];
  for (const t of String(txt).split(/[\s,;]+/).filter(Boolean)) {
    const m = t.match(/^(\d+)-(\d+)$/);
    if (m && +m[2] >= +m[1] && +m[2] - +m[1] <= 500) for (let i = +m[1]; i <= +m[2]; i++) out.push(String(i));
    else out.push(t);
  }
  return [...new Set(out)];
}

export const ordemQuart = (a, b) => a.localeCompare(b, 'pt-BR', { numeric: true });

export function folhas(linhas, porFolha) {
  const k = Math.max(1, n(porFolha) || 18);
  const out = [];
  for (let i = 0; i < linhas.length; i += k) out.push(linhas.slice(i, i + k));
  return out;
}

// Totais da linha TOTAL (frente) e do Resumo do trabalho de campo (verso).
export function totais(linhas) {
  const t = {
    tipos: Object.fromEntries(TIPOS.map(k => [k, 0])), imoveis: 0,
    dep: Object.fromEntries(DEP.map(k => [k, 0])), depTotal: 0,
    insp: 0, trat: 0, mec: 0, larv: 0, tubitos: 0, recusa: 0, fechado: 0,
    elim: 0, mecQtde: 0, larvGramas: 0, larvQtde: 0, quarteiroes: [],
  };
  const q = new Set();
  for (const v of linhas) {
    if (v.quarteirao) q.add(String(v.quarteirao));
    // imóveis por tipo contam todos, inclusive fechados e recusas (confirmado por Guilherme)
    if (t.tipos[v.tipo] !== undefined) t.tipos[v.tipo]++;
    t.imoveis++;
    if (v.pend === 'R') { t.recusa++; continue; }
    if (v.pend === 'F') { t.fechado++; continue; }
    for (const k of DEP) { t.dep[k] += n(v.dep?.[k]); t.depTotal += n(v.dep?.[k]); }
    if (inspecionado(v)) t.insp++;
    if (tratado(v)) t.trat++;
    if (mecanico(v)) t.mec++;
    if (larvicida(v)) t.larv++;
    t.tubitos += n(v.tubitos);
    t.elim += n(v.elim);
    t.mecQtde += n(v.mecQtde);
    t.larvGramas += n(v.larvGramas);
    t.larvQtde += n(v.larvQtde);
  }
  t.larvGramas = Math.round(t.larvGramas * 100) / 100;
  t.quarteiroes = [...q].sort(ordemQuart);
  return t;
}

// Concluídos no verso: os marcados naquele dia, na folha onde o quarteirão aparece por último
// (ou na última folha, se não teve casa naquele dia).
export function concluidosPorFolha(folhasDoDia, concluidosNoDia) {
  const res = folhasDoDia.map(() => []);
  if (!folhasDoDia.length) return res;
  for (const q of concluidosNoDia) {
    let idx = folhasDoDia.length - 1;
    for (let i = folhasDoDia.length - 1; i >= 0; i--) {
      if (folhasDoDia[i].some(v => String(v.quarteirao) === String(q))) { idx = i; break; }
    }
    res[idx].push(String(q));
  }
  return res.map(a => a.sort(ordemQuart));
}
