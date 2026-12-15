-- Gestão de Pessoas: ponto eletrônico dos funcionários próprios (REP-P, Portaria MTP 671/2021),
-- controle de acesso/efetivo de terceiros e alocação por CNO da obra.
--
--  • Pessoas = trabalhadores do SST (sst_trabalhadores), estendidos 1:1 por gp_pessoas (vínculo
--    próprio/terceiro, matrícula, CBO, admissão, escala, CNO padrão, situação, login, PIN). O CPF
--    continua em sst_trabalhador_sigilo (agora visível também para o RH).
--  • Marcações (gp_marcacoes) só entram por gp_marcar/gp_marcar_totem (security definer): hora do
--    servidor, validação da cerca, NSR sequencial por empresa sem buraco (contador com trava) e hash
--    SHA-256 encadeado. Um gatilho recusa UPDATE, DELETE e TRUNCATE para todos (inclusive o dono).
--    Correção só por tratamento (gp_tratamentos, também só inserção).
--  • Terceiros: gp_acessos (entrada/saída no canteiro), checando a situação do SST; não é ponto.
--  • LGPD: localização só no momento da marcação; foto opcional, sem biometria; termo de ciência
--    (gp_termos) antes da primeira marcação; dados pessoais só para RH/admin; retenção configurável.
--  • "Ponto em implantação": aviso até o admin master liberar (gp_definir_ponto_oficial).

-- ───────────── acesso ─────────────

create function public.gp_rh() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.tem_papel('admin_empresa', 'rh')
$$;
-- quem acompanha a obra (efetivo, espelhos da obra, alocação)
create function public.gp_gestor() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.tem_papel('admin_empresa', 'rh', 'gestor_obra', 'engenheiro')
$$;
-- quem opera o totem/portaria
create function public.gp_portaria() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.tem_papel('admin_empresa', 'rh', 'portaria', 'gestor_obra', 'tecnico_seguranca', 'engenheiro_seguranca')
$$;
revoke execute on function public.gp_rh(), public.gp_gestor(), public.gp_portaria() from public, anon;
grant execute on function public.gp_rh(), public.gp_gestor(), public.gp_portaria() to authenticated;

-- ───────────── configuração ─────────────

create table public.gp_config (
  empresa_id uuid primary key default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  tolerancia_marcacao_min integer not null default 5 check (tolerancia_marcacao_min between 0 and 30),
  tolerancia_diaria_min integer not null default 10 check (tolerancia_diaria_min between 0 and 60),
  noturno_inicio time not null default '22:00',
  noturno_fim time not null default '05:00',
  hora_noturna_reduzida boolean not null default true,
  adicional_noturno_pct numeric(5, 2) not null default 20,
  extra_pct_util numeric(5, 2) not null default 50,
  extra_pct_folga numeric(5, 2) not null default 100,
  intervalo_minimo_min integer not null default 60,
  interjornada_min_h integer not null default 11,
  fora_da_cerca text not null default 'permitir' check (fora_da_cerca in ('permitir', 'bloquear')),
  foto text not null default 'opcional' check (foto in ('opcional', 'desligada')),
  offline_max_horas integer not null default 72 check (offline_max_horas between 1 and 720),
  dia_fechamento integer not null default 20 check (dia_fechamento between 1 and 31),
  banco_horas boolean not null default false,
  banco_horas_meses integer not null default 6 check (banco_horas_meses between 1 and 12),
  retencao_meses integer not null default 60 check (retencao_meses >= 60), -- prazos legais: confirmar com o jurídico
  termo_versao integer not null default 1,
  termo_texto text not null default 'Ao bater o ponto pelo CheckObra, a empresa registra a data e a hora (do servidor), a localização do aparelho apenas no momento da marcação (não há rastreamento contínuo), o aparelho usado e, se você quiser, uma foto. A foto não é usada para reconhecimento facial nem biometria. Esses dados servem para o controle de jornada exigido pela CLT e ficam visíveis só para o RH e a administração da empresa, pelo prazo de guarda legal. Você recebe um comprovante de cada marcação e pode consultar o seu espelho de ponto.',
  ponto_oficial_liberado boolean not null default false, -- só o admin master muda
  updated_at timestamptz not null default now()
);
create function public.gp_config_regras() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.ponto_oficial_liberado is distinct from old.ponto_oficial_liberado
     and not public.eh_admin_master() and coalesce(current_setting('checkobra.gp_master', true), '') <> 'sim' then
    raise exception 'Só o administrador da plataforma libera o ponto como registro oficial' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' and new.ponto_oficial_liberado then new.ponto_oficial_liberado := false; end if;
  new.updated_at := now();
  return new;
end $$;
create trigger gp_config_regras before insert or update on public.gp_config
  for each row execute function public.gp_config_regras();
revoke execute on function public.gp_config_regras() from public, anon, authenticated;

-- master libera (ou volta) o aviso "Ponto em implantação" de uma empresa
create function public.gp_definir_ponto_oficial(p_empresa uuid, p_liberado boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.eh_admin_master() then
    raise exception 'Só o administrador da plataforma' using errcode = '42501';
  end if;
  insert into public.gp_config (empresa_id) values (p_empresa) on conflict do nothing;
  perform set_config('checkobra.gp_master', 'sim', true);
  update public.gp_config set ponto_oficial_liberado = p_liberado where empresa_id = p_empresa;
  perform set_config('checkobra.gp_master', '', true);
end $$;
revoke execute on function public.gp_definir_ponto_oficial(uuid, boolean) from public, anon;
grant execute on function public.gp_definir_ponto_oficial(uuid, boolean) to authenticated;

-- ───────────── escalas ─────────────

create table public.gp_escalas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  nome text not null check (length(trim(nome)) between 1 and 100),
  escala jsonb not null, -- {tipo:"semanal", dias:[{dow,entrada,saida,intervalo_min}]} | {tipo:"12x36", ...}
  ativa boolean not null default true,
  created_at timestamptz not null default now(),
  unique (empresa_id, id),
  check (escala ->> 'tipo' in ('semanal', '12x36'))
);

-- ───────────── obras: CNO, cerca e horário do canteiro ─────────────

create table public.gp_cnos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  cno text not null check (cno ~ '^[0-9]{12}$'),
  descricao text not null default '' check (length(descricao) <= 120),
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  unique (empresa_id, cno),
  unique (empresa_id, id),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade
);
create index gp_cnos_emp on public.gp_cnos (empreendimento_id);

create table public.gp_cercas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  cno_id uuid,
  nome text not null default '' check (length(nome) <= 80),
  tipo text not null default 'circulo' check (tipo in ('circulo', 'poligono')),
  lat numeric(9, 6),
  lng numeric(9, 6),
  raio_m integer check (raio_m is null or raio_m between 10 and 5000),
  poligono jsonb not null default '[]', -- [{lat, lng}, ...]
  ativa boolean not null default true,
  created_at timestamptz not null default now(),
  check ((tipo = 'circulo' and lat is not null and lng is not null and raio_m is not null)
         or (tipo = 'poligono' and jsonb_array_length(poligono) >= 3)),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade,
  foreign key (empresa_id, cno_id) references public.gp_cnos (empresa_id, id) on delete set null (cno_id)
);
create index gp_cercas_emp on public.gp_cercas (empreendimento_id) where ativa;

create table public.gp_obras (
  empreendimento_id uuid primary key,
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  abertura time not null default '06:30',
  fechamento time not null default '18:00',
  fuso text not null default 'America/Sao_Paulo',
  cno_padrao_id uuid,
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade,
  foreign key (empresa_id, cno_padrao_id) references public.gp_cnos (empresa_id, id) on delete set null (cno_padrao_id)
);

-- ───────────── pessoas (extensão dos trabalhadores do SST) ─────────────

create table public.gp_pessoas (
  trabalhador_id uuid primary key references public.sst_trabalhadores (id) on delete cascade,
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  vinculo text not null default 'proprio' check (vinculo in ('proprio', 'terceiro')),
  matricula text check (matricula is null or length(trim(matricula)) between 1 and 30),
  cbo text not null default '' check (cbo = '' or cbo ~ '^[0-9]{4}-?[0-9]{2}$'),
  admissao date,
  desligamento date,
  situacao text not null default 'ativo' check (situacao in ('ativo', 'afastado', 'desligado')),
  escala_id uuid,
  cno_padrao_id uuid,
  perfil_id uuid unique references public.perfis (id) on delete set null, -- login do trabalhador
  pin_hash text, -- sha256(id || pin), para o totem
  email_comprovante boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (empresa_id, matricula),
  check (vinculo = 'proprio' or (escala_id is null and perfil_id is null and pin_hash is null)),
  foreign key (empresa_id, escala_id) references public.gp_escalas (empresa_id, id) on delete set null (escala_id),
  foreign key (empresa_id, cno_padrao_id) references public.gp_cnos (empresa_id, id) on delete set null (cno_padrao_id)
);
create trigger gp_pessoas_updated before update on public.gp_pessoas
  for each row execute function public.tocar_updated_at();

-- termo de ciência (LGPD) antes da primeira marcação
create table public.gp_termos (
  pessoa_id uuid not null references public.gp_pessoas (trabalhador_id) on delete cascade,
  versao integer not null,
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  aceito_em timestamptz not null default now(),
  aceito_por uuid default auth.uid(),
  origem text not null default 'celular' check (origem in ('celular', 'totem')),
  primary key (pessoa_id, versao)
);

create table public.gp_totens (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  cno_id uuid,
  nome text not null check (length(trim(nome)) between 1 and 80),
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  unique (empresa_id, id),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade,
  foreign key (empresa_id, cno_id) references public.gp_cnos (empresa_id, id) on delete set null (cno_id)
);

-- ───────────── marcações (append-only) ─────────────

create table public.gp_nsr (
  empresa_id uuid primary key references public.empresas (id) on delete cascade,
  ultimo bigint not null default 0,
  ultimo_hash text not null default ''
);

create table public.gp_marcacoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  nsr bigint not null,
  pessoa_id uuid not null references public.gp_pessoas (trabalhador_id) on delete restrict,
  data_hora timestamptz not null, -- servidor; offline = hora do aparelho
  recebida_em timestamptz not null default now(), -- chegada ao servidor
  offline boolean not null default false,
  origem text not null check (origem in ('celular', 'totem')),
  tipo_sugerido text not null default '' check (tipo_sugerido in ('', 'entrada', 'saida_intervalo', 'volta_intervalo', 'saida')),
  empreendimento_id uuid,
  cno_id uuid,
  lat numeric(9, 6),
  lng numeric(9, 6),
  precisao_m numeric(8, 1),
  dentro_cerca boolean,
  justificativa text not null default '' check (length(justificativa) <= 500),
  dispositivo text not null default '' check (length(dispositivo) <= 200),
  totem_id uuid references public.gp_totens (id) on delete restrict,
  foto_path text,
  registrado_por uuid default auth.uid(),
  hash_anterior text not null,
  hash text not null,
  unique (empresa_id, nsr)
);
create index gp_marc_pessoa on public.gp_marcacoes (pessoa_id, data_hora);
create index gp_marc_obra on public.gp_marcacoes (empreendimento_id, data_hora);

create function public.gp_imutavel() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Registro inviolável: % não pode ser alterado nem apagado (use um tratamento)', tg_table_name
    using errcode = '42501';
end $$;
create trigger gp_marcacoes_imutavel before update or delete on public.gp_marcacoes
  for each row execute function public.gp_imutavel();
create trigger gp_marcacoes_sem_truncate before truncate on public.gp_marcacoes
  for each statement execute function public.gp_imutavel();

-- texto do hash (igual a textoHash em src/lib/ponto.ts)
create function public.gp_hash_texto(p_anterior text, p_nsr bigint, p_pessoa uuid, p_data_hora timestamptz,
  p_lat numeric, p_lng numeric, p_offline boolean, p_origem text) returns text
language sql immutable set search_path = '' as $$
  select concat_ws('|', p_anterior, p_nsr::text, p_pessoa::text,
                   to_char(p_data_hora at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
                   coalesce(to_char(p_lat, 'FM990.000000'), ''), coalesce(to_char(p_lng, 'FM9990.000000'), ''),
                   case when p_offline then '1' else '0' end, p_origem)
$$;

-- distância (m) e ponto no polígono, iguais a src/lib/ponto.ts
create function public.gp_distancia_m(a_lat numeric, a_lng numeric, b_lat numeric, b_lng numeric) returns numeric
language sql immutable set search_path = '' as $$
  select 2 * 6371000 * asin(least(1, sqrt(
    power(sin(radians((b_lat - a_lat)::float8) / 2), 2)
    + cos(radians(a_lat::float8)) * cos(radians(b_lat::float8)) * power(sin(radians((b_lng - a_lng)::float8) / 2), 2))))::numeric
$$;
create function public.gp_dentro_poligono(p_lat numeric, p_lng numeric, p_pol jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  n integer := jsonb_array_length(p_pol);
  i integer;
  j integer;
  ai numeric; aj numeric; bi numeric; bj numeric;
  dentro boolean := false;
begin
  if n < 3 then return false; end if;
  j := n - 1;
  for i in 0 .. n - 1 loop
    ai := (p_pol -> i ->> 'lat')::numeric; bi := (p_pol -> i ->> 'lng')::numeric;
    aj := (p_pol -> j ->> 'lat')::numeric; bj := (p_pol -> j ->> 'lng')::numeric;
    if (ai > p_lat) <> (aj > p_lat) and p_lng < (bj - bi) * (p_lat - ai) / (aj - ai) + bi then
      dentro := not dentro;
    end if;
    j := i;
  end loop;
  return dentro;
end $$;
-- cerca que contém o ponto, entre as das obras da pessoa (folga da precisão até 50 m)
create function public.gp_cerca_do_ponto(p_pessoa uuid, p_lat numeric, p_lng numeric, p_precisao numeric)
returns table (empreendimento_id uuid, cno_id uuid)
language sql stable security definer set search_path = '' as $$
  select c.empreendimento_id, coalesce(c.cno_id, o.cno_padrao_id)
    from public.gp_cercas c
    left join public.gp_obras o on o.empreendimento_id = c.empreendimento_id
   where c.ativa
     and c.empreendimento_id in (select x.empreendimento_id from public.sst_trabalhador_obras x where x.trabalhador_id = p_pessoa)
     and case when c.tipo = 'poligono' then public.gp_dentro_poligono(p_lat, p_lng, c.poligono)
              else public.gp_distancia_m(p_lat, p_lng, c.lat, c.lng)
                   <= c.raio_m + case when coalesce(p_precisao, 0) between 0 and 50 then coalesce(p_precisao, 0) else 0 end end
   order by c.tipo = 'poligono' desc
   limit 1
$$;
revoke execute on function public.gp_cerca_do_ponto(uuid, numeric, numeric, numeric) from public, anon, authenticated;

-- grava a marcação: NSR (trava o contador da empresa: sem buraco nem repetição), hash encadeado
create function public.gp_inserir_marcacao(p_empresa uuid, p_pessoa uuid, p_data_hora timestamptz, p_offline boolean,
  p_origem text, p_tipo text, p_emp uuid, p_cno uuid, p_lat numeric, p_lng numeric, p_precisao numeric,
  p_dentro boolean, p_justificativa text, p_dispositivo text, p_totem uuid, p_foto text)
returns public.gp_marcacoes
language plpgsql security definer set search_path = '' as $$
declare
  v_nsr bigint;
  v_ant text;
  v_m public.gp_marcacoes;
begin
  insert into public.gp_nsr (empresa_id) values (p_empresa) on conflict do nothing;
  select ultimo + 1, ultimo_hash into v_nsr, v_ant from public.gp_nsr where empresa_id = p_empresa for update;
  insert into public.gp_marcacoes (empresa_id, nsr, pessoa_id, data_hora, offline, origem, tipo_sugerido, empreendimento_id,
    cno_id, lat, lng, precisao_m, dentro_cerca, justificativa, dispositivo, totem_id, foto_path, hash_anterior, hash)
  values (p_empresa, v_nsr, p_pessoa, date_trunc('second', p_data_hora), p_offline, p_origem, coalesce(p_tipo, ''), p_emp,
    p_cno, round(p_lat, 6), round(p_lng, 6), p_precisao, p_dentro, left(coalesce(p_justificativa, ''), 500),
    left(coalesce(p_dispositivo, ''), 200), p_totem, p_foto, v_ant,
    encode(sha256(convert_to(public.gp_hash_texto(v_ant, v_nsr, p_pessoa, date_trunc('second', p_data_hora),
      round(p_lat, 6), round(p_lng, 6), p_offline, p_origem), 'UTF8')), 'hex'))
  returning * into v_m;
  update public.gp_nsr set ultimo = v_nsr, ultimo_hash = v_m.hash where empresa_id = p_empresa;
  return v_m;
end $$;
revoke execute on function public.gp_inserir_marcacao(uuid, uuid, timestamptz, boolean, text, text, uuid, uuid, numeric,
  numeric, numeric, boolean, text, text, uuid, text) from public, anon, authenticated;

-- Marcação pelo celular do próprio trabalhador. p: {lat, lng, precisao, tipo, justificativa,
-- dispositivo, foto_path, offline_em (hora do aparelho, só para marcação coletada offline)}.
create function public.gp_marcar(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_pes public.gp_pessoas;
  v_cfg public.gp_config;
  v_lat numeric := nullif(p ->> 'lat', '')::numeric;
  v_lng numeric := nullif(p ->> 'lng', '')::numeric;
  v_prec numeric := nullif(p ->> 'precisao', '')::numeric;
  v_off timestamptz := nullif(p ->> 'offline_em', '')::timestamptz;
  v_emp uuid;
  v_cno uuid;
  v_dentro boolean;
  v_m public.gp_marcacoes;
begin
  select * into v_pes from public.gp_pessoas where perfil_id = auth.uid();
  if v_pes.trabalhador_id is null or v_pes.empresa_id <> public.minha_empresa_id() then
    raise exception 'Seu usuário não está ligado a um cadastro de funcionário' using errcode = '42501';
  end if;
  if not public.posso_gravar_modulo('gestao_pessoas') then
    raise exception 'Módulo de Gestão de Pessoas indisponível' using errcode = '42501';
  end if;
  if v_pes.vinculo <> 'proprio' or v_pes.situacao <> 'ativo' then
    raise exception 'Só funcionário próprio ativo bate ponto' using errcode = '42501';
  end if;
  select * into v_cfg from public.gp_config where empresa_id = v_pes.empresa_id;
  if not exists (select 1 from public.gp_termos where pessoa_id = v_pes.trabalhador_id and versao = coalesce(v_cfg.termo_versao, 1)) then
    raise exception 'Leia e aceite o termo de ciência antes da primeira marcação' using errcode = 'P0001';
  end if;
  if v_off is not null and (v_off > now() + interval '2 minutes'
       or v_off < now() - make_interval(hours => coalesce(v_cfg.offline_max_horas, 72))) then
    raise exception 'Hora da marcação offline fora do prazo aceito' using errcode = '22023';
  end if;
  if v_lat is not null and v_lng is not null then
    select c.empreendimento_id, c.cno_id into v_emp, v_cno from public.gp_cerca_do_ponto(v_pes.trabalhador_id, v_lat, v_lng, v_prec) c;
    v_dentro := v_emp is not null;
  end if;
  if not coalesce(v_dentro, false) then
    if coalesce(v_cfg.fora_da_cerca, 'permitir') = 'bloquear' then
      raise exception 'Você está fora da área da obra: a marcação não é permitida aqui' using errcode = '23514';
    end if;
    if length(trim(coalesce(p ->> 'justificativa', ''))) < 3 then
      raise exception 'Fora da área da obra: escreva a justificativa' using errcode = '23514';
    end if;
    v_cno := v_pes.cno_padrao_id;
  end if;
  if (p ->> 'foto_path') is not null and coalesce(v_cfg.foto, 'opcional') = 'desligada' then
    raise exception 'Foto desligada nas configurações' using errcode = '22023';
  end if;
  v_m := public.gp_inserir_marcacao(v_pes.empresa_id, v_pes.trabalhador_id, coalesce(v_off, now()), v_off is not null,
    'celular', p ->> 'tipo', v_emp, v_cno, v_lat, v_lng, v_prec, v_dentro, p ->> 'justificativa', p ->> 'dispositivo',
    null, nullif(p ->> 'foto_path', ''));
  return to_jsonb(v_m) - 'empresa_id';
end $$;
revoke execute on function public.gp_marcar(jsonb) from public, anon;
grant execute on function public.gp_marcar(jsonb) to authenticated;

-- ───────────── acesso de terceiros (não é ponto) ─────────────

create table public.gp_acessos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  cno_id uuid,
  pessoa_id uuid not null references public.sst_trabalhadores (id) on delete restrict,
  tipo text not null check (tipo in ('entrada', 'saida')),
  data_hora timestamptz not null default date_trunc('second', now()),
  permitido boolean not null,
  motivo text not null default '' check (length(motivo) <= 500),
  totem_id uuid references public.gp_totens (id) on delete restrict,
  registrado_por uuid default auth.uid(),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade
);
create index gp_acessos_obra on public.gp_acessos (empreendimento_id, data_hora);
create trigger gp_acessos_imutavel before update or delete on public.gp_acessos
  for each row execute function public.gp_imutavel();

-- ───────────── totem: próprios marcam ponto, terceiros registram acesso ─────────────

-- p: {totem_id, matricula + pin | trabalhador_id (QR do crachá), tipo (terceiros: entrada|saida),
--     foto_path}. Devolve {acao: "ponto"|"acesso", permitido, motivo, nome, ...}.
create function public.gp_marcar_totem(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_tot public.gp_totens;
  v_trab public.sst_trabalhadores;
  v_pes public.gp_pessoas;
  v_cfg public.gp_config;
  v_sit record;
  v_tipo text := coalesce(p ->> 'tipo', 'entrada');
  v_m public.gp_marcacoes;
  v_a public.gp_acessos;
  v_cno uuid;
begin
  if not public.gp_portaria() then
    raise exception 'Só a portaria opera o totem' using errcode = '42501';
  end if;
  if not public.posso_gravar_modulo('gestao_pessoas') then
    raise exception 'Módulo de Gestão de Pessoas indisponível' using errcode = '42501';
  end if;
  select * into v_tot from public.gp_totens where id = (p ->> 'totem_id')::uuid and empresa_id = public.minha_empresa_id() and ativo;
  if v_tot.id is null then raise exception 'Totem não encontrado' using errcode = 'P0002'; end if;
  if nullif(p ->> 'trabalhador_id', '') is not null then
    select t.* into v_trab from public.sst_trabalhadores t where t.id = (p ->> 'trabalhador_id')::uuid and t.empresa_id = v_tot.empresa_id;
    select * into v_pes from public.gp_pessoas where trabalhador_id = v_trab.id;
  else
    select * into v_pes from public.gp_pessoas
     where empresa_id = v_tot.empresa_id and matricula = trim(p ->> 'matricula');
    if v_pes.trabalhador_id is null or v_pes.pin_hash is null
       or v_pes.pin_hash <> encode(sha256(convert_to(v_pes.trabalhador_id::text || coalesce(p ->> 'pin', ''), 'UTF8')), 'hex') then
      raise exception 'Matrícula ou PIN não confere' using errcode = '28000';
    end if;
    select * into v_trab from public.sst_trabalhadores where id = v_pes.trabalhador_id;
  end if;
  if v_trab.id is null then raise exception 'Pessoa não encontrada' using errcode = 'P0002'; end if;
  if not exists (select 1 from public.sst_trabalhador_obras o where o.trabalhador_id = v_trab.id and o.empreendimento_id = v_tot.empreendimento_id) then
    raise exception '% não está cadastrado nesta obra', v_trab.nome using errcode = '42501';
  end if;
  select coalesce(v_tot.cno_id, o.cno_padrao_id) into v_cno from public.gp_obras o where o.empreendimento_id = v_tot.empreendimento_id;
  v_cno := coalesce(v_cno, v_tot.cno_id);

  if coalesce(v_pes.vinculo, 'terceiro') = 'terceiro' then
    select * into v_sit from public.sst_situacao(v_trab.id);
    insert into public.gp_acessos (empresa_id, empreendimento_id, cno_id, pessoa_id, tipo, permitido, motivo, totem_id)
    values (v_tot.empresa_id, v_tot.empreendimento_id, v_cno, v_trab.id, v_tipo,
            v_tipo = 'saida' or v_sit.situacao = 'apto',
            case when v_tipo = 'entrada' and v_sit.situacao <> 'apto'
                 then 'Acesso negado: ' || coalesce(nullif(array_to_string(v_sit.motivos, ', '), ''), v_sit.situacao) else '' end,
            v_tot.id)
    returning * into v_a;
    return jsonb_build_object('acao', 'acesso', 'tipo', v_a.tipo, 'permitido', v_a.permitido, 'motivo', v_a.motivo,
      'nome', v_trab.nome, 'data_hora', v_a.data_hora, 'id', v_a.id);
  end if;

  if v_pes.situacao <> 'ativo' then
    raise exception '% não está ativo', v_trab.nome using errcode = '42501';
  end if;
  select * into v_cfg from public.gp_config where empresa_id = v_tot.empresa_id;
  if not exists (select 1 from public.gp_termos where pessoa_id = v_pes.trabalhador_id and versao = coalesce(v_cfg.termo_versao, 1)) then
    if coalesce((p ->> 'aceite_termo')::boolean, false) then
      insert into public.gp_termos (pessoa_id, versao, empresa_id, origem)
      values (v_pes.trabalhador_id, coalesce(v_cfg.termo_versao, 1), v_tot.empresa_id, 'totem');
    else
      return jsonb_build_object('acao', 'termo', 'nome', v_trab.nome, 'texto', v_cfg.termo_texto);
    end if;
  end if;
  v_m := public.gp_inserir_marcacao(v_tot.empresa_id, v_pes.trabalhador_id, now(), false, 'totem', p ->> 'tipo_ponto',
    v_tot.empreendimento_id, v_cno, null, null, null, true, '', 'Totem: ' || v_tot.nome, v_tot.id, nullif(p ->> 'foto_path', ''));
  return jsonb_build_object('acao', 'ponto', 'permitido', true, 'nome', v_trab.nome, 'nsr', v_m.nsr,
    'data_hora', v_m.data_hora, 'hash', v_m.hash, 'id', v_m.id);
end $$;
revoke execute on function public.gp_marcar_totem(jsonb) from public, anon;
grant execute on function public.gp_marcar_totem(jsonb) to authenticated;

-- ───────────── tratamento (sem alterar a marcação) ─────────────

create table public.gp_tratamentos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  pessoa_id uuid not null references public.gp_pessoas (trabalhador_id) on delete restrict,
  data date not null,
  tipo text not null check (tipo in ('inclusao', 'desconsiderar', 'abono', 'anular')),
  marcacao_id uuid references public.gp_marcacoes (id) on delete restrict,
  data_hora timestamptz,
  minutos integer check (minutos is null or minutos > 0),
  categoria text not null default '' check (categoria in ('', 'atestado', 'folga', 'compensacao', 'outro')),
  tratamento_id uuid references public.gp_tratamentos (id) on delete restrict,
  motivo text not null check (length(trim(motivo)) between 3 and 500),
  autor_id uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check ((tipo = 'inclusao') = (data_hora is not null)),
  check ((tipo = 'desconsiderar') = (marcacao_id is not null)),
  check ((tipo = 'anular') = (tratamento_id is not null))
);
create index gp_trat_pessoa on public.gp_tratamentos (pessoa_id, data);
create trigger gp_tratamentos_imutavel before update or delete on public.gp_tratamentos
  for each row execute function public.gp_imutavel();

-- ───────────── fechamento ─────────────

create table public.gp_fechamentos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  pessoa_id uuid not null references public.gp_pessoas (trabalhador_id) on delete restrict,
  inicio date not null,
  fim date not null,
  status text not null default 'aberto' check (status in ('aberto', 'aprovado', 'ciente', 'recusado', 'fechado')),
  totais jsonb not null default '{}',
  aprovado_por uuid,
  aprovado_em timestamptz,
  ciencia_em timestamptz,
  comentario_trabalhador text not null default '' check (length(comentario_trabalhador) <= 1000),
  fechado_por uuid,
  fechado_em timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (pessoa_id, inicio),
  check (fim >= inicio)
);
create table public.gp_fechamento_historico (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  fechamento_id uuid not null references public.gp_fechamentos (id) on delete cascade,
  de text not null,
  para text not null,
  motivo text not null default '',
  autor_id uuid,
  em timestamptz not null default now()
);
create trigger gp_fech_hist_imutavel before update or delete on public.gp_fechamento_historico
  for each row execute function public.gp_imutavel();

-- Mudança de situação do fechamento: aberto → aprovado (gestor/RH) → ciente|recusado (trabalhador)
-- → fechado (RH). Reabrir (fechado → aberto) só com justificativa. Tudo vai para o histórico.
create function public.gp_mudar_fechamento(p_id uuid, p_status text, p_motivo text default '', p_totais jsonb default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_f public.gp_fechamentos;
  v_dono boolean;
begin
  select * into v_f from public.gp_fechamentos where id = p_id and empresa_id = public.minha_empresa_id() for update;
  if v_f.id is null then raise exception 'Fechamento não encontrado' using errcode = 'P0002'; end if;
  v_dono := exists (select 1 from public.gp_pessoas where trabalhador_id = v_f.pessoa_id and perfil_id = auth.uid());
  if p_status = 'aprovado' and v_f.status in ('aberto', 'recusado') and public.gp_gestor() then
    update public.gp_fechamentos set status = 'aprovado', aprovado_por = auth.uid(), aprovado_em = now(),
      totais = coalesce(p_totais, totais), updated_at = now() where id = p_id;
  elsif p_status in ('ciente', 'recusado') and v_f.status = 'aprovado' and v_dono then
    if p_status = 'recusado' and length(trim(coalesce(p_motivo, ''))) < 3 then
      raise exception 'Escreva o motivo da recusa' using errcode = '23514';
    end if;
    update public.gp_fechamentos set status = p_status, ciencia_em = now(),
      comentario_trabalhador = left(coalesce(p_motivo, ''), 1000), updated_at = now() where id = p_id;
  elsif p_status = 'fechado' and v_f.status in ('ciente', 'aprovado', 'recusado') and public.gp_rh() then
    update public.gp_fechamentos set status = 'fechado', fechado_por = auth.uid(), fechado_em = now(), updated_at = now()
     where id = p_id;
  elsif p_status = 'aberto' and v_f.status <> 'aberto' and public.gp_rh() then
    if length(trim(coalesce(p_motivo, ''))) < 5 then
      raise exception 'Reabrir exige justificativa' using errcode = '23514';
    end if;
    update public.gp_fechamentos set status = 'aberto', aprovado_por = null, aprovado_em = null, ciencia_em = null,
      fechado_por = null, fechado_em = null, updated_at = now() where id = p_id;
  else
    raise exception 'Mudança não permitida (% → %)', v_f.status, p_status using errcode = '42501';
  end if;
  insert into public.gp_fechamento_historico (empresa_id, fechamento_id, de, para, motivo, autor_id)
  values (v_f.empresa_id, p_id, v_f.status, p_status, left(coalesce(p_motivo, ''), 1000), auth.uid());
end $$;
revoke execute on function public.gp_mudar_fechamento(uuid, text, text, jsonb) from public, anon;
grant execute on function public.gp_mudar_fechamento(uuid, text, text, jsonb) to authenticated;

-- período fechado não recebe tratamento novo
create function public.gp_tratamento_regras() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.gp_fechamentos f where f.pessoa_id = new.pessoa_id and f.status = 'fechado'
              and new.data between f.inicio and f.fim) then
    raise exception 'Período fechado: reabra com justificativa antes de ajustar' using errcode = '22023';
  end if;
  if new.marcacao_id is not null and not exists (select 1 from public.gp_marcacoes m where m.id = new.marcacao_id and m.pessoa_id = new.pessoa_id) then
    raise exception 'A marcação não é desta pessoa' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger gp_tratamento_regras before insert on public.gp_tratamentos
  for each row execute function public.gp_tratamento_regras();
revoke execute on function public.gp_tratamento_regras() from public, anon, authenticated;

-- ───────────── banco de horas e alocação ─────────────

create table public.gp_banco_horas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  pessoa_id uuid not null references public.gp_pessoas (trabalhador_id) on delete restrict,
  competencia date not null,
  minutos integer not null check (minutos <> 0),
  vencimento date,
  fechamento_id uuid references public.gp_fechamentos (id) on delete restrict,
  motivo text not null default '' check (length(motivo) <= 500),
  autor_id uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create trigger gp_banco_imutavel before update or delete on public.gp_banco_horas
  for each row execute function public.gp_imutavel();

create table public.gp_alocacoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  pessoa_id uuid not null references public.sst_trabalhadores (id) on delete cascade,
  data date not null,
  empreendimento_id uuid not null,
  cno_id uuid,
  tarefa_id uuid,
  codigo_sequencia text not null default '' check (length(codigo_sequencia) <= 60),
  minutos integer not null check (minutos between 1 and 1440),
  motivo text not null default '' check (length(motivo) <= 300),
  autor_id uuid default auth.uid(),
  created_at timestamptz not null default now(),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade,
  foreign key (empresa_id, cno_id) references public.gp_cnos (empresa_id, id) on delete set null (cno_id),
  foreign key (empresa_id, empreendimento_id, tarefa_id) references public.lp_tarefas (empresa_id, empreendimento_id, id)
    on delete set null (tarefa_id)
);
create index gp_aloc_pessoa on public.gp_alocacoes (pessoa_id, data);

-- ───────────── preparo da empresa ─────────────

create function public.gp_preparar() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := public.minha_empresa_id();
begin
  if v_empresa is null then raise exception 'Sem empresa' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtext('gp_preparar:' || v_empresa::text));
  if exists (select 1 from public.gp_config where empresa_id = v_empresa) then return; end if;
  insert into public.gp_config (empresa_id) values (v_empresa);
  insert into public.gp_escalas (empresa_id, nome, escala) values
    (v_empresa, '44h seg–sex (seg–qui 07–17, sex 07–16)',
     '{"tipo":"semanal","dias":[{"dow":1,"entrada":"07:00","saida":"17:00","intervalo_min":60},{"dow":2,"entrada":"07:00","saida":"17:00","intervalo_min":60},{"dow":3,"entrada":"07:00","saida":"17:00","intervalo_min":60},{"dow":4,"entrada":"07:00","saida":"17:00","intervalo_min":60},{"dow":5,"entrada":"07:00","saida":"16:00","intervalo_min":60}]}'),
    (v_empresa, '44h 5x2 com sábado (seg–sex 07–16, sáb 07–11)',
     '{"tipo":"semanal","dias":[{"dow":1,"entrada":"07:00","saida":"16:00","intervalo_min":60},{"dow":2,"entrada":"07:00","saida":"16:00","intervalo_min":60},{"dow":3,"entrada":"07:00","saida":"16:00","intervalo_min":60},{"dow":4,"entrada":"07:00","saida":"16:00","intervalo_min":60},{"dow":5,"entrada":"07:00","saida":"16:00","intervalo_min":60},{"dow":6,"entrada":"07:00","saida":"11:00","intervalo_min":0}]}'),
    (v_empresa, '12x36 (07–19)', '{"tipo":"12x36","inicio_ciclo":"2026-01-01","entrada":"07:00","saida":"19:00","intervalo_min":60}');
end $$;
revoke execute on function public.gp_preparar() from public, anon;
grant execute on function public.gp_preparar() to authenticated;

-- ───────────── permissões (RLS) ─────────────

-- quem vê a pessoa: RH/admin todas; gestor/portaria/SST as das obras que veem; o próprio
create function public.gp_pode_ver_pessoa(p_pessoa uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.gp_rh()
      or exists (select 1 from public.gp_pessoas g where g.trabalhador_id = p_pessoa and g.perfil_id = auth.uid())
      or ((public.gp_gestor() or public.gp_portaria())
          and exists (select 1 from public.sst_trabalhador_obras o
                       where o.trabalhador_id = p_pessoa and public.pode_ver_empreendimento(o.empreendimento_id)))
$$;
revoke execute on function public.gp_pode_ver_pessoa(uuid) from public, anon;
grant execute on function public.gp_pode_ver_pessoa(uuid) to authenticated;

revoke all on public.gp_config, public.gp_escalas, public.gp_cnos, public.gp_cercas, public.gp_obras, public.gp_pessoas,
  public.gp_termos, public.gp_totens, public.gp_nsr, public.gp_marcacoes, public.gp_acessos, public.gp_tratamentos,
  public.gp_fechamentos, public.gp_fechamento_historico, public.gp_banco_horas, public.gp_alocacoes from anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['gp_config', 'gp_escalas', 'gp_cnos', 'gp_cercas', 'gp_obras', 'gp_pessoas', 'gp_termos',
    'gp_totens', 'gp_nsr', 'gp_marcacoes', 'gp_acessos', 'gp_tratamentos', 'gp_fechamentos', 'gp_fechamento_historico',
    'gp_banco_horas', 'gp_alocacoes'] loop
    execute format('grant all on public.%I to service_role', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy plat_ler on public.%I as restrictive for select to authenticated using ((select public.meu_modulo_contratado(%L)))', t, 'gestao_pessoas');
    execute format('create policy plat_inserir on public.%I as restrictive for insert to authenticated with check ((select public.posso_gravar_modulo(%L)))', t, 'gestao_pessoas');
    execute format('create policy plat_alterar on public.%I as restrictive for update to authenticated using ((select public.posso_gravar_modulo(%L))) with check ((select public.posso_gravar_modulo(%L)))', t, 'gestao_pessoas', 'gestao_pessoas');
    execute format('create policy plat_apagar on public.%I as restrictive for delete to authenticated using ((select public.posso_gravar_modulo(%L)))', t, 'gestao_pessoas');
  end loop;
end $$;

-- leitura; gravações diretas só onde não há função (marcações, acessos, NSR: nenhuma)
grant select on public.gp_config, public.gp_escalas, public.gp_cnos, public.gp_cercas, public.gp_obras, public.gp_pessoas,
  public.gp_termos, public.gp_totens, public.gp_marcacoes, public.gp_acessos, public.gp_tratamentos, public.gp_fechamentos,
  public.gp_fechamento_historico, public.gp_banco_horas, public.gp_alocacoes to authenticated;
grant insert, update on public.gp_config, public.gp_escalas, public.gp_cnos, public.gp_cercas, public.gp_obras,
  public.gp_pessoas, public.gp_totens to authenticated;
grant delete on public.gp_escalas, public.gp_cnos, public.gp_cercas, public.gp_totens, public.gp_alocacoes to authenticated;
grant insert on public.gp_termos, public.gp_tratamentos, public.gp_fechamentos, public.gp_banco_horas,
  public.gp_alocacoes to authenticated;

create policy gp_config_ver on public.gp_config for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()));
create policy gp_config_gravar on public.gp_config for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.gp_rh()))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.gp_rh()));

-- cadastros da obra: todos da empresa leem; RH e gestor gravam
do $$
declare
  t text;
begin
  foreach t in array array['gp_escalas', 'gp_cnos', 'gp_cercas', 'gp_obras', 'gp_totens'] loop
    execute format('create policy %I on public.%I for select to authenticated using (empresa_id = (select public.minha_empresa_id()))', t || '_ver', t);
    execute format('create policy %I on public.%I for all to authenticated using (empresa_id = (select public.minha_empresa_id()) and (select public.gp_gestor())) with check (empresa_id = (select public.minha_empresa_id()) and (select public.gp_gestor()))', t || '_gravar', t);
  end loop;
end $$;

create policy gp_pessoas_ver on public.gp_pessoas for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.gp_pode_ver_pessoa(trabalhador_id));
create policy gp_pessoas_gravar on public.gp_pessoas for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.gp_rh()));
create policy gp_pessoas_alterar on public.gp_pessoas for update to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.gp_rh()))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.gp_rh()));

create policy gp_termos_ver on public.gp_termos for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.gp_pode_ver_pessoa(pessoa_id));
create policy gp_termos_aceitar on public.gp_termos for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id())
              and exists (select 1 from public.gp_pessoas g where g.trabalhador_id = pessoa_id and g.perfil_id = auth.uid()));

-- marcações: RH todas; gestor as das obras que vê; o trabalhador só as próprias. Ninguém grava direto.
create policy gp_marc_ver on public.gp_marcacoes for select to authenticated
  using (empresa_id = (select public.minha_empresa_id())
         and ((select public.gp_rh())
              or exists (select 1 from public.gp_pessoas g where g.trabalhador_id = pessoa_id and g.perfil_id = auth.uid())
              or ((select public.gp_gestor()) and empreendimento_id is not null and public.pode_ver_empreendimento(empreendimento_id))));

create policy gp_acessos_ver on public.gp_acessos for select to authenticated
  using (empresa_id = (select public.minha_empresa_id())
         and ((select public.gp_rh()) or ((select public.gp_portaria()) and public.pode_ver_empreendimento(empreendimento_id))));

create policy gp_trat_ver on public.gp_tratamentos for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.gp_pode_ver_pessoa(pessoa_id)
         and ((select public.gp_gestor()) or exists (select 1 from public.gp_pessoas g where g.trabalhador_id = pessoa_id and g.perfil_id = auth.uid())));
create policy gp_trat_criar on public.gp_tratamentos for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.gp_gestor())
              and public.gp_pode_ver_pessoa(pessoa_id) and autor_id = auth.uid());

create policy gp_fech_ver on public.gp_fechamentos for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.gp_pode_ver_pessoa(pessoa_id)
         and ((select public.gp_gestor()) or exists (select 1 from public.gp_pessoas g where g.trabalhador_id = pessoa_id and g.perfil_id = auth.uid())));
create policy gp_fech_criar on public.gp_fechamentos for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.gp_rh()) and status = 'aberto');
create policy gp_fech_hist_ver on public.gp_fechamento_historico for select to authenticated
  using (empresa_id = (select public.minha_empresa_id())
         and exists (select 1 from public.gp_fechamentos f where f.id = fechamento_id));

create policy gp_banco_ver on public.gp_banco_horas for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.gp_pode_ver_pessoa(pessoa_id)
         and ((select public.gp_rh()) or exists (select 1 from public.gp_pessoas g where g.trabalhador_id = pessoa_id and g.perfil_id = auth.uid())));
create policy gp_banco_criar on public.gp_banco_horas for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.gp_rh()));

create policy gp_aloc_ver on public.gp_alocacoes for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.gp_gestor())
         and public.pode_ver_empreendimento(empreendimento_id));
create policy gp_aloc_gravar on public.gp_alocacoes for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.gp_gestor())
         and public.pode_ver_empreendimento(empreendimento_id))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.gp_gestor())
              and public.pode_ver_empreendimento(empreendimento_id));

-- ───────────── cadastro unificado com o SST ─────────────

-- as tabelas de trabalhadores servem aos dois módulos: contratar um deles basta
do $$
declare
  t text;
begin
  foreach t in array array['sst_trabalhadores', 'sst_trabalhador_sigilo', 'sst_trabalhador_obras'] loop
    execute format('drop policy plat_ler on public.%I', t);
    execute format('drop policy plat_inserir on public.%I', t);
    execute format('drop policy plat_alterar on public.%I', t);
    execute format('drop policy plat_apagar on public.%I', t);
    execute format('create policy plat_ler on public.%I as restrictive for select to authenticated using ((select public.meu_modulo_contratado(%L)) or (select public.meu_modulo_contratado(%L)))', t, 'sst', 'gestao_pessoas');
    execute format('create policy plat_inserir on public.%I as restrictive for insert to authenticated with check ((select public.posso_gravar_modulo(%L)) or (select public.posso_gravar_modulo(%L)))', t, 'sst', 'gestao_pessoas');
    execute format('create policy plat_alterar on public.%I as restrictive for update to authenticated using ((select public.posso_gravar_modulo(%L)) or (select public.posso_gravar_modulo(%L))) with check ((select public.posso_gravar_modulo(%L)) or (select public.posso_gravar_modulo(%L)))', t, 'sst', 'gestao_pessoas', 'sst', 'gestao_pessoas');
    execute format('create policy plat_apagar on public.%I as restrictive for delete to authenticated using ((select public.posso_gravar_modulo(%L)) or (select public.posso_gravar_modulo(%L)))', t, 'sst', 'gestao_pessoas');
  end loop;
end $$;
-- o RH cadastra e vê as pessoas (e o CPF); o trabalhador vê o próprio cadastro
create policy gp_rh_trab on public.sst_trabalhadores for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.gp_rh()))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.gp_rh()));
create policy gp_trab_proprio on public.sst_trabalhadores for select to authenticated
  using (empresa_id = (select public.minha_empresa_id())
         and exists (select 1 from public.gp_pessoas g where g.trabalhador_id = id and g.perfil_id = auth.uid()));
create policy gp_portaria_trab on public.sst_trabalhadores for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.gp_portaria())
         and public.sst_pode_ver_trabalhador(id));
create policy gp_rh_sigilo on public.sst_trabalhador_sigilo for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.gp_rh()))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.gp_rh()));
create policy gp_rh_trab_obras on public.sst_trabalhador_obras for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.gp_rh()))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.gp_rh()));

-- ───────────── Storage (foto da marcação) ─────────────

-- fotos no bucket "sst" em <empresa>/<obra|geral>/ponto/... (as regras do bucket já valem por obra)

-- ───────────── módulo ─────────────

insert into public.modulos (chave, nome, descricao, grupo, ordem, essencial, ativo_na_plataforma) values
  ('gestao_pessoas', 'Gestão de Pessoas', 'Ponto com geolocalização, acesso de terceiros, fechamento e alocação por CNO', 'Obra', 34, false, true);
insert into public.plano_modulos (plano_id, modulo_chave)
  select plano_id, 'gestao_pessoas' from public.plano_modulos where modulo_chave = 'diario_obra'
  on conflict do nothing;
