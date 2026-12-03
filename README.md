# Campo ACE

App de campo do Agente de Endemias (PWA, sem servidor). Os dados ficam só no celular (IndexedDB).
Projeto: `Design app agente de endemias.md` (2026-12-03).

## Arquivos
- `index.html`, `style.css`, `app.js`: telas (Hoje, casa, Folha, Mapa, Quarteirões, Dados)
- `logic.js`: regras e totais da folha (testes em `test/`, rodar `npm test`)
- `sw.js`: funcionamento offline; `vendor/`: Leaflet 1.9.4

## Publicar (grátis)
Precisa de HTTPS. O jeito mais fácil é o **Netlify Drop** (https://app.netlify.com/drop): arraste esta pasta e use o link gerado.
GitHub Pages também serve.

No celular: abrir o link → Chrome: menu ⋮ → "Instalar app" / iPhone (Safari): Compartilhar → "Adicionar à Tela de Início".
Abra uma vez com internet, e baixe o mapa do bairro na aba Mapa antes de ir para a rua.

## Atualizar
Ao publicar uma versão nova, troque `V` em `sw.js` (ex.: `campo-ace-v2`). O celular pega a versão nova na abertura seguinte.

## Testar no computador
`python -m http.server 8765` e abrir http://localhost:8765
