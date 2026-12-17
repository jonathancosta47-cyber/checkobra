# Paleta de cores

Paleta da marca (Pantone → HEX). Os valores ficam em **`src/styles.css`** (tokens `--obra-*`, em
oklch, com o HEX no comentário) e, para PDFs, Three.js e páginas estáticas, em
**`src/lib/cores.ts`**. Componentes usam só as classes `obra-*`; nada de HEX solto.

| Papel       | Token                                                    | HEX                                                       | Onde                                                        |
| ----------- | -------------------------------------------------------- | --------------------------------------------------------- | ----------------------------------------------------------- |
| Marca       | `--obra-verde` (`obra-marca`)                            | `#173D32` (PANTONE 5535 C)                                | cabeçalho, barra inferior, menus, login, TV, faixa dos PDFs |
|             | `--obra-verde-claro`                                     | `#24503F`                                                 | hover/realce sobre o verde                                  |
| Ação        | `--obra-bordo` (`obra-acao`)                             | `#702B32` (PANTONE 7421 C)                                | botões principais, links, item selecionado, "+" central     |
|             | `--obra-bordo-escuro` (`obra-acao-forte`)                | `#4F1E23`                                                 | hover/pressionado                                           |
| Destaque    | `--obra-dourado` (`obra-destaque`)                       | `#B69A58` (PANTONE 7555 C)                                | logo, barrinha da aba ativa, ícones no verde, filetes       |
|             | `--obra-dourado-texto` (`obra-destaque-forte`)           | `#8A6F32`                                                 | texto dourado e barras/séries no fundo claro                |
|             | `--obra-dourado-claro`                                   | `#E3CD95`                                                 | rótulo ativo sobre o verde                                  |
| Superfícies | `--obra-fundo` / `--obra-superficie`                     | `#F7F4EE` / `#FFFFFF`                                     | página (creme) / cards                                      |
|             | `--obra-borda` / `--obra-coluna`                         | `#E2DACB` / `#ECE6DA`                                     | bordas / colunas de Kanban e zebra                          |
| Texto       | `--obra-texto` / `--obra-texto-suave`                    | `#1F2A24` / `#5E5A50`                                     |                                                             |
|             | sobre o verde                                            | `#FFFFFF` / inativo `#D5DED9`                             |                                                             |
| Status      | `--obra-ok` / `info` / `alerta` / `nc` / `neutro-status` | `#15803D` / `#1D4ED8` / `#B45309` / `#B91C1C` / `#6B7280` | sempre com texto ou ícone                                   |

Regras:

- **Dourado nunca é fundo de texto pequeno branco** (2,7:1, reprova).
- **Status não usa as cores da marca**: o vermelho de "atrasado" (`#B91C1C`) é mais vivo que o
  bordô, para não confundir ação com atraso.
- Os nomes antigos (`obra-laranja`, `obra-laranja-forte`, `obra-laranja-texto`, `obra-grafite`,
  `obra-suave`, `obra-bege`, `obra-card`) continuam como **apelidos** dos tokens novos; código novo
  usa `obra-acao`, `obra-marca`, `obra-destaque`, `obra-texto`, `obra-texto-suave`.
- Gráficos: as séries de dados mantêm a paleta própria (Linha de balanço, etiquetas, disciplinas);
  previsto × realizado usa verde × bordô.
- PDFs: faixa do cabeçalho verde com texto branco e filete dourado, títulos em bordô, cabeçalho de
  tabela verde, zebra creme. Em preto e branco o verde e o bordô viram cinza escuro com o texto
  branco legível.

## Contraste (WCAG 2.x AA)

Texto normal 4,5:1; ícones, componentes gráficos e texto grande 3:1. Conferido em
`src/test/cores.test.ts` (o teste falha se algum par cair abaixo do mínimo).

| Par                                       | Frente    | Fundo     | Contraste | Mínimo         | Resultado |
| ----------------------------------------- | --------- | --------- | --------- | -------------- | --------- |
| Texto no fundo creme                      | `#1F2A24` | `#F7F4EE` | 13,52:1   | texto 4,5      | passa     |
| Texto no card branco                      | `#1F2A24` | `#FFFFFF` | 14,84:1   | texto 4,5      | passa     |
| Texto suave no fundo creme                | `#5E5A50` | `#F7F4EE` | 6,26:1    | texto 4,5      | passa     |
| Texto suave no card branco                | `#5E5A50` | `#FFFFFF` | 6,88:1    | texto 4,5      | passa     |
| Texto suave na coluna do Kanban           | `#5E5A50` | `#ECE6DA` | 5,53:1    | texto 4,5      | passa     |
| Branco no verde (cabeçalho, barra)        | `#FFFFFF` | `#173D32` | 12,00:1   | texto 4,5      | passa     |
| Inativo da barra no verde                 | `#D5DED9` | `#173D32` | 8,73:1    | texto 4,5      | passa     |
| Ativo da barra (dourado claro) no verde   | `#E3CD95` | `#173D32` | 7,68:1    | texto 4,5      | passa     |
| Ativo da barra no realce verde            | `#E3CD95` | `#24503F` | 5,85:1    | texto 4,5      | passa     |
| Branco no realce verde (hover)            | `#FFFFFF` | `#24503F` | 9,15:1    | texto 4,5      | passa     |
| Branco no bordô (botões)                  | `#FFFFFF` | `#702B32` | 10,09:1   | texto 4,5      | passa     |
| Branco no bordô escuro (hover)            | `#FFFFFF` | `#4F1E23` | 13,61:1   | texto 4,5      | passa     |
| Bordô (links) no branco                   | `#702B32` | `#FFFFFF` | 10,09:1   | texto 4,5      | passa     |
| Bordô (links) no fundo creme              | `#702B32` | `#F7F4EE` | 9,19:1    | texto 4,5      | passa     |
| Dourado texto no branco                   | `#8A6F32` | `#FFFFFF` | 4,77:1    | texto 4,5      | passa     |
| Dourado (ícone/barrinha) no verde         | `#B69A58` | `#173D32` | 4,43:1    | ícone/grande 3 | passa     |
| Dourado escuro (barras e séries) no creme | `#8A6F32` | `#F7F4EE` | 4,35:1    | ícone/grande 3 | passa     |
| Dourado escuro (barra) na trilha da barra | `#8A6F32` | `#F4EEE1` | 4,13:1    | ícone/grande 3 | passa     |
| Verde (ícone) no dourado (logo)           | `#173D32` | `#B69A58` | 4,43:1    | ícone/grande 3 | passa     |
| Bordô (barra/série) no creme              | `#702B32` | `#F7F4EE` | 9,19:1    | ícone/grande 3 | passa     |
| Verde (série) no creme                    | `#173D32` | `#F7F4EE` | 10,93:1   | ícone/grande 3 | passa     |
| Borda de campo no branco                  | `#8C8578` | `#FFFFFF` | 3,66:1    | ícone/grande 3 | passa     |
| Ok no fundo do ok                         | `#15803D` | `#EEF7F1` | 4,59:1    | texto 4,5      | passa     |
| Info no fundo do info                     | `#1D4ED8` | `#E3EAFB` | 5,56:1    | texto 4,5      | passa     |
| Alerta no fundo do alerta                 | `#B45309` | `#FDF3E6` | 4,58:1    | texto 4,5      | passa     |
| Erro no fundo do erro                     | `#B91C1C` | `#F9E5E5` | 5,35:1    | texto 4,5      | passa     |
| Branco na barra de status ok (Gantt)      | `#FFFFFF` | `#15803D` | 5,02:1    | texto 4,5      | passa     |
| Branco na barra de status info            | `#FFFFFF` | `#1D4ED8` | 6,70:1    | texto 4,5      | passa     |
| Branco na barra de status alerta          | `#FFFFFF` | `#B45309` | 5,02:1    | texto 4,5      | passa     |
| Branco na barra de status erro            | `#FFFFFF` | `#B91C1C` | 6,47:1    | texto 4,5      | passa     |
| Neutro no branco                          | `#6B7280` | `#FFFFFF` | 4,83:1    | texto 4,5      | passa     |

Ajustes feitos para passar: fundos claros de "ok" (`#EEF7F1`) e "alerta" (`#FDF3E6`) ficaram mais
claros que o primeiro rascunho (com `#E6F2EA`/`#FBEEDC` davam 4,36 e 4,39); barras de progresso e
séries douradas no fundo claro usam o dourado escuro `#8A6F32` (o dourado `#B69A58` no creme dá
2,47:1).
