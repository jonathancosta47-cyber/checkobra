-- Last Planner — configurações por empreendimento.
-- orcamento_peso_id: "Usar o custo do orçamento como peso". Preenchido = o peso de cada tarefa é o
-- valor orçado da atividade dela (dividido entre as tarefas da atividade pela duração). Como o
-- inspetor não lê o orçamento, os pesos são calculados quando admin/engenheiro ligam a opção e
-- gravados em lp_tarefas.peso; os pesos de antes ficam em pesos_anteriores para voltar ao desligar.

create table public.lp_configuracoes (
  empreendimento_id uuid primary key,
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  orcamento_peso_id uuid,
  pesos_anteriores jsonb not null default '{}'::jsonb, -- { "<tarefa_id>": peso | null }
  pesos_aplicados_em timestamptz,
  updated_at timestamptz not null default now(),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade,
  foreign key (empresa_id, orcamento_peso_id) references public.orcamentos (empresa_id, id) on delete set null (orcamento_peso_id)
);
create trigger lp_configuracoes_updated before update on public.lp_configuracoes
  for each row execute function public.tocar_updated_at();

revoke all on public.lp_configuracoes from anon, authenticated;
grant select, insert, update, delete on public.lp_configuracoes to authenticated;
grant all on public.lp_configuracoes to service_role;
alter table public.lp_configuracoes enable row level security;

-- quem enxerga o empreendimento lê (o Last Planner mostra se o peso é pelo custo);
-- só admin e engenheiro mudam
create policy lp_configuracoes_ver on public.lp_configuracoes for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy lp_configuracoes_gerencia on public.lp_configuracoes for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id)
         and (select public.tem_papel('admin_empresa', 'engenheiro')))
  with check (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id)
              and (select public.tem_papel('admin_empresa', 'engenheiro')));
