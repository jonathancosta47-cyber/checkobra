-- Diário de Obra — parte 1: localização do empreendimento e cache do clima.
--  • empreendimentos: latitude, longitude, cidade e UF (para a previsão e o clima do RDO).
--  • clima_cache: resposta já tratada do provedor, por empreendimento e chave (previsão por hora;
--    observado por dia). Quem enxerga o empreendimento lê e grava (a rota /api/clima usa o login
--    de quem chama); assim não se estoura o limite de chamadas do provedor.

alter table public.empreendimentos
  add column latitude numeric(9, 6) check (latitude is null or latitude between -90 and 90),
  add column longitude numeric(9, 6) check (longitude is null or longitude between -180 and 180),
  add column cidade text not null default '',
  add column uf text not null default '' check (uf = '' or uf ~ '^[A-Z]{2}$'),
  add constraint empreendimentos_coordenadas check ((latitude is null) = (longitude is null));

create table public.clima_cache (
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  chave text not null check (length(chave) between 3 and 60), -- "previsao:2026-12-07T14" | "dia:2026-12-07"
  tipo text not null check (tipo in ('previsao', 'dia')),
  data date, -- do observado
  latitude numeric(9, 6) not null,
  longitude numeric(9, 6) not null,
  dados jsonb not null,
  obtido_em timestamptz not null default now(),
  primary key (empreendimento_id, chave),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade
);
create index clima_cache_obtido on public.clima_cache (obtido_em);

revoke all on public.clima_cache from anon, authenticated;
grant select, insert, update, delete on public.clima_cache to authenticated;
grant all on public.clima_cache to service_role;
alter table public.clima_cache enable row level security;
create policy clima_cache_uso on public.clima_cache for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id))
  with check (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
