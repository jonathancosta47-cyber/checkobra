# Gestão de Suprimentos

A obra direciona demandas de compra ao setor de suprimentos: quadro Kanban único da empresa, com
responsável (comprador), lead time de compra, cotações, pedido, entregas, anexos, comentários,
histórico e e-mails.

## Onde aparece

- Tela de início: card "Gestão de Suprimentos" (abertas, a pedir na semana, atrasadas) ao lado do
  card de Gestão de Projetos. Suprimentos e admin veem todas as obras; os demais, a obra atual.
- Menu do "+": "Gestão de Suprimentos". A barra de baixo não mudou.
- `/suprimentos`: Kanban | Lista (exporta Excel) | Calendário de necessidades. `?demanda=<id>`
  abre o detalhe; `?nova=1&tarefa=<id>` abre o formulário a partir de uma tarefa.
- `/configuracoes/suprimentos`: lead times, folga, dias corridos/úteis, avisos, e-mail do setor e
  quem é comprador (admin).
- Tarefa do Planejar: seção "Suprimentos" com as demandas ligadas e o botão "Pedir material para
  esta tarefa".

## Papéis

- Novo papel `suprimentos` (comprador). O admin define em Configurações › Suprimentos (só para
  quem é inspetor; admin e engenheiro continuam como estão).
- Obra (quem vê o empreendimento: admin, engenheiro, inspetor membro): cria demandas, edita as suas
  (o engenheiro edita todas da obra), comenta e anexa.
- Suprimentos e admin: veem todas as demandas da empresa, movem os cartões, escolhem o responsável,
  cotam, emitem pedido e alteram lead times e configurações. O trigger recusa (42501) se outra
  pessoa tentar mudar lista, pedido, fornecedor, valor comprado, responsável ou entrega.

## Banco

- `20261212000100_papel_suprimentos.sql` (enum) e `20261212000200_gestao_suprimentos.sql`.
- `sup_preparar()`: no 1º acesso cria `sup_config`, os 9 lead times padrão (com palavras-chave para
  sugerir a categoria) e o quadro com as 7 listas (etapas `nova`, `cotacao`, `aprovacao`, `pedido`,
  `transito`, `entregue` = conclusão, `cancelada`).
- Ao entrar em "Pedido emitido" (ou adiante) a data do pedido é preenchida; em "Entregue", a data de
  entrega e a conclusão; voltar de "Entregue" limpa a entrega.
- `lp_restricoes.sup_demanda_id` + `sup_sincronizar_restricoes()`: pedido ou entrega atrasados abrem
  uma restrição "Material" na tarefa ligada; entregue/cancelada/em dia conclui. Roda a cada mudança
  de demanda (pela tela) e no aviso diário.
- Bucket privado `suprimentos`.

## E-mail (Edge Function `enviar-email-suprimentos`)

- Montagem dos e-mails em `supabase/functions/_shared/suprimentos-email.ts` (testada no vitest).
- `verify_jwt = false` (config.toml): a função valida a sessão de quem chamou e lê a demanda com
  RLS; o aviso diário entra com o cabeçalho `x-cron-secret`.
- Secrets: `RESEND_API_KEY`, `EMAIL_REMETENTE`, `SUP_CRON_SECRET` e, opcional, `APP_URL`.
- Sem a chave, a função responde "Envio de e-mail não configurado" e grava a tentativa em
  `sup_envios_email` (status `falhou`). O responsável escolhido é gravado mesmo assim.
- Agendamento diário: `supabase/sql/agendar-avisos-suprimentos.sql` (rodar uma vez no SQL Editor).

## Regras puras

`src/lib/suprimentos.ts` (testes em `src/test/suprimentos.test.ts`): lead time (insumo, depois
categoria, depois padrão), categoria sugerida, data limite (corridos ou úteis com feriados),
sugestão pelo planejamento, situação, linha de lead time, indicadores, filtros, calendário e linhas
do Excel.
