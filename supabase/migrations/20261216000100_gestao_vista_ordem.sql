-- Gestão à Vista: ordem das colunas por obra.
-- A ordem padrão é a do sequenciamento executivo (calculada no app); a gerência pode reordenar as
-- colunas da obra (arrastar) e "Restaurar padrão" (lista vazia). Fica em lp_configuracoes, a
-- configuração do Prazo por obra (lê quem vê a obra; grava admin/engenheiro, pela RLS que já existe).
-- gv_dados (link de TV) passa a devolver a mesma ordem e as antecessoras de cada atividade (para a
-- TV calcular a ordem de execução igual ao app).

alter table public.lp_configuracoes
  add column gv_ordem_colunas jsonb not null default '[]'::jsonb
    check (jsonb_typeof(gv_ordem_colunas) = 'array' and jsonb_array_length(gv_ordem_colunas) <= 1000);

create or replace function public.gv_dados(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  l public.gv_links;
  v_base uuid;
begin
  if p_token is null or length(p_token) < 32 then return null; end if;
  select * into l from public.gv_links
   where token = p_token and revogado_em is null and (expira_em is null or expira_em > now());
  if l.id is null or not public.modulo_liberado(l.empresa_id, 'gestao_vista') then return null; end if;
  select b.id into v_base from public.lp_linhas_base b
   where b.empreendimento_id = l.empreendimento_id order by b.criada_em desc limit 1;
  return jsonb_build_object(
    'empresa', (select e.nome from public.empresas e where e.id = l.empresa_id),
    'empreendimento', (select e.nome from public.empreendimentos e where e.id = l.empreendimento_id),
    'torre', l.torre,
    'nome', l.nome,
    'gerado_em', now(),
    'ordem_colunas', coalesce((select c.gv_ordem_colunas from public.lp_configuracoes c
                                where c.empreendimento_id = l.empreendimento_id), '[]'::jsonb),
    'sequencia', coalesce((
      select jsonb_agg(jsonb_build_object('codigo', a.codigo, 'nome', a.nome, 'frente', a.frente,
                                          'ordem', coalesce(f.ordem, 0) * 1000 + a.ordem,
                                          'frente_ordem', coalesce(f.ordem, 0), 'depende', a.depende)
                       order by f.ordem, a.ordem)
        from public.seq_atividades a
        left join public.seq_frentes f on f.empresa_id = a.empresa_id and f.id = a.frente
       where a.empresa_id = l.empresa_id and a.ativo), '[]'::jsonb),
    'itens', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', t.id, 'nome', t.nome, 'torre', t.torre, 'pavimento', t.pavimento,
               'atividade_chave', t.atividade_chave, 'codigo_sequencia', t.codigo_sequencia,
               'inicio', t.inicio, 'termino', t.termino, 'executado', t.executado,
               'peso', t.peso, 'concluida_em', t.concluida_em, 'ordem_eap', t.ordem_eap,
               'uid_externo', t.uid_externo,
               'inicio_real', (select min(a.data) from public.lp_avancos a where a.tarefa_id = t.id and a.executado > 0),
               'base_inicio', bt.inicio, 'base_fim', bt.fim))
        from public.lp_tarefas t
        left join public.lp_linha_base_tarefas bt on bt.linha_base_id = v_base and bt.tarefa_id = t.id
       where t.empreendimento_id = l.empreendimento_id and t.tipo <> 'resumo'
         and t.fora_do_cronograma_em is null and t.atividade_chave <> '' and t.pavimento <> ''
         and (l.torre = '' or t.torre = l.torre)), '[]'::jsonb)
  );
end $$;
revoke execute on function public.gv_dados(text) from public;
grant execute on function public.gv_dados(text) to anon, authenticated;
