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
- Bucket privado `projetos`: `<empresa>/<empreendimento>/<cartão ou "revisoes">/<arquivo>`.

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
