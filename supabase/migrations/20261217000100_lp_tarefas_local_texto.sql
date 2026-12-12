-- Texto do lote/local como veio no cronograma importado (coluna "Lote" ou "Local" da planilha,
-- campo personalizado Lote/Pavimento do MS Project). Fica guardado para a tela Vínculos mostrar e
-- ajudar a achar os locais que não foram reconhecidos sozinhos. Só admin/engenheiro alteram.

alter table public.lp_tarefas
  add column local_texto text not null default '' check (length(local_texto) <= 200);

-- quem não é admin/engenheiro continua sem mexer na programação (agora também no texto do lote)
create or replace function public.lp_tarefas_campos_do_campo() returns trigger
language plpgsql set search_path = '' as $$
begin
  if public.tem_papel('admin_empresa', 'engenheiro') then return new; end if;
  if (new.empreendimento_id, new.local_id, new.empreiteiro_id, new.agrupador, new.pacote, new.nome, new.inicio, new.termino, new.peso, new.codigo_sequencia, new.origem, new.importacao_id, new.pai_id, new.ordem_eap, new.tipo, new.duracao_dias, new.uid_externo, new.torre, new.pavimento, new.atividade_chave, new.chave_manual, new.fora_do_cronograma_em, new.local_texto)
     is distinct from
     (old.empreendimento_id, old.local_id, old.empreiteiro_id, old.agrupador, old.pacote, old.nome, old.inicio, old.termino, old.peso, old.codigo_sequencia, old.origem, old.importacao_id, old.pai_id, old.ordem_eap, old.tipo, old.duracao_dias, old.uid_externo, old.torre, old.pavimento, old.atividade_chave, old.chave_manual, old.fora_do_cronograma_em, old.local_texto) then
    raise exception 'Somente admin ou engenheiro alteram a programação da tarefa' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function public.lp_tarefas_campos_do_campo() from public, anon, authenticated;
