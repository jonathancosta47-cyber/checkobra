-- Visualizador IFC (BIM) — parte 1: modelos e arquivos.
--  • bim_modelos: cada linha é uma revisão de um modelo (grupo_id liga as revisões do mesmo modelo;
--    na 1ª revisão grupo_id = id). Guarda o .ifc original e o .frag convertido no navegador.
--  • Bucket privado "modelos-bim": <empresa>/<empreendimento>/<modelo>/arquivo.
--  • RLS: vê quem enxerga o empreendimento; envia, troca revisão, atualiza e apaga só admin/engenheiro.

create table public.bim_modelos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  grupo_id uuid not null,
  nome text not null check (length(trim(nome)) between 1 and 120),
  disciplina text not null default 'arquitetura'
    check (disciplina in ('arquitetura', 'estrutura', 'hidraulica', 'eletrica', 'climatizacao', 'incendio', 'outra')),
  revisao text not null default 'R00' check (length(trim(revisao)) between 1 and 20),
  arquivo_ifc_path text,
  arquivo_frag_path text,
  tamanho bigint not null default 0 check (tamanho >= 0), -- bytes do .ifc
  tamanho_frag bigint check (tamanho_frag is null or tamanho_frag >= 0),
  status text not null default 'enviando' check (status in ('enviando', 'convertendo', 'pronto', 'erro')),
  mensagem_erro text not null default '',
  schema_ifc text check (schema_ifc is null or schema_ifc in ('IFC2X3', 'IFC4', 'IFC4X3')),
  enviado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (empresa_id, id),
  unique (grupo_id, revisao),
  check (status <> 'pronto' or arquivo_frag_path is not null),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade
);
create index bim_modelos_emp on public.bim_modelos (empresa_id, empreendimento_id, disciplina, created_at desc);
create index bim_modelos_grupo on public.bim_modelos (grupo_id, created_at desc);
create trigger bim_modelos_updated before update on public.bim_modelos
  for each row execute function public.tocar_updated_at();

-- grupo_id: sem informar, a revisão abre um grupo novo; informado, tem de ser do mesmo empreendimento.
create function public.bim_modelos_grupo() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.grupo_id is null or new.grupo_id = new.id then
      new.grupo_id := new.id;
    elsif not exists (select 1 from public.bim_modelos m
                       where m.id = new.grupo_id and m.empreendimento_id = new.empreendimento_id) then
      raise exception 'Revisão de outro modelo' using errcode = '23503';
    end if;
  elsif (new.empreendimento_id, new.grupo_id) is distinct from (old.empreendimento_id, old.grupo_id) then
    raise exception 'O modelo não muda de empreendimento nem de grupo' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger bim_modelos_grupo before insert or update on public.bim_modelos
  for each row execute function public.bim_modelos_grupo();
revoke execute on function public.bim_modelos_grupo() from public, anon, authenticated;

revoke all on public.bim_modelos from anon, authenticated;
grant select, insert, update, delete on public.bim_modelos to authenticated;
grant all on public.bim_modelos to service_role;
alter table public.bim_modelos enable row level security;

create policy bim_modelos_ver on public.bim_modelos for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy bim_modelos_criar on public.bim_modelos for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro'))
              and enviado_por = (select auth.uid()) and public.pode_ver_empreendimento(empreendimento_id));
create policy bim_modelos_alterar on public.bim_modelos for update to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro'))
         and public.pode_ver_empreendimento(empreendimento_id))
  with check (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy bim_modelos_apagar on public.bim_modelos for delete to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro'))
         and public.pode_ver_empreendimento(empreendimento_id));

-- ───────────── Storage ─────────────

create function public.pode_ver_arquivo_bim(p_nome text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.bim_modelos m
     where m.id = public.uuid_ou_nulo((storage.foldername(p_nome))[3])
       and m.empreendimento_id = public.uuid_ou_nulo((storage.foldername(p_nome))[2])
       and m.empresa_id = public.uuid_ou_nulo((storage.foldername(p_nome))[1])
       and m.empresa_id = public.minha_empresa_id()
       and public.pode_ver_empreendimento(m.empreendimento_id)
  )
$$;

-- sem limite próprio: vale o limite global de arquivo do projeto Supabase (50 MB no plano gratuito)
insert into storage.buckets (id, name, public)
values ('modelos-bim', 'modelos-bim', false)
on conflict (id) do nothing;

create policy modelos_bim_ver on storage.objects for select to authenticated
  using (bucket_id = 'modelos-bim' and public.pode_ver_arquivo_bim(name));
create policy modelos_bim_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'modelos-bim' and public.pode_ver_arquivo_bim(name)
              and (select public.tem_papel('admin_empresa', 'engenheiro')));
create policy modelos_bim_substituir on storage.objects for update to authenticated
  using (bucket_id = 'modelos-bim' and public.pode_ver_arquivo_bim(name)
         and (select public.tem_papel('admin_empresa', 'engenheiro')))
  with check (bucket_id = 'modelos-bim' and public.pode_ver_arquivo_bim(name));
create policy modelos_bim_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'modelos-bim' and public.pode_ver_arquivo_bim(name)
         and (select public.tem_papel('admin_empresa', 'engenheiro')));
