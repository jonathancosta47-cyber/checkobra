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

## Etapa 2

- **Agenda** (aba Agenda): visões dia, semana, mês e lista (padrão no celular); minha agenda, da
  obra ou de uma equipe; prazos das tarefas na agenda (liga/desliga, vai para as preferências).
  No computador, arrastar o compromisso remarca (semana/dia: dia e hora; mês: o dia, mantendo a
  hora e a duração); os convidados internos são avisados e a sequência do .ics sobe. Repetições
  semanais são calculadas na tela (`ocorrencias` em `src/lib/agenda.ts`); só o evento original
  é arrastado.
- **Compromisso/reunião completos** (`FormEvento`): tipo, modelo de reunião, dia e horário ou dia
  inteiro, local, link, obra, pauta, repete toda semana (dias e "até"), lembretes, convidados da
  empresa (pessoas e equipes) e de fora (nome + e-mail). Aviso de conflito pelos horários ocupados
  dos convidados internos (`tar_ocupados`). Detalhe com a resposta de cada um e "Vou / Talvez /
  Não vou".
- **Reuniões e atas**: modelos (reunião de obra semanal, com projetistas, com cliente, de
  segurança) com pauta padrão. "Começar a ata" puxa: tarefas atrasadas da obra, restrições do
  Prazo (pendentes até a próxima semana) e atividades atrasadas do Prazo, e as pendências marcadas
  "para a próxima reunião". Presença pelos convidados (+ avulsos), anotações e decisões por
  assunto, itens de ação (o quê, responsável, prazo) que viram tarefas ao salvar (origem "ata",
  no quadro da obra; sem obra, no quadro pessoal) com o link de volta. Rascunho → enviar para
  revisão (confere presença, conteúdo e responsáveis) → aprovar (organizador ou gerência); ao
  aprovar, as pendências trazidas saem da fila. PDF da ata.
- **PDF da semana** (botão no "Hoje"): semana, recorte (obra, equipe ou pessoa); agenda dia a dia,
  concluídas (no prazo?), em andamento, atrasadas com dias de atraso, programadas para a próxima
  semana, reuniões com decisões e itens de ação, indicadores e tabela por equipe
  (`src/lib/semana-tarefas.ts` + `src/lib/tarefas-pdf.ts`, A4 retrato). Baixar ou compartilhar.
- Testes: `src/test/agenda-atas.test.ts` (regras), `src/test/tarefas-pdf.test.ts` (gera os dois
  PDFs; `ATA_PDF_SAIDA`/`SEMANA_PDF_SAIDA` gravam o arquivo), `src/test/agenda-telas.test.tsx`.

## Próximas etapas

3. E-mails (Edge Function existente), convite com .ics e resposta do externo, lembretes, resumo
   diário, preferências, envio e agendamento do PDF semanal, .ics privado por pessoa.
4. "Criar tarefa" nos outros módulos (com o link de volta) e compromissos/tarefas no RDO.
