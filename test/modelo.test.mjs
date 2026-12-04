import { test } from 'node:test';
import assert from 'node:assert/strict';
import { migrarV1, mesclarArquivo, normalizar, bairroId, quarteiraoId } from '../modelo.js';

test('normalizar e ids', () => {
  assert.equal(normalizar('  Rua  Bento   GONÇALVES '), 'rua bento goncalves');
  assert.equal(bairroId('00034'), 'b00034');
  assert.equal(quarteiraoId('b00034', '12'), 'b00034-q12');
});

const dias = [{ data: '2026-12-03', codLoc: '00034', nomeLoc: 'Rondônia', ciclo: '6/2026', atividade: '1-LI' }];
const linhas = [
  { id: 'a', criado: 1, data: '2026-12-03', quarteirao: '12', logradouro: 'Rua Bento Gonçalves', numero: '120', seq: '', compl: '', tipo: 'R', hora: 'M', pend: '', dep: { A2: 2 }, insp: true, amIni: 41, amFim: 42, tubitos: 2, elim: 1, mecQtde: 0, larvQtde: 1, larvGramas: '0.5', lat: -29.7, lng: -51.1 },
  { id: 'b', criado: 2, data: '2026-12-03', quarteirao: '12', logradouro: 'rua bento gonçalves ', numero: '120', seq: '', compl: '', tipo: 'R', hora: 'T', pend: 'F', dep: {} },
  { id: 'c', criado: 3, data: '2026-12-03', quarteirao: '12', logradouro: 'Rua Bento Gonçalves', numero: '120', seq: '1', compl: '', tipo: 'TB', hora: 'T', pend: '', dep: {}, insp: true },
];
const quarts = [{ key: '6/2026|Rondônia|12', ciclo: '6/2026', estrato: 'Rondônia', num: '12', concluidoEm: '2026-12-03' }];

test('migrarV1 agrupa endereços iguais e converte visitas', () => {
  const r = migrarV1({ linhas, dias, quarts, cfg: { agente: 'Guilherme' } });
  assert.equal(r.bairro.id, 'b00034');
  assert.deepEqual(r.quarteiroes.map(q => [q.id, q.ruas, q.origem]), [['b00034-q12', ['Rua Bento Gonçalves'], 'v1']]);
  assert.equal(r.imoveis.length, 2);
  assert.equal(r.visitas.length, 3);
  const v = r.visitas.find(x => x.id === 'v1-a');
  assert.deepEqual([v.imovelId, v.situacao, v.amostras, v.larv, v.larvGramas, v.tratado, v.agente, v.atividade],
    ['v1-a', 'I', [41, 42], true, 0.5, true, 'Guilherme', '1-LI']);
  assert.equal(r.visitas.find(x => x.id === 'v1-b').imovelId, 'v1-a');
  assert.equal(r.visitas.find(x => x.id === 'v1-b').situacao, 'F');
  assert.deepEqual(r.situacoes, [{ key: '6/2026|b00034-q12', ciclo: '6/2026', quarteiraoId: 'b00034-q12', concluidoEm: '2026-12-03' }]);
});

test('migrarV1 é determinística (reabrir no meio não duplica)', () => {
  assert.deepEqual(migrarV1({ linhas, dias, quarts, cfg: {} }), migrarV1({ linhas, dias, quarts, cfg: {} }));
});

test('migrarV1 completa o código da localidade com zeros (34 → 00034)', () => {
  const r = migrarV1({ linhas, dias: [{ ...dias[0], codLoc: ' 34' }], quarts, cfg: {} });
  assert.equal(r.bairro.id, 'b00034');
  assert.equal(r.imoveis[0].quarteiraoId, 'b00034-q12');
});

const vazio = { bairros: [], quarteiroes: [], imoveis: [], visitas: [], situacoes: [] };
const pacote = { app: 'campo-ace', tipo: 'bairro', versao: 1,
  bairro: { id: 'b00034', nome: 'Rondônia', codigo: '00034', estrato: '6', municipio: 'Novo Hamburgo', codMun: '13409' },
  quarteiroes: [
    { id: 'b00034-q12', bairroId: 'b00034', num: '12', imoveisCroqui: 79, contorno: [[-29.7, -51.1], [-29.7, -51.2], [-29.8, -51.2]], ruas: ['Rua Y'] },
    { id: 'b00034-q13', bairroId: 'b00034', num: '13', imoveisCroqui: 110, contorno: null, ruas: [] }] };

test('arquivo do bairro soma: atualiza o mapa e mantém dados locais', () => {
  const estado = { ...vazio, bairros: [{ id: 'b00034', nome: 'Rondônia', codigo: '00034' }],
    quarteiroes: [{ id: 'b00034-q12', bairroId: 'b00034', num: '12', contorno: null, ruas: ['Rua X'], dificuldade: 'difícil', origem: 'v1' }],
    imoveis: [{ id: 'v1-a', quarteiraoId: 'b00034-q12', rua: 'Rua X' }], visitas: [{ id: 'v1-a' }] };
  const r = mesclarArquivo(estado, pacote);
  const q12 = r.quarteiroes.find(q => q.id === 'b00034-q12');
  assert.deepEqual([q12.imoveisCroqui, q12.dificuldade, q12.ruas, q12.contorno.length], [79, 'difícil', ['Rua Y', 'Rua X'], 3]);
  assert.deepEqual([r.quarteiroes.length, r.imoveis.length, r.visitas.length, r.bairros[0].estrato], [2, 1, 1, '6']);
});

test('importar o mesmo arquivo duas vezes não duplica', () => {
  const uma = mesclarArquivo(vazio, pacote);
  assert.deepEqual(mesclarArquivo(uma, pacote), uma);
});

test('backup de colega soma imóveis e visitas por id', () => {
  const r = mesclarArquivo({ ...vazio, imoveis: [{ id: 'x' }] }, { app: 'campo-ace', tipo: 'backup', versao: 2, ...vazio, imoveis: [{ id: 'y' }], visitas: [{ id: 'v' }] });
  assert.deepEqual(r.imoveis.map(i => i.id).sort(), ['x', 'y']);
  assert.equal(r.visitas.length, 1);
});

test('arquivo estranho é recusado', () => {
  assert.throws(() => mesclarArquivo(vazio, { app: 'outro' }), /não é um arquivo do Campo ACE/);
});

test('migrarV1 mantém linha não inspecionada da v1 como não inspecionada', () => {
  const r = migrarV1({ linhas: [{ id: 'n', criado: 1, data: '2026-12-03', quarteirao: '12', logradouro: 'Rua X', numero: '5', tipo: 'TB', hora: 'M', pend: '', dep: {}, insp: false }], dias, quarts: [], cfg: {} });
  assert.equal(r.visitas[0].insp, false);
});

test('visitas novas de backup de colega ficam marcadas deOutro; as minhas não', () => {
  const minha = { id: 'm', data: '2026-12-03' };
  const r = mesclarArquivo({ ...vazio, visitas: [minha] }, { app: 'campo-ace', tipo: 'backup', versao: 2, ...vazio,
    visitas: [{ id: 'c', data: '2026-12-03' }, { id: 'm', data: '2026-12-03', deOutro: true }] });
  const por = Object.fromEntries(r.visitas.map(v => [v.id, v]));
  assert.equal(por.c.deOutro, true);
  assert.ok(!por.m.deOutro);
});

test('arquivo do bairro troca as ruas erradas, mas mantém as incluídas à mão e as que têm imóveis', () => {
  const estado = { ...vazio, quarteiroes: [{ id: 'b00034-q12', num: '12', contorno: null, ruas: ['Rua Velha', 'Rua X', 'Rua M'], ruasManuais: ['Rua M'] }],
    imoveis: [{ id: 'i', quarteiraoId: 'b00034-q12', rua: 'Rua X' }] };
  const q12 = mesclarArquivo(estado, pacote).quarteiroes.find(q => q.id === 'b00034-q12');
  assert.deepEqual(q12.ruas, ['Rua Y', 'Rua M', 'Rua X']);
});

test('arquivo do bairro não apaga contorno ajustado no app', () => {
  const meu = [[1, 1], [1, 2], [2, 2], [2, 1]];
  const estado = { ...vazio, quarteiroes: [{ id: 'b00034-q12', num: '12', contorno: meu, ruas: ['Rua Z'], contornoEditado: true }] };
  const q12 = mesclarArquivo(estado, pacote).quarteiroes.find(q => q.id === 'b00034-q12');
  assert.deepEqual([q12.contorno, q12.ruas, q12.imoveisCroqui], [meu, ['Rua Z'], 79]);
});

test('endereço único: seq/compl e notas passam para as visitas; mesmo endereço vira um registro', async () => {
  const { unificarEnderecos } = await import('../modelo.js');
  const im = (id, extra) => ({ id, bairroId: 'b1', quarteiraoId: 'q1', rua: 'Rua A', numero: '10', seq: '', compl: '', tipo: 'R',
    lat: null, lng: null, flags: [], seguranca: null, moradores: null, criado: 1, ...extra });
  const imoveis = [im('base', { lat: 1, lng: 2, flags: ['cachorro'] }), im('s1', { seq: '1', criado: 2 }),
    im('c2', { rua: 'rua a', compl: '2', criado: 3, seguranca: 4, flags: ['focos'] }), im('outro', { numero: '12' })];
  const visitas = [{ id: 'v1', imovelId: 'base', data: '2026-12-01', criado: 1 }, { id: 'v2', imovelId: 's1', data: '2026-12-01', criado: 2 },
    { id: 'v3', imovelId: 'c2', data: '2026-12-01', criado: 3 }, { id: 'v4', imovelId: 'c2', data: '2026-12-02', criado: 4 }];
  const r = unificarEnderecos({ imoveis, visitas });
  assert.deepEqual(r.remover, ['s1', 'c2']);
  const base = r.imoveis.find(i => i.id === 'base');
  assert.deepEqual(base.flags, ['cachorro', 'focos']);
  assert.ok(!('seq' in base) && !('compl' in base) && !('seguranca' in base));
  const v = Object.fromEntries(r.visitas.map(x => [x.id, x]));
  assert.equal(v.v2.imovelId, 'base'); assert.equal(v.v2.seq, '1');
  assert.equal(v.v3.compl, '2'); assert.equal(v.v4.compl, '2');
  assert.equal(v.v4.seguranca, 4); assert.equal(v.v3.seguranca, undefined); // nota antiga vai só para a última visita
  // rodar de novo não muda nada
  const r2 = unificarEnderecos({ imoveis: r.imoveis, visitas: r.visitas });
  assert.deepEqual(r2.remover, []); assert.deepEqual(r2.mudou, false);
});

test('backup de colega soma os marcadores do mapa; backup antigo sem marcadores mantém os locais', () => {
  const estado = { bairros: [], quarteiroes: [], imoveis: [], visitas: [], situacoes: [], marcadores: [{ id: 'm1', tipo: 'cachorro' }] };
  const arq = { app: 'campo-ace', tipo: 'backup', versao: 2, bairros: [], quarteiroes: [], imoveis: [], visitas: [], situacoes: [] };
  assert.deepEqual(mesclarArquivo(estado, { ...arq, marcadores: [{ id: 'm2', tipo: 'perigo' }] }).marcadores.map(m => m.id), ['m1', 'm2']);
  assert.deepEqual(mesclarArquivo(estado, arq).marcadores.map(m => m.id), ['m1']);
  assert.deepEqual(mesclarArquivo(estado, { app: 'campo-ace', tipo: 'bairro', bairro: { id: 'b' }, quarteiroes: [] }).marcadores.map(m => m.id), ['m1']);
});
