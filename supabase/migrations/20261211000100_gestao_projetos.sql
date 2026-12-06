-- Gestão de Projetos: quadros Kanban (listas e cartões), disciplinas e projetistas, apontamentos de
-- compatibilização, checklist, comentários com menções, anexos, histórico de movimentação e controle
-- de revisões de arquivos de projeto.
--  • Tudo por empreendimento; o cartão carrega empreendimento e quadro (FKs compostas garantem que a
--    lista é do quadro e o quadro é do empreendimento).
--  • proj_cartoes.ordem é numeric: reordenar grava a média entre os vizinhos (sem renumerar a lista).
--  • Triggers: concluido_em ao entrar/sair de uma "lista de conclusão"; proj_historico a cada criação
--    ou troca de lista; ao aprovar uma revisão, as aprovadas anteriores do mesmo documento viram
--    "substituído".
--  • RLS: vê quem enxerga o empreendimento; cartões (e checklist, comentários, anexos) qualquer membro
--    cria e edita; quadros, listas, disciplinas, revisões e exclusões só admin/engenheiro (comentário,
--    anexo e item de checklist também podem ser apagados por quem criou).
--  • Bucket privado "projetos": <empresa>/<empreendimento>/<pasta>/<arquivo>.

-- ───────────── disciplinas ─────────────

create table public.proj_disciplinas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  nome text not null check (length(trim(nome)) between 1 and 80),
  empresa_projetista text not null default '',
  responsavel text not null default '',
  email text not null default '',
  cor text not null default '#64748b' check (cor ~ '^#[0-9a-fA-F]{6}$'),
  ordem integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (empresa_id, id),
  unique (empresa_id, empreendimento_id, id),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade
);
create unique index proj_disciplinas_nome on public.proj_disciplinas (empreendimento_id, lower(trim(nome)));
create trigger proj_disciplinas_updated before update on public.proj_disciplinas
  for each row execute function public.tocar_updated_at();

-- ───────────── quadros e listas ─────────────

create table public.proj_quadros (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  nome text not null check (length(trim(nome)) between 1 and 120),
  descricao text not null default '',
  modelo text not null default 'padrao' check (modelo in ('padrao', 'compatibilizacao')),
  arquivado boolean not null default false,
  criado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (empresa_id, id),
  unique (empresa_id, empreendimento_id, id),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade
);
create index proj_quadros_emp on public.proj_quadros (empresa_id, empreendimento_id, arquivado);
create trigger proj_quadros_updated before update on public.proj_quadros
  for each row execute function public.tocar_updated_at();

create table public.proj_listas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  quadro_id uuid not null,
  nome text not null check (length(trim(nome)) between 1 and 80),
  ordem numeric not null default 0,
  limite_wip integer check (limite_wip is null or limite_wip > 0),
  conclusao boolean not null default false, -- cartão aqui = concluído
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (empresa_id, quadro_id, id),
  foreign key (empresa_id, empreendimento_id, quadro_id)
    references public.proj_quadros (empresa_id, empreendimento_id, id) on delete cascade
);
create index proj_listas_quadro on public.proj_listas (quadro_id, ordem);
create trigger proj_listas_updated before update on public.proj_listas
  for each row execute function public.tocar_updated_at();

-- ───────────── cartões ─────────────

create table public.proj_cartoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  quadro_id uuid not null,
  lista_id uuid not null,
  titulo text not null check (length(trim(titulo)) between 1 and 200),
  descricao text not null default '',
  ordem numeric not null default 0,
  tipo text not null default 'tarefa' check (tipo in ('tarefa', 'apontamento', 'entrega', 'duvida')),
  prioridade text not null default 'media' check (prioridade in ('baixa', 'media', 'alta', 'critica')),
  disciplina_id uuid,
  responsavel_id uuid references public.perfis (id) on delete set null,
  prazo date,
  etiquetas text[] not null default '{}',
  concluido_em timestamptz,
  arquivado boolean not null default false,
  -- vínculos opcionais
  tarefa_id uuid,
  codigo_sequencia text not null default '',
  modelo_bim_id uuid,
  ifc_guid text not null default '' check (length(ifc_guid) <= 64),
  local_id uuid,
  criado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (empresa_id, id),
  foreign key (empresa_id, empreendimento_id, quadro_id)
    references public.proj_quadros (empresa_id, empreendimento_id, id) on delete cascade,
  foreign key (empresa_id, quadro_id, lista_id)
    references public.proj_listas (empresa_id, quadro_id, id) on delete cascade,
  foreign key (empresa_id, empreendimento_id, disciplina_id)
    references public.proj_disciplinas (empresa_id, empreendimento_id, id) on delete set null (disciplina_id),
  foreign key (empresa_id, empreendimento_id, tarefa_id)
    references public.lp_tarefas (empresa_id, empreendimento_id, id) on delete set null (tarefa_id),
  foreign key (empresa_id, modelo_bim_id)
    references public.bim_modelos (empresa_id, id) on delete set null (modelo_bim_id),
  foreign key (empresa_id, empreendimento_id, local_id)
    references public.locais (empresa_id, empreendimento_id, id) on delete set null (local_id)
);
create index proj_cartoes_lista on public.proj_cartoes (lista_id, ordem);
create index proj_cartoes_emp on public.proj_cartoes (empresa_id, empreendimento_id) where not arquivado;
create index proj_cartoes_tarefa on public.proj_cartoes (tarefa_id) where tarefa_id is not null;
create trigger proj_cartoes_updated before update on public.proj_cartoes
  for each row execute function public.tocar_updated_at();

-- concluido_em: preenche ao entrar numa lista de conclusão, limpa ao sair
create function public.proj_cartoes_conclusao() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_conclusao boolean;
begin
  if tg_op = 'INSERT' or new.lista_id is distinct from old.lista_id then
    select l.conclusao into v_conclusao from public.proj_listas l where l.id = new.lista_id;
    if coalesce(v_conclusao, false) then
      new.concluido_em := coalesce(case when tg_op = 'UPDATE' then old.concluido_em end, now());
    else
      new.concluido_em := null;
    end if;
  end if;
  return new;
end $$;
create trigger proj_cartoes_conclusao before insert or update of lista_id on public.proj_cartoes
  for each row execute function public.proj_cartoes_conclusao();
revoke execute on function public.proj_cartoes_conclusao() from public, anon, authenticated;

-- lista que vira (ou deixa de ser) de conclusão leva os cartões junto
create function public.proj_listas_conclusao() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.conclusao is distinct from old.conclusao then
    update public.proj_cartoes
       set concluido_em = case when new.conclusao then coalesce(concluido_em, now()) end
     where lista_id = new.id;
  end if;
  return new;
end $$;
create trigger proj_listas_conclusao after update of conclusao on public.proj_listas
  for each row execute function public.proj_listas_conclusao();
revoke execute on function public.proj_listas_conclusao() from public, anon, authenticated;

-- ───────────── checklist, comentários, anexos, histórico ─────────────

create table public.proj_checklist_itens (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  cartao_id uuid not null,
  texto text not null check (length(trim(texto)) between 1 and 300),
  feito boolean not null default false,
  ordem integer not null default 0,
  criado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (empresa_id, cartao_id) references public.proj_cartoes (empresa_id, id) on delete cascade
);
create index proj_checklist_cartao on public.proj_checklist_itens (cartao_id, ordem);

create table public.proj_comentarios (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  cartao_id uuid not null,
  autor_id uuid default auth.uid() references auth.users (id) on delete set null,
  texto text not null check (length(trim(texto)) between 1 and 5000),
  mencoes uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  editado_em timestamptz,
  foreign key (empresa_id, cartao_id) references public.proj_cartoes (empresa_id, id) on delete cascade
);
create index proj_comentarios_cartao on public.proj_comentarios (cartao_id, created_at);
create index proj_comentarios_mencoes on public.proj_comentarios using gin (mencoes);

create table public.proj_anexos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  cartao_id uuid not null,
  nome text not null check (length(trim(nome)) between 1 and 200),
  caminho text not null,
  tamanho bigint not null default 0 check (tamanho >= 0),
  tipo_mime text not null default '',
  enviado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (empresa_id, cartao_id) references public.proj_cartoes (empresa_id, id) on delete cascade
);
create index proj_anexos_cartao on public.proj_anexos (cartao_id, created_at);

create table public.proj_historico (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  cartao_id uuid not null,
  de_lista_id uuid,
  para_lista_id uuid,
  de_nome text not null default '',
  para_nome text not null default '',
  usuario_id uuid references auth.users (id) on delete set null,
  em timestamptz not null default now(),
  foreign key (empresa_id, cartao_id) references public.proj_cartoes (empresa_id, id) on delete cascade
);
create index proj_historico_cartao on public.proj_historico (cartao_id, em);

-- histórico: criação e cada troca de lista (quem, de onde, para onde, quando)
create function public.proj_cartoes_historico() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.lista_id is distinct from old.lista_id then
    insert into public.proj_historico (empresa_id, cartao_id, de_lista_id, para_lista_id, de_nome, para_nome, usuario_id)
    values (
      new.empresa_id, new.id,
      case when tg_op = 'UPDATE' then old.lista_id end,
      new.lista_id,
      coalesce((select l.nome from public.proj_listas l
                 where tg_op = 'UPDATE' and l.id = old.lista_id), ''),
      coalesce((select l.nome from public.proj_listas l where l.id = new.lista_id), ''),
      auth.uid()
    );
  end if;
  return null;
end $$;
create trigger proj_cartoes_historico after insert or update of lista_id on public.proj_cartoes
  for each row execute function public.proj_cartoes_historico();
revoke execute on function public.proj_cartoes_historico() from public, anon, authenticated;

-- ───────────── revisões de arquivos de projeto ─────────────

create table public.proj_revisoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  disciplina_id uuid,
  codigo text not null check (length(trim(codigo)) between 1 and 80),
  titulo text not null default '',
  revisao text not null default 'R00' check (length(trim(revisao)) between 1 and 20),
  data date not null default current_date,
  status text not null default 'em_elaboracao'
    check (status in ('em_elaboracao', 'para_aprovacao', 'aprovado', 'substituido')),
  arquivo_path text,
  arquivo_nome text not null default '',
  tamanho bigint not null default 0 check (tamanho >= 0),
  observacao text not null default '',
  enviado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade,
  foreign key (empresa_id, empreendimento_id, disciplina_id)
    references public.proj_disciplinas (empresa_id, empreendimento_id, id) on delete set null (disciplina_id)
);
create unique index proj_revisoes_doc on public.proj_revisoes (empreendimento_id, lower(trim(codigo)), lower(trim(revisao)));
create index proj_revisoes_emp on public.proj_revisoes (empresa_id, empreendimento_id, disciplina_id, codigo);
create trigger proj_revisoes_updated before update on public.proj_revisoes
  for each row execute function public.tocar_updated_at();

-- aprovar uma revisão substitui as aprovadas anteriores do mesmo documento
create function public.proj_revisoes_substituir() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'aprovado' and (tg_op = 'INSERT' or old.status is distinct from 'aprovado') then
    update public.proj_revisoes r
       set status = 'substituido'
     where r.empreendimento_id = new.empreendimento_id
       and lower(trim(r.codigo)) = lower(trim(new.codigo))
       and r.id <> new.id and r.status = 'aprovado';
  end if;
  return null;
end $$;
create trigger proj_revisoes_substituir after insert or update of status on public.proj_revisoes
  for each row execute function public.proj_revisoes_substituir();
revoke execute on function public.proj_revisoes_substituir() from public, anon, authenticated;

-- ───────────── acesso ─────────────

create function public.pode_ver_cartao_proj(p_cartao uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.proj_cartoes c
                  where c.id = p_cartao and c.empresa_id = public.minha_empresa_id()
                    and public.pode_ver_empreendimento(c.empreendimento_id))
$$;

revoke all on public.proj_disciplinas, public.proj_quadros, public.proj_listas, public.proj_cartoes,
  public.proj_checklist_itens, public.proj_comentarios, public.proj_anexos, public.proj_historico,
  public.proj_revisoes from anon, authenticated;
grant select, insert, update, delete on public.proj_disciplinas, public.proj_quadros, public.proj_listas,
  public.proj_cartoes, public.proj_checklist_itens, public.proj_comentarios, public.proj_anexos,
  public.proj_revisoes to authenticated;
grant select on public.proj_historico to authenticated;
grant all on public.proj_disciplinas, public.proj_quadros, public.proj_listas, public.proj_cartoes,
  public.proj_checklist_itens, public.proj_comentarios, public.proj_anexos, public.proj_historico,
  public.proj_revisoes to service_role;

alter table public.proj_disciplinas enable row level security;
alter table public.proj_quadros enable row level security;
alter table public.proj_listas enable row level security;
alter table public.proj_cartoes enable row level security;
alter table public.proj_checklist_itens enable row level security;
alter table public.proj_comentarios enable row level security;
alter table public.proj_anexos enable row level security;
alter table public.proj_historico enable row level security;
alter table public.proj_revisoes enable row level security;

-- disciplinas, quadros, listas e revisões: vê quem vê o empreendimento; grava admin/engenheiro
create policy proj_disciplinas_ver on public.proj_disciplinas for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy proj_disciplinas_gravar on public.proj_disciplinas for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro'))
         and public.pode_ver_empreendimento(empreendimento_id))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro'))
              and public.pode_ver_empreendimento(empreendimento_id));

create policy proj_quadros_ver on public.proj_quadros for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy proj_quadros_gravar on public.proj_quadros for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro'))
         and public.pode_ver_empreendimento(empreendimento_id))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro'))
              and public.pode_ver_empreendimento(empreendimento_id));

create policy proj_listas_ver on public.proj_listas for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy proj_listas_gravar on public.proj_listas for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro'))
         and public.pode_ver_empreendimento(empreendimento_id))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro'))
              and public.pode_ver_empreendimento(empreendimento_id));

create policy proj_revisoes_ver on public.proj_revisoes for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy proj_revisoes_gravar on public.proj_revisoes for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro'))
         and public.pode_ver_empreendimento(empreendimento_id))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro'))
              and public.pode_ver_empreendimento(empreendimento_id));

-- cartões: qualquer membro do empreendimento cria e edita; apaga admin/engenheiro
create policy proj_cartoes_ver on public.proj_cartoes for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy proj_cartoes_criar on public.proj_cartoes for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and criado_por = (select auth.uid())
              and public.pode_ver_empreendimento(empreendimento_id));
create policy proj_cartoes_alterar on public.proj_cartoes for update to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id))
  with check (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy proj_cartoes_apagar on public.proj_cartoes for delete to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro'))
         and public.pode_ver_empreendimento(empreendimento_id));

-- checklist: membros criam e marcam; apaga quem criou ou admin/engenheiro
create policy proj_checklist_ver on public.proj_checklist_itens for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_cartao_proj(cartao_id));
create policy proj_checklist_criar on public.proj_checklist_itens for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and criado_por = (select auth.uid())
              and public.pode_ver_cartao_proj(cartao_id));
create policy proj_checklist_alterar on public.proj_checklist_itens for update to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_cartao_proj(cartao_id))
  with check (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_cartao_proj(cartao_id));
create policy proj_checklist_apagar on public.proj_checklist_itens for delete to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_cartao_proj(cartao_id)
         and (criado_por = (select auth.uid()) or (select public.tem_papel('admin_empresa', 'engenheiro'))));

-- comentários: autor escreve e edita o seu; apaga o autor ou admin/engenheiro
create policy proj_comentarios_ver on public.proj_comentarios for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_cartao_proj(cartao_id));
create policy proj_comentarios_criar on public.proj_comentarios for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and autor_id = (select auth.uid())
              and public.pode_ver_cartao_proj(cartao_id));
create policy proj_comentarios_alterar on public.proj_comentarios for update to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and autor_id = (select auth.uid())
         and public.pode_ver_cartao_proj(cartao_id))
  with check (empresa_id = (select public.minha_empresa_id()) and autor_id = (select auth.uid())
              and public.pode_ver_cartao_proj(cartao_id));
create policy proj_comentarios_apagar on public.proj_comentarios for delete to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_cartao_proj(cartao_id)
         and (autor_id = (select auth.uid()) or (select public.tem_papel('admin_empresa', 'engenheiro'))));

-- anexos: membros anexam; apaga quem enviou ou admin/engenheiro
create policy proj_anexos_ver on public.proj_anexos for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_cartao_proj(cartao_id));
create policy proj_anexos_criar on public.proj_anexos for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and enviado_por = (select auth.uid())
              and public.pode_ver_cartao_proj(cartao_id));
create policy proj_anexos_apagar on public.proj_anexos for delete to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_cartao_proj(cartao_id)
         and (enviado_por = (select auth.uid()) or (select public.tem_papel('admin_empresa', 'engenheiro'))));

-- histórico: só leitura (gravado pelo trigger)
create policy proj_historico_ver on public.proj_historico for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_cartao_proj(cartao_id));

-- ───────────── RPCs ─────────────

-- Cria o quadro com as listas do modelo; no 1º quadro do empreendimento, cria as disciplinas padrão.
-- Roda com os direitos de quem chama (RLS: só admin/engenheiro cria quadro).
create function public.proj_criar_quadro(
  p_empreendimento uuid, p_nome text, p_descricao text default '', p_modelo text default 'padrao'
) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_quadro uuid;
  v_listas text[];
  i integer;
begin
  if p_modelo not in ('padrao', 'compatibilizacao') then
    raise exception 'Modelo de quadro inválido' using errcode = '22023';
  end if;
  insert into public.proj_quadros (empreendimento_id, nome, descricao, modelo)
  values (p_empreendimento, trim(p_nome), coalesce(p_descricao, ''), p_modelo)
  returning id into v_quadro;

  v_listas := case p_modelo
    when 'compatibilizacao' then array['Aberto', 'Em análise', 'Em correção', 'Validação', 'Resolvido']
    else array['A fazer', 'Em andamento', 'Em revisão', 'Aguardando cliente/projetista', 'Concluído']
  end;
  for i in 1 .. array_length(v_listas, 1) loop
    insert into public.proj_listas (empreendimento_id, quadro_id, nome, ordem, conclusao)
    values (p_empreendimento, v_quadro, v_listas[i], i * 1024, i = array_length(v_listas, 1));
  end loop;

  if not exists (select 1 from public.proj_disciplinas d where d.empreendimento_id = p_empreendimento) then
    insert into public.proj_disciplinas (empreendimento_id, nome, cor, ordem)
    select p_empreendimento, x.nome, x.cor, x.ordem
      from (values
        ('Arquitetura', '#2563eb', 1), ('Estrutural', '#dc2626', 2), ('Fundações', '#92400e', 3),
        ('Hidrossanitário', '#0891b2', 4), ('Elétrico', '#ca8a04', 5), ('SPDA', '#7c3aed', 6),
        ('Incêndio', '#ea580c', 7), ('Climatização', '#0d9488', 8), ('Paisagismo', '#16a34a', 9),
        ('Impermeabilização', '#475569', 10)
      ) as x (nome, cor, ordem);
  end if;
  return v_quadro;
end $$;
revoke execute on function public.proj_criar_quadro(uuid, text, text, text) from public, anon;
grant execute on function public.proj_criar_quadro(uuid, text, text, text) to authenticated;

-- Renumera a ordem dos cartões de uma lista (1024, 2048, …) quando as médias ficam apertadas.
create function public.proj_rebalancear(p_lista uuid) returns void
language sql set search_path = '' as $$
  update public.proj_cartoes c set ordem = n.pos * 1024
    from (select id, row_number() over (order by ordem, created_at) as pos
            from public.proj_cartoes where lista_id = p_lista) n
   where c.id = n.id and c.ordem is distinct from n.pos * 1024
$$;
revoke execute on function public.proj_rebalancear(uuid) from public, anon;
grant execute on function public.proj_rebalancear(uuid) to authenticated;

-- ───────────── Storage ─────────────

create function public.pode_ver_arquivo_projeto(p_nome text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.uuid_ou_nulo((storage.foldername(p_nome))[1]) = public.minha_empresa_id()
     and exists (select 1 from public.empreendimentos e
                  where e.id = public.uuid_ou_nulo((storage.foldername(p_nome))[2])
                    and e.empresa_id = public.minha_empresa_id()
                    and public.pode_ver_empreendimento(e.id))
$$;

insert into storage.buckets (id, name, public)
values ('projetos', 'projetos', false)
on conflict (id) do nothing;

create policy projetos_ver on storage.objects for select to authenticated
  using (bucket_id = 'projetos' and public.pode_ver_arquivo_projeto(name));
create policy projetos_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'projetos' and public.pode_ver_arquivo_projeto(name));
create policy projetos_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'projetos' and public.pode_ver_arquivo_projeto(name)
         and (owner_id = (select auth.uid())::text or (select public.tem_papel('admin_empresa', 'engenheiro'))));
