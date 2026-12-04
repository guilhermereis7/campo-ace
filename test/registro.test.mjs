import { test } from 'node:test';
import assert from 'node:assert/strict';
import { proximaAmostra, faixaAmostras, passoGramas, linhaDaVisita, validarImovel } from '../registro.js';
test('amostra segue o maior número já usado', () => {
  assert.equal(proximaAmostra(41, [{ amostras: [41, 42] }, { amostras: [] }]), 43);
  assert.equal(proximaAmostra(100, [{ amostras: [41] }]), 100);
  assert.deepEqual(faixaAmostras([58, 59]), { ini: 58, fim: 59, tubitos: 2 });
  assert.deepEqual(faixaAmostras([58]), { ini: 58, fim: 58, tubitos: 1 });
  assert.deepEqual(faixaAmostras([]), { ini: '', fim: '', tubitos: 0 });
});
test('gramas de 0,5 em 0,5', () => {
  assert.equal(passoGramas(1, 1), 1.5);
  assert.equal(passoGramas(0, -1), 0);
});
test('linha da folha a partir da visita', () => {
  const im = { rua: 'Rua X', numero: '10', seq: '', compl: '', tipo: 'R' };
  const l = linhaDaVisita({ situacao: 'I', hora: 'M', dep: { B: 3 }, amostras: [58, 59], elim: 1, tratado: true, mec: false, mecQtde: 4, larv: true, larvQtde: 2, larvGramas: 1.5 }, im, { num: '12' });
  assert.deepEqual([l.quarteirao, l.logradouro, l.pend, l.insp, l.amIni, l.amFim, l.tubitos, l.mecQtde, l.larvQtde, l.larvGramas], ['12', 'Rua X', '', true, 58, 59, 2, 0, 2, 1.5]);
  const f = linhaDaVisita({ situacao: 'F', hora: 'T', dep: { B: 3 }, amostras: [] }, { ...im, tipo: 'C' }, { num: '12' });
  assert.deepEqual([f.pend, f.insp, f.tipo, f.dep], ['F', false, 'C', {}]);
});
test('fechado/recusado não grava imóvel sem rua ou nº', () => {
  assert.equal(validarImovel({ rua: '', numero: '1', tipo: 'R' }), 'Escolha a rua');
  assert.equal(validarImovel({ rua: 'Rua X', numero: ' ', tipo: 'R' }), 'Informe o nº (ou S/N)');
  assert.equal(validarImovel({ rua: 'Rua X', numero: 'S/N', tipo: '' }), 'Escolha o tipo do imóvel');
  assert.equal(validarImovel({ rua: 'Rua X', numero: 'S/N', tipo: 'TB' }), null);
});

test('linha da folha respeita visita migrada da v1 sem inspeção', () => {
  const l = linhaDaVisita({ situacao: 'I', insp: false, hora: 'M', dep: {}, amostras: [] }, { rua: 'Rua X', numero: '5', tipo: 'TB' }, { num: '12' });
  assert.equal(l.insp, false);
});

test('posição estimada pelo nº entre duas casas marcadas da mesma rua e do mesmo lado', async () => {
  const { estimarPosicao } = await import('../registro.js');
  const ims = [
    { rua: 'Rua A', numero: '100', lat: 0, lng: 0 }, { rua: 'Rua A', numero: '200', lat: 0, lng: 10 },
    { rua: 'Rua A', numero: '101', lat: 1, lng: 0 }, { rua: 'Rua A', numero: '201', lat: 1, lng: 10 },
    { rua: 'Rua B', numero: '150', lat: 9, lng: 9 },
    { rua: 'Rua A', numero: '160', lat: 5, lng: 5, posEst: true }, // estimada não serve de base
  ];
  assert.deepEqual(estimarPosicao(ims, 'rua a', '150'), { lat: 0, lng: 5 });
  assert.deepEqual(estimarPosicao(ims, 'Rua A', '151'), { lat: 1, lng: 5 });
  assert.deepEqual(estimarPosicao(ims, 'Rua A', '150A'), { lat: 0, lng: 5 });
  assert.equal(estimarPosicao(ims, 'Rua A', '300'), null); // fora do intervalo conhecido
  assert.equal(estimarPosicao(ims, 'Rua A', 'S/N'), null);
  assert.equal(estimarPosicao(ims, 'Rua C', '150'), null);
});

// Quarteirão 100 m × 100 m perto de (0,0): 1 m ≈ 1/111320 grau
const M = 1 / 111320, pt = (x, y) => [y * M, x * M];
const quadra = [pt(0, 0), pt(100, 0), pt(100, 100), pt(0, 100)];

test('ruas do contorno: só as que acompanham a borda por 25 m ou mais', async () => {
  const { ruasDoContorno } = await import('../registro.js');
  const geo = [
    { nome: 'Norte', linha: [pt(0, 100), pt(100, 100)] }, { nome: 'Sul', linha: [pt(0, 0), pt(100, 0)] },
    { nome: 'Leste', linha: [pt(100, 0), pt(100, 100)] }, { nome: 'Oeste', linha: [pt(0, 0), pt(0, 100)] },
    { nome: 'Continua', linha: [pt(100, 100), pt(100, 180)] }, { nome: 'Longe', linha: [pt(300, 0), pt(300, 100)] },
  ];
  assert.deepEqual(ruasDoContorno(quadra, geo), ['Leste', 'Norte', 'Oeste', 'Sul']);
});

test('ponto do imóvel vai para a beira do quarteirão mais próxima', async () => {
  const { naBorda } = await import('../registro.js');
  const [lat, lng] = naBorda(quadra, ...pt(50, 90)); // no meio, perto do lado norte
  assert.ok(Math.abs(lat - 100 * M) < 1e-7 && Math.abs(lng - 50 * M) < 1e-7);
  const [lat2, lng2] = naBorda(quadra, ...pt(50, -10)); // fora, do lado sul
  assert.ok(Math.abs(lat2) < 1e-7 && Math.abs(lng2 - 50 * M) < 1e-7);
});

test('sem referência na rua: imóveis espalhados pelo trecho da rua junto ao quarteirão, em ordem de nº', async () => {
  const { posicoesNoTrecho } = await import('../registro.js');
  const geo = [{ nome: 'Rua Sul', linha: [pt(-50, 0), pt(150, 0)] }, { nome: 'Rua Leste', linha: [pt(100, 0), pt(100, 100)] }];
  const ims = [{ id: 'b', rua: 'Rua Sul', numero: '320' }, { id: 'a', rua: 'Rua Sul', numero: '45' }, { id: 'c', rua: 'rua sul', numero: '313' }];
  const p = posicoesNoTrecho(quadra, geo, 'Rua Sul', ims);
  const x = id => p[id][1] / M, y = id => p[id][0] / M;
  for (const id of ['a', 'b', 'c']) assert.ok(Math.abs(y(id)) < 0.01);  // na beira sul do quarteirão, não no trecho fora dele
  assert.ok(Math.abs(x('a') - 25) < 0.5 && Math.abs(x('c') - 50) < 0.5 && Math.abs(x('b') - 75) < 0.5);
  assert.deepEqual(posicoesNoTrecho(quadra, geo, 'Rua Inexistente', ims), {});
});

test('resumo do endereço: visitas por dia, coletas, médias, complementos e casas do condomínio', async () => {
  const { resumoEndereco } = await import('../registro.js');
  const vs = [{ data: '2026-12-01', amostras: [1, 2], limpeza: 4, seguranca: 5, moradores: 3 },
    { data: '2026-12-01', seq: '3', amostras: [], limpeza: 2 },
    { data: '2026-12-05', compl: '2', amostras: [7], seguranca: 2 }];
  assert.deepEqual(resumoEndereco(vs), { visitas: 2, coletas: 3, limpeza: 3, seguranca: 3.5, moradores: 3, complementos: 2, casas: 3 });
  assert.deepEqual(resumoEndereco([]), { visitas: 0, coletas: 0, limpeza: null, seguranca: null, moradores: null, complementos: 0, casas: 0 });
});

test('mesmo endereço no mesmo dia: próxima sequência e complemento entre as visitas de hoje', async () => {
  const { proximoDoDia } = await import('../registro.js');
  assert.deepEqual(proximoDoDia([]), { existe: false, seq: 1, compl: 1 });
  assert.deepEqual(proximoDoDia([{ seq: '' }, { seq: '2' }, { compl: '1' }]), { existe: true, seq: 3, compl: 2 });
});

test('folha usa seq e compl da visita', () => {
  const l = linhaDaVisita({ situacao: 'F', hora: 'M', seq: '2', compl: '' }, { rua: 'Rua X', numero: '5', tipo: 'R' }, { num: '1' });
  assert.equal(l.seq, '2'); assert.equal(l.compl, '');
});

test('resumo do quarteirão: imóveis por tipo, médias dos endereços e tempo do ciclo concluído', async () => {
  const { resumoQuarteirao } = await import('../registro.js');
  const ims = [{ id: 'a', tipo: 'R' }, { id: 'b', tipo: 'R' }, { id: 'c', tipo: 'TB' }];
  const min = m => m * 60000;
  const vs = [ // ciclo 1 concluído: dia 1 das 0 às 30 min (3 visitas), dia 2 só 1 visita
    { imovelId: 'a', data: 'd1', criado: min(0), limpeza: 4, seguranca: 2 }, { imovelId: 'b', data: 'd1', criado: min(15), limpeza: 2 },
    { imovelId: 'c', data: 'd1', criado: min(30) }, { imovelId: 'a', data: 'd2', criado: min(500), limpeza: 4 },
    { imovelId: 'b', data: 'd3', criado: min(900), moradores: 5 }, // ciclo 2, não concluído
    { imovelId: 'a', data: 'd1', criado: min(10), deOutro: true }];
  const ciclo = { d1: '1/2026', d2: '1/2026', d3: '2/2026' };
  const r = resumoQuarteirao(ims, vs, d => ciclo[d], ['1/2026']);
  assert.deepEqual(r.porTipo, { R: 2, TB: 1 });
  assert.equal(r.total, 3);
  assert.equal(r.limpeza, 3); // média dos endereços: a = 4, b = 2
  assert.equal(r.seguranca, 2); assert.equal(r.moradores, 5);
  assert.equal(r.minutos, 45); // dia 1: 30 min + 1 intervalo médio (15); dia 2: 1 visita, sem tempo medido
  assert.equal(resumoQuarteirao(ims, vs, d => ciclo[d], []).minutos, null);
});

test('fichas das amostras: uma por amostra, na ordem do número, com os dados do endereço já preenchidos', async () => {
  const { fichasAmostras } = await import('../registro.js');
  const S = { imoveis: { i1: { id: 'i1', bairroId: 'b', quarteiraoId: 'q', rua: 'Rua Travessão', numero: '45', tipo: 'R' } },
    quarteiroes: { q: { num: '37' } }, bairros: { b: { nome: 'Rondônia', estrato: '6', municipio: 'Novo Hamburgo' } } };
  const vs = [{ imovelId: 'i1', data: '2026-12-04', agente: 'Ana', seq: '2', amostras: [59, 58],
    amostraInfo: { 58: { deposito: 'garrafa', codigo: 'B', larvas: 3, pupas: 1, obs: '' } } }];
  const f = fichasAmostras(vs, S);
  assert.deepEqual(f.map(x => x.numero), [58, 59]);
  assert.deepEqual(f[0], { numero: 58, municipio: 'Novo Hamburgo', bairro: 'Rondônia', estrato: '6', quart: '37', casa: '45 seq 2',
    rua: 'Rua Travessão', tipo: 'R', deposito: 'garrafa', codigo: 'B', larvas: 3, pupas: 1, agente: 'Ana', data: '2026-12-04', obs: '' });
  assert.equal(f[1].codigo, ''); assert.equal(f[1].larvas, 0); // amostra ainda sem ficha preenchida
});

test('painel: visitas, coletas, depósitos, tratamentos e distância entre imóveis visitados', async () => {
  const { painel } = await import('../registro.js');
  const M = 1 / 111320; // ~1 m em graus perto do equador
  const ims = { a: { id: 'a', lat: 0, lng: 0 }, b: { id: 'b', lat: 0, lng: 100 * M }, c: { id: 'c', lat: 0, lng: 300 * M, posEst: true } };
  const vs = [
    { imovelId: 'a', data: 'd1', criado: 1, situacao: 'I', dep: { A1: 2, B: 1 }, elim: 1, mec: true, mecQtde: 2, larv: true, larvQtde: 1, larvGramas: 1.5,
      amostras: [7, 8], amostraInfo: { 7: { larvas: 3, pupas: 1 }, 8: { larvas: 2 } } },
    { imovelId: 'b', data: 'd1', criado: 2, situacao: 'F', dep: { B: 5 }, mec: true, mecQtde: 9 }, // fechado: depósitos não contam
    { imovelId: 'c', data: 'd1', criado: 3, situacao: 'R' },
    { imovelId: 'a', data: 'd2', criado: 4, situacao: 'I', insp: false, dep: { E: 1 }, amostras: [9] },
    { imovelId: 'b', data: 'd2', criado: 5, situacao: 'I', mec: false, mecQtde: 4 }, // mecânico desmarcado: quantidade não conta
    { imovelId: 'b', data: 'd2', criado: 6, situacao: 'I', deOutro: true, amostras: [1] }];
  const p = painel(vs, ims);
  assert.deepEqual(p.visitas, { total: 5, inspecionados: 2, fechados: 1, recusados: 1 });
  assert.deepEqual(p.coletas, { coletas: 3, larvas: 5, pupas: 1, enderecosComColeta: 1 });
  assert.deepEqual(p.depositos.porTipo, { A1: 2, A2: 0, B: 1, C: 0, D1: 0, D2: 0, E: 1 });
  assert.deepEqual([p.depositos.inspecionados, p.depositos.eliminados, p.depositos.mecanico, p.depositos.larvicida, p.depositos.gramas], [4, 1, 2, 1, 1.5]);
  assert.ok(Math.abs(p.distanciaM - 200) < 1); // d1: a→b (100 m; c é estimado); d2: a→b (100 m)
});

test('painel: siglas do tipo do imóvel em cada grupo de visitas', async () => {
  const { painel } = await import('../registro.js');
  const ims = { a: { tipo: 'R' }, b: { tipo: 'C' }, c: {} };
  const vs = [{ imovelId: 'a', situacao: 'I' }, { imovelId: 'a', situacao: 'I', insp: false }, { imovelId: 'b', situacao: 'F' },
    { imovelId: 'c', situacao: 'R' }, { imovelId: 'b', situacao: 'I', deOutro: true }];
  assert.deepEqual(painel(vs, ims).tipos, { total: { R: 2, C: 1, '?': 1 }, inspecionados: { R: 1 }, fechados: { C: 1 }, recusados: { '?': 1 } });
});

test('intervaloPeriodo: hoje, ontem, últimos 30/90 dias, 6 meses, ano e datas escolhidas', async () => {
  const { intervaloPeriodo } = await import('../registro.js');
  const h = '2026-03-31';
  assert.deepEqual(intervaloPeriodo('hoje', h), ['2026-03-31', '2026-03-31']);
  assert.deepEqual(intervaloPeriodo('ontem', h), ['2026-03-30', '2026-03-30']);
  assert.deepEqual(intervaloPeriodo('30d', h), ['2026-03-02', '2026-03-31']);
  assert.deepEqual(intervaloPeriodo('90d', h), ['2026-01-01', '2026-03-31']);
  assert.deepEqual(intervaloPeriodo('6m', h), ['2025-10-01', '2026-03-31']);
  assert.deepEqual(intervaloPeriodo('ano', h), ['2026-01-01', '2026-03-31']);
  assert.deepEqual(intervaloPeriodo('datas', h, '2026-02-10', '2026-02-01'), ['2026-02-01', '2026-02-10']); // invertidas: corrige
  assert.equal(intervaloPeriodo('tudo', h), null);
});
