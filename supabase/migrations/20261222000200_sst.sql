-- Segurança do Trabalho (SST) na obra, com base nas NRs aplicáveis à construção civil.
-- O app organiza e registra a gestão de SST; não substitui o profissional habilitado. Checklists,
-- requisitos por função e temas de DDS são MODELOS editáveis pela empresa.
--
--  • Papéis: tecnico_seguranca e engenheiro_seguranca (+ admin) = "gestão SST": cadastram, emitem
--    PT, aprovam inspeções, verificam ações, encerram ocorrências e veem CPF e ASO. O engenheiro da
--    obra consulta e trata ações. Os demais da obra veem só apto/pendente/bloqueado.
--  • Trabalhadores (próprios ou de empreiteiros) com documentos e validade; CPF em tabela à parte
--    (sst_trabalhador_sigilo) e ASO visível só para a gestão SST.
--  • Situação do trabalhador calculada no banco (sst_situacao), igual a src/lib/sst.ts.
--  • Documentos da obra (com versão, ART/RRT e validade) e da empreiteira; PGR (riscos) e ações.
--  • Inspeções por modelo (cada item com a referência da NR), respostas C/NC/NA com gravidade,
--    fotos e empreiteiro; NC vira ação; "grave e iminente" registra a paralisação, que abre uma
--    restrição "Segurança" nas tarefas do Prazo do local até a liberação.
--  • Permissão de trabalho com APR, checklist, equipe validada e assinaturas; EPI; DDS; ocorrências.
--  • Bucket privado "sst" (<empresa>/<obra ou geral>/...; .../saude/... só para a gestão SST).
--  • Módulo "sst" no catálogo, liberado nos planos que têm FVS.

-- ───────────── acesso ─────────────

create function public.sst_gestor() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.tem_papel('admin_empresa', 'tecnico_seguranca', 'engenheiro_seguranca')
$$;
-- quem trata (corrige) ações e registra paralisação: gestão SST e engenheiro da obra
create function public.sst_trata() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.tem_papel('admin_empresa', 'tecnico_seguranca', 'engenheiro_seguranca', 'engenheiro')
$$;
revoke execute on function public.sst_gestor(), public.sst_trata() from public, anon;
grant execute on function public.sst_gestor(), public.sst_trata() to authenticated;

create function public.sst_hoje() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;

-- ───────────── configuração e requisitos ─────────────

create table public.sst_config (
  empresa_id uuid primary key default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  horas_por_dia numeric(4, 2) not null default 8 check (horas_por_dia > 0 and horas_por_dia <= 24),
  inicio_contagem date, -- início da contagem de dias sem acidente (vazio = data do 1º registro)
  aviso_dias integer not null default 30 check (aviso_dias between 1 and 180),
  updated_at timestamptz not null default now()
);

-- treinamentos/documentos exigidos por função (o ASO é sempre exigido)
create table public.sst_requisitos_funcao (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  funcao text not null check (length(trim(funcao)) between 1 and 80),
  requisito text not null check (requisito in ('nr18', 'nr35', 'nr10', 'nr12', 'nr33', 'nr11', 'nr06', 'integracao', 'os_sst')),
  unique (empresa_id, funcao, requisito)
);

-- ───────────── trabalhadores ─────────────

create table public.sst_trabalhadores (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  nome text not null check (length(trim(nome)) between 1 and 150),
  funcao text not null default '' check (length(funcao) <= 80),
  empreiteiro_id uuid, -- vazio = próprio
  foto_path text,
  ativo boolean not null default true,
  observacao text not null default '' check (length(observacao) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (empresa_id, id),
  foreign key (empresa_id, empreiteiro_id) references public.empreiteiros (empresa_id, id) on delete restrict
);
create index sst_trab_empresa on public.sst_trabalhadores (empresa_id, nome);
create trigger sst_trab_updated before update on public.sst_trabalhadores
  for each row execute function public.tocar_updated_at();

-- LGPD: CPF e nascimento só para a gestão SST
create table public.sst_trabalhador_sigilo (
  trabalhador_id uuid primary key references public.sst_trabalhadores (id) on delete cascade,
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  cpf text check (cpf is null or cpf ~ '^[0-9]{11}$'),
  nascimento date
);
create unique index sst_sigilo_cpf on public.sst_trabalhador_sigilo (empresa_id, cpf) where cpf is not null;

create table public.sst_trabalhador_obras (
  trabalhador_id uuid not null references public.sst_trabalhadores (id) on delete cascade,
  empreendimento_id uuid not null,
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  primary key (trabalhador_id, empreendimento_id),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade
);
create index sst_trab_obras_emp on public.sst_trabalhador_obras (empreendimento_id);

create table public.sst_docs_trabalhador (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  trabalhador_id uuid not null references public.sst_trabalhadores (id) on delete cascade,
  tipo text not null check (tipo in ('aso_admissional', 'aso_periodico', 'aso_retorno', 'aso_mudanca', 'aso_demissional',
    'nr18_admissional', 'nr18_periodico', 'nr35', 'nr10', 'nr12', 'nr33', 'nr11', 'nr06', 'integracao', 'os_sst')),
  emissao date,
  validade date,
  arquivo_path text,
  observacao text not null default '' check (length(observacao) <= 1000),
  criado_por uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (validade is null or emissao is null or validade >= emissao)
);
create index sst_docs_trab on public.sst_docs_trabalhador (trabalhador_id, tipo);

-- quem enxerga o trabalhador: gestão SST e engenheiro (todos); os demais, os das obras que veem
create function public.sst_pode_ver_trabalhador(p_trab uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.sst_trabalhadores t
     where t.id = p_trab and t.empresa_id = public.minha_empresa_id()
       and (public.sst_trata()
            or exists (select 1 from public.sst_trabalhador_obras o
                        where o.trabalhador_id = t.id and public.pode_ver_empreendimento(o.empreendimento_id)))
  )
$$;
revoke execute on function public.sst_pode_ver_trabalhador(uuid) from public, anon;
grant execute on function public.sst_pode_ver_trabalhador(uuid) to authenticated;

-- documento mais recente que atende o requisito ('aso', 'nr18' ou o próprio tipo)
create function public.sst_doc_do_requisito(p_trab uuid, p_req text)
returns table (tipo text, validade date)
language sql stable security definer set search_path = '' as $$
  select d.tipo, d.validade
    from public.sst_docs_trabalhador d
   where d.trabalhador_id = p_trab
     and case p_req when 'aso' then d.tipo like 'aso\_%'
                    when 'nr18' then d.tipo in ('nr18_admissional', 'nr18_periodico')
                    else d.tipo = p_req end
   order by d.emissao desc nulls last, d.validade desc nulls first
   limit 1
$$;
revoke execute on function public.sst_doc_do_requisito(uuid, text) from public, anon, authenticated;

-- Situação (igual a situacaoTrabalhador em src/lib/sst.ts): bloqueado = ASO/treinamento da função
-- vencido ou ASO demissional ou inativo; pendente = falta documento; apto = tudo em dia.
create function public.sst_situacao(p_trab uuid, p_hoje date default null)
returns table (situacao text, motivos text[])
language plpgsql stable security definer set search_path = '' as $$
declare
  v_t public.sst_trabalhadores;
  v_hoje date := coalesce(p_hoje, public.sst_hoje());
  v_req text;
  v_doc record;
  v_bloq text[] := '{}';
  v_falta text[] := '{}';
  v_nome text;
begin
  select * into v_t from public.sst_trabalhadores where id = p_trab;
  if v_t.id is null then return; end if;
  if not v_t.ativo then
    situacao := 'bloqueado'; motivos := array['Inativo']; return next; return;
  end if;
  for v_req in
    select 'aso' union
    select r.requisito from public.sst_requisitos_funcao r
     where r.empresa_id = v_t.empresa_id and lower(trim(r.funcao)) = lower(trim(v_t.funcao))
  loop
    v_nome := case v_req when 'aso' then 'ASO' when 'nr18' then 'NR-18' when 'integracao' then 'Integração da obra'
                         when 'os_sst' then 'Ordem de serviço de SST' else upper(replace(v_req, 'nr', 'NR-')) end;
    select * into v_doc from public.sst_doc_do_requisito(p_trab, v_req);
    if v_doc.tipo is null then
      v_falta := v_falta || ('Falta ' || v_nome);
    elsif v_req = 'aso' and v_doc.tipo = 'aso_demissional' then
      v_bloq := v_bloq || 'ASO demissional'::text;
    elsif v_doc.validade is not null and v_doc.validade < v_hoje then
      v_bloq := v_bloq || (v_nome || ' vencido');
    end if;
  end loop;
  situacao := case when cardinality(v_bloq) > 0 then 'bloqueado' when cardinality(v_falta) > 0 then 'pendente' else 'apto' end;
  motivos := v_bloq || v_falta;
  return next;
end $$;
revoke execute on function public.sst_situacao(uuid, date) from public, anon, authenticated;

-- Situação de vários trabalhadores (só os que a pessoa enxerga). Os motivos de ASO não dizem nada
-- sobre a saúde (só vencido/falta/demissional).
create function public.sst_situacoes(p_ids uuid[])
returns table (trabalhador_id uuid, situacao text, motivos text[])
language sql stable security definer set search_path = '' as $$
  select t.id, s.situacao, s.motivos
    from public.sst_trabalhadores t
    cross join lateral public.sst_situacao(t.id) s
   where t.id = any (p_ids) and public.sst_pode_ver_trabalhador(t.id)
$$;
revoke execute on function public.sst_situacoes(uuid[]) from public, anon;
grant execute on function public.sst_situacoes(uuid[]) to authenticated;

-- ───────────── documentos da empreiteira e da obra ─────────────

create table public.sst_docs_empreiteira (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreiteiro_id uuid not null,
  tipo text not null check (tipo in ('pgr', 'pcmso', 'cnpj', 'relacao_empregados', 'cat', 'outro')),
  numero text not null default '' check (length(numero) <= 80),
  emissao date,
  validade date,
  arquivo_path text,
  observacao text not null default '' check (length(observacao) <= 1000),
  created_at timestamptz not null default now(),
  foreign key (empresa_id, empreiteiro_id) references public.empreiteiros (empresa_id, id) on delete cascade
);
create index sst_docs_emp on public.sst_docs_empreiteira (empreiteiro_id, tipo);

create table public.sst_docs_obra (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  tipo text not null check (tipo in ('pgr', 'area_vivencia', 'eletrico_provisorio', 'protecao_coletiva', 'pcmso',
    'plano_emergencia', 'comunicacao_previa', 'cipa', 'ordem_servico', 'outro')),
  titulo text not null default '' check (length(titulo) <= 200),
  versao integer not null default 1,
  fase text check (fase is null or fase in ('fundacao', 'estrutura', 'alvenaria', 'acabamento')), -- PGR: fase da revisão
  responsavel text not null default '' check (length(responsavel) <= 150),
  art_rrt text not null default '' check (length(art_rrt) <= 60),
  emissao date,
  validade date,
  arquivo_path text,
  observacao text not null default '' check (length(observacao) <= 2000),
  criado_por uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (empresa_id, empreendimento_id, tipo, titulo, versao),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade
);
create index sst_docs_obra_emp on public.sst_docs_obra (empreendimento_id, tipo);

create function public.sst_docs_obra_versao() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('sst_docs_obra:' || new.empreendimento_id::text || new.tipo));
  select coalesce(max(d.versao), 0) + 1 into new.versao from public.sst_docs_obra d
   where d.empreendimento_id = new.empreendimento_id and d.tipo = new.tipo and d.titulo = new.titulo;
  return new;
end $$;
create trigger sst_docs_obra_versao before insert on public.sst_docs_obra
  for each row execute function public.sst_docs_obra_versao();

-- ───────────── PGR: inventário de riscos ─────────────

create table public.sst_riscos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  etapa text not null default '' check (length(etapa) <= 120),
  perigo text not null check (length(trim(perigo)) between 1 and 300),
  fonte text not null default '' check (length(fonte) <= 300),
  risco text not null default '' check (length(risco) <= 300),
  tipo text not null default 'acidente' check (tipo in ('fisico', 'quimico', 'biologico', 'ergonomico', 'acidente', 'psicossocial')),
  severidade integer not null default 3 check (severidade between 1 and 5),
  probabilidade integer not null default 3 check (probabilidade between 1 and 5),
  medidas text not null default '' check (length(medidas) <= 2000),
  ordem integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade
);
create index sst_riscos_emp on public.sst_riscos (empreendimento_id, ordem);
create trigger sst_riscos_updated before update on public.sst_riscos
  for each row execute function public.tocar_updated_at();

-- ───────────── modelos de inspeção ─────────────

create table public.sst_modelos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  tema text not null check (length(trim(tema)) between 1 and 60),
  nome text not null check (length(trim(nome)) between 1 and 150),
  descricao text not null default '' check (length(descricao) <= 1000),
  ativo boolean not null default true,
  semeado boolean not null default false, -- modelo base do app (revisar com o SESMT)
  created_at timestamptz not null default now(),
  unique (empresa_id, id)
);
create table public.sst_modelo_itens (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  modelo_id uuid not null,
  ordem integer not null default 0,
  texto text not null check (length(trim(texto)) between 1 and 400),
  referencia_nr text not null default '' check (length(referencia_nr) <= 120),
  gravidade_padrao text not null default 'media' check (gravidade_padrao in ('baixa', 'media', 'alta', 'grave_iminente')),
  foreign key (empresa_id, modelo_id) references public.sst_modelos (empresa_id, id) on delete cascade
);
create index sst_modelo_itens_m on public.sst_modelo_itens (modelo_id, ordem);

-- ───────────── inspeções ─────────────

create table public.sst_inspecoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  numero integer not null default 0,
  empreendimento_id uuid not null,
  modelo_id uuid references public.sst_modelos (id) on delete set null,
  modelo_nome text not null default '',
  tema text not null default '',
  local_id uuid,
  local_texto text not null default '' check (length(local_texto) <= 200),
  empreiteiro_id uuid,
  inspetor_id uuid default auth.uid(),
  data date not null default public.sst_hoje(),
  status text not null default 'rascunho' check (status in ('rascunho', 'concluida', 'aprovada')),
  nota numeric(5, 1),
  observacoes text not null default '' check (length(observacoes) <= 4000),
  assinatura text, -- PNG (data URL) de quem inspecionou
  concluida_em timestamptz,
  aprovada_em timestamptz,
  aprovada_por uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (empresa_id, id),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade,
  foreign key (empresa_id, empreiteiro_id) references public.empreiteiros (empresa_id, id) on delete set null (empreiteiro_id),
  foreign key (empresa_id, empreendimento_id, local_id) references public.locais (empresa_id, empreendimento_id, id) on delete set null (local_id)
);
create index sst_insp_emp on public.sst_inspecoes (empreendimento_id, data desc);
create trigger sst_insp_updated before update on public.sst_inspecoes
  for each row execute function public.tocar_updated_at();

create table public.sst_respostas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  inspecao_id uuid not null references public.sst_inspecoes (id) on delete cascade,
  ordem integer not null default 0,
  texto text not null check (length(trim(texto)) between 1 and 400),
  referencia_nr text not null default '',
  resultado text check (resultado is null or resultado in ('C', 'NC', 'NA')),
  gravidade text check (gravidade is null or gravidade in ('baixa', 'media', 'alta', 'grave_iminente')),
  observacao text not null default '' check (length(observacao) <= 1000),
  empreiteiro_id uuid,
  fotos text[] not null default '{}',
  foreign key (empresa_id, empreiteiro_id) references public.empreiteiros (empresa_id, id) on delete set null (empreiteiro_id)
);
create index sst_resp_insp on public.sst_respostas (inspecao_id, ordem);

-- ───────────── ações (PGR, inspeção, ocorrência) ─────────────

create table public.sst_acoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  numero integer not null default 0,
  empreendimento_id uuid not null,
  origem text not null default 'avulsa' check (origem in ('pgr', 'inspecao', 'ocorrencia', 'avulsa')),
  risco_id uuid references public.sst_riscos (id) on delete cascade,
  resposta_id uuid references public.sst_respostas (id) on delete cascade,
  ocorrencia_id uuid, -- FK abaixo
  descricao text not null check (length(trim(descricao)) between 1 and 1000),
  gravidade text check (gravidade is null or gravidade in ('baixa', 'media', 'alta', 'grave_iminente')),
  responsavel_id uuid,
  responsavel_texto text not null default '' check (length(responsavel_texto) <= 150),
  empreiteiro_id uuid,
  prazo date,
  status text not null default 'aberta' check (status in ('aberta', 'aguardando_verificacao', 'concluida', 'cancelada')),
  correcao text not null default '' check (length(correcao) <= 2000),
  correcao_fotos text[] not null default '{}',
  corrigida_em timestamptz,
  corrigida_por uuid,
  verificada_em timestamptz,
  verificada_por uuid,
  notificada_em timestamptz, -- e-mail ao empreiteiro
  criado_por uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade,
  foreign key (empresa_id, empreiteiro_id) references public.empreiteiros (empresa_id, id) on delete set null (empreiteiro_id)
);
create index sst_acoes_emp on public.sst_acoes (empreendimento_id, status, prazo);
create trigger sst_acoes_updated before update on public.sst_acoes
  for each row execute function public.tocar_updated_at();

-- ───────────── paralisação (grave e iminente) ─────────────

create table public.sst_paralisacoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  inspecao_id uuid references public.sst_inspecoes (id) on delete set null,
  resposta_id uuid references public.sst_respostas (id) on delete set null,
  local_id uuid,
  tarefa_id uuid, -- vazio = tarefas do local em andamento hoje
  descricao text not null check (length(trim(descricao)) between 1 and 1000),
  inicio timestamptz not null default now(),
  registrada_por uuid default auth.uid(),
  liberada_em timestamptz,
  liberada_por uuid,
  obs_liberacao text not null default '' check (length(obs_liberacao) <= 1000),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade
);
create index sst_paral_emp on public.sst_paralisacoes (empreendimento_id) where liberada_em is null;

alter table public.lp_restricoes drop constraint lp_restricoes_tipo_check;
alter table public.lp_restricoes add constraint lp_restricoes_tipo_check
  check (tipo in ('projeto', 'material', 'mao_de_obra', 'equipamento', 'contratacao', 'informacao', 'aprovacao',
                  'seguranca', 'outro'));
alter table public.lp_restricoes add column sst_paralisacao_id uuid
  references public.sst_paralisacoes (id) on delete cascade;
create index lp_restricoes_sst on public.lp_restricoes (sst_paralisacao_id) where sst_paralisacao_id is not null;

-- Paralisação abre a restrição "Segurança" na tarefa escolhida (ou nas do local em andamento hoje);
-- a liberação conclui.
create function public.sst_paralisacao_restricoes() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_hoje date := public.sst_hoje();
begin
  if tg_op = 'INSERT' then
    insert into public.lp_restricoes (empresa_id, empreendimento_id, tarefa_id, tipo, descricao, responsavel,
                                      data_limite, sst_paralisacao_id)
    select new.empresa_id, t.empreendimento_id, t.id, 'seguranca',
           left('Paralisação por risco grave e iminente: ' || new.descricao, 1000), 'Segurança do Trabalho',
           v_hoje, new.id
      from public.lp_tarefas t
     where t.empreendimento_id = new.empreendimento_id
       and (t.id = new.tarefa_id
            or (new.tarefa_id is null and new.local_id is not null and t.local_id = new.local_id
                and t.inicio <= v_hoje and t.termino >= v_hoje and t.concluida_em is null));
  elsif new.liberada_em is not null and old.liberada_em is null then
    update public.lp_restricoes set concluida_em = v_hoje
     where sst_paralisacao_id = new.id and concluida_em is null;
  end if;
  return null;
end $$;
create trigger sst_paralisacao_restricoes after insert or update of liberada_em on public.sst_paralisacoes
  for each row execute function public.sst_paralisacao_restricoes();
revoke execute on function public.sst_paralisacao_restricoes() from public, anon, authenticated;

-- ───────────── permissão de trabalho ─────────────

create table public.sst_pts (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  numero integer not null default 0,
  empreendimento_id uuid not null,
  tipo text not null check (tipo in ('altura', 'confinado', 'quente', 'eletricidade', 'icamento')),
  local_id uuid,
  local_texto text not null default '' check (length(local_texto) <= 200),
  servico text not null check (length(trim(servico)) between 1 and 500),
  empreiteiro_id uuid,
  inicio timestamptz not null,
  fim timestamptz not null, -- validade (turno)
  status text not null default 'rascunho' check (status in ('rascunho', 'emitida', 'encerrada', 'cancelada')),
  apr jsonb not null default '[]', -- [{etapa, riscos, medidas}]
  checklist jsonb not null default '[]', -- [{texto, ok}]
  assinaturas jsonb not null default '{}', -- {emitente|executante|responsavel: {nome, imagem, em}}
  emitente_id uuid default auth.uid(),
  emitida_em timestamptz,
  encerrada_em timestamptz,
  encerramento text not null default '' check (length(encerramento) <= 2000),
  motivo_cancelamento text not null default '' check (length(motivo_cancelamento) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (fim > inicio and fim <= inicio + interval '24 hours'),
  unique (empresa_id, id),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade,
  foreign key (empresa_id, empreiteiro_id) references public.empreiteiros (empresa_id, id) on delete set null (empreiteiro_id)
);
create index sst_pts_emp on public.sst_pts (empreendimento_id, inicio desc);
create trigger sst_pts_updated before update on public.sst_pts
  for each row execute function public.tocar_updated_at();

create table public.sst_pt_equipe (
  pt_id uuid not null references public.sst_pts (id) on delete cascade,
  trabalhador_id uuid not null references public.sst_trabalhadores (id) on delete restrict,
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  papel text not null default 'executante' check (papel in ('executante', 'vigia', 'supervisor')),
  primary key (pt_id, trabalhador_id)
);

-- problemas de um trabalhador para a PT (vazio = pode): apto e treinamento do tipo válido até o fim
create function public.sst_problemas_pt(p_trab uuid, p_tipo text, p_fim date) returns text[]
language plpgsql stable security definer set search_path = '' as $$
declare
  v_s record;
  v_req text;
  v_doc record;
  v_r text[] := '{}';
begin
  select * into v_s from public.sst_situacao(p_trab);
  if v_s.situacao is distinct from 'apto' then
    v_r := v_r || ('não está apto' || coalesce(' (' || array_to_string(v_s.motivos, ', ') || ')', ''));
  end if;
  v_req := case p_tipo when 'altura' then 'nr35' when 'confinado' then 'nr33' when 'eletricidade' then 'nr10'
                       when 'icamento' then 'nr11' end;
  if v_req is not null then
    select * into v_doc from public.sst_doc_do_requisito(p_trab, v_req);
    if v_doc.tipo is null then
      v_r := v_r || ('sem ' || upper(replace(v_req, 'nr', 'NR-')));
    elsif v_doc.validade is not null and v_doc.validade < p_fim then
      v_r := v_r || (upper(replace(v_req, 'nr', 'NR-')) || ' vence antes do fim da PT');
    end if;
  end if;
  return v_r;
end $$;
revoke execute on function public.sst_problemas_pt(uuid, text, date) from public, anon;
grant execute on function public.sst_problemas_pt(uuid, text, date) to authenticated;

create function public.sst_pt_equipe_regras() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_pt public.sst_pts;
  v_p text[];
  v_nome text;
begin
  select * into v_pt from public.sst_pts where id = new.pt_id;
  if v_pt.status <> 'rascunho' then
    raise exception 'A equipe só muda com a PT em rascunho' using errcode = '22023';
  end if;
  v_p := public.sst_problemas_pt(new.trabalhador_id, v_pt.tipo,
                                 (v_pt.fim at time zone 'America/Sao_Paulo')::date);
  if cardinality(v_p) > 0 then
    select nome into v_nome from public.sst_trabalhadores where id = new.trabalhador_id;
    raise exception '% não pode entrar na PT: %', v_nome, array_to_string(v_p, '; ') using errcode = '23514';
  end if;
  return new;
end $$;
create trigger sst_pt_equipe_regras before insert or update on public.sst_pt_equipe
  for each row execute function public.sst_pt_equipe_regras();
revoke execute on function public.sst_pt_equipe_regras() from public, anon, authenticated;

-- emitir: equipe válida, pré-requisitos marcados e as 3 assinaturas; depois só encerra ou cancela
create function public.sst_pts_regras() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_m record;
  v_p text[];
begin
  if tg_op = 'UPDATE' and old.status in ('encerrada', 'cancelada') then
    raise exception 'PT encerrada ou cancelada não muda' using errcode = '22023';
  end if;
  if tg_op = 'UPDATE' and old.status = 'emitida'
     and (new.tipo, new.servico, new.inicio, new.fim, new.apr, new.checklist, new.empreendimento_id)
         is distinct from (old.tipo, old.servico, old.inicio, old.fim, old.apr, old.checklist, old.empreendimento_id) then
    raise exception 'PT emitida não muda: encerre ou cancele' using errcode = '22023';
  end if;
  if new.status = 'emitida' and (tg_op = 'INSERT' or old.status = 'rascunho') then
    if not exists (select 1 from public.sst_pt_equipe where pt_id = new.id) then
      raise exception 'Inclua a equipe antes de emitir' using errcode = '23514';
    end if;
    for v_m in select e.trabalhador_id, t.nome from public.sst_pt_equipe e
                 join public.sst_trabalhadores t on t.id = e.trabalhador_id where e.pt_id = new.id loop
      v_p := public.sst_problemas_pt(v_m.trabalhador_id, new.tipo, (new.fim at time zone 'America/Sao_Paulo')::date);
      if cardinality(v_p) > 0 then
        raise exception '% não pode entrar na PT: %', v_m.nome, array_to_string(v_p, '; ') using errcode = '23514';
      end if;
    end loop;
    if exists (select 1 from jsonb_array_elements(new.checklist) x where coalesce((x ->> 'ok')::boolean, false) = false) then
      raise exception 'Marque todos os pré-requisitos antes de emitir' using errcode = '23514';
    end if;
    if not (new.assinaturas ? 'emitente' and new.assinaturas ? 'executante' and new.assinaturas ? 'responsavel') then
      raise exception 'Faltam assinaturas (emitente, executante e responsável)' using errcode = '23514';
    end if;
    new.emitida_em := now();
  end if;
  if new.status = 'encerrada' and (tg_op = 'INSERT' or old.status <> 'encerrada') then
    if tg_op = 'UPDATE' and old.status <> 'emitida' then
      raise exception 'Só PT emitida é encerrada' using errcode = '22023';
    end if;
    new.encerrada_em := now();
  end if;
  if new.status = 'cancelada' and length(trim(new.motivo_cancelamento)) = 0 then
    raise exception 'Diga o motivo do cancelamento' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger sst_pts_regras before insert or update on public.sst_pts
  for each row execute function public.sst_pts_regras();
revoke execute on function public.sst_pts_regras() from public, anon, authenticated;

-- ───────────── EPI ─────────────

create table public.sst_epis (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  nome text not null check (length(trim(nome)) between 1 and 150),
  ca text not null default '' check (length(ca) <= 20),
  ca_validade date,
  troca_dias integer check (troca_dias is null or troca_dias between 1 and 3650),
  est_item_id uuid references public.est_itens (id) on delete set null,
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);
create index sst_epis_empresa on public.sst_epis (empresa_id, nome);

create table public.sst_epi_movs (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  trabalhador_id uuid not null references public.sst_trabalhadores (id) on delete cascade,
  epi_id uuid not null references public.sst_epis (id) on delete restrict,
  tipo text not null default 'entrega' check (tipo in ('entrega', 'troca', 'devolucao')),
  quantidade numeric(10, 2) not null default 1 check (quantidade > 0),
  data date not null default public.sst_hoje(),
  ca text not null default '', -- na data da entrega
  ca_validade date,
  assinatura text, -- PNG (data URL) do trabalhador
  foto_path text,
  est_movimento_id uuid, -- baixa no estoque
  observacao text not null default '' check (length(observacao) <= 500),
  registrado_por uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (assinatura is not null or foto_path is not null),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade
);
create index sst_epi_movs_trab on public.sst_epi_movs (trabalhador_id, data desc);

-- ───────────── DDS ─────────────

create table public.sst_temas_dds (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  titulo text not null check (length(trim(titulo)) between 1 and 150),
  conteudo text not null default '' check (length(conteudo) <= 4000),
  nr text not null default '' check (length(nr) <= 40),
  ativo boolean not null default true
);

create table public.sst_dds (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  data date not null default public.sst_hoje(),
  tema text not null check (length(trim(tema)) between 1 and 200),
  tema_id uuid references public.sst_temas_dds (id) on delete set null,
  conteudo text not null default '' check (length(conteudo) <= 4000),
  responsavel_id uuid default auth.uid(),
  duracao_min integer not null default 10 check (duracao_min between 1 and 240),
  foto_path text,
  observacao text not null default '' check (length(observacao) <= 1000),
  created_at timestamptz not null default now(),
  unique (empresa_id, id),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade
);
create index sst_dds_emp on public.sst_dds (empreendimento_id, data desc);

create table public.sst_dds_presencas (
  dds_id uuid not null references public.sst_dds (id) on delete cascade,
  trabalhador_id uuid not null references public.sst_trabalhadores (id) on delete cascade,
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  primary key (dds_id, trabalhador_id)
);

-- ───────────── ocorrências ─────────────

create table public.sst_ocorrencias (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  numero integer not null default 0,
  empreendimento_id uuid not null,
  tipo text not null check (tipo in ('acidente_com_afastamento', 'acidente_sem_afastamento', 'incidente',
    'quase_acidente', 'desvio')),
  data date not null default public.sst_hoje(),
  hora time,
  local_id uuid,
  local_texto text not null default '' check (length(local_texto) <= 200),
  trabalhador_id uuid references public.sst_trabalhadores (id) on delete set null,
  empreiteiro_id uuid,
  descricao text not null check (length(trim(descricao)) between 1 and 4000),
  parte_corpo text not null default '' check (length(parte_corpo) <= 120),
  gravidade text not null default 'leve' check (gravidade in ('leve', 'moderada', 'grave', 'fatal')),
  cat_emitida boolean not null default false,
  cat_numero text not null default '' check (length(cat_numero) <= 40),
  dias_perdidos integer not null default 0 check (dias_perdidos >= 0),
  dias_debitados integer not null default 0 check (dias_debitados >= 0), -- NBR 14280
  testemunhas text not null default '' check (length(testemunhas) <= 1000),
  fotos text[] not null default '{}',
  investigacao jsonb not null default '{}', -- {metodo: "5porques"|"arvore", porques: [], causas: [], causa_raiz}
  licoes text not null default '' check (length(licoes) <= 4000),
  status text not null default 'aberta' check (status in ('aberta', 'em_investigacao', 'encerrada')),
  registrado_por uuid default auth.uid(),
  encerrada_em timestamptz,
  encerrada_por uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (cat_emitida or cat_numero = ''),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade,
  foreign key (empresa_id, empreiteiro_id) references public.empreiteiros (empresa_id, id) on delete set null (empreiteiro_id)
);
create index sst_ocorr_emp on public.sst_ocorrencias (empreendimento_id, data desc);
create trigger sst_ocorr_updated before update on public.sst_ocorrencias
  for each row execute function public.tocar_updated_at();
alter table public.sst_acoes add constraint sst_acoes_ocorrencia
  foreign key (ocorrencia_id) references public.sst_ocorrencias (id) on delete cascade;

-- ───────────── numeração por empresa e regras de fluxo ─────────────

create function public.sst_numerar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext(tg_table_name || ':' || new.empresa_id::text));
  execute format('select coalesce(max(numero), 0) + 1 from public.%I where empresa_id = $1', tg_table_name)
    into new.numero using new.empresa_id;
  return new;
end $$;
create trigger sst_insp_numero before insert on public.sst_inspecoes for each row execute function public.sst_numerar();
create trigger sst_acoes_numero before insert on public.sst_acoes for each row execute function public.sst_numerar();
create trigger sst_pts_numero before insert on public.sst_pts for each row execute function public.sst_numerar();
create trigger sst_ocorr_numero before insert on public.sst_ocorrencias for each row execute function public.sst_numerar();
revoke execute on function public.sst_numerar() from public, anon, authenticated;

-- inspeção: aprovar é da gestão SST; concluída/aprovada não volta a rascunho (só a gestão SST reabre)
create function public.sst_inspecoes_regras() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'aprovada' and old.status <> 'aprovada' then
    if old.status <> 'concluida' then
      raise exception 'Conclua a inspeção antes de aprovar' using errcode = '22023';
    end if;
    if not public.sst_gestor() then
      raise exception 'Só a Segurança do Trabalho aprova a inspeção' using errcode = '42501';
    end if;
    new.aprovada_em := now();
    new.aprovada_por := auth.uid();
  end if;
  if new.status = 'concluida' and old.status = 'rascunho' then
    if exists (select 1 from public.sst_respostas where inspecao_id = new.id and resultado is null) then
      raise exception 'Responda todos os itens antes de concluir' using errcode = '23514';
    end if;
    if exists (select 1 from public.sst_respostas where inspecao_id = new.id and resultado = 'NC' and gravidade is null) then
      raise exception 'Informe a gravidade das não conformidades' using errcode = '23514';
    end if;
    select round(100.0 * count(*) filter (where resultado = 'C') / nullif(count(*) filter (where resultado in ('C', 'NC')), 0), 1)
      into new.nota from public.sst_respostas where inspecao_id = new.id;
    new.concluida_em := now();
  end if;
  if new.status = 'rascunho' and old.status <> 'rascunho' then
    if not public.sst_gestor() then
      raise exception 'Só a Segurança do Trabalho reabre a inspeção' using errcode = '42501';
    end if;
    new.concluida_em := null;
    new.aprovada_em := null;
    new.aprovada_por := null;
  end if;
  return new;
end $$;
create trigger sst_inspecoes_regras before update on public.sst_inspecoes
  for each row execute function public.sst_inspecoes_regras();
revoke execute on function public.sst_inspecoes_regras() from public, anon, authenticated;

-- ação: quem trata registra a correção (com foto) → "aguardando verificação"; só a gestão SST
-- verifica (conclui), cancela ou devolve para aberta
create function public.sst_acoes_regras() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = old.status then return new; end if;
  if new.status = 'aguardando_verificacao' then
    if cardinality(new.correcao_fotos) = 0 then
      raise exception 'Anexe a foto da correção' using errcode = '23514';
    end if;
    new.corrigida_em := now();
    new.corrigida_por := auth.uid();
  elsif new.status in ('concluida', 'cancelada') or (new.status = 'aberta' and old.status = 'aguardando_verificacao') then
    if not public.sst_gestor() then
      raise exception 'Só a Segurança do Trabalho verifica a ação' using errcode = '42501';
    end if;
    if new.status = 'concluida' then
      new.verificada_em := now();
      new.verificada_por := auth.uid();
    end if;
  end if;
  return new;
end $$;
create trigger sst_acoes_regras before update on public.sst_acoes
  for each row execute function public.sst_acoes_regras();
revoke execute on function public.sst_acoes_regras() from public, anon, authenticated;

-- ocorrência: só a gestão SST encerra (com investigação nas de acidente)
create function public.sst_ocorrencias_regras() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'encerrada' and old.status <> 'encerrada' then
    if not public.sst_gestor() then
      raise exception 'Só a Segurança do Trabalho encerra a ocorrência' using errcode = '42501';
    end if;
    if new.tipo like 'acidente%' and coalesce(new.investigacao ->> 'causa_raiz', '') = '' then
      raise exception 'Registre a investigação (causa raiz) antes de encerrar' using errcode = '23514';
    end if;
    new.encerrada_em := now();
    new.encerrada_por := auth.uid();
  elsif old.status = 'encerrada' and new.status <> 'encerrada' and not public.sst_gestor() then
    raise exception 'Só a Segurança do Trabalho reabre a ocorrência' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger sst_ocorrencias_regras before update on public.sst_ocorrencias
  for each row execute function public.sst_ocorrencias_regras();
revoke execute on function public.sst_ocorrencias_regras() from public, anon, authenticated;

-- paralisação: liberar é da gestão SST
create function public.sst_paralisacoes_regras() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.liberada_em is not null and old.liberada_em is null then
    if not public.sst_gestor() then
      raise exception 'Só a Segurança do Trabalho libera a frente' using errcode = '42501';
    end if;
    new.liberada_por := auth.uid();
  elsif old.liberada_em is not null then
    raise exception 'Paralisação liberada não muda' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger sst_paralisacoes_regras before update on public.sst_paralisacoes
  for each row execute function public.sst_paralisacoes_regras();
revoke execute on function public.sst_paralisacoes_regras() from public, anon, authenticated;

-- ───────────── permissões (RLS) ─────────────

revoke all on public.sst_config, public.sst_requisitos_funcao, public.sst_trabalhadores, public.sst_trabalhador_sigilo,
  public.sst_trabalhador_obras, public.sst_docs_trabalhador, public.sst_docs_empreiteira, public.sst_docs_obra,
  public.sst_riscos, public.sst_modelos, public.sst_modelo_itens, public.sst_inspecoes, public.sst_respostas,
  public.sst_acoes, public.sst_paralisacoes, public.sst_pts, public.sst_pt_equipe, public.sst_epis, public.sst_epi_movs,
  public.sst_temas_dds, public.sst_dds, public.sst_dds_presencas, public.sst_ocorrencias from anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['sst_config', 'sst_requisitos_funcao', 'sst_trabalhadores', 'sst_trabalhador_sigilo',
    'sst_trabalhador_obras', 'sst_docs_trabalhador', 'sst_docs_empreiteira', 'sst_docs_obra', 'sst_riscos',
    'sst_modelos', 'sst_modelo_itens', 'sst_inspecoes', 'sst_respostas', 'sst_acoes', 'sst_paralisacoes', 'sst_pts',
    'sst_pt_equipe', 'sst_epis', 'sst_epi_movs', 'sst_temas_dds', 'sst_dds', 'sst_dds_presencas', 'sst_ocorrencias'] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('alter table public.%I enable row level security', t);
    -- módulo contratado (leitura) e liberado com a empresa podendo escrever (gravação)
    execute format('create policy plat_ler on public.%I as restrictive for select to authenticated using ((select public.meu_modulo_contratado(%L)))', t, 'sst');
    execute format('create policy plat_inserir on public.%I as restrictive for insert to authenticated with check ((select public.posso_gravar_modulo(%L)))', t, 'sst');
    execute format('create policy plat_alterar on public.%I as restrictive for update to authenticated using ((select public.posso_gravar_modulo(%L))) with check ((select public.posso_gravar_modulo(%L)))', t, 'sst', 'sst');
    execute format('create policy plat_apagar on public.%I as restrictive for delete to authenticated using ((select public.posso_gravar_modulo(%L)))', t, 'sst');
  end loop;
end $$;

-- cadastros da empresa: todos leem; a gestão SST grava (EPI: também o almoxarife)
create policy sst_config_ver on public.sst_config for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()));
create policy sst_config_gravar on public.sst_config for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.sst_gestor()))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.sst_gestor()));
create policy sst_req_ver on public.sst_requisitos_funcao for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()));
create policy sst_req_gravar on public.sst_requisitos_funcao for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.sst_gestor()))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.sst_gestor()));
create policy sst_modelos_ver on public.sst_modelos for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()));
create policy sst_modelos_gravar on public.sst_modelos for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.sst_gestor()))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.sst_gestor()));
create policy sst_modelo_itens_ver on public.sst_modelo_itens for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()));
create policy sst_modelo_itens_gravar on public.sst_modelo_itens for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.sst_gestor()))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.sst_gestor()));
create policy sst_temas_ver on public.sst_temas_dds for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()));
create policy sst_temas_gravar on public.sst_temas_dds for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.sst_gestor()))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.sst_gestor()));
create policy sst_epis_ver on public.sst_epis for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()));
create policy sst_epis_gravar on public.sst_epis for all to authenticated
  using (empresa_id = (select public.minha_empresa_id())
         and ((select public.sst_gestor()) or (select public.tem_papel('almoxarife'))))
  with check (empresa_id = (select public.minha_empresa_id())
              and ((select public.sst_gestor()) or (select public.tem_papel('almoxarife'))));
create policy sst_docs_empreiteira_ver on public.sst_docs_empreiteira for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()));
create policy sst_docs_empreiteira_gravar on public.sst_docs_empreiteira for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.sst_gestor()))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.sst_gestor()));

-- trabalhadores: veem os das suas obras; a gestão SST e o engenheiro cadastram
create policy sst_trab_ver on public.sst_trabalhadores for select to authenticated
  using (empresa_id = (select public.minha_empresa_id())
         and ((select public.sst_trata()) or public.sst_pode_ver_trabalhador(id)));
create policy sst_trab_gravar on public.sst_trabalhadores for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.sst_trata()));
create policy sst_trab_alterar on public.sst_trabalhadores for update to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.sst_trata()))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.sst_trata()));
create policy sst_trab_apagar on public.sst_trabalhadores for delete to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.sst_gestor()));
create policy sst_sigilo on public.sst_trabalhador_sigilo for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.sst_gestor()))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.sst_gestor()));
create policy sst_trab_obras_ver on public.sst_trabalhador_obras for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy sst_trab_obras_gravar on public.sst_trabalhador_obras for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.sst_trata())
         and public.pode_ver_empreendimento(empreendimento_id))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.sst_trata())
              and public.pode_ver_empreendimento(empreendimento_id));
-- documentos: ASO só a gestão SST; os demais, quem vê o trabalhador (gravar: gestão SST)
create policy sst_docs_trab_ver on public.sst_docs_trabalhador for select to authenticated
  using (empresa_id = (select public.minha_empresa_id())
         and (case when tipo like 'aso\_%' then (select public.sst_gestor())
                   else public.sst_pode_ver_trabalhador(trabalhador_id) end));
create policy sst_docs_trab_gravar on public.sst_docs_trabalhador for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.sst_gestor()))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.sst_gestor()));

-- dados da obra: quem vê a obra lê
create policy sst_docs_obra_ver on public.sst_docs_obra for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy sst_docs_obra_gravar on public.sst_docs_obra for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.sst_gestor())
         and public.pode_ver_empreendimento(empreendimento_id))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.sst_gestor())
              and public.pode_ver_empreendimento(empreendimento_id));
create policy sst_riscos_ver on public.sst_riscos for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy sst_riscos_gravar on public.sst_riscos for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.sst_gestor())
         and public.pode_ver_empreendimento(empreendimento_id))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.sst_gestor())
              and public.pode_ver_empreendimento(empreendimento_id));

-- inspeções: quem vê a obra lê; gestão SST e engenheiro inspecionam (rascunho: o autor ou a gestão SST)
create policy sst_insp_ver on public.sst_inspecoes for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy sst_insp_criar on public.sst_inspecoes for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.sst_trata())
              and public.pode_ver_empreendimento(empreendimento_id) and inspetor_id = auth.uid());
create policy sst_insp_alterar on public.sst_inspecoes for update to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id)
         and ((select public.sst_gestor()) or (inspetor_id = auth.uid() and status = 'rascunho')))
  with check (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy sst_insp_apagar on public.sst_inspecoes for delete to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and status = 'rascunho'
         and ((select public.sst_gestor()) or inspetor_id = auth.uid()));

create function public.sst_pode_editar_inspecao(p_insp uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.sst_inspecoes i
                  where i.id = p_insp and i.empresa_id = public.minha_empresa_id() and i.status = 'rascunho'
                    and public.pode_ver_empreendimento(i.empreendimento_id)
                    and (public.sst_gestor() or i.inspetor_id = auth.uid()))
$$;
create function public.sst_pode_ver_inspecao(p_insp uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.sst_inspecoes i
                  where i.id = p_insp and i.empresa_id = public.minha_empresa_id()
                    and public.pode_ver_empreendimento(i.empreendimento_id))
$$;
revoke execute on function public.sst_pode_editar_inspecao(uuid), public.sst_pode_ver_inspecao(uuid) from public, anon;
grant execute on function public.sst_pode_editar_inspecao(uuid), public.sst_pode_ver_inspecao(uuid) to authenticated;
create policy sst_resp_ver on public.sst_respostas for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.sst_pode_ver_inspecao(inspecao_id));
create policy sst_resp_gravar on public.sst_respostas for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.sst_pode_editar_inspecao(inspecao_id))
  with check (empresa_id = (select public.minha_empresa_id()) and public.sst_pode_editar_inspecao(inspecao_id));

-- ações e paralisações: quem vê a obra lê; gestão SST e engenheiro criam e tratam
create policy sst_acoes_ver on public.sst_acoes for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy sst_acoes_criar on public.sst_acoes for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.sst_trata())
              and public.pode_ver_empreendimento(empreendimento_id));
create policy sst_acoes_alterar on public.sst_acoes for update to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.sst_trata())
         and public.pode_ver_empreendimento(empreendimento_id))
  with check (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy sst_acoes_apagar on public.sst_acoes for delete to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.sst_gestor()));
create policy sst_paral_ver on public.sst_paralisacoes for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy sst_paral_criar on public.sst_paralisacoes for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.sst_trata())
              and public.pode_ver_empreendimento(empreendimento_id));
create policy sst_paral_alterar on public.sst_paralisacoes for update to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.sst_gestor())
         and public.pode_ver_empreendimento(empreendimento_id))
  with check (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));

-- PT: quem vê a obra lê; só a gestão SST emite
create policy sst_pts_ver on public.sst_pts for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy sst_pts_gravar on public.sst_pts for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.sst_gestor())
         and public.pode_ver_empreendimento(empreendimento_id))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.sst_gestor())
              and public.pode_ver_empreendimento(empreendimento_id));
create function public.sst_pode_ver_pt(p_pt uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.sst_pts p where p.id = p_pt and p.empresa_id = public.minha_empresa_id()
                    and public.pode_ver_empreendimento(p.empreendimento_id))
$$;
revoke execute on function public.sst_pode_ver_pt(uuid) from public, anon;
grant execute on function public.sst_pode_ver_pt(uuid) to authenticated;
create policy sst_pt_equipe_ver on public.sst_pt_equipe for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.sst_pode_ver_pt(pt_id));
create policy sst_pt_equipe_gravar on public.sst_pt_equipe for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.sst_gestor()) and public.sst_pode_ver_pt(pt_id))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.sst_gestor()) and public.sst_pode_ver_pt(pt_id));

-- EPI: quem vê a obra lê; gestão SST, engenheiro e almoxarife registram
create policy sst_epi_movs_ver on public.sst_epi_movs for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy sst_epi_movs_gravar on public.sst_epi_movs for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id)
              and ((select public.sst_trata()) or (select public.tem_papel('almoxarife'))));
create policy sst_epi_movs_alterar on public.sst_epi_movs for update to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.sst_gestor()))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.sst_gestor()));
create policy sst_epi_movs_apagar on public.sst_epi_movs for delete to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.sst_gestor()));

-- DDS: quem vê a obra registra (o encarregado também conduz); apagar é da gestão SST ou do autor
create policy sst_dds_ver on public.sst_dds for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy sst_dds_criar on public.sst_dds for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy sst_dds_alterar on public.sst_dds for update to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id)
         and ((select public.sst_gestor()) or responsavel_id = auth.uid()))
  with check (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy sst_dds_apagar on public.sst_dds for delete to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and ((select public.sst_gestor()) or responsavel_id = auth.uid()));
create function public.sst_pode_editar_dds(p_dds uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.sst_dds d where d.id = p_dds and d.empresa_id = public.minha_empresa_id()
                    and public.pode_ver_empreendimento(d.empreendimento_id)
                    and (public.sst_gestor() or d.responsavel_id = auth.uid()))
$$;
create function public.sst_pode_ver_dds(p_dds uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.sst_dds d where d.id = p_dds and d.empresa_id = public.minha_empresa_id()
                    and public.pode_ver_empreendimento(d.empreendimento_id))
$$;
revoke execute on function public.sst_pode_editar_dds(uuid), public.sst_pode_ver_dds(uuid) from public, anon;
grant execute on function public.sst_pode_editar_dds(uuid), public.sst_pode_ver_dds(uuid) to authenticated;
create policy sst_dds_pres_ver on public.sst_dds_presencas for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.sst_pode_ver_dds(dds_id));
create policy sst_dds_pres_gravar on public.sst_dds_presencas for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.sst_pode_editar_dds(dds_id))
  with check (empresa_id = (select public.minha_empresa_id()) and public.sst_pode_editar_dds(dds_id));

-- ocorrências: quem vê a obra registra e lê; gestão SST e engenheiro investigam; a gestão SST encerra
create policy sst_ocorr_ver on public.sst_ocorrencias for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy sst_ocorr_criar on public.sst_ocorrencias for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id)
              and registrado_por = auth.uid() and status <> 'encerrada');
create policy sst_ocorr_alterar on public.sst_ocorrencias for update to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id)
         and ((select public.sst_trata()) or (registrado_por = auth.uid() and status = 'aberta')))
  with check (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy sst_ocorr_apagar on public.sst_ocorrencias for delete to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.sst_gestor()));

-- ───────────── Storage ─────────────

insert into storage.buckets (id, name, public) values ('sst', 'sst', false) on conflict (id) do nothing;
-- <empresa>/<obra|geral>/...; tudo que tem "/saude/" no caminho (ASO) só a gestão SST
create function public.sst_pode_arquivo(p_nome text, p_gravar boolean) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_partes text[] := string_to_array(p_nome, '/');
  v_obra uuid;
begin
  if cardinality(v_partes) < 3 or v_partes[1] <> public.minha_empresa_id()::text then return false; end if;
  if p_nome like '%/saude/%' then return public.sst_gestor(); end if;
  if v_partes[2] = 'geral' then return not p_gravar or public.sst_trata() or public.tem_papel('almoxarife'); end if;
  begin
    v_obra := v_partes[2]::uuid;
  exception when others then
    return false;
  end;
  return public.pode_ver_empreendimento(v_obra);
end $$;
revoke execute on function public.sst_pode_arquivo(text, boolean) from public, anon;
grant execute on function public.sst_pode_arquivo(text, boolean) to authenticated;
create policy sst_arquivos_ver on storage.objects for select to authenticated
  using (bucket_id = 'sst' and public.sst_pode_arquivo(name, false));
create policy sst_arquivos_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'sst' and public.sst_pode_arquivo(name, true));
create policy sst_arquivos_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'sst' and public.sst_pode_arquivo(name, true) and public.sst_gestor());

-- ───────────── módulo ─────────────

insert into public.modulos (chave, nome, descricao, grupo, ordem, essencial, ativo_na_plataforma) values
  ('sst', 'Segurança do Trabalho', 'Inspeções por NR, PT, DDS, EPI, ocorrências, documentos e indicadores', 'Obra', 33, false, true);
insert into public.plano_modulos (plano_id, modulo_chave)
  select plano_id, 'sst' from public.plano_modulos where modulo_chave = 'fvs'
  on conflict do nothing;
