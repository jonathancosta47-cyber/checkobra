-- SST: indicadores da obra (sst_indicadores) e placar "Modo TV" sem login (sst_tv_links +
-- sst_tv_dados), no padrão da Gestão à Vista: link com token, expiração e revogação, só leitura e
-- só números agregados (nenhum nome, CPF ou dado de saúde).
--   Taxas pela NBR 14280: TF = acidentes com afastamento × 1.000.000 ÷ HHT; TG = (dias perdidos +
--   debitados) × 1.000.000 ÷ HHT; HHT = efetivo do RDO × horas por dia (configuração), 12 meses.

create function public.sst_indicadores_obra(p_emp uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_empresa uuid;
  v_hoje date := public.sst_hoje();
  v_desde date := public.sst_hoje() - 365;
  v_cfg public.sst_config;
  v_inicio date;
  v_ultimo date;
  v_horas numeric;
  v_acid integer;
  v_dias integer;
  v_c integer;
  v_nc integer;
begin
  select empresa_id, created_at::date into v_empresa, v_inicio from public.empreendimentos where id = p_emp;
  if v_empresa is null then return null; end if;
  select * into v_cfg from public.sst_config where empresa_id = v_empresa;
  select max(data) into v_ultimo from public.sst_ocorrencias
   where empreendimento_id = p_emp and tipo = 'acidente_com_afastamento' and data <= v_hoje;
  select coalesce(sum(e.quantidade), 0) * coalesce(v_cfg.horas_por_dia, 8) into v_horas
    from public.rdo_efetivo e join public.rdo_diarios d on d.id = e.diario_id
   where d.empreendimento_id = p_emp and d.data > v_desde and d.data <= v_hoje;
  select count(*) filter (where tipo = 'acidente_com_afastamento'),
         coalesce(sum(dias_perdidos + dias_debitados), 0)
    into v_acid, v_dias
    from public.sst_ocorrencias
   where empreendimento_id = p_emp and tipo like 'acidente%' and data > v_desde and data <= v_hoje;
  select count(*) filter (where r.resultado = 'C'), count(*) filter (where r.resultado = 'NC')
    into v_c, v_nc
    from public.sst_respostas r join public.sst_inspecoes i on i.id = r.inspecao_id
   where i.empreendimento_id = p_emp and i.status <> 'rascunho' and i.data > v_hoje - 30;
  return jsonb_build_object(
    'hoje', v_hoje,
    'dias_sem_acidente', v_hoje - coalesce(v_ultimo, v_cfg.inicio_contagem, v_inicio),
    'ultimo_acidente', v_ultimo,
    'horas_homem_12m', v_horas,
    'acidentes_afastamento_12m', v_acid,
    'dias_perdidos_12m', v_dias,
    'tf', case when v_horas > 0 then round(v_acid * 1000000.0 / v_horas, 2) end,
    'tg', case when v_horas > 0 then round(v_dias * 1000000.0 / v_horas) end,
    'conformidade_30d', case when v_c + v_nc > 0 then round(100.0 * v_c / (v_c + v_nc), 1) end,
    'por_tema_30d', coalesce((
      select jsonb_agg(jsonb_build_object('tema', t.tema, 'pct', t.pct, 'itens', t.n) order by t.pct)
        from (select i.modelo_nome as tema, count(*) as n,
                     round(100.0 * count(*) filter (where r.resultado = 'C') / count(*), 1) as pct
                from public.sst_respostas r join public.sst_inspecoes i on i.id = r.inspecao_id
               where i.empreendimento_id = p_emp and i.status <> 'rascunho' and i.data > v_hoje - 30
                 and r.resultado in ('C', 'NC')
               group by i.modelo_nome) t), '[]'),
    'inspecoes_30d', (select count(*) from public.sst_inspecoes
                       where empreendimento_id = p_emp and status <> 'rascunho' and data > v_hoje - 30),
    'acoes_abertas', (select count(*) from public.sst_acoes
                       where empreendimento_id = p_emp and status in ('aberta', 'aguardando_verificacao')),
    'acoes_atrasadas', (select count(*) from public.sst_acoes
                         where empreendimento_id = p_emp and status in ('aberta', 'aguardando_verificacao')
                           and prazo < v_hoje),
    'paralisacoes', (select count(*) from public.sst_paralisacoes
                      where empreendimento_id = p_emp and liberada_em is null),
    'dds_mes', (select count(*) from public.sst_dds
                 where empreendimento_id = p_emp and date_trunc('month', data) = date_trunc('month', v_hoje)),
    'presencas_mes', (select count(*) from public.sst_dds_presencas p join public.sst_dds d on d.id = p.dds_id
                       where d.empreendimento_id = p_emp and date_trunc('month', d.data) = date_trunc('month', v_hoje)),
    'pts_vigentes', (select count(*) from public.sst_pts
                      where empreendimento_id = p_emp and status = 'emitida' and now() between inicio and fim),
    'pts_mes', (select count(*) from public.sst_pts
                 where empreendimento_id = p_emp and status in ('emitida', 'encerrada')
                   and date_trunc('month', emitida_em) = date_trunc('month', now())),
    'trabalhadores', (select count(*) from public.sst_trabalhador_obras o join public.sst_trabalhadores t on t.id = o.trabalhador_id
                       where o.empreendimento_id = p_emp and t.ativo),
    'bloqueados', (select count(*) from public.sst_trabalhador_obras o join public.sst_trabalhadores t on t.id = o.trabalhador_id
                    cross join lateral public.sst_situacao(t.id) s
                    where o.empreendimento_id = p_emp and t.ativo and s.situacao = 'bloqueado'),
    'docs_vencendo_30d', (select count(*) from public.sst_docs_trabalhador d
                           join public.sst_trabalhador_obras o on o.trabalhador_id = d.trabalhador_id
                           join public.sst_trabalhadores t on t.id = d.trabalhador_id
                          where o.empreendimento_id = p_emp and t.ativo and d.validade between v_hoje and v_hoje + 30
                            and not exists (select 1 from public.sst_docs_trabalhador d2
                                             where d2.trabalhador_id = d.trabalhador_id and d2.tipo = d.tipo
                                               and d2.validade > d.validade))
  );
end $$;
revoke execute on function public.sst_indicadores_obra(uuid) from public, anon, authenticated;

-- indicadores para quem vê a obra (painel e card do início)
create function public.sst_indicadores(p_emp uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when exists (select 1 from public.empreendimentos e where e.id = p_emp and e.empresa_id = public.minha_empresa_id())
                   and public.pode_ver_empreendimento(p_emp) and public.meu_modulo_contratado('sst')
              then public.sst_indicadores_obra(p_emp) end
$$;
revoke execute on function public.sst_indicadores(uuid) from public, anon;
grant execute on function public.sst_indicadores(uuid) to authenticated;

create table public.sst_tv_links (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  nome text not null default '' check (length(nome) <= 80),
  token text not null default public.novo_token_publico() unique check (length(token) >= 32),
  expira_em timestamptz,
  revogado_em timestamptz,
  criado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade
);
create index sst_tv_links_emp on public.sst_tv_links (empresa_id, empreendimento_id);
revoke all on public.sst_tv_links from anon, authenticated;
grant select, insert, update, delete on public.sst_tv_links to authenticated;
grant all on public.sst_tv_links to service_role;
alter table public.sst_tv_links enable row level security;
-- o token é segredo: só a gestão SST vê, cria e revoga
create policy sst_tv_links_gestao on public.sst_tv_links for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.sst_gestor())
         and public.pode_ver_empreendimento(empreendimento_id))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.sst_gestor())
              and public.pode_ver_empreendimento(empreendimento_id));
create policy plat_ler on public.sst_tv_links as restrictive for select to authenticated using ((select public.meu_modulo_contratado('sst')));
create policy plat_inserir on public.sst_tv_links as restrictive for insert to authenticated with check ((select public.posso_gravar_modulo('sst')));
create policy plat_alterar on public.sst_tv_links as restrictive for update to authenticated using ((select public.posso_gravar_modulo('sst'))) with check ((select public.posso_gravar_modulo('sst')));
create policy plat_apagar on public.sst_tv_links as restrictive for delete to authenticated using ((select public.posso_gravar_modulo('sst')));

-- TV sem login: o token dá só os números agregados da obra
create function public.sst_tv_dados(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  l public.sst_tv_links;
begin
  if p_token is null or length(p_token) < 32 then return null; end if;
  select * into l from public.sst_tv_links
   where token = p_token and revogado_em is null and (expira_em is null or expira_em > now());
  if l.id is null or not public.modulo_liberado(l.empresa_id, 'sst') then return null; end if;
  return jsonb_build_object(
    'empresa', (select e.nome from public.empresas e where e.id = l.empresa_id),
    'empreendimento', (select e.nome from public.empreendimentos e where e.id = l.empreendimento_id),
    'nome', l.nome,
    'indicadores', public.sst_indicadores_obra(l.empreendimento_id)
  );
end $$;
revoke execute on function public.sst_tv_dados(text) from public;
grant execute on function public.sst_tv_dados(text) to anon, authenticated;
