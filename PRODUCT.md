# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Agentes de Combate às Endemias (ACE) de Novo Hamburgo (RS). Cada agente trabalha um ou mais bairros (localidades) e visita imóvel por imóvel, quarteirão por quarteirão, ao longo de ciclos bimestrais. Hoje: o autor (bairros Rondônia e Ouro Branco), uma colega no mesmo bairro e um colega no Santo Afonso Leste. Próximo passo confirmado: passar o app para outros agentes do município.

## Product Purpose

Substituir o caderno e a prancheta do agente: registrar cada visita na porta do imóvel (situação, depósitos, tratamento, coletas), saber onde está no bairro pelo mapa dos quarteirões e sair do dia com a folha diária oficial pronta para transcrever. Sucesso: o agente registra mais rápido do que no papel, não perde nenhum dado e não precisa refazer contas no fim do dia.

## Positioning

Feito por um agente, no formato do trabalho real de Novo Hamburgo: quarteirões e números do croqui oficial de cada bairro, folha diária no layout oficial, ficha da coleta na ordem do formulário de papel (FAD_02_NH). Funciona sem internet e os dados ficam só no celular de quem usa.

## Operating Context

- Na rua, a pé, entre uma casa e outra, muitas vezes com o morador esperando no portão.
- Sol forte na tela; uso com uma mão só (a outra segura prancheta, bolsa, lanterna ou tubitos); celulares simples ou antigos.
- Sinal de internet irregular: o app precisa funcionar offline; o mapa usa pedaços guardados no aparelho.
- No fim do dia o agente transcreve a folha diária e as fichas de coleta para o papel/sistema oficial.
- Troca de dados entre colegas por arquivo de backup (WhatsApp/Drive), sem servidor.

## Capabilities and Constraints

- PWA estático (HTML, CSS e JavaScript em módulos, Leaflet para mapa), publicado no GitHub Pages; dados em IndexedDB no aparelho.
- Abas: Hoje, Folha, Mapa, Quarteirões (painel + lista), Dados.
- Termos do campo: imóvel, quarteirão, visita, situação (inspecionado, fechado, recusado…), tipos de imóvel por sigla (R, C, TB, PE, O), depósitos A1–E, tratamento mecânico e larvicida (gramas), coleta (nas telas do app); na folha diária oficial ficam "Amostra Inicial/Final" e "Qtde. tubitos".
- Celulares Android e iPhone misturados: nada pode depender de recurso de um só sistema.
- O repositório é público: nada de dados pessoais, endereços visitados ou PDFs de croqui no código.

## Brand Commitments

Nome: Campo ACE. Linguagem em português do Brasil, direta, com os termos do próprio trabalho de campo. Sem identidade visual oficial definida.

## Evidence on Hand

Croquis oficiais dos bairros (PDF, fora do repositório), formulário de papel da ficha de coleta (FAD_02_NH) e o layout da folha diária oficial, já reproduzidos no app. Não há depoimentos, métricas de uso nem aprovação oficial da prefeitura: não inventar.

## Product Principles

1. A porta da casa vem primeiro: registrar uma visita tem de ser rápido, com uma mão, sob o sol.
2. O papel oficial manda: números, nomes e ordem dos campos seguem os formulários do município.
3. Nunca perder dado: tudo salva na hora, funciona sem internet e o backup é fácil.
4. Cada agente cuida da própria produção: o que vem de colega aparece separado e não entra na folha nem no painel.

## Accessibility & Inclusion

Leitura sob sol forte (contraste alto, texto grande), alvos de toque grandes para uso com uma mão, desempenho aceitável em celulares simples. Usuários com familiaridade variada com tecnologia.
