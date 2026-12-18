-- Agenda e Tarefas: chave estrangeira direta da tarefa para o quadro. A tarefa já pertence ao
-- quadro da sua lista (FK composta para tar_listas), mas sem esta FK a API (PostgREST) não acha a
-- relação tar_tarefas → tar_quadros e a consulta "Minhas tarefas" (com o nome do quadro) falha com
-- "Could not find a relationship between 'tar_tarefas' and 'tar_quadros'".
alter table public.tar_tarefas
  add constraint tar_tarefas_quadro_fk foreign key (empresa_id, quadro_id)
    references public.tar_quadros (empresa_id, id) on delete cascade;
