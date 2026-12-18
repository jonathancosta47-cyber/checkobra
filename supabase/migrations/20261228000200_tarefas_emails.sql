-- Agenda e Tarefas: e-mails (etapa 3).
--  • tar_envios_pdf: envio automático do resumo da semana (ex.: toda sexta às 17h para a
--    diretoria), por obra, equipe ou pessoa. Gerência cadastra; a empresa vê.
--  • tar_lembretes_enviados: cada lembrete de compromisso sai uma vez (evento, dia, minutos).
--  • tar_preferencias.resumo_enviado_em: o resumo diário sai uma vez por dia.
--  • tar_envios_email: registro dos e-mails (para ver o que falhou). Só a Edge Function grava.
-- A Edge Function lê com a chave de serviço; ninguém grava lembretes e registros pela API.

alter table public.tar_preferencias add column resumo_enviado_em date;

create table public.tar_envios_pdf (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  recorte_tipo text not null check (recorte_tipo in ('obra', 'equipe', 'pessoa')),
  recorte_id uuid not null,
  rotulo text not null default '' check (length(rotulo) <= 200),
  dia_semana smallint not null default 5 check (dia_semana between 0 and 6), -- 0 = domingo
  hora smallint not null default 17 check (hora between 0 and 23),
  destinatarios text[] not null check (cardinality(destinatarios) between 1 and 30),
  ativo boolean not null default true,
  ultimo_envio date,
  criado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index tar_envios_pdf_emp on public.tar_envios_pdf (empresa_id) where ativo;

create table public.tar_lembretes_enviados (
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  evento_id uuid not null references public.tar_eventos (id) on delete cascade,
  dia date not null,
  minutos integer not null,
  enviado_em timestamptz not null default now(),
  primary key (evento_id, dia, minutos)
);

create table public.tar_envios_email (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  tipo text not null,
  destinatarios text[] not null default '{}',
  assunto text not null default '',
  status text not null check (status in ('enviado', 'falhou')),
  erro text not null default '',
  referencia uuid, -- tarefa, evento ou ata
  created_at timestamptz not null default now()
);
create index tar_envios_email_emp on public.tar_envios_email (empresa_id, created_at desc);

-- grants e RLS (módulo "tarefas")
do $$
declare
  t text;
begin
  foreach t in array array['tar_envios_pdf', 'tar_envios_email'] loop
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy plat_ler on public.%I as restrictive for select to authenticated using ((select public.meu_modulo_contratado(%L)))', t, 'tarefas');
    execute format('create policy plat_inserir on public.%I as restrictive for insert to authenticated with check ((select public.posso_gravar_modulo(%L)))', t, 'tarefas');
    execute format('create policy plat_alterar on public.%I as restrictive for update to authenticated using ((select public.posso_gravar_modulo(%L))) with check ((select public.posso_gravar_modulo(%L)))', t, 'tarefas', 'tarefas');
    execute format('create policy plat_apagar on public.%I as restrictive for delete to authenticated using ((select public.posso_gravar_modulo(%L)))', t, 'tarefas');
  end loop;
end $$;
grant select, insert, update, delete on public.tar_envios_pdf to authenticated;
grant select on public.tar_envios_email to authenticated;
revoke all on public.tar_lembretes_enviados from public, anon, authenticated;
grant all on public.tar_lembretes_enviados to service_role;
alter table public.tar_lembretes_enviados enable row level security;

create policy tar_envios_pdf_ver on public.tar_envios_pdf for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()));
create policy tar_envios_pdf_gravar on public.tar_envios_pdf for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.tar_gestor()))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.tar_gestor()));
-- registro dos e-mails: a gerência consulta
create policy tar_envios_email_ver on public.tar_envios_email for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.tar_gestor()));

-- ata enviada para revisão / aprovada: avisa os convidados internos e quem organizou (no app; o
-- e-mail sai pela Edge Function — a aprovada vai com o PDF)
create function public.tar_atas_avisar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  e record;
  p record;
  v_tipo text;
begin
  if new.status is not distinct from old.status or new.status not in ('revisao', 'aprovada') then
    return null;
  end if;
  v_tipo := case new.status when 'revisao' then 'ata_revisao' else 'ata_aprovada' end;
  select id, empresa_id, titulo, inicio, organizador_id into e from public.tar_eventos where id = new.evento_id;
  for p in
    select distinct x.perfil_id from (
      select e.organizador_id as perfil_id
      union all
      select coalesce(ep.perfil_id, em.perfil_id)
        from public.tar_evento_participantes ep
        left join public.tar_equipe_membros em on em.equipe_id = ep.equipe_id
       where ep.evento_id = e.id
    ) x where x.perfil_id is not null
  loop
    perform public.tar_notificar(e.empresa_id, p.perfil_id, v_tipo,
      case v_tipo when 'ata_revisao' then 'Ata para revisar: ' else 'Ata aprovada: ' end || e.titulo,
      to_char(e.inicio at time zone 'America/Sao_Paulo', 'DD/MM/YYYY'),
      '/tarefas?aba=reunioes&evento=' || e.id, null, e.id);
  end loop;
  return null;
end $$;
create trigger tar_atas_avisar after update of status on public.tar_atas
  for each row execute function public.tar_atas_avisar();
revoke execute on function public.tar_atas_avisar() from public, anon, authenticated;
