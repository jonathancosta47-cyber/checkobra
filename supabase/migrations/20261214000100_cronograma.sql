-- Prazo › Cronograma (Gantt): EAP nas tarefas, dependências entre tarefas (TI/II/TT/IT com
-- defasagem), linhas de base e calendário da obra. O Gantt edita as mesmas lp_tarefas do Painel,
-- da Linha de balanço e da lista; tarefas-resumo ficam fora do Painel/PPC (filtradas no app).
--  • lp_dependencias: preenchidas pelo sequenciamento da empresa (seq_atividades.depende, mesmo
--    local) para as tarefas que já existem e, por trigger, para as novas tarefas programadas no
--    app (as importadas trazem as predecessoras do MS Project).
--  • lp_linhas_base / lp_linha_base_tarefas: retrato das datas (só admin/engenheiro).
--  • lp_calendarios (dias de trabalho) e lp_paralisacoes (feriados locais e paralisações). Os
--    feriados nacionais são somados no app para qualquer ano.

-- ───────────── EAP nas tarefas ─────────────

alter table public.lp_tarefas
  add column pai_id uuid,
  add column ordem_eap numeric,
  add column tipo text not null default 'tarefa' check (tipo in ('tarefa', 'resumo', 'marco')),
  add column duracao_dias integer check (duracao_dias is null or duracao_dias >= 0),
  add constraint lp_tarefas_pai_diferente check (pai_id is null or pai_id <> id),
  add constraint lp_tarefas_pai_fk foreign key (empresa_id, empreendimento_id, pai_id)
    references public.lp_tarefas (empresa_id, empreendimento_id, id) on delete cascade;
create index lp_tarefas_pai on public.lp_tarefas (pai_id) where pai_id is not null;

-- quem não é admin/engenheiro continua sem mexer na programação (agora também na EAP)
create or replace function public.lp_tarefas_campos_do_campo() returns trigger
language plpgsql set search_path = '' as $$
begin
  if public.tem_papel('admin_empresa', 'engenheiro') then return new; end if;
  if (new.empreendimento_id, new.local_id, new.empreiteiro_id, new.agrupador, new.pacote, new.nome, new.inicio, new.termino, new.peso, new.codigo_sequencia, new.origem, new.importacao_id, new.pai_id, new.ordem_eap, new.tipo, new.duracao_dias)
     is distinct from
     (old.empreendimento_id, old.local_id, old.empreiteiro_id, old.agrupador, old.pacote, old.nome, old.inicio, old.termino, old.peso, old.codigo_sequencia, old.origem, old.importacao_id, old.pai_id, old.ordem_eap, old.tipo, old.duracao_dias) then
    raise exception 'Somente admin ou engenheiro alteram a programação da tarefa' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function public.lp_tarefas_campos_do_campo() from public, anon, authenticated;

-- ───────────── dependências ─────────────

create table public.lp_dependencias (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  antecessora_id uuid not null,
  sucessora_id uuid not null,
  tipo text not null default 'TI' check (tipo in ('TI', 'II', 'TT', 'IT')),
  defasagem_dias integer not null default 0 check (defasagem_dias between -3650 and 3650),
  created_at timestamptz not null default now(),
  unique (antecessora_id, sucessora_id),
  check (antecessora_id <> sucessora_id),
  foreign key (empresa_id, empreendimento_id, antecessora_id)
    references public.lp_tarefas (empresa_id, empreendimento_id, id) on delete cascade,
  foreign key (empresa_id, empreendimento_id, sucessora_id)
    references public.lp_tarefas (empresa_id, empreendimento_id, id) on delete cascade
);
create index lp_dependencias_emp on public.lp_dependencias (empresa_id, empreendimento_id);
create index lp_dependencias_sucessora on public.lp_dependencias (sucessora_id);

-- ───────────── linhas de base ─────────────

create table public.lp_linhas_base (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  nome text not null check (length(trim(nome)) between 1 and 120),
  criada_por uuid default auth.uid() references auth.users (id) on delete set null,
  criada_em timestamptz not null default now(),
  unique (empresa_id, id),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade
);
create index lp_linhas_base_emp on public.lp_linhas_base (empresa_id, empreendimento_id, criada_em desc);

create table public.lp_linha_base_tarefas (
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  linha_base_id uuid not null,
  tarefa_id uuid not null references public.lp_tarefas (id) on delete cascade,
  inicio date not null,
  fim date not null,
  duracao integer not null default 0,
  primary key (linha_base_id, tarefa_id),
  foreign key (empresa_id, linha_base_id) references public.lp_linhas_base (empresa_id, id) on delete cascade
);

-- Salva o retrato atual das datas (roda com os direitos de quem chama: só admin/engenheiro).
create function public.lp_salvar_linha_base(p_empreendimento uuid, p_nome text) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_id uuid;
begin
  insert into public.lp_linhas_base (empreendimento_id, nome) values (p_empreendimento, trim(p_nome))
  returning id into v_id;
  insert into public.lp_linha_base_tarefas (linha_base_id, tarefa_id, inicio, fim, duracao)
  select v_id, t.id, t.inicio, t.termino, coalesce(t.duracao_dias, (t.termino - t.inicio) + 1)
    from public.lp_tarefas t
   where t.empreendimento_id = p_empreendimento and t.empresa_id = public.minha_empresa_id();
  return v_id;
end $$;
revoke execute on function public.lp_salvar_linha_base(uuid, text) from public, anon;
grant execute on function public.lp_salvar_linha_base(uuid, text) to authenticated;

-- ───────────── calendário da obra ─────────────

create table public.lp_calendarios (
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  dias_trabalho smallint[] not null default '{1,2,3,4,5}'
    check (dias_trabalho <@ '{0,1,2,3,4,5,6}'::smallint[] and cardinality(dias_trabalho) between 1 and 7),
  updated_at timestamptz not null default now(),
  primary key (empresa_id, empreendimento_id),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade
);
create trigger lp_calendarios_updated before update on public.lp_calendarios
  for each row execute function public.tocar_updated_at();

create table public.lp_paralisacoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  data date not null,
  descricao text not null default '',
  unique (empreendimento_id, data),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade
);

-- ───────────── RLS (igual às lp_*: quem vê a obra lê; admin/engenheiro grava) ─────────────

revoke all on public.lp_dependencias, public.lp_linhas_base, public.lp_linha_base_tarefas,
  public.lp_calendarios, public.lp_paralisacoes from anon, authenticated;
grant select, insert, update, delete on public.lp_dependencias, public.lp_linhas_base,
  public.lp_linha_base_tarefas, public.lp_calendarios, public.lp_paralisacoes to authenticated;
grant all on public.lp_dependencias, public.lp_linhas_base, public.lp_linha_base_tarefas,
  public.lp_calendarios, public.lp_paralisacoes to service_role;
alter table public.lp_dependencias enable row level security;
alter table public.lp_linhas_base enable row level security;
alter table public.lp_linha_base_tarefas enable row level security;
alter table public.lp_calendarios enable row level security;
alter table public.lp_paralisacoes enable row level security;

do $$
declare
  t text;
begin
  foreach t in array array['lp_dependencias', 'lp_linhas_base', 'lp_calendarios', 'lp_paralisacoes'] loop
    execute format(
      'create policy %1$s_ver on public.%1$I for select to authenticated using (empresa_id = (select public.minha_empresa_id()) and public.pode_ver_empreendimento(empreendimento_id))', t);
    execute format(
      'create policy %1$s_gravar on public.%1$I for all to authenticated using (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel(''admin_empresa'', ''engenheiro'')) and public.pode_ver_empreendimento(empreendimento_id)) with check (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel(''admin_empresa'', ''engenheiro'')) and public.pode_ver_empreendimento(empreendimento_id))', t);
  end loop;
end $$;

create policy lp_linha_base_tarefas_ver on public.lp_linha_base_tarefas for select to authenticated
  using (empresa_id = (select public.minha_empresa_id())
         and exists (select 1 from public.lp_linhas_base b
                      where b.id = linha_base_id and public.pode_ver_empreendimento(b.empreendimento_id)));
create policy lp_linha_base_tarefas_gravar on public.lp_linha_base_tarefas for all to authenticated
  using (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro')))
  with check (empresa_id = (select public.minha_empresa_id()) and (select public.tem_papel('admin_empresa', 'engenheiro')));

-- plataforma SaaS: as tabelas novas seguem o módulo Prazo (planejamento)
do $$
declare
  t text;
begin
  foreach t in array array['lp_dependencias', 'lp_linhas_base', 'lp_linha_base_tarefas', 'lp_calendarios', 'lp_paralisacoes'] loop
    execute format('create policy plat_ler on public.%I as restrictive for select to authenticated using ((select public.meu_modulo_contratado(''planejamento'')))', t);
    execute format('create policy plat_inserir on public.%I as restrictive for insert to authenticated with check ((select public.posso_gravar_modulo(''planejamento'')))', t);
    execute format('create policy plat_alterar on public.%I as restrictive for update to authenticated using ((select public.posso_gravar_modulo(''planejamento''))) with check ((select public.posso_gravar_modulo(''planejamento'')))', t);
    execute format('create policy plat_apagar on public.%I as restrictive for delete to authenticated using ((select public.posso_gravar_modulo(''planejamento'')))', t);
  end loop;
end $$;

-- ───────────── dependências pelo sequenciamento ─────────────

-- Antecessoras do sequenciamento executivo PADRÃO (o mesmo de src/lib/sequenciamento-padrao.ts):
-- vale para a empresa que não personalizou o sequenciamento (sem linhas em seq_atividades).
create table public.seq_padrao_depende (
  codigo text primary key,
  depende text[] not null default '{}'
);
insert into public.seq_padrao_depende (codigo, depende) values
  ('inf.mob-inicial', '{}'),
  ('inf.locacao', '{inf.mob-inicial}'),
  ('inf.terraplenagem', '{inf.locacao}'),
  ('inf.contencao', '{inf.terraplenagem}'),
  ('inf.escavacao', '{inf.contencao}'),
  ('inf.fund-profundas', '{inf.escavacao}'),
  ('inf.fund-superficiais', '{inf.fund-profundas}'),
  ('ap.estrutura', '{inf.fund-superficiais}'),
  ('ap.chapisco-int', '{ap.estrutura}'),
  ('ap.prumada-hid', '{ap.estrutura}'),
  ('ap.alvenaria', '{ap.chapisco-int}'),
  ('ap.encunhamento', '{ap.alvenaria}'),
  ('ap.taliscas', '{ap.encunhamento}'),
  ('ap.infra-eletrica-alv', '{ap.encunhamento}'),
  ('ap.contramarco', '{ap.taliscas}'),
  ('ap.infra-ac', '{ap.infra-eletrica-alv}'),
  ('ap.distrib-hid-parede', '{ap.infra-eletrica-alv}'),
  ('ap.emboco-int', '{ap.contramarco,ap.infra-ac,ap.distrib-hid-parede}'),
  ('ap.distrib-hidross-teto', '{ap.emboco-int}'),
  ('ap.gas', '{ap.emboco-int}'),
  ('ap.teste-gas', '{ap.gas}'),
  ('ap.manta-acustica', '{ap.gas}'),
  ('ap.contrapiso-seco', '{ap.manta-acustica}'),
  ('ap.drywall-perfil', '{ap.contrapiso-seco}'),
  ('ap.infra-eletrica-dw', '{ap.drywall-perfil}'),
  ('ap.infra-hidross-dw', '{ap.infra-eletrica-dw}'),
  ('ap.fiacao', '{ap.infra-eletrica-dw}'),
  ('ap.infra-ac-dw', '{ap.infra-hidross-dw}'),
  ('ap.drywall-chapa', '{ap.infra-ac-dw,ap.fiacao}'),
  ('ap.imperm-umida', '{ap.drywall-chapa,ap.distrib-hidross-teto}'),
  ('ap.teste-estanqueidade', '{ap.imperm-umida}'),
  ('ap.piso-aquecido', '{ap.teste-estanqueidade}'),
  ('ap.contrapiso-umida', '{ap.piso-aquecido}'),
  ('ap.ralos', '{ap.contrapiso-umida}'),
  ('ap.ceramica', '{ap.contrapiso-umida}'),
  ('ap.forro-gesso', '{ap.ceramica,ap.ralos}'),
  ('ap.massa-pintura-1', '{ap.forro-gesso}'),
  ('ap.vento-kit', '{ap.massa-pintura-1}'),
  ('ap.tampos', '{ap.vento-kit}'),
  ('ap.esquadrias-aluminio', '{ap.massa-pintura-1,fac.textura,sac.textura}'),
  ('ap.quadros', '{ap.fiacao}'),
  ('ap.pintura-2', '{ap.tampos,ap.esquadrias-aluminio,ap.quadros}'),
  ('ap.esquadrias-madeira', '{ap.pintura-2,hall.pintura}'),
  ('ap.acab-eletricos', '{ap.esquadrias-madeira}'),
  ('ap.loucas', '{ap.esquadrias-madeira}'),
  ('ap.metais', '{ap.esquadrias-madeira}'),
  ('ap.luminarias', '{ap.acab-eletricos,ap.loucas,ap.metais}'),
  ('ap.retoque-pintura', '{ap.luminarias}'),
  ('ap.checklist', '{ap.retoque-pintura,sac.forro-madeira}'),
  ('ap.limpeza-final', '{ap.checklist}'),
  ('ap.vistoria-cliente', '{ap.limpeza-final}'),
  ('sac.chapisco-emboco', '{ap.emboco-int}'),
  ('sac.imperm', '{sac.chapisco-emboco}'),
  ('sac.contrapiso', '{sac.imperm}'),
  ('sac.tubulacoes', '{sac.contrapiso}'),
  ('sac.guarda-corpo', '{sac.tubulacoes}'),
  ('sac.soleiras', '{sac.guarda-corpo}'),
  ('sac.porcelanato', '{sac.soleiras}'),
  ('sac.forro-gesso', '{sac.porcelanato}'),
  ('sac.pintura-forro', '{sac.forro-gesso}'),
  ('sac.tampos', '{sac.pintura-forro}'),
  ('sac.textura', '{sac.tampos}'),
  ('sac.forro-madeira', '{sac.textura}'),
  ('fac.chapisco-emboco', '{ap.contramarco}'),
  ('fac.imperm-esquadrias', '{fac.chapisco-emboco}'),
  ('fac.concreto-aparente', '{fac.imperm-esquadrias}'),
  ('fac.peitoril', '{fac.concreto-aparente}'),
  ('fac.juntas', '{fac.peitoril}'),
  ('fac.porcelanato', '{fac.peitoril}'),
  ('fac.textura', '{fac.porcelanato,fac.juntas}'),
  ('fac.pu-juntas', '{fac.textura}'),
  ('fac.brises', '{fac.textura}'),
  ('fac.acm', '{fac.textura}'),
  ('fac.coifa', '{fac.textura}'),
  ('fac.balancins', '{fac.pu-juntas,fac.brises,fac.acm,fac.coifa}'),
  ('fac.limpeza', '{fac.pu-juntas,fac.brises,fac.acm,fac.coifa}'),
  ('esc.eletrica', '{ap.encunhamento}'),
  ('esc.emboco', '{esc.eletrica}'),
  ('esc.contramarco-pcf', '{esc.emboco}'),
  ('esc.contrapiso', '{esc.contramarco-pcf}'),
  ('esc.massa', '{esc.contrapiso}'),
  ('esc.corrimao', '{esc.massa}'),
  ('esc.venezianas', '{esc.corrimao}'),
  ('esc.pintura', '{esc.venezianas}'),
  ('esc.acab-eletricos', '{esc.pintura}'),
  ('esc.pcf', '{esc.acab-eletricos}'),
  ('esc.esmalte', '{esc.pcf}'),
  ('elev.regularizacao', '{ap.alvenaria}'),
  ('elev.imperm', '{elev.regularizacao}'),
  ('elev.pintura', '{elev.imperm}'),
  ('elev.eletrica', '{elev.pintura}'),
  ('elev.marcos', '{elev.eletrica}'),
  ('elev.guias', '{elev.marcos}'),
  ('elev.cabine', '{elev.guias}'),
  ('elev.liberacao', '{elev.cabine}'),
  ('elev.granito-portas', '{elev.liberacao}'),
  ('sh.pintura', '{ap.contrapiso-seco}'),
  ('sh.prumada-agua', '{sh.pintura}'),
  ('sh.prumada-eletrica', '{sh.pintura}'),
  ('sh.prumada-gas', '{sh.pintura}'),
  ('sh.prumada-incendio', '{sh.pintura}'),
  ('sh.hidrometro', '{sh.prumada-agua,cx.barrilete}'),
  ('sh.ramais', '{sh.prumada-eletrica}'),
  ('sh.fire-stop', '{sh.prumada-eletrica}'),
  ('sh.ventilacao-gas', '{sh.prumada-gas}'),
  ('sh.acab-incendio', '{sh.prumada-incendio}'),
  ('sh.marcenaria', '{sh.hidrometro,sh.ramais,sh.fire-stop,sh.ventilacao-gas}'),
  ('hall.hidrometro-forro', '{ap.distrib-hidross-teto}'),
  ('hall.forro', '{hall.hidrometro-forro,sh.ramais}'),
  ('hall.porcelanato', '{hall.forro}'),
  ('hall.pintura', '{hall.porcelanato,sh.acab-incendio}'),
  ('hall.luminarias', '{hall.pintura}'),
  ('hall.comunicacao', '{hall.pintura}'),
  ('cob.imperm', '{ap.alvenaria}'),
  ('cob.cobertura', '{cob.imperm}'),
  ('cob.calhas', '{cob.cobertura}'),
  ('cob.para-raios', '{cob.calhas}'),
  ('cob.laudo-aterramento', '{cob.para-raios}'),
  ('cob.laudo-spda', '{cob.para-raios}'),
  ('cx.barrilete', '{sh.prumada-agua}'),
  ('cx.imperm', '{cx.barrilete}'),
  ('cx.caixa', '{cx.imperm}'),
  ('cx.limpeza', '{cx.caixa}'),
  ('gar.spda-malha', '{ap.estrutura}'),
  ('gar.spda-bloco', '{inf.fund-superficiais}'),
  ('gar.imperm-baldrames', '{inf.fund-superficiais}'),
  ('gar.imperm-poco', '{inf.fund-superficiais}'),
  ('gar.retoque-teto', '{ap.estrutura}'),
  ('gar.pintura-teto', '{gar.retoque-teto}'),
  ('gar.drenagem-vertical', '{ap.estrutura}'),
  ('gar.cisterna-enterrada', '{ap.estrutura}'),
  ('gar.drenagem-horizontal', '{gar.cisterna-enterrada}'),
  ('gar.base-piso', '{gar.drenagem-horizontal,gar.drenagem-vertical,gar.spda-malha,gar.imperm-baldrames}'),
  ('gar.piso-concreto', '{gar.base-piso}'),
  ('gar.cisterna-laje', '{gar.piso-concreto}'),
  ('gar.imperm-cisternas', '{gar.cisterna-laje}'),
  ('gar.bombas', '{gar.imperm-cisternas}'),
  ('gar.tubulacoes-100', '{gar.bombas}'),
  ('gar.infra-eletrica', '{gar.piso-concreto}'),
  ('gar.cabeamento', '{gar.infra-eletrica}'),
  ('gar.quadros', '{gar.cabeamento}'),
  ('gar.gerador', '{gar.quadros}'),
  ('gar.comissionamento', '{gar.gerador}'),
  ('gar.subestacao', '{gar.quadros,ap.contrapiso-seco}'),
  ('gar.gradil', '{gar.subestacao}'),
  ('gar.tubulacoes-hid', '{gar.piso-concreto}'),
  ('gar.pintura-tubulacoes', '{gar.tubulacoes-hid}'),
  ('gar.imperm-rampas', '{gar.piso-concreto}'),
  ('gar.contrapiso-rampa', '{gar.imperm-rampas}'),
  ('gar.ladrilho', '{gar.contrapiso-rampa}'),
  ('gar.mureta', '{gar.piso-concreto}'),
  ('gar.imperm-parede-falsa', '{gar.mureta}'),
  ('gar.pintura-paredes', '{gar.imperm-parede-falsa}'),
  ('gar.parede-falsa', '{gar.pintura-paredes}'),
  ('gar.pressurizacao', '{gar.parede-falsa}'),
  ('gar.pintura-piso', '{gar.pintura-tubulacoes,gar.parede-falsa,gar.pintura-teto,gar.subestacao}'),
  ('acd.estrutura-piscina-ext', '{ap.estrutura}'),
  ('acd.muretas', '{ap.estrutura}'),
  ('acd.chapisco-emboco', '{acd.muretas,ap.contramarco}'),
  ('acd.ralos', '{gar.retoque-teto}'),
  ('acd.imperm', '{acd.estrutura-piscina-ext,acd.chapisco-emboco,acd.ralos}'),
  ('acd.protecao-neoprene', '{acd.imperm}'),
  ('acd.estrutura-piscina-int', '{acd.protecao-neoprene}'),
  ('acd.imp-piscina-manta', '{acd.estrutura-piscina-int}'),
  ('acd.imp-piscina-poli', '{acd.imp-piscina-manta}'),
  ('acd.revest-piscina', '{acd.imp-piscina-poli}'),
  ('acd.protecao-mecanica', '{acd.imperm}'),
  ('acd.contrapiso', '{acd.protecao-mecanica}'),
  ('acd.porcelanato', '{acd.contrapiso}'),
  ('acd.soleiras', '{acd.porcelanato}'),
  ('acd.guarda-corpo', '{acd.soleiras}'),
  ('acd.textura', '{acd.soleiras}'),
  ('acd.rufos', '{acd.textura}'),
  ('ext.esgoto', '{fac.balancins}'),
  ('ext.eletrica', '{fac.balancins}'),
  ('ext.agua', '{fac.balancins}'),
  ('ext.incendio', '{fac.balancins}'),
  ('ext.pluvial', '{fac.balancins}'),
  ('ext.baldrame-muros', '{ext.esgoto,ext.eletrica,ext.agua,ext.incendio,ext.pluvial}'),
  ('ext.imperm-baldrames', '{ext.baldrame-muros}'),
  ('ext.muro', '{ext.imperm-baldrames}'),
  ('ext.calcadas', '{ext.muro}'),
  ('ext.grama', '{ext.calcadas}'),
  ('flor.mureta', '{}'),
  ('flor.passantes', '{flor.mureta}'),
  ('flor.imp-int', '{flor.passantes}'),
  ('flor.prot-mecanica', '{flor.imp-int}'),
  ('flor.chapisco-emboco', '{flor.prot-mecanica}'),
  ('flor.fechamento', '{flor.chapisco-emboco}'),
  ('flor.terra', '{flor.fechamento}'),
  ('flor.plantio', '{flor.terra,acd.guarda-corpo}'),
  ('flor.irrigacao', '{flor.plantio}'),
  ('flor.iluminacao', '{flor.irrigacao}'),
  ('vist.avcb', '{esc.pcf,gar.pressurizacao,sh.acab-incendio}'),
  ('vist.sanepar', '{ap.metais,gar.tubulacoes-100}'),
  ('vist.smop', '{gar.bombas}'),
  ('vist.copel', '{cob.laudo-aterramento,gar.gradil}'),
  ('vist.cvco', '{vist.avcb,vist.sanepar,vist.smop,ext.grama,gar.pintura-piso,elev.granito-portas,hall.comunicacao}'),
  ('vist.condominio', '{vist.cvco,vist.copel,gar.ladrilho}');
revoke all on public.seq_padrao_depende from anon, authenticated;
grant select on public.seq_padrao_depende to authenticated;
grant all on public.seq_padrao_depende to service_role;
alter table public.seq_padrao_depende enable row level security;
create policy seq_padrao_depende_ver on public.seq_padrao_depende for select to authenticated using (true);

-- antecessoras de uma atividade para a empresa: as dela (se personalizou) ou as do padrão
create function public.seq_depende(p_empresa uuid, p_codigo text) returns text[]
language sql stable security definer set search_path = '' as $$
  select case
           when exists (select 1 from public.seq_atividades s where s.empresa_id = p_empresa)
             then coalesce((select s.depende from public.seq_atividades s
                             where s.empresa_id = p_empresa and s.codigo = p_codigo), '{}')
           else coalesce((select d.depende from public.seq_padrao_depende d where d.codigo = p_codigo), '{}')
         end
$$;
revoke execute on function public.seq_depende(uuid, text) from public, anon, authenticated;

-- Liga a tarefa às do mesmo local cujas atividades ela depende (e às que dependem dela), como
-- término-início sem defasagem. Só para tarefas programadas no app (as importadas trazem as
-- predecessoras do MS Project).
create function public.lp_dependencias_da_sequencia() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.codigo_sequencia = '' or new.origem = 'importacao' or new.tipo = 'resumo' then
    return null;
  end if;
  insert into public.lp_dependencias (empresa_id, empreendimento_id, antecessora_id, sucessora_id, tipo, defasagem_dias)
  select new.empresa_id, new.empreendimento_id, a.id, new.id, 'TI', 0
    from public.lp_tarefas a
   where a.empresa_id = new.empresa_id and a.empreendimento_id = new.empreendimento_id
     and a.local_id is not distinct from new.local_id and a.id <> new.id and a.tipo <> 'resumo'
     and a.origem <> 'importacao'
     and a.codigo_sequencia = any (public.seq_depende(new.empresa_id, new.codigo_sequencia))
  on conflict do nothing;
  insert into public.lp_dependencias (empresa_id, empreendimento_id, antecessora_id, sucessora_id, tipo, defasagem_dias)
  select new.empresa_id, new.empreendimento_id, new.id, b.id, 'TI', 0
    from public.lp_tarefas b
   where b.empresa_id = new.empresa_id and b.empreendimento_id = new.empreendimento_id
     and b.local_id is not distinct from new.local_id and b.id <> new.id and b.tipo <> 'resumo'
     and b.origem <> 'importacao' and b.codigo_sequencia <> ''
     and new.codigo_sequencia = any (public.seq_depende(b.empresa_id, b.codigo_sequencia))
  on conflict do nothing;
  return null;
end $$;
revoke execute on function public.lp_dependencias_da_sequencia() from public, anon, authenticated;
create trigger lp_tarefas_dependencias after insert on public.lp_tarefas
  for each row execute function public.lp_dependencias_da_sequencia();

-- as tarefas que já existem
insert into public.lp_dependencias (empresa_id, empreendimento_id, antecessora_id, sucessora_id, tipo, defasagem_dias)
select distinct s.empresa_id, s.empreendimento_id, a.id, s.id, 'TI', 0
  from public.lp_tarefas s
  join public.lp_tarefas a on a.empresa_id = s.empresa_id and a.empreendimento_id = s.empreendimento_id
                          and a.local_id is not distinct from s.local_id and a.id <> s.id
                          and a.codigo_sequencia = any (public.seq_depende(s.empresa_id, s.codigo_sequencia))
 where s.codigo_sequencia <> '' and s.origem <> 'importacao' and a.origem <> 'importacao'
on conflict do nothing;
