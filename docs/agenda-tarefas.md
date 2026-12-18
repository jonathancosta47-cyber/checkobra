# Agenda e Tarefas

Quadro de gestão das tarefas administrativas da equipe da obra (`/tarefas`, módulo `tarefas`).

## Etapa 1 (no ar no banco; telas nesta branch)

- **Banco** (`supabase/migrations/20261228000100_agenda_tarefas.sql`, prefixo `tar_`): equipes e
  membros, quadros (obra, equipe, pessoal) e listas (A fazer, Em andamento, Aguardando
  terceiros, Em revisão, Concluído), tarefas, checklist, comentários com @menção, anexos (bucket
  privado `tarefas`), histórico (trigger), pendências, agenda (eventos e participantes internos e
  externos), atas e itens de ação, notificações e preferências. Já cria as tabelas das próximas
  etapas.
- **Quem vê**: quadro da obra = quem vê o empreendimento; da equipe = membros, líder e gerência;
  pessoal = só o dono. Tarefa privada: só o responsável, os seguidores e quem criou; o responsável
  e os seguidores sempre veem as suas ("Todas as minhas tarefas"). Convidado externo não tem
  acesso: responde só pelo token (`tar_convite_por_token`, `tar_responder_convite_externo`).
- **Notificações no app** (sino no cabeçalho), criadas por trigger: tarefa atribuída a mim ou à
  minha equipe, responsável/prazo alterado, concluída (para o solicitante), @menção, convite,
  reunião remarcada/cancelada, resposta ao convite. Nunca para quem fez a ação. O e-mail sai
  depois (etapa 3) lendo `tar_notificacoes` (coluna `email_enviado_em`).
- **Regras puras**: `src/lib/tarefas.ts` (status pelo prazo e hora em Brasília, dias de atraso,
  recorrência diária/semanal em dias/mensal com "só dias úteis" e "até", filtros, "Hoje", carga
  por pessoa, indicadores, linhas do Excel). Testes em `src/test/tarefas.test.ts`; RLS em
  `src/test/db/agenda-tarefas.test.ts`.
- **Telas**: Hoje (compromissos, atrasadas, hoje, semana, caixa de entrada, reuniões com ata
  pendente, botões + Tarefa / + Pendência / + Compromisso), Kanban (quadro da obra, da equipe,
  pessoal ou todas as minhas; visões Kanban, Lista com Excel e Calendário; filtros), Pendências
  (texto, foto, áudio; virar tarefa, compromisso, próxima reunião ou arquivar), Equipes (cadastro,
  membros, carga de trabalho e redistribuição). Card na Início e opção no menu do "+".
- **Reaproveitado**: `QuadroKanban` e as seções do cartão (`src/components/cartao/SecoesCartao.tsx`:
  checklist, anexos, comentários), agora usadas também pelos Projetos.
- Tarefa recorrente: ao concluir, a próxima é criada na primeira lista do quadro com o novo prazo.
  "Só dias úteis" pula sábado e domingo (feriados ainda não entram).

## Próximas etapas

2. Agenda (dia, semana, mês, lista no celular; arrastar para remarcar), reuniões e atas (modelos,
   itens puxados do Prazo e das pendências, aprovação, PDF), PDF da semana.
3. E-mails (Edge Function existente), convite com .ics e resposta do externo, lembretes, resumo
   diário, preferências, envio e agendamento do PDF semanal, .ics privado por pessoa.
4. "Criar tarefa" nos outros módulos (com o link de volta) e compromissos/tarefas no RDO.
