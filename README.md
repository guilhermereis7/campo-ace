# Campo ACE

App de campo do Agente de Endemias (PWA, sem servidor). Os dados ficam só no celular (IndexedDB).
Projeto: `Design app agente de endemias.md` (2026-12-03).

## Arquivos
- `index.html`, `style.css`, `app.js`: rotas e telas Hoje, Folha e Dados
- `mapa.js` (mapa do bairro), `quarteirao.js` (lista do quarteirão e aba Quarteirões), `ficha.js` (imóvel e visita)
- `logic.js`, `modelo.js`, `registro.js`: regras puras (testes em `test/`, rodar `npm test`)
- `db.js`: banco do celular (IndexedDB v2; os dados da v1 ficam guardados em `v1_linhas` e `v1_quarts`)
- `bairros/`: arquivos dos bairros (quarteirões com contorno, nº de imóveis do croqui e ruas) e `index.json`
- `sw.js`: funcionamento offline; `vendor/`: Leaflet 1.9.4
- `tools/croqui/`: script que gera o arquivo de um bairro a partir do croqui em PDF

## Gerar o arquivo de um bairro novo
1. Instale Python 3 e as dependências: `pip install -r tools/croqui/requirements.txt`.
2. Copie o croqui (PDF vetorial, rótulos dos quarteirões no formato `37/492`) para `tools/croqui/` (o PDF não vai para o git).
3. Crie `tools/croqui/<bairro>.json` como o `rondonia.json`: `pdf`, `saida` (`bairros/<nome>-<código>.json`), `cache`,
   `bairro` (nome, código, estrato, município, código do município), `bbox` [sul, oeste, norte, leste] e `controle`:
   6 ou mais cruzamentos espalhados, cada um com os dois nomes de rua **como estão no OpenStreetMap** e a posição `pdf` [x, y] em pontos.
4. Rode `python tools/croqui/croqui.py tools/croqui/<bairro>.json`. Ele mostra o erro de cada cruzamento (bom: até ~30 m)
   e os quarteirões sem contorno, e grava `tools/croqui/out/preview.html` para conferir no navegador (servindo a pasta).
5. Acrescente o bairro em `bairros/index.json`. Ajustes finos: no app, Mapa → toque no quarteirão → "Ajustar contorno" (ou "desenhar" nos sem contorno). Ao salvar, as ruas do quarteirão são recalculadas: entra a rua que acompanha a borda por 25 m ou mais (mesma regra da ferramenta), mais as incluídas à mão e as que já têm imóveis. Recarregar o arquivo do bairro não apaga contorno ajustado.
Testes do script: `python -m pytest tools/croqui -q`.

Mapas: satélite (Esri) só com internet — os termos não permitem guardar as imagens; o mapa de ruas (OpenStreetMap)
pode ser baixado por área na aba Mapa para usar sem sinal.

## Publicar (grátis)
Precisa de HTTPS. O jeito mais fácil é o **Netlify Drop** (https://app.netlify.com/drop): arraste esta pasta e use o link gerado.
GitHub Pages também serve.

No celular: abrir o link → Chrome: menu ⋮ → "Instalar app" / iPhone (Safari): Compartilhar → "Adicionar à Tela de Início".
Abra uma vez com internet, e baixe o mapa do bairro na aba Mapa antes de ir para a rua.

## Atualizar
Ao publicar uma versão nova, troque `V` em `sw.js` (ex.: `campo-ace-v4`) e inclua no `SHELL` qualquer arquivo novo. O celular pega a versão nova na abertura seguinte.

## Testar no computador
`python -m http.server 8765` e abrir http://localhost:8765
