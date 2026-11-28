-- Last Planner — ligação da tarefa com a atividade do sequenciamento executivo padrão
-- (ex.: 'ap.emboco-int'). Vazio = tarefa avulsa. Usado para mostrar as antecessoras da tarefa.
alter table public.lp_tarefas add column codigo_sequencia text not null default '';
create index lp_tarefas_sequencia on public.lp_tarefas (empresa_id, empreendimento_id, codigo_sequencia) where codigo_sequencia <> '';

-- quem não é admin/engenheiro também não muda a atividade de origem
create or replace function public.lp_tarefas_campos_do_campo() returns trigger
language plpgsql set search_path = '' as $$
begin
  if public.tem_papel('admin_empresa', 'engenheiro') then return new; end if;
  if (new.empreendimento_id, new.local_id, new.empreiteiro_id, new.agrupador, new.pacote, new.nome, new.inicio, new.termino, new.peso, new.codigo_sequencia)
     is distinct from
     (old.empreendimento_id, old.local_id, old.empreiteiro_id, old.agrupador, old.pacote, old.nome, old.inicio, old.termino, old.peso, old.codigo_sequencia) then
    raise exception 'Somente admin ou engenheiro alteram a programação da tarefa' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function public.lp_tarefas_campos_do_campo() from public, anon, authenticated;
