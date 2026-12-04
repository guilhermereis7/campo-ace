// Modelo v2 (puro, sem DOM nem banco): conversão dos dados da v1 e mescla de arquivos. Testes em test/modelo.test.mjs
import { ordemQuart } from './logic.js';

export const normalizar = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/\s+/g, ' ').trim();
export const bairroId = codigo => 'b' + codigo;
export const quarteiraoId = (bid, num) => `${bid}-q${num}`;

const n = x => Number(x) || 0;

// Junta listas de ruas sem repetir pelo nome normalizado (mantém a primeira grafia).
export const unirRuas = (...listas) => {
  const vistos = new Set(), out = [];
  for (const r of listas.flat()) {
    const k = normalizar(r);
    if (k && !vistos.has(k)) { vistos.add(k); out.push(String(r).trim()); }
  }
  return out;
};

export function migrarV1({ linhas = [], dias = [], quarts = [], cfg = {} }) {
  // bairro = par (código, nome) da localidade mais frequente nos dias
  const cont = new Map();
  for (const d of dias) {
    const k = `${d.codLoc}|${d.nomeLoc}`;
    cont.set(k, (cont.get(k) || 0) + 1);
  }
  const [cod = '', nome = ''] = ([...cont].sort((a, b) => b[1] - a[1])[0]?.[0] || '|').split('|');
  // código digitado à mão na v1 ("34", "034") vira o de 5 dígitos do arquivo do bairro ("00034")
  const codigo = /^\d{1,5}$/.test(cod.trim()) ? cod.trim().padStart(5, '0') : cod.trim();
  const bid = bairroId(codigo);
  const bairro = { id: bid, nome, codigo, estrato: '', municipio: '', codMun: '' };
  const diaDe = Object.fromEntries(dias.map(d => [d.data, d]));

  const ordem = [...linhas].sort((a, b) => n(a.criado) - n(b.criado) || String(a.id).localeCompare(String(b.id)));
  const quarts2 = new Map(), imoveis = new Map(), visitas = [];
  const quart = num => {
    const id = quarteiraoId(bid, num);
    if (!quarts2.has(id)) quarts2.set(id, { id, bairroId: bid, num: String(num), imoveisCroqui: null, contorno: null, ruas: [], dificuldade: null, origem: 'v1' });
    return quarts2.get(id);
  };
  for (const l of ordem) {
    const q = quart(l.quarteirao ?? '');
    q.ruas = unirRuas(q.ruas, [l.logradouro]);
    const chave = [l.quarteirao, l.logradouro, l.numero, l.seq, l.compl].map(normalizar).join('|');
    let im = imoveis.get(chave);
    if (!im) {
      im = { id: 'v1-' + l.id, bairroId: bid, quarteiraoId: q.id, rua: String(l.logradouro ?? '').trim(), numero: l.numero ?? '',
        seq: l.seq ?? '', compl: l.compl ?? '', tipo: l.tipo, lat: null, lng: null, acc: null,
        seguranca: null, segMotivos: [], moradores: null, obs: '', criado: l.criado };
      imoveis.set(chave, im);
    }
    im.tipo = l.tipo || im.tipo; // tipo da linha mais recente
    if (im.lat == null && l.lat != null) Object.assign(im, { lat: l.lat, lng: l.lng, acc: l.acc ?? null });
    const ini = n(l.amIni), fim = n(l.amFim);
    const mec = n(l.mecQtde) > 0, larv = n(l.larvQtde) > 0;
    visitas.push({ id: 'v1-' + l.id, bairroId: bid, imovelId: im.id, data: l.data, criado: l.criado, agente: cfg.agente || '',
      atividade: diaDe[l.data]?.atividade || '', hora: l.hora, situacao: l.pend || 'I', insp: !l.pend && l.insp !== false, dep: l.dep || {},
      amostras: ini && fim >= ini ? Array.from({ length: fim - ini + 1 }, (_, i) => ini + i) : [],
      elim: n(l.elim), tratado: mec || larv, mec, mecQtde: n(l.mecQtde), larv, larvQtde: n(l.larvQtde),
      larvGramas: n(l.larvGramas), limpeza: null, achado: '' });
  }
  const situacoes = quarts.filter(s => s.concluidoEm).map(s => {
    const qid = quart(s.num).id;
    return { key: `${s.ciclo}|${qid}`, ciclo: s.ciclo, quarteiraoId: qid, concluidoEm: s.concluidoEm };
  });
  return { bairro, quarteiroes: [...quarts2.values()].sort((a, b) => ordemQuart(a.num, b.num)),
    imoveis: [...imoveis.values()], visitas, situacoes };
}

// Upsert por id (ou key), nunca remove.
const upsert = (lista, novos, campo = 'id', juntar = (a, b) => ({ ...a, ...b })) => {
  const m = new Map(lista.map(x => [x[campo], x]));
  for (const x of novos || []) m.set(x[campo], m.has(x[campo]) ? juntar(m.get(x[campo]), x) : x);
  return [...m.values()];
};

const juntarQuart = (local, novo) => ({ ...local, ...novo,
  ruas: unirRuas(local.ruas || [], novo.ruas || []),
  dificuldade: novo.dificuldade ?? local.dificuldade ?? null });

export function mesclarArquivo(estado, arquivo) {
  const erro = () => new Error('Este arquivo não é um arquivo do Campo ACE.');
  if (arquivo?.app !== 'campo-ace') throw erro();
  if (arquivo.tipo === 'bairro') {
    const qs = (arquivo.quarteiroes || []).map(q => ({ dificuldade: null, origem: 'pacote', ...q }));
    const ruasDosImoveis = qid => (estado.imoveis || []).filter(i => i.quarteiraoId === qid).map(i => i.rua);
    // ruas do arquivo + incluídas à mão + as que já têm imóveis; contorno ajustado no app não é sobrescrito
    const doArquivo = (local, novo) => local.contornoEditado
      ? { ...local, imoveisCroqui: novo.imoveisCroqui }
      : { ...local, ...novo, dificuldade: local.dificuldade ?? novo.dificuldade ?? null,
        ruas: unirRuas(novo.ruas || [], local.ruasManuais || [], ruasDosImoveis(local.id)) };
    return { ...estado, bairros: upsert(estado.bairros, [arquivo.bairro]), quarteiroes: upsert(estado.quarteiroes, qs, 'id', doArquivo) };
  }
  if (arquivo.tipo === 'backup' && arquivo.versao === 2) {
    return { bairros: upsert(estado.bairros, arquivo.bairros),
      quarteiroes: upsert(estado.quarteiroes, arquivo.quarteiroes, 'id', juntarQuart),
      imoveis: upsert(estado.imoveis, arquivo.imoveis),
      // visita que só existe no arquivo é de outro agente: fica fora da minha folha e da numeração das amostras
      visitas: upsert(estado.visitas, (arquivo.visitas || []).map(v => ({ ...v, deOutro: true })), 'id', (a, b) => ({ ...a, ...b, deOutro: a.deOutro })),
      situacoes: upsert(estado.situacoes, arquivo.situacoes, 'key') };
  }
  throw erro();
}
