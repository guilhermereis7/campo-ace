# Campo ACE v2 — Base (bairro, cadastro de imóveis, registro pelo mapa) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entregar a v2 utilizável na rua: verso corrigido, arquivo do bairro Rondônia gerado do croqui, mapa com quarteirões (satélite com sinal, ruas sem sinal), cadastro de imóveis com histórico de visitas, novo formulário de visita e conversão dos dados da v1.

**Architecture:** Continua PWA estática sem build (ES modules, IndexedDB, Leaflet 1.9.4 local, service worker). Regras puras ficam em módulos testados com `node --test` (`logic.js`, `modelo.js`, `registro.js`); telas em módulos que recebem um `ctx` comum. O arquivo do bairro é gerado fora do app por um script Python (`tools/croqui/`) e servido em `bairros/`.

**Tech Stack:** JS (ES2022, sem frameworks), IndexedDB, Leaflet 1.9.4, Service Worker, Node 24 (`node:test`); Python 3.12 com pymupdf, shapely, numpy, pytest (só para o script do croqui).

**Spec:** `docs/superpowers/specs/2026-12-03-mapa-quarteiroes-design.md`

**Fora deste plano (planos seguintes):** Plano 2 — ferramenta de ajuste (desenhar/corrigir contorno, criar quarteirão desenhando, incluir rua com geometria). Plano 3 — indicadores (painel BI do quarteirão, filtro de período, mapa colorido por limpeza/segurança/moradores com modo recente/média, tempo estimado, visitas prováveis, histórico detalhado, aba Amostras). Este plano já **grava** todas as notas e dados que o Plano 3 vai usar.

## Global Constraints

- PWA estática em GitHub Pages, sem passo de build e sem dependência nova no app além do Leaflet 1.9.4 já em `vendor/`.
- Interface em pt-BR com acentuação correta; alvos de toque ≥ 48 px e alto contraste (padrão do `style.css` da v1).
- Tudo funciona offline depois da primeira abertura e do download da área, **exceto o satélite**, que é só online.
- Nada do Google (nem API, nem dados); só o link "abrir no Google Maps" de um ponto.
- Satélite: Esri World Imagery `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}`, atribuição "Imagens © Esri, Maxar, Earthstar Geographics", **nunca** guardado pelo service worker.
- Nunca apagar registro do usuário: migração e importação de arquivo do bairro só somam; os stores da v1 são mantidos (renomeados).
- Todo registro novo carrega `bairroId`. Ids: bairro `b<codigo>` (ex.: `b00034`), quarteirão `<bairroId>-q<num>` (ex.: `b00034-q37`).
- Atividades: exatamente `2-LI+T`, `3-PE`, `6-PVE`. Visita sempre N. Linhas por folha padrão 18. Numeração de amostra contínua.
- Bairro Rondônia: nome `Rondônia`, código `00034`, estrato `6`, município `Novo Hamburgo`, código `13409`.
- O PDF do croqui não entra no repositório (o repositório é público); só o arquivo gerado.
- Cada commit termina com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. App fechado no meio da migração da v1 → reabrir migra de novo sem duplicar (ids determinísticos; teste em Task 4).
2. Mesmo arquivo do bairro importado duas vezes, ou um pacote corrigido depois → sem quarteirões duplicados, imóveis e dificuldade mantidos (testes em Task 4).
3. Endereço digitado com caixa, acento ou espaço diferente ("rua bento GONCALVES ") → reconhecido como o mesmo endereço para seq/compl (teste em Task 5).
4. Tocar em Fechado/Recusado com rua ou nº vazio → bloqueia com mensagem, não grava imóvel incompleto (teste em Task 5).
5. Sem sinal com a camada Satélite escolhida → o mapa troca para Ruas e os quarteirões continuam visíveis (verificação manual em Task 7).

---

### Task 1: Corrigir a contagem por tipo no verso (v1 no ar)

**Files:**
- Modify: `logic.js` (função `totais`)
- Modify: `test/logic.test.mjs`
- Modify: `package.json` (script de teste), `sw.js` (`V = 'campo-ace-v2'`)

**Interfaces:**
- Produces: `totais(linhas)` — `tipos` e `imoveis` passam a contar **todas** as linhas, inclusive `pend` `F` e `R`. Depósitos, inspecionados, tratados etc. continuam só sem pendência.

- [ ] **Step 1: Ajustar o teste existente e adicionar o novo**

No teste `totais do verso`: `assert.equal(t.imoveis, 4)` e `assert.deepEqual([t.tipos.R, t.tipos.C, t.tipos.TB], [2, 1, 1])`. Novo teste:
```js
test('verso conta todos os imóveis por tipo, inclusive fechados e recusas', () => {
  const t = totais([{ tipo: 'R', insp: true }, { tipo: 'R', pend: 'F' }, { tipo: 'TB', pend: 'R' }]);
  assert.deepEqual([t.tipos.R, t.tipos.TB, t.imoveis], [2, 1, 3]);
  assert.deepEqual([t.fechado, t.recusa, t.insp], [1, 1, 1]);
});
```
- [ ] **Step 2:** `package.json` → `"test": "node --test \"test/**/*.test.mjs\""`. Rodar `npm test`. Esperado: FAIL nos dois testes de totais.
- [ ] **Step 3:** Em `totais`, contar `t.tipos[v.tipo]++` e `t.imoveis++` antes dos `continue` de `R`/`F`; remover o comentário `shortcut:`.
- [ ] **Step 4:** `npm test` → PASS (7 testes).
- [ ] **Step 5:** Trocar `V` em `sw.js` para `campo-ace-v2`. Commit `fix: verso conta todos os imóveis por tipo` e `git push` (publica no Pages). Conferir `gh run watch` verde.

### Task 2: Script do croqui — rótulos e georreferência

**Files:**
- Create: `tools/croqui/croqui.py`, `tools/croqui/test_croqui.py`, `tools/croqui/requirements.txt` (`pymupdf`, `shapely`, `numpy`, `pytest`)
- Modify: `.gitignore` (`tools/croqui/.venv/`, `tools/croqui/out/`)

**Interfaces:**
- Produces (Python, `tools/croqui/croqui.py`):
  - `parse_rotulo(texto: str) -> tuple[str, int | None] | None` — regex `^\d+(_\d+)?/(\d+|\?)$`; `"40_1/?"` → `("40_1", None)`.
  - `ler_rotulos(pdf: str) -> list[dict]` — `{num, imoveis, x, y}` com x, y = centro da palavra em pontos PDF.
  - `class Projecao(lat0, lng0)` com `.m(lat, lng) -> (x, y)` em metros (`x = (lng-lng0)*111320*cos(lat0)`, `y = (lat-lat0)*110540`) e `.ll(x, y) -> (lat, lng)`.
  - `ajustar_afim(pares: list[tuple[tuple[float,float], tuple[float,float]]]) -> tuple[numpy.ndarray, list[float]]` — mínimos quadrados (`numpy.linalg.lstsq`), matriz 2×3 de (x_pdf, y_pdf, 1) → (lat, lng); segundo valor = resíduo de cada par em metros.
  - `aplicar_afim(A, x, y) -> tuple[float, float]`.

- [ ] **Step 1: Testes**
```python
def test_parse_rotulo():
    assert parse_rotulo("37/492") == ("37", 492)
    assert parse_rotulo("40_1/?") == ("40_1", None)
    assert parse_rotulo("GUIA") is None

def test_afim_recupera_transformacao():
    real = lambda x, y: (-29.70 + 2e-5 * y + 1e-6 * x, -51.13 + 3e-5 * x)
    pares = [((x, y), real(x, y)) for x, y in [(0, 0), (500, 0), (0, 800), (500, 800), (250, 400)]]
    A, res = ajustar_afim(pares)
    assert max(res) < 0.5
    assert abs(aplicar_afim(A, 100, 100)[0] - real(100, 100)[0]) < 1e-7

def test_projecao_ida_e_volta():
    p = Projecao(-29.7, -51.13)
    lat, lng = p.ll(*p.m(-29.71, -51.12))
    assert abs(lat + 29.71) < 1e-9 and abs(lng + 51.12) < 1e-9
```
- [ ] **Step 2:** `python -m venv tools/croqui/.venv`, `tools/croqui/.venv/Scripts/python -m pip install -r tools/croqui/requirements.txt`, `tools/croqui/.venv/Scripts/python -m pytest tools/croqui -q` → FAIL (import).
- [ ] **Step 3:** Implementar as funções acima.
- [ ] **Step 4:** pytest → PASS. Rodar `ler_rotulos` no PDF real (`C:/Users/groli/Downloads/RONDÔNIA_2023 RG.pdf`): esperado 72 rótulos, 2 com `imoveis=None`, soma dos demais 5380.
- [ ] **Step 5:** Commit `feat(croqui): rótulos e georreferência do croqui`.

### Task 3: Script do croqui — contornos, ruas e arquivo do Rondônia

**Files:**
- Modify: `tools/croqui/croqui.py`, `tools/croqui/test_croqui.py`
- Create: `tools/croqui/rondonia.json` (configuração), `tools/croqui/cache/osm-rondonia.json` (resposta do Overpass, commitada para reprodutibilidade), `bairros/rondonia-00034.json`, `bairros/index.json`

**Interfaces:**
- Consumes: Task 2.
- Produces:
  - `baixar_ruas(bbox: tuple[s, w, n, e], cache: str) -> list[dict]` — `{nome, coords: [(lat,lng)...]}`; consulta Overpass única `[out:json];way["highway"]["name"](s,w,n,e);out geom;` em `https://overpass-api.de/api/interpreter`; usa o cache se existir.
  - `cruzamento(ruas, nome_a: str, nome_b: str, proj: Projecao) -> tuple[float, float]` — ponto de interseção (lat, lng) das linhas com esses nomes; erro se não cruzam.
  - `faces(ruas, proj) -> list[shapely.Polygon]` — `polygonize(unary_union(linhas em metros))`.
  - `atribuir(faces, rotulos_m: list[dict], dist_max: float = 250) -> dict[str, shapely.Polygon]` — cada face vai para o rótulo mais próximo (distância 0 se o rótulo está dentro) se ≤ `dist_max`; une as faces de cada rótulo.
  - `ruas_do_quarteirao(poligono, ruas, proj, tol: float = 20) -> list[str]` — nomes cuja linha fica a ≤ `tol` m da borda, ordenados, sem repetição.
  - `gerar(config: str) -> dict` + CLI `python tools/croqui/croqui.py tools/croqui/rondonia.json` → grava `bairros/rondonia-00034.json`, `tools/croqui/out/preview.html` (Leaflet via unpkg sobre OSM com contornos e números) e imprime resíduos, nº de quarteirões com e sem contorno.
  - Formato do arquivo do bairro (consumido pela Task 4):
    ```json
    { "app": "campo-ace", "tipo": "bairro", "versao": 1, "gerado": "<ISO>",
      "bairro": { "id": "b00034", "nome": "Rondônia", "codigo": "00034", "estrato": "6", "municipio": "Novo Hamburgo", "codMun": "13409" },
      "quarteiroes": [ { "id": "b00034-q37", "bairroId": "b00034", "num": "37", "imoveisCroqui": 492,
                         "contorno": [[-29.7, -51.1], "..."] , "ruas": ["Rua Guia Lopes", "..."] } ] }
    ```
    `contorno` é `null` quando não houve face; `bairros/index.json` = `[{"arquivo": "rondonia-00034.json", "nome": "Rondônia", "codigo": "00034"}]`.

- [ ] **Step 1: Testes** (geometria em metros com `Projecao(-29.7, -51.13)`)
```python
def test_atribuir_une_faces_ao_rotulo_mais_proximo():
    a, b, longe = box(0, 0, 100, 100), box(100, 0, 200, 100), box(2000, 0, 2100, 100)
    r = atribuir([a, b, longe], [{"num": "37", "x": 50, "y": 50}])
    assert set(r) == {"37"} and abs(r["37"].area - 20000) < 1

def test_ruas_do_quarteirao():
    p = Projecao(-29.7, -51.13)
    q = box(0, 0, 100, 100)
    ruas = [{"nome": "Perto", "coords": [p.ll(-10, -5), p.ll(110, -5)]},
            {"nome": "Longe", "coords": [p.ll(-10, 300), p.ll(110, 300)]}]
    assert ruas_do_quarteirao(q, ruas, p) == ["Perto"]

def test_cruzamento():
    p = Projecao(-29.7, -51.13)
    ruas = [{"nome": "A", "coords": [p.ll(0, -50), p.ll(0, 50)]}, {"nome": "B", "coords": [p.ll(-50, 0), p.ll(50, 0)]}]
    lat, lng = cruzamento(ruas, "A", "B", p)
    assert abs(lat + 29.7) < 1e-6 and abs(lng + 51.13) < 1e-6
```
- [ ] **Step 2:** pytest → FAIL. **Step 3:** implementar.
- [ ] **Step 4:** pytest → PASS.
- [ ] **Step 5: Configurar o Rondônia.** `rondonia.json` = `{ "pdf": "C:/Users/groli/Downloads/RONDÔNIA_2023 RG.pdf", "saida": "bairros/rondonia-00034.json", "bairro": {…constantes globais…}, "bbox": [s, w, n, e], "controle": [{"nome": "Guia Lopes × Mato Grosso", "pdf": [x, y], "latlng": [lat, lng]}, …] }`. Bbox: área do bairro com folga de ~300 m (achar pelo nome das ruas no OSM). Controle: **≥ 6 cruzamentos espalhados** pelo croqui (norte, sul, leste, oeste, centro). `latlng` via `cruzamento()`; `pdf` lido na página renderizada a 200 dpi (pt = px × 0,36).
- [ ] **Step 6:** Rodar a CLI. Aceite: maior resíduo ≤ 40 m; ≥ 60 dos 72 quarteirões com contorno; abrir `out/preview.html` e conferir visualmente que os números caem nos quarteirões certos. Listar no commit os quarteirões sem contorno ou visivelmente errados (vão para a ferramenta de ajuste do Plano 2).
- [ ] **Step 7:** Commit `feat(croqui): arquivo do bairro Rondônia gerado do croqui`.

### Task 4: Modelo v2 — conversão da v1 e mescla de arquivos

**Files:**
- Create: `modelo.js`, `test/modelo.test.mjs`
- Modify: `logic.js` (`ATIVIDADES = ['2-LI+T', '3-PE', '6-PVE']`)

**Interfaces:**
- Consumes: formato do arquivo do bairro (Task 3).
- Produces (`modelo.js`, puro):
  - `normalizar(s: string): string` — minúsculas, sem acento (`normalize('NFD')` sem diacríticos), espaços colapsados, trim. Usada para agrupar endereços e ruas.
  - `bairroId(codigo: string): string` → `'b' + codigo`; `quarteiraoId(bairroId: string, num: string): string`.
  - Formas dos registros v2:
    - Bairro `{id, nome, codigo, estrato, municipio, codMun}`
    - Quarteirão `{id, bairroId, num, imoveisCroqui: number|null, contorno: [lat,lng][]|null, ruas: string[], dificuldade: string|null, origem: 'pacote'|'v1'|'local'}`
    - Imóvel `{id, bairroId, quarteiraoId, rua, numero, seq, compl, tipo, lat, lng, acc, seguranca: 1..5|null, segMotivos: string[], moradores: 1..5|null, obs, criado}`
    - Visita `{id, bairroId, imovelId, data, criado, agente, atividade, hora, situacao: 'F'|'R'|'I', dep, amostras: number[], elim, tratado, mec, mecQtde, larv, larvQtde, larvGramas: number, limpeza: 1..5|null, achado}`
    - Situação `{key: '<ciclo>|<quarteiraoId>', ciclo, quarteiraoId, concluidoEm}`
  - `migrarV1({linhas, dias, quarts, cfg}): {bairro, quarteiroes, imoveis, visitas, situacoes}` — bairro = par (codLoc, nomeLoc) mais frequente nos dias; todas as linhas vão para ele. Imóvel por endereço normalizado (quarteirão, rua, nº, seq, compl), id `'v1-' + id da primeira linha`, tipo da linha mais recente, posição da primeira linha com coordenada. Visita id `'v1-' + linha.id`; `amostras` = intervalo amIni..amFim; `mec = mecQtde > 0`, `larv = larvQtde > 0`, `tratado = mec || larv`; `agente = cfg.agente || ''`; atividade do dia.
  - `mesclarArquivo(estado, arquivo): estado` — `estado = {bairros, quarteiroes, imoveis, visitas, situacoes}` (arrays). `arquivo` é `{tipo:'bairro', bairro, quarteiroes}` ou `{tipo:'backup', versao: 2, bairros, quarteiroes, imoveis, visitas, situacoes}`. Upsert por id; nunca remove. Quarteirão: campos do arquivo sobrescrevem, mas `ruas` = união (ordem: locais, depois novas; sem repetir pelo nome normalizado) e `dificuldade` local é mantida quando a do arquivo é nula/ausente. Lança `Error('Este arquivo não é um arquivo do Campo ACE.')` se `app !== 'campo-ace'` ou `tipo` desconhecido.

- [ ] **Step 1: Testes**
```js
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

const vazio = { bairros: [], quarteiroes: [], imoveis: [], visitas: [], situacoes: [] };
const pacote = { app: 'campo-ace', tipo: 'bairro', versao: 1,
  bairro: { id: 'b00034', nome: 'Rondônia', codigo: '00034', estrato: '6', municipio: 'Novo Hamburgo', codMun: '13409' },
  quarteiroes: [
    { id: 'b00034-q12', bairroId: 'b00034', num: '12', imoveisCroqui: 79, contorno: [[-29.7, -51.1], [-29.7, -51.2], [-29.8, -51.2]], ruas: ['Rua Y'] },
    { id: 'b00034-q13', bairroId: 'b00034', num: '13', imoveisCroqui: 110, contorno: null, ruas: [] }] };

test('arquivo do bairro soma: atualiza o mapa e mantém dados locais', () => {
  const estado = { ...vazio, bairros: [{ id: 'b00034', nome: 'Rondônia', codigo: '00034' }],
    quarteiroes: [{ id: 'b00034-q12', bairroId: 'b00034', num: '12', contorno: null, ruas: ['Rua X'], dificuldade: 'difícil', origem: 'v1' }],
    imoveis: [{ id: 'v1-a', quarteiraoId: 'b00034-q12' }], visitas: [{ id: 'v1-a' }] };
  const r = mesclarArquivo(estado, pacote);
  const q12 = r.quarteiroes.find(q => q.id === 'b00034-q12');
  assert.deepEqual([q12.imoveisCroqui, q12.dificuldade, q12.ruas, q12.contorno.length], [79, 'difícil', ['Rua X', 'Rua Y'], 3]);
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
```
- [ ] **Step 2:** `npm test` → FAIL. **Step 3:** implementar. **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat: modelo v2, conversão da v1 e mescla de arquivos`.

### Task 5: Regras do registro (seq/compl, amostras, linha da folha, validação)

**Files:**
- Create: `registro.js`, `test/registro.test.mjs`

**Interfaces:**
- Consumes: `normalizar` de `modelo.js` (Task 4).
- Produces (`registro.js`, puro):
  - `proximoSeqCompl(imoveis, rua: string, numero: string): {existe: boolean, seq: number, compl: number}` — entre imóveis com rua e nº normalizados iguais: `seq = max(seq)+1`, `compl = max(compl)+1` (vazio conta 0); sem nenhum: `{existe:false, seq:1, compl:1}`.
  - `proximaAmostra(cfgProx: number, visitas): number` — `max(cfgProx, maior número em visitas[].amostras + 1)`.
  - `faixaAmostras(amostras: number[]): {ini, fim, tubitos}` — `''` quando vazio.
  - `passoGramas(g: number, dir: 1|-1): number` — passo 0,5, nunca negativo.
  - `linhaDaVisita(visita, imovel, quarteirao): object` — linha no formato da v1 para `totais`/folha: `{quarteirao: quarteirao.num, logradouro: imovel.rua, numero, seq, compl, tipo, hora, pend: situacao === 'I' ? '' : situacao, dep, insp: situacao === 'I', amIni, amFim, tubitos, elim, mecQtde: mec ? mecQtde : 0, larvQtde: larv ? larvQtde : 0, larvGramas: larv ? larvGramas : 0}`; com `F`/`R` todos os números zerados.
  - `validarImovel(imovel): string | null` — `'Escolha a rua'`, `'Informe o nº (ou S/N)'`, `'Escolha o tipo do imóvel'`, nessa ordem.

- [ ] **Step 1: Testes**
```js
test('seq/compl reconhece o mesmo endereço com caixa, acento e espaço diferentes', () => {
  const ims = [{ rua: 'Rua Bento Gonçalves', numero: '120', seq: '', compl: '' }, { rua: 'Rua Bento Gonçalves', numero: '120', seq: '1', compl: '' }];
  assert.deepEqual(proximoSeqCompl(ims, ' rua bento GONCALVES', '120'), { existe: true, seq: 2, compl: 1 });
  assert.deepEqual(proximoSeqCompl(ims, 'Rua Bento Gonçalves', '122'), { existe: false, seq: 1, compl: 1 });
});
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
```
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat: regras do registro de imóvel e visita`.

### Task 6: Banco v2, migração na abertura e tela Dados

**Files:**
- Create: `db.js`
- Modify: `app.js` (estado, inicialização, tela Dados, `ctx`), `index.html` (sem mudança de scripts além de módulos), `style.css` (se preciso)

**Interfaces:**
- Consumes: `migrarV1`, `mesclarArquivo` (Task 4).
- Produces:
  - `db.js`: `abrir(): Promise<void>` (IndexedDB `campo-ace` **versão 2**), `getAll(store)`, `put(store, obj)`, `putMany(store, objs)` (uma transação), `del(store, key)`, `substituirTudo(dados)`. Upgrade: de 1 → renomear `visitas` → `v1_linhas` e `quarts` → `v1_quarts` (`objectStore.name = …` dentro do upgrade); criar `bairros`(id), `quarteiroes`(id), `imoveis`(id), `visitas`(id), `situacoes`(key). Instalação nova cria todos (inclusive os `v1_` vazios), `meta` e `dias`.
  - Estado em memória `S = {cfg, dias, bairro, quarteiroes, imoveis, visitas, situacoes}` (mapas por id) e `ctx = {S, view, ir, toast, esc, br, salvar(store, obj), recarregar()}` passado às telas.
  - Na abertura: se `meta.migradoV1` não existe e `v1_linhas` tem registros → `migrarV1` → `putMany` em cada store → `meta.migradoV1 = true`. Os stores `v1_` nunca são apagados.
  - `cfg` ganha `agente` (nome); perde `municipio/codMun` (vêm do bairro); mantém `categoria`, `zona`, `tipoLoc`, `linhasFolha`, `proxAmostra`, `ultimoBackup`.
  - Tela Dados: **Exportar backup** (`{app:'campo-ace', tipo:'backup', versao:2, …todos os stores v2, cfg, dias}`); **Restaurar backup (substitui tudo)** com confirmação, aceita v1 (passa por `migrarV1`) e v2; **Importar arquivo do bairro (soma)** via `mesclarArquivo`; **Bairros disponíveis** lendo `bairros/index.json` com botão "Carregar Rondônia (00034)"; configurações com campo "Seu nome (agente)".

- [ ] **Step 1:** Implementar `db.js` e trocar o acesso ao banco em `app.js`.
- [ ] **Step 2: Verificar migração no navegador.** Servir com `python -m http.server 8765`; numa aba limpa abrir a v1 publicada (commit `6f59322`: `git stash`/`git worktree` ou servir o commit antigo em outra porta), registrar 3 casas como na v1 (120, 120 seq 1, 122 fechado). Abrir a versão nova na mesma origem. Esperado: 1 quarteirão `12`, 3 imóveis, 3 visitas; `v1_linhas` intacto (checar via `indexedDB` no console).
- [ ] **Step 3:** Recarregar a página. Esperado: contagens iguais (sem duplicar).
- [ ] **Step 4:** Em Dados, "Carregar Rondônia (00034)". Esperado: 72 quarteirões; o `12` mantém os 3 imóveis. Carregar de novo: continua 72.
- [ ] **Step 5:** `npm test` → PASS. Commit `feat: banco v2, migração da v1 e importação do bairro`.

### Task 7: Mapa do bairro e lista do quarteirão

**Files:**
- Create: `mapa.js`, `quarteirao.js`
- Modify: `app.js` (rotas `#mapa`, `#q/<quarteiraoId>`; aba Quarteirões passa a listar os quarteirões v2), `style.css`

**Interfaces:**
- Consumes: `ctx` (Task 6).
- Produces:
  - `telaMapa(ctx)` em `mapa.js`: camadas **Satélite** (URL e atribuição das Global Constraints, `maxNativeZoom: 19`) e **Ruas** (OSM, cache e botão "Baixar mapa desta área" da v1), com controle de camadas; padrão Satélite se `navigator.onLine`, senão Ruas; evento `offline` troca para Ruas. Contornos como `L.polygon` com o número em tooltip permanente; borda pela situação no ciclo do dia (não iniciado amarelo `#ffd400`, em andamento laranja `#ff8c00`, concluído verde `#19a34a`). Toque → popup `Q<num> · Croqui: <n|?> imóveis · Cadastrados: <n>` + botão "Trabalhar neste quarteirão" (`#q/<id>`). Abaixo do mapa: links para quarteirões sem contorno.
  - `telaQuarteirao(ctx, id)` em `quarteirao.js`: título `Quarteirão <num>`, campo de busca, lista de imóveis ordenada por rua, nº (numérico), seq, compl; cada item mostra endereço, tipo e a situação da última visita, com ✓ se visitado hoje; botão grande **+ Novo imóvel** (`#imovel/novo/<quarteiraoId>`); toque no imóvel → `#visita/nova/<imovelId>`.
  - Imóveis com posição aparecem como pontos (cor da última situação, como na v1); popup com **Visitar** (`#visita/nova/<id>`), **Reposicionar** (toque no mapa, como na v1) e **Abrir no Google Maps**.
  - Na lista do quarteirão, seletor **Dificuldade**: fácil, normal, difícil, muito difícil (grava em `quarteirao.dificuldade`).
  - Aba Quarteirões: lista por número com situação no ciclo, concluir/reabrir (grava em `situacoes` com a data de hoje), "+ Quarteirão sem contorno" (números via `parseQuarteiroes`, `origem:'local'`), remover só se `origem === 'local'` e sem imóveis.

- [ ] **Step 1:** Implementar.
- [ ] **Step 2: Verificar no navegador (viewport mobile 375×812).** Com o Rondônia carregado: contornos e números aparecem; tocar no 37 abre o popup; "Trabalhar neste quarteirão" abre a lista.
- [ ] **Step 3: Sem sinal.** Com DevTools/`javascript_tool` disparar `window.dispatchEvent(new Event('offline'))` e parar o servidor: a camada vira Ruas, os contornos continuam.
- [ ] **Step 4:** Commit `feat: mapa do bairro e lista do quarteirão`.

### Task 8: Ficha do imóvel e visita, Hoje e Folha

**Files:**
- Create: `ficha.js`
- Modify: `app.js` (rotas `#imovel/novo/<qid>`, `#visita/nova/<imovelId>`, `#visita/<visitaId>`; telas Hoje e Folha), `logic.js` (sem mudança de assinatura), `style.css`

**Interfaces:**
- Consumes: `registro.js` (Task 5), `ctx`, `totais/folhas/concluidosPorFolha` (logic.js).
- Produces `telaFicha(ctx, modo: 'novo'|'visita'|'editar', id)`:
  - **Cadastro** (modo novo; nos outros, resumo com botão "editar cadastro"): Rua = `<input list>` com as ruas do quarteirão primeiro e depois as do bairro (autocompleta ao digitar); rua digitada que não existe entra em `quarteirao.ruas`. Nº. Ao sair do nº, se `proximoSeqCompl(...).existe`: aviso "Endereço já cadastrado" com botões **Sequência N**, **Complemento N** e **É o mesmo imóvel** (abre a visita dele). Seq e compl só aparecem como texto. Tipo = select `R — Residencial`, `C — Comércio`, `TB — Terreno baldio`, `PE — Ponto estratégico`, `O — Outro`. Posição pelo GPS como na v1 (sem travar).
  - **Situação:** botões **Fechado**, **Recusado**, **Inspecionar**. Fechado/Recusado: `validarImovel`; se ok, grava imóvel (se novo) e visita na hora e vai para `#q/<qid>`; se não, mostra a mensagem.
  - **Inspecionar** abre: Depósitos (contadores A1…E com legenda da v1); Amostra (texto "Próxima: <proximaAmostra>", botão **+** acrescenta, **−** remove a última, mostra inicial/final/tubitos de `faixaAmostras`); Tratamento (eliminados; caixa **Imóvel tratado** → caixas **Mecânico** (+ qtde dep.) e **Larvicida** (+ qtde dep. e gramas com `passoGramas`)); Notas (limpeza 1–5 da visita; segurança 1–5 com motivos `íngreme`, `cachorro`, `perigoso`, `outro` e moradores 1–5 do imóvel, pré-preenchidas); "O que foi encontrado" (texto). Botão **Salvar**.
  - Ao salvar: visita com `agente = cfg.agente`, `atividade` e `data` do dia, `hora` por `turno()`, `criado = Date.now()`; `cfg.proxAmostra = max(cfg.proxAmostra, maior amostra + 1)`; volta para `#q/<qid>`.
- Tela **Hoje**: dia = data, ciclo/ano, atividade (só as 3); mostra bairro (nome e código) e o aviso de backup da v1; botão grande **Escolher quarteirão no mapa** (`#mapa`); "Quarteirões de hoje" (links) e lista das visitas do dia (toque → `#visita/<id>`). Sem bairro: botões "Carregar Rondônia (00034)" e "Importar arquivo do bairro".
- Tela **Folha**: linhas = visitas do dia por `criado` → `linhaDaVisita`; cabeçalho com código/nome do bairro; concluídos = `situacoes` com `concluidoEm === dia` e ciclo do dia (por número do quarteirão).

- [ ] **Step 1:** Implementar.
- [ ] **Step 2: Percurso completo no navegador (375×812).** Começar o dia (6/2026, 2-LI+T) → mapa → Q12 → Novo imóvel: rua digitando "Be" sugere Bento Gonçalves; nº 130; tipo R; Inspecionar; B+2; amostra + + (mostra 2 tubitos); tratado → larvicida 1 dep, 1,5 g; limpeza 4; Salvar. Novo imóvel no mesmo endereço → aviso → Sequência 1 → Fechado (grava com um toque). Novo imóvel sem nº → Fechado → mensagem "Informe o nº (ou S/N)".
- [ ] **Step 3:** Folha do dia: linhas na ordem, verso com R e TB contando o fechado, tubitos 2, larvicida 1,5 g.
- [ ] **Step 4:** Commit `feat: ficha do imóvel e visita, Hoje e Folha v2`.

### Task 9: Offline, versão e publicação

**Files:**
- Modify: `sw.js` (`V = 'campo-ace-v3'`; `SHELL` + `db.js`, `modelo.js`, `registro.js`, `mapa.js`, `quarteirao.js`, `ficha.js`, `bairros/index.json`), `README.md` (como gerar o arquivo de um bairro novo com `tools/croqui`)

- [ ] **Step 1:** Atualizar `sw.js` e README.
- [ ] **Step 2:** `npm test` e pytest → PASS.
- [ ] **Step 3: Offline no navegador.** Abrir, carregar o Rondônia, baixar a área do mapa, parar o servidor, recarregar: Hoje, mapa (Ruas + contornos), lista do quarteirão, ficha e Folha funcionam; satélite não aparece e nada quebra.
- [ ] **Step 4:** Commit `chore: v2 offline` e `git push`; `gh run watch` verde; abrir https://guilhermereis7.github.io/campo-ace/ e conferir que a v1 do aparelho migra (dados de teste do Step 2 da Task 6 aparecem convertidos).
