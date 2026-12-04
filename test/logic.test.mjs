// Rodar: node --test test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { amostra, proxDeVisitas, parseQuarteiroes, folhas, totais, concluidosPorFolha, turno } from '../logic.js';

test('amostra contínua', () => {
  assert.deepEqual(amostra(41, 3), { ini: 41, fim: 43 });
  assert.deepEqual(amostra(41, 0), { ini: '', fim: '' });
  assert.equal(proxDeVisitas([{ amFim: 43 }, { amFim: '' }, { amFim: 12 }]), 44);
  assert.equal(proxDeVisitas([]), 1);
});

test('turno pelo relógio', () => {
  assert.equal(turno(new Date(2026, 0, 1, 11, 59)), 'M');
  assert.equal(turno(new Date(2026, 0, 1, 12, 0)), 'T');
});

test('lista de quarteirões', () => {
  assert.deepEqual(parseQuarteiroes('1 2, 10-12;5A 2'), ['1', '2', '10', '11', '12', '5A']);
});

test('folhas de 18 linhas', () => {
  const f = folhas(Array.from({ length: 40 }, (_, i) => i), 18);
  assert.deepEqual(f.map(x => x.length), [18, 18, 4]);
});

test('totais do verso', () => {
  const t = totais([
    { quarteirao: '12', tipo: 'R', insp: true, dep: { A2: 2, B: 3 }, elim: 1, larvQtde: 1, larvGramas: 0.5, tubitos: 2 },
    { quarteirao: '12', tipo: 'C', insp: true, dep: { C: 1 }, mecQtde: 1 },
    { quarteirao: '13', tipo: 'R', pend: 'F', dep: { A1: 9 }, mecQtde: 9 },
    { quarteirao: '13', tipo: 'TB', pend: 'R' },
  ]);
  assert.equal(t.imoveis, 4);
  assert.deepEqual([t.tipos.R, t.tipos.C, t.tipos.TB], [2, 1, 1]);
  assert.equal(t.depTotal, 6);
  assert.equal(t.dep.A1, 0); // fechado não conta
  assert.deepEqual([t.insp, t.trat, t.mec, t.larv], [2, 2, 1, 1]);
  assert.deepEqual([t.fechado, t.recusa, t.tubitos, t.elim], [1, 1, 2, 1]);
  assert.deepEqual(t.quarteiroes, ['12', '13']);
});

test('concluídos vão para a folha onde o quarteirão aparece por último', () => {
  const f = [[{ quarteirao: '1' }, { quarteirao: '2' }], [{ quarteirao: '2' }]];
  assert.deepEqual(concluidosPorFolha(f, ['1', '2', '9']), [['1'], ['2', '9']]);
});

test('verso conta todos os imóveis por tipo, inclusive fechados e recusas', () => {
  const t = totais([{ tipo: 'R', insp: true }, { tipo: 'R', pend: 'F' }, { tipo: 'TB', pend: 'R' }]);
  assert.deepEqual([t.tipos.R, t.tipos.TB, t.imoveis], [2, 1, 3]);
  assert.deepEqual([t.fechado, t.recusa, t.insp], [1, 1, 1]);
});

test('ciclo vem da data: 6 ciclos de 2 meses por ano', async () => {
  const { cicloDaData } = await import('../logic.js');
  assert.equal(cicloDaData('2026-01-15'), '1/2026');
  assert.equal(cicloDaData('2026-02-28'), '1/2026');
  assert.equal(cicloDaData('2026-03-01'), '2/2026');
  assert.equal(cicloDaData('2026-12-04'), '6/2026');
});
