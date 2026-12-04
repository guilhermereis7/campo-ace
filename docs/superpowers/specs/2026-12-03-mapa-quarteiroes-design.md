# Campo ACE v2 — Mapa do bairro, cadastro de imóveis e indicadores — Design

Data: 2026-12-03 · Demanda: Guilherme (ACE, bairro Rondônia, Novo Hamburgo/RS)
Base: app v1 publicado em https://guilhermereis7.github.io/campo-ace/ (design v1: `Design app agente de endemias.md`).

## 1. Intenção e porquê

Na v1 o agente digita quarteirão, rua e número de cada casa. Na v2 **o trabalho parte do mapa do bairro**: o agente abre o mapa (satélite), toca no quarteirão e registra os imóveis daquele quarteirão escolhendo a rua numa lista. Cada imóvel passa a ter **cadastro permanente** e **histórico de visitas**, o que permite, pela primeira vez, ver indicadores por imóvel e por quarteirão (limpeza, segurança, moradores, fechados, recusas, amostras, tempo estimado) — coisas que a folha de papel não tem.

A folha oficial (FAD 01) continua obrigatória; a tela "passar a limpo" da v1 continua existindo e é alimentada pelas visitas.

Sucesso: registrar um imóvel já cadastrado leva poucos toques (tocar no imóvel → situação → depósitos), quase nada é digitado, e o agente enxerga no mapa quais quarteirões e imóveis são difíceis, sujos ou costumam estar fechados.

## 2. Objetivos, não-objetivos, anti-objetivos

**Objetivos**
1. **Pacote do bairro**: o bairro do agente (Rondônia, cód. 00034, estrato 6) com os 72 quarteirões do croqui oficial (número + quantidade de imóveis), contornos e ruas de cada quarteirão, utilizável offline; satélite por baixo quando houver sinal (11b).
2. **Ferramenta de ajuste no app**: corrigir contorno de quarteirão, número e quantidade; criar quarteirão; incluir rua que não está no mapa.
3. **Fluxo de registro a partir do mapa** (seção 5).
4. **Cadastro de imóvel + histórico de visitas** (seção 4).
5. **Notas 1–5**: limpeza, segurança, moradores; dificuldade do quarteirão.
6. **Painel do quarteirão** com indicadores e **filtro de período** reutilizável.
7. **Mapa colorido** por limpeza / segurança / moradores (imóveis e quarteirões, degradê vermelho 1 → branco 3 → verde 5).
8. **Troca por arquivo**: exportar/importar o bairro completo (mapa + imóveis + histórico).
9. Aba **Amostras** reservada (vazia por enquanto) para os dados da folha de informações da amostra.

**Não-objetivos (agora)**
- Servidor, login, sincronização ou mapa único da equipe. Cada agente tem o próprio arquivo e o próprio mapa.
- Usar mapa, endereços ou API do Google (ver 3). Fica só o link "abrir no Google Maps" de um ponto.
- Importar o croqui PDF dentro do app: o pacote do bairro é preparado fora do app pelo builder, uma vez por bairro.
- Dados do laboratório (resultado das amostras), R-Recuperação, perifocal/adulticida.

**Anti-objetivos**
- Ficar mais lento que o papel na rua (digitação, muitos toques, teclado sem necessidade).
- Perder registros (sem sinal, app fechado, bateria).
- Depender de sinal na rua: mapa, satélite e ruas do bairro precisam funcionar offline depois de baixados.
- Passar a limpo em ordem diferente da folha.

## 3. Restrições

- PWA estática (GitHub Pages), custo zero, pt-BR, Android e iPhone, uma mão, sol forte. Mantém a stack da v1 (JS puro, IndexedDB, Leaflet, service worker).
- **Google**: os termos proíbem guardar nomes de ruas/endereços vindos do Google e usar o mapa do Google offline. Por isso ruas vêm do OpenStreetMap.
- Satélite: verificado em 2026-12-03 que **não há fonte gratuita que permita guardar a imagem no aparelho**: os termos da Esri (World Imagery) só permitem uso offline dentro de software Esri e proíbem baixar tiles em lote; Google, Bing e Mapbox também não permitem fora dos SDKs deles. A Esri permite usar a imagem para **traçar** feições. Nenhuma ortofoto aberta de Novo Hamburgo foi encontrada. Decisão sobre isso: seção 11b.
- OSM: respeitar a política de tiles (download limitado à área do bairro) e a política do Overpass (consulta única ao montar o pacote, não no celular).
- Dados de cada agente ficam só no celular dele; backup/troca por arquivo.

## 4. Modelo de dados (o que precisa existir)

- **Bairro**: nome, código da localidade (00034), estrato, município (13409). Um por arquivo. Código e nome da localidade da folha saem daqui (não são digitados no dia).
- **Quarteirão**: número (texto, aceita "40_1"), quantidade de imóveis do croqui (pode ser "?"), contorno (polígono), ruas que o cercam, dificuldade (fácil / normal / difícil / muito difícil), situação por ciclo (não iniciado / em andamento / concluído + data, como na v1).
- **Rua**: nome, geometria (do OSM) ou só nome (rua incluída à mão, exceção).
- **Imóvel**: quarteirão, rua, nº, seq, compl, tipo (R, C, TB, PE, O), posição, nota de segurança 1–5 com motivos (íngreme, cachorro, perigoso, outro), nota de moradores 1–5, observação. Cadastrado uma vez; editável.
- **Visita** (substitui a "linha" da v1): imóvel, data e hora, agente, atividade, M/T, situação (fechado / recusa / inspecionado), depósitos A1…E, amostras (lista de números), depósitos eliminados, tratado (mecânico: qtde dep.; larvicida: qtde dep. e gramas), nota de limpeza 1–5, "o que foi encontrado" (texto livre).
- **Dia**: data, ciclo/ano, atividade. Atividades: **2-LI+T, 3-PE, 6-PVE** (só essas).
- **Configuração**: nome do agente, linhas por folha (18), próximo nº de amostra.

Contadores do imóvel (visitas, fechados, recusas) são **calculados** do histórico, não guardados.

## 5. Fluxo de trabalho

1. **Início do dia**: data (hoje), ciclo/ano, atividade (2-LI+T, 3-PE, 6-PVE). Localidade vem do bairro. "Folha nº" é calculada (blocos de 18 linhas).
2. **Mapa do bairro** (tela principal de campo): satélite + contornos dos quarteirões com o número. Tocar num quarteirão abre o **cartão do quarteirão** (seção 6) com o botão **"Trabalhar neste quarteirão"**.
3. **Lista do quarteirão**: imóveis cadastrados naquele quarteirão (ordenados por rua e nº), com marca dos já visitados no dia/ciclo, e o botão **"Novo imóvel"**. Tocar num imóvel cadastrado abre a visita já com rua/nº/seq/compl/tipo preenchidos.
4. **Novo imóvel**:
   - **Rua**: escolher numa lista com as ruas daquele quarteirão; digitar filtra/autocompleta ("Be" → Bento Gonçalves). Texto livre só para rua que não está no mapa (fica guardada como rua do quarteirão).
   - **Nº**.
   - **Seq / Compl** (regra de Guilherme): endereço sem seq/compl é o principal. Se o mesmo rua+nº já existe, o imóvel novo é uma sequência (calçada, casas em condomínio) ou um complemento, e os números seguem **em ordem**: só pode existir o 2 depois do 1, o 3 depois do 2. *Chamada do Claude*: o app pergunta "Sequência ou complemento?" e preenche o próximo número sozinho; não dá para pular.
   - **Tipo**: lista com letra e significado (R Residencial, C Comércio, TB Terreno baldio, PE Ponto estratégico, O Outro).
   - Posição: GPS no momento do cadastro (sem travar, como na v1), ajustável no mapa.
5. **Visita** (cadastro novo ou imóvel existente):
   - **Situação** — o mais importante: **Fechado** ou **Recusado** grava a visita com um toque e volta para a lista do quarteirão. **Inspecionar** abre o resto.
   - **Depósitos**: contadores [−] n [+] A1, A2, B, C, D1, D2, E, com legenda.
   - **Amostra**: mostra o próximo nº da sequência contínua; cada [+] vincula mais uma amostra ao imóvel. Ao final mostra inicial e final (iguais se uma só). Qtde. de tubitos = nº de amostras (*chamada do Claude*).
   - **Tratamento**: depósitos eliminados [−][+]; caixa **Imóvel tratado**; marcada, abre **Mecânico** (caixa → qtde dep. tratados [−][+]) e **Larvicida** (caixa → qtde dep. tratados [−][+] e gramas [−][+] de 0,5 em 0,5).
   - **Notas**: limpeza 1–5 (da visita); segurança e moradores (do imóvel, pré-preenchidas com o valor atual, editáveis). "O que foi encontrado" (texto opcional).
   - Automáticos como na v1: M/T pelo relógio, visita N, imóvel inspecionado quando situação = inspecionar.
   - Depois de salvar, volta para a lista do mesmo quarteirão.
6. **Passar a limpo**: igual à v1, com uma linha por visita do dia, na ordem da folha.

## 6. Cartão / painel do quarteirão

Esboço de Guilherme (Excalidraw sobre o croqui): ao tocar no quarteirão 37 abre um cartão com:
`Q37 · Imóveis: 492 (R, C, TB, O, PE) · Segurança 4,2 · Limpeza 3,7 · Moradores 4,3 · Tempo estimado: 3 h 30 min` (notas com cor e estrelas).

Conteúdo:
- Imóveis: quantidade do croqui e quantidade cadastrada; por tipo (dos cadastrados).
- Médias de segurança, limpeza e moradores dos imóveis do quarteirão (cor + estrelas na escala 1–5).
- Fechados, recusas, visitas e amostras coletadas **no período do filtro**.
- Dificuldade (marcada à mão).
- **Visitas prováveis** e **tempo estimado** (*chamada do Claude*): o app anota a hora de cada visita salva; tempo médio por imóvel (inspecionado vs fechado) × imóveis do quarteirão, ponderado pela taxa histórica de fechados/recusas de cada imóvel. Sem histórico suficiente, mostra "sem dados".
- Situação no ciclo e botão concluir/reabrir (v1).
- Botões de visualização: **Limpeza / Segurança / Moradores** pintam o mapa (imóveis e quarteirões) no degradê vermelho (1) → branco (3) → verde (5).

## 7. Filtro de período

Componente único usado no painel do quarteirão, no mapa e no histórico: **últimos 30 dias, 3 meses, 6 meses, 1 ano, ou um dia específico**.

## 8. Pacote do bairro (preparado pelo builder)

Entrada: o croqui oficial em PDF vetorial (Illustrator; `RONDÔNIA_2023 RG.pdf`). Fatos verificados: 1 página A4; 72 rótulos de quarteirão no formato `nº/qtde` (2 com "?": 40_1 e 19_1; soma 5.380 imóveis); nomes de ruas como texto posicionado; **sem polígonos fechados** (os quarteirões são formados pelas linhas das ruas); desenho esquemático, aproximadamente em escala.

Abordagem escolhida (B): ler rótulos e posições do PDF; georreferenciar o croqui por pontos de controle em cruzamentos; gerar contornos a partir da malha viária do OSM (faces entre ruas) e associar cada rótulo ao contorno que o contém; trazer as ruas que cercam cada contorno. Onde o OSM divide diferente do croqui (ex.: 37/492 provavelmente cortado em vários), o builder corrige antes de entregar, e o agente corrige no app com a ferramenta de ajuste (A). Saída: um arquivo do bairro que o app importa.

Para colegas: o agente envia o croqui do bairro dele e o builder prepara o arquivo. Importação do PDF pelo próprio agente fica para depois.

## 9. Abordagens consideradas

- **A — Croqui sobre o satélite, contorno à mão**: preciso, mas 72 quarteirões para contornar.
- **B — Importação automática do croqui + correção (escolhida por Guilherme)**: menor esforço do agente; trabalho do builder uma vez por bairro.
- **C — Desenhar do zero no satélite**: descartada; o croqui existe.
- Decisão: **B, com a ferramenta de ajuste de A dentro do app.**
- Mapa do Google dentro do app: descartado (chave com cartão, sem offline, termos proíbem guardar dados).

## 10. Decidido por Guilherme

- Cada agente com o próprio arquivo e o próprio mapa; troca por arquivo; sem vínculo entre agentes.
- Satélite; quarteirões traçados no mapa com quantidade de imóveis; imóveis extras que o mapa não mostra podem ser incluídos.
- Registro começa pelo mapa → quarteirão; rua escolhida da lista do quarteirão, com autocompletar; rua fora do mapa é exceção digitada.
- Código e nome da localidade presos ao bairro. Atividades: 2-LI+T, 3-PE, 6-PVE.
- Seq/compl: sem número = principal; números em ordem, sem pular.
- Tipo com lista letra + significado.
- Fechado/Recusado gravam e voltam à lista com um toque.
- Fluxo da visita: depósitos (contadores) → amostra (+ vincula número ao endereço; mostra inicial/final; tubitos) → tratamento (eliminados; tratado → mecânico / larvicida com gramas de 0,5 em 0,5).
- Amostras vinculadas ao endereço (não ao tipo de depósito). Aba reservada para a folha de informações da amostra.
- Histórico por imóvel: visitas, data, agente, o que foi encontrado, nota de limpeza; contagem de fechados, recusas e visitas.
- Notas 1–5: limpeza, segurança (facilidade: íngreme, cachorro, perigoso); cores verde 5 / branco 3 / vermelho 1 em degradê; médias por quarteirão; dificuldade do quarteirão (fácil, normal, difícil, muito difícil).
- Painel do quarteirão estilo BI (esboço do Q37), com tempo estimado e visitas prováveis.
- Filtro de período: 30 dias, 3 meses, 6 meses, 1 ano, dia específico; usado em vários lugares.
- Caminho B com ferramenta de A. Croqui de Rondônia como base.

## 11. Chamadas do Claude — conferidas por Guilherme em 2026-12-03

- Nota **Moradores** = como os moradores recebem o agente, 1–5, guardada no imóvel. ✔
- Limpeza é da visita. A cor do imóvel tem **dois modos, à escolha no mapa**: visita mais recente no período, ou **média** de todas as visitas no período (correção de Guilherme). ✔
- Segurança e moradores são do imóvel (atualizáveis em qualquer visita). ✔
- Seq/compl: o app pergunta "Sequência ou complemento?" e numera sozinho. ✔
- Qtde. de tubitos = nº de amostras do imóvel na visita. ✔
- Depois de salvar, volta à lista do mesmo quarteirão. ✔
- Tempo estimado = tempo médio por imóvel (hora de cada visita salva), ajustado pelo histórico de fechados/recusas de cada imóvel (seção 6). ✔
- **"Imóveis trabalhados por tipo" no verso conta todos os imóveis, inclusive fechados e recusados** (correção de Guilherme; a v1 conta errado e deve ser corrigida já na primeira entrega). ✔
- Dados da v1 já gravados no celular são convertidos (cada linha vira imóvel + visita), sem perder nada. Linhas com o mesmo endereço viram o mesmo imóvel. Quarteirões da v1 que não casarem com um contorno do pacote ficam como "quarteirão sem contorno" até serem desenhados ou ligados.
- **Importar arquivo do bairro mescla, nunca substitui**: imóveis, visitas e notas já no celular são mantidos; um pacote corrigido (contornos melhores, Q37 dividido) atualiza só o mapa. Para isso, quarteirões, imóveis e visitas têm identificador estável. A restauração de backup completo (substituir tudo) continua existindo como opção separada e confirmada.
- Todo registro guarda o bairro a que pertence; o app mostra um bairro por vez. Trocar entre bairros no mesmo celular fica para depois, sem mudar os dados.
- Sem pacote do bairro, o app continua usável: o agente cria quarteirões desenhando no mapa (ferramenta de ajuste) e registra normalmente.

## 11b. Revisão independente — respondido

- **Satélite só com sinal (decidido por Guilherme)**: com internet, o satélite aparece por baixo (usado para ajustar contornos e posicionar imóveis). Sem sinal, o fundo é o mapa de ruas OSM baixado da área do bairro. Quarteirões, ruas, imóveis e cores por nota são dados do arquivo do bairro e funcionam sempre offline. Ortofoto da prefeitura fica como melhoria futura, se for liberada.

## 12. Deixado ao builder

Estrutura do código e divisão em entregas; formato do arquivo do bairro e do backup; método de georreferenciamento e de geração dos contornos; provedor de satélite online (com atribuição); estratégia de cache offline e limite de área; visual das telas além do esboço; ferramenta de edição de polígono (tocar nos cantos / arrastar vértices).
