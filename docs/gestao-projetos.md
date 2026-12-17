# Gestão de Projetos

Quadros Kanban por empreendimento (referências: Construflow para disciplinas, apontamentos de
compatibilização e revisões; Trello para listas e cartões arrastáveis).

## Onde aparece

- Tela de início: card "Gestão de Projetos" com os cartões abertos e atrasados do empreendimento atual.
- Menu do "+": opção "Gestão de Projetos". A barra de baixo não mudou (já está cheia).
- Rotas: `/projetos` (quadros e indicadores), `/projetos/$quadroId` (Kanban, Lista, Por disciplina;
  `?cartao=` abre o detalhe), `/projetos/disciplinas`, `/projetos/revisoes`.
- Integrações: "Criar apontamento" no visualizador BIM (cartão tipo apontamento com modelo, GlobalId,
  pavimento e atividade do elemento) e "Pendências de projeto" na tarefa do planejamento (alerta
  quando há apontamento crítico aberto).

## Banco (`20261211000100_gestao_projetos.sql`)

- `proj_disciplinas`, `proj_quadros`, `proj_listas`, `proj_cartoes`, `proj_checklist_itens`,
  `proj_comentarios` (com `mencoes uuid[]`), `proj_anexos`, `proj_historico`, `proj_revisoes`.
- `proj_criar_quadro(empreendimento, nome, descrição, 'padrao'|'compatibilizacao')`: cria o quadro com
  as listas do modelo (a última é a "lista de conclusão") e, no 1º quadro, as 10 disciplinas padrão.
- `proj_rebalancear(lista)`: renumera a ordem (1024, 2048…) quando as médias ficam apertadas.
- Triggers: `concluido_em` ao entrar/sair de lista de conclusão (também quando a lista muda de
  tipo); `proj_historico` na criação e em cada troca de lista; aprovar uma revisão marca a aprovada
  anterior do mesmo documento como "substituído".
- RLS: vê quem `pode_ver_empreendimento`; cartões, checklist, comentários e anexos qualquer membro
  cria e edita; quadros, listas, disciplinas, revisões e exclusão de cartões só admin/engenheiro;
  comentário, anexo e item de checklist também podem ser apagados por quem criou.
- Bucket privado `projetos`: `<empresa>/<empreendimento>/<cartão, "revisoes", "documentos" ou "miniaturas">/<arquivo>`.

## Arrastar e soltar (@dnd-kit, MIT)

- Mouse: arrasta depois de 6 px. Toque: toque longo (220 ms); o deslizar rápido rola as colunas.
- Teclado: Espaço pega, setas movem (inclusive para a lista ao lado), Espaço solta, Esc cancela,
  Enter abre o cartão. Anúncios para leitor de tela em português.
- Listas reordenáveis pela alça do cabeçalho (admin/engenheiro).
- A ordem gravada é a média entre os vizinhos visíveis; abaixo da folga mínima a lista é rebalanceada.
- O cartão arrastado (DragOverlay) não pode ter `rotate`/`scale`: o retângulo medido muda e a seta do
  teclado passa a "andar" dentro da mesma lista.

## Regras puras

`src/lib/projetos.ts` (testes em `src/test/projetos.test.ts`): ordem e rebalanceamento, status do
prazo, conclusão ao mover, aviso WIP, abertos por disciplina, lead time e cycle time (pelo
histórico), apontamentos abertos × resolvidos por semana, filtros, menções, cor de etiqueta e
revisão vigente.

## Visualizador de PDF (aba Documentos)

Biblioteca: **pdfjs-dist 5.x (Apache-2.0)**, versão "legacy" (celulares mais antigos), carregada só
no navegador e sob demanda; o worker é servido pelo Vite (`?url`). A exportação com marcações usa
**pdf-lib 1.17 (MIT)**, que desenha por cima do PDF original sem rasterizar (o arquivo no servidor
não muda). Nenhuma biblioteca GPL/AGPL ou paga.

- **Documentos** (`/projetos?aba=documentos`): PDFs das revisões (`proj_revisoes` com arquivo PDF)
  por disciplina, com miniatura da 1ª página, código, revisão vigente em destaque, anteriores
  esmaecidas, filtro por disciplina e status e busca. Envio de vários PDFs de uma vez (arrastar ou
  escolher), retomável (TUS, como no BIM); código e revisão vêm do nome do arquivo
  (`ARQ-001_R02.pdf`) e podem ser ajustados. Limite por arquivo: `VITE_PDF_LIMITE_MB` (padrão 200;
  o limite global de upload do Supabase também vale).
- **Visualizador** (`/projetos/documentos/$id`, `?pagina=`, `?marcacao=`): rolagem com miniaturas
  na lateral (computador), zoom (+/−, ajustar à largura/página, pinça no celular, Ctrl+roda),
  girar, tela cheia, busca de texto (quando o PDF tem camada de texto), ir para página, baixar o
  original. Desempenho: só as páginas perto da área visível são desenhadas, em canvas com
  resolução conforme o zoom até 16 M pixels por página; as que saem da tela liberam a memória.
- **Marcações** (`proj_pdf_marcacoes`): nuvem de revisão, retângulo, seta, texto e caneta livre,
  na cor da disciplina (ou outra da paleta), guardadas em coordenadas do PDF (não saem do lugar com
  zoom/rotação), com autor e data. Marca admin/engenheiro; altera/apaga o autor ou
  admin/engenheiro. No celular o visualizador é só leitura (zoom por pinça e lista); no tablet e no
  computador marca e cria apontamento.
- **Criar apontamento** a partir da marcação: cartão tipo apontamento com a disciplina do documento
  e `pdf_revisao_id`/`pdf_pagina`/`pdf_marcacao_id`; o cartão mostra "Abrir no PDF".
- **Comparar revisões** (`?comparar=<id>`): lado a lado com zoom e rolagem sincronizados, ou
  sobreposição com a diferença em cores (verde = só na revisão nova, bordô = só na anterior, cinza
  = igual), página a página.
- **Exportar**: PDF original com as marcações numeradas por cima e a lista de marcações e
  apontamentos (PDF no padrão dos relatórios).
- **Anexos PDF** dos cartões abrem no visualizador (`/projetos/anexo/$id`, só leitura).
- Regras puras em `src/lib/pdf-projetos.ts` (testes em `src/test/pdf-projetos.test.ts`);
  RLS em `src/test/db/projetos-pdf.test.ts`. Migration `20261226000100_proj_pdf.sql`.

- **Medir** (régua na barra verde, também no celular): escala da prancha (1:50) ou calibrada
  arrastando sobre uma cota conhecida e digitando o comprimento real; depois, arrastar entre dois
  pontos mostra a distância (m ou cm). A escala fica guardada no aparelho por documento
  (`localStorage`); as medidas não são gravadas. Medida aproximada, tirada do desenho: o aviso na
  tela pede para conferir com as cotas do projeto. A escala vale para o documento inteiro (pranchas
  com escalas diferentes por página precisam ser recalibradas).

- **Carregamento**: o PDF é baixado inteiro com a % na tela ("Baixando o PDF… 45% (9 MB de
  20 MB)", depois "Preparando as páginas…") e guardado no aparelho (Cache Storage, chave = caminho
  no Storage, que nunca muda). Reabrir, comparar e exportar usam a cópia do aparelho sem baixar; o
  arquivo recém-enviado já entra nela. Limites em `src/lib/pdf-projetos.ts`: acima de
  `LIMITE_BAIXAR_INTEIRO_MB` (150) o pdf.js lê por partes (Range); o cache guarda até
  `LIMITE_CACHE_MB` (500) e tira os usados há mais tempo. Sair da conta apaga a cópia
  (`src/lib/pdf-cache.ts`). O envio mostra "Conferindo o PDF…", depois "Enviando… 45% de 20 MB".

- **Arquivo repetido não entra**: ao pôr na lista, o aparelho calcula o SHA-256 de cada PDF
  (`impressaoDigital`) e recusa o que já foi enviado no empreendimento (mesmo conteúdo, ainda que
  com outro nome) ou que já está na lista. Envios antigos, sem a impressão, são comparados pelo
  nome e tamanho. Código + revisão repetidos aparecem em vermelho e travam o envio. Antes de subir,
  o envio confere de novo no banco; o índice único `proj_revisoes_mesmo_arquivo`
  (migration `20261227000100`) segura o resto. Também vale para a aba Revisões.
- **Excluir**: lixeira em cada cartão da aba Documentos (só a revisão vigente ou o documento
  inteiro), "Selecionar" para excluir vários de uma vez, e "Excluir" na barra do visualizador.
  Sempre com confirmação; apaga registro, arquivo, miniatura e a cópia no aparelho. As marcações
  vão junto; os apontamentos ficam, sem o vínculo com o PDF.
- Títulos, códigos e nomes de arquivo longos quebram linha (cartões, envio, visualizador) em vez
  de serem cortados com reticências.

- **Pastas na aba Documentos**: cada disciplina é uma pasta (abre e fecha; as vazias aparecem
  quando não há busca nem filtro). "Nova pasta" cria a disciplina (cor livre da paleta; o resto
  se completa na aba Disciplinas). No computador, arrastar o cartão para outra pasta muda a
  disciplina de todas as revisões do documento (`moverParaDisciplina`); arrastar PDFs do
  computador para uma pasta abre o envio com essa disciplina. No celular (e no teclado), o botão
  "Mover" do cartão e o "Mover" da seleção abrem a lista de pastas, com "Criar e mover".
  Vários de uma vez: em "Selecionar", "Marcar pasta" marca todos de uma pasta; arrastar um
  cartão marcado leva todos os marcados (selo "N documentos"), ou "Mover para pasta".
  Seleção em bloco: laço do mouse num espaço vazio entre os cartões (com Shift/Ctrl soma),
  Shift + clique (intervalo), Ctrl+A (todos os visíveis), Esc (sai); no celular, segurar o dedo
  num cartão abre a seleção com ele marcado.

- **Ver a prancha inteira**: na barra verde, "Ocultar marcações" (olho) esconde nuvens, setas,
  textos e a faixa de ferramentas (um selo "N marcações ocultas · mostrar" fica no canto) e
  "Recolher o painel" (tablet/computador) esconde a coluna de marcações e revisões; a prancha
  se ajusta de novo à largura. As duas escolhas ficam no aparelho para os próximos documentos.

Pendente / depois:

- **Papel de projetista**: o app ainda não tem esse papel; hoje enviam e marcam admin e engenheiro.
- Revisões enviadas antes (pela aba Revisões) não têm miniatura nem número de páginas: aparecem
  com o ícone até serem reenviadas.
