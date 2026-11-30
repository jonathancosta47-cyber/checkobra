-- Sequenciamento executivo editável por empresa (parte 4 de Orçamento, Insumos e Sequenciamento).
--  • seq_frentes e seq_atividades: a versão da empresa. Sem linhas = a empresa usa o padrão TH que está
--    no código (src/lib/sequenciamento-padrao.ts); a primeira edição grava a cópia inteira.
--  • Atividade não é apagada (só desativada): o código fica reservado para sempre e os códigos já
--    usados (lp_tarefas, modelos_fvs, orcamento_itens, at_chamados) continuam válidos.
--  • salvar_sequenciamento(frentes, atividades): grava a versão inteira numa transação; recusa
--    atividade sumindo (precisa vir desativada), antecessora inexistente e ciclo.

create table public.seq_frentes (
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  id text not null check (id ~ '^[a-z0-9_]{2,40}$'),
  nome text not null check (length(trim(nome)) > 0),
  descricao text not null default '',
  por_pavimento boolean not null default false,
  ordem integer not null default 0,
  ativo boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (empresa_id, id)
);

create table public.seq_atividades (
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  codigo text not null check (codigo ~ '^[a-z0-9_]+\.[a-z0-9-]+$'),
  frente text not null,
  nome text not null check (length(trim(nome)) > 0),
  ordem integer not null default 0,
  depende text[] not null default '{}',
  dias integer not null default 5 check (dias between 0 and 365),
  nota text not null default '',
  ativo boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (empresa_id, codigo),
  foreign key (empresa_id, frente) references public.seq_frentes (empresa_id, id) on update cascade
);
create index seq_atividades_frente on public.seq_atividades (empresa_id, frente, ordem);

do $$
declare t text;
begin
  foreach t in array array['seq_frentes', 'seq_atividades'] loop
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %1$s_ver on public.%1$I for select to authenticated
                      using (empresa_id = (select public.minha_empresa_id()))', t);
    execute format('create policy %1$s_gerir on public.%1$I for all to authenticated
                      using (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel(''admin_empresa'', ''engenheiro'')))
                      with check (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel(''admin_empresa'', ''engenheiro'')))', t);
  end loop;
end $$;

-- Grava a versão inteira da empresa (com as permissões de quem chama).
-- p_frentes: [{id, nome, descricao, por_pavimento, ordem, ativo}]
-- p_atividades: [{codigo, frente, nome, ordem, depende[], dias, nota, ativo}]
create function public.salvar_sequenciamento(p_frentes jsonb, p_atividades jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  v_empresa uuid := public.minha_empresa_id();
  v_faltando text;
  v_ruim text;
  v_ciclo boolean;
  v_saidas integer;
begin
  if v_empresa is null or not public.tem_papel('admin_empresa', 'engenheiro') then
    raise exception 'Só admin e engenheiro editam o sequenciamento' using errcode = '42501';
  end if;

  create temporary table novas_atividades on commit drop as
    select a.codigo, a.frente, a.nome, a.ordem, coalesce(a.depende, '{}') as depende,
           coalesce(a.dias, 5) as dias, coalesce(a.nota, '') as nota, coalesce(a.ativo, true) as ativo
      from jsonb_to_recordset(p_atividades)
           as a(codigo text, frente text, nome text, ordem integer, depende text[], dias integer, nota text, ativo boolean);

  -- nenhuma atividade já gravada pode sumir (código reservado): só desativar
  select string_agg(s.codigo, ', ') into v_faltando
    from public.seq_atividades s
   where s.empresa_id = v_empresa and not exists (select 1 from novas_atividades n where n.codigo = s.codigo);
  if v_faltando is not null then
    raise exception 'Atividades não podem ser apagadas, só desativadas: %', v_faltando using errcode = '23514';
  end if;

  -- antecessoras precisam existir
  select string_agg(distinct d, ', ') into v_ruim
    from novas_atividades n, unnest(n.depende) d
   where not exists (select 1 from novas_atividades x where x.codigo = d);
  if v_ruim is not null then
    raise exception 'Antecessora inexistente: %', v_ruim using errcode = '23514';
  end if;

  -- sem ciclo: tira em rodadas as atividades cujas antecessoras já saíram; se sobrar alguma sem
  -- poder sair, há ciclo
  create temporary table pendentes on commit drop as select codigo, depende from novas_atividades;
  loop
    delete from pendentes p
     where not exists (select 1 from unnest(p.depende) d join pendentes q on q.codigo = d);
    get diagnostics v_saidas = row_count;
    exit when v_saidas = 0;
  end loop;
  select exists (select 1 from pendentes) into v_ciclo;
  if v_ciclo then
    raise exception 'Ciclo nas antecessoras' using errcode = '23514';
  end if;

  delete from public.seq_atividades where empresa_id = v_empresa;
  delete from public.seq_frentes f
   where f.empresa_id = v_empresa
     and not exists (select 1 from jsonb_to_recordset(p_frentes) as x(id text) where x.id = f.id);
  insert into public.seq_frentes (empresa_id, id, nome, descricao, por_pavimento, ordem, ativo)
  select v_empresa, x.id, x.nome, coalesce(x.descricao, ''), coalesce(x.por_pavimento, false),
         coalesce(x.ordem, 0), coalesce(x.ativo, true)
    from jsonb_to_recordset(p_frentes)
         as x(id text, nome text, descricao text, por_pavimento boolean, ordem integer, ativo boolean)
  on conflict (empresa_id, id) do update
    set nome = excluded.nome, descricao = excluded.descricao, por_pavimento = excluded.por_pavimento,
        ordem = excluded.ordem, ativo = excluded.ativo, updated_at = now();
  insert into public.seq_atividades (empresa_id, codigo, frente, nome, ordem, depende, dias, nota, ativo)
  select v_empresa, codigo, frente, nome, ordem, depende, dias, nota, ativo from novas_atividades;
end $$;
revoke execute on function public.salvar_sequenciamento(jsonb, jsonb) from public, anon;
grant execute on function public.salvar_sequenciamento(jsonb, jsonb) to authenticated;
