-- RDO: opção de mostrar no dia os compromissos da obra (visitas, vistorias, reuniões) e as tarefas
-- da obra concluídas (Agenda e Tarefas). Ligada por padrão; Configurações › Diário de obra.
alter table public.rdo_configuracoes
  add column agenda_tarefas boolean not null default true;
