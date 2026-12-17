-- Gestão de Projetos: visualizador de PDF (pranchas e documentos ligados às revisões).
--  • proj_revisoes ganha o número de páginas e a miniatura da 1ª página (gerada no aparelho).
--  • proj_pdf_marcacoes: nuvem, retângulo, seta, texto e caneta sobre uma página, em coordenadas do
--    PDF (o arquivo original nunca é alterado). Vê quem vê o empreendimento; marca admin/engenheiro;
--    altera/apaga o autor ou admin/engenheiro.
--  • proj_cartoes ganha o vínculo com a revisão, a página e a marcação ("Abrir no PDF").
-- Liberado junto com o módulo "projetos" (policies restritivas plat_*).

alter table public.proj_revisoes
  add column paginas integer check (paginas is null or paginas between 1 and 100000),
  add column miniatura_path text,
  add constraint proj_revisoes_emp_id unique (empresa_id, empreendimento_id, id);

create table public.proj_pdf_marcacoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  revisao_id uuid not null,
  pagina integer not null check (pagina >= 1),
  tipo text not null check (tipo in ('nuvem', 'retangulo', 'seta', 'texto', 'caneta')),
  -- [[x, y], ...] no espaço do usuário do PDF (pontos, origem embaixo à esquerda, sem rotação)
  pontos jsonb not null
    check (jsonb_typeof(pontos) = 'array' and jsonb_array_length(pontos) between 1 and 5000),
  texto text not null default '' check (length(texto) <= 2000),
  cor text not null default '#702B32' check (cor ~ '^#[0-9A-Fa-f]{6}$'),
  autor_id uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (empresa_id, empreendimento_id, id),
  foreign key (empresa_id, empreendimento_id, revisao_id)
    references public.proj_revisoes (empresa_id, empreendimento_id, id) on delete cascade
);
create index proj_pdf_marcacoes_rev on public.proj_pdf_marcacoes (revisao_id, pagina);
create trigger proj_pdf_marcacoes_updated before update on public.proj_pdf_marcacoes
  for each row execute function public.tocar_updated_at();

-- a marcação não muda de documento, de página nem de autor
create function public.proj_pdf_marcacoes_fixas() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.revisao_id is distinct from old.revisao_id or new.pagina is distinct from old.pagina
     or new.autor_id is distinct from old.autor_id or new.empresa_id is distinct from old.empresa_id
     or new.empreendimento_id is distinct from old.empreendimento_id then
    raise exception 'A marcação não pode mudar de documento, página ou autor.';
  end if;
  return new;
end $$;
create trigger proj_pdf_marcacoes_fixas before update on public.proj_pdf_marcacoes
  for each row execute function public.proj_pdf_marcacoes_fixas();
revoke execute on function public.proj_pdf_marcacoes_fixas() from public, anon, authenticated;

alter table public.proj_cartoes
  add column pdf_revisao_id uuid,
  add column pdf_pagina integer check (pdf_pagina is null or pdf_pagina >= 1),
  add column pdf_marcacao_id uuid,
  add foreign key (empresa_id, empreendimento_id, pdf_revisao_id)
    references public.proj_revisoes (empresa_id, empreendimento_id, id) on delete set null (pdf_revisao_id),
  add foreign key (empresa_id, empreendimento_id, pdf_marcacao_id)
    references public.proj_pdf_marcacoes (empresa_id, empreendimento_id, id) on delete set null (pdf_marcacao_id);
create index proj_cartoes_pdf on public.proj_cartoes (pdf_revisao_id) where pdf_revisao_id is not null;
create index proj_cartoes_pdf_marcacao on public.proj_cartoes (pdf_marcacao_id) where pdf_marcacao_id is not null;

revoke all on public.proj_pdf_marcacoes from anon, authenticated;
grant select, insert, update, delete on public.proj_pdf_marcacoes to authenticated;
grant all on public.proj_pdf_marcacoes to service_role;
alter table public.proj_pdf_marcacoes enable row level security;

create policy proj_pdf_marcacoes_ver on public.proj_pdf_marcacoes for select to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id));
create policy proj_pdf_marcacoes_criar on public.proj_pdf_marcacoes for insert to authenticated
  with check (empresa_id = (select public.minha_empresa_id())
              and (select public.tem_papel('admin_empresa', 'engenheiro'))
              and public.pode_ver_empreendimento(empreendimento_id)
              and autor_id = (select auth.uid()));
create policy proj_pdf_marcacoes_alterar on public.proj_pdf_marcacoes for update to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id)
         and (autor_id = (select auth.uid()) or (select public.tem_papel('admin_empresa', 'engenheiro'))))
  with check (empresa_id = (select public.minha_empresa_id()));
create policy proj_pdf_marcacoes_apagar on public.proj_pdf_marcacoes for delete to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id)
         and (autor_id = (select auth.uid()) or (select public.tem_papel('admin_empresa', 'engenheiro'))));

create policy plat_ler on public.proj_pdf_marcacoes as restrictive for select to authenticated
  using ((select public.meu_modulo_contratado('projetos')));
create policy plat_inserir on public.proj_pdf_marcacoes as restrictive for insert to authenticated
  with check ((select public.posso_gravar_modulo('projetos')));
create policy plat_alterar on public.proj_pdf_marcacoes as restrictive for update to authenticated
  using ((select public.posso_gravar_modulo('projetos')))
  with check ((select public.posso_gravar_modulo('projetos')));
create policy plat_apagar on public.proj_pdf_marcacoes as restrictive for delete to authenticated
  using ((select public.posso_gravar_modulo('projetos')));
