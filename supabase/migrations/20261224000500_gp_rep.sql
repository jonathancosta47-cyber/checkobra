-- Gestão de Pessoas: peças do REP-P para o AFD (leiaute "004" publicado pelo MTE em
-- gov.br/trabalho-e-emprego → Registro Eletrônico de Ponto → "Leiaute do Arquivo Fonte de Dados").
--  • Número de registro do programa no INPI (campo 7 do cabeçalho do AFD), informado pelo RH.
--  • Registro tipo "5" (inclusão, alteração ou exclusão de empregado no REP) gravado sozinho quando
--    um funcionário próprio entra, muda de nome/CPF ou é desligado. Usa o MESMO contador de NSR das
--    marcações (o leiaute ordena todos os registros por um único NSR, sem buraco).
--  • Os eventos são append-only como as marcações.
--  • gp_afd_registros: o que o RH precisa para montar o AFD (marcações e eventos, com CPF).
-- Pendências (dependem de validação, ver docs/gestao-pessoas.md): tipo "2" (identificação da empresa
-- no REP), tipo "6" (eventos 07/08 de disponibilidade do serviço) e o CPF do responsável nos tipos 5.

alter table public.gp_config
  add column rep_inpi text not null default '' check (rep_inpi ~ '^[0-9]{0,17}$');

create table public.gp_eventos_rep (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  nsr bigint not null,
  tipo smallint not null check (tipo in (2, 5, 6)),
  data_hora timestamptz not null default now(),
  operacao text not null default '' check (operacao in ('', 'I', 'A', 'E')),
  pessoa_id uuid references public.sst_trabalhadores (id) on delete restrict,
  cpf text not null default '',
  nome text not null default '',
  evento text not null default '' check (evento in ('', '02', '07', '08')),
  responsavel uuid default auth.uid(),
  unique (empresa_id, nsr)
);
create index gp_eventos_rep_pessoa on public.gp_eventos_rep (pessoa_id);
create trigger gp_eventos_rep_imutavel before update or delete on public.gp_eventos_rep
  for each row execute function public.gp_imutavel();
create trigger gp_eventos_rep_imutavel_trunc before truncate on public.gp_eventos_rep
  for each statement execute function public.gp_imutavel();
alter table public.gp_eventos_rep enable row level security;
revoke all on public.gp_eventos_rep from anon, authenticated;
grant select on public.gp_eventos_rep to authenticated;
create policy gp_eventos_rep_ver on public.gp_eventos_rep for select to authenticated
  using (empresa_id = public.minha_empresa_id() and public.gp_rh());
create policy plat_ler on public.gp_eventos_rep as restrictive for select to authenticated
  using ((select public.meu_modulo_contratado('gestao_pessoas')));
create policy plat_inserir on public.gp_eventos_rep as restrictive for insert to authenticated
  with check ((select public.posso_gravar_modulo('gestao_pessoas')));
create policy plat_alterar on public.gp_eventos_rep as restrictive for update to authenticated
  using ((select public.posso_gravar_modulo('gestao_pessoas')))
  with check ((select public.posso_gravar_modulo('gestao_pessoas')));
create policy plat_apagar on public.gp_eventos_rep as restrictive for delete to authenticated
  using ((select public.posso_gravar_modulo('gestao_pessoas')));

-- grava um registro tipo 5 com o próximo NSR da empresa (mesma trava das marcações)
create function public.gp_evento_pessoa(p_pessoa uuid, p_operacao text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_emp uuid;
  v_nsr bigint;
begin
  select t.empresa_id into v_emp from public.sst_trabalhadores t where t.id = p_pessoa;
  if v_emp is null then return; end if;
  insert into public.gp_nsr (empresa_id) values (v_emp) on conflict do nothing;
  select ultimo + 1 into v_nsr from public.gp_nsr where empresa_id = v_emp for update;
  insert into public.gp_eventos_rep (empresa_id, nsr, tipo, operacao, pessoa_id, cpf, nome)
  select v_emp, v_nsr, 5, p_operacao, p_pessoa,
         coalesce((select s.cpf from public.sst_trabalhador_sigilo s where s.trabalhador_id = p_pessoa), ''),
         (select t.nome from public.sst_trabalhadores t where t.id = p_pessoa);
  update public.gp_nsr set ultimo = v_nsr where empresa_id = v_emp;
end $$;
revoke execute on function public.gp_evento_pessoa(uuid, text) from public, anon, authenticated;

create function public.gp_eventos_pessoas() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.vinculo = 'proprio' and new.situacao <> 'desligado' then
      perform public.gp_evento_pessoa(new.trabalhador_id, 'I');
    end if;
  elsif (old.vinculo = 'proprio' and old.situacao <> 'desligado')
        and (new.vinculo <> 'proprio' or new.situacao = 'desligado') then
    perform public.gp_evento_pessoa(new.trabalhador_id, 'E');
  elsif (new.vinculo = 'proprio' and new.situacao <> 'desligado')
        and (old.vinculo <> 'proprio' or old.situacao = 'desligado') then
    perform public.gp_evento_pessoa(new.trabalhador_id, 'I');
  end if;
  return null;
end $$;
revoke execute on function public.gp_eventos_pessoas() from public, anon, authenticated;
create trigger gp_pessoas_evento_rep after insert or update of vinculo, situacao on public.gp_pessoas
  for each row execute function public.gp_eventos_pessoas();

-- nome ou CPF mudou num funcionário próprio ativo → alteração
create function public.gp_eventos_identificacao() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_n jsonb := to_jsonb(new);
  v_o jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
  v_campo text := case when tg_table_name = 'sst_trabalhadores' then 'nome' else 'cpf' end;
  v_id uuid := coalesce(v_n ->> 'trabalhador_id', v_n ->> 'id')::uuid;
begin
  if tg_op = 'UPDATE' and (v_n ->> v_campo) is not distinct from (v_o ->> v_campo) then return null; end if;
  if exists (select 1 from public.gp_pessoas g
              where g.trabalhador_id = v_id and g.vinculo = 'proprio' and g.situacao <> 'desligado') then
    perform public.gp_evento_pessoa(v_id, 'A');
  end if;
  return null;
end $$;
revoke execute on function public.gp_eventos_identificacao() from public, anon, authenticated;
create trigger sst_trab_evento_rep after update of nome on public.sst_trabalhadores
  for each row execute function public.gp_eventos_identificacao();
create trigger sst_sigilo_evento_rep after insert or update of cpf on public.sst_trabalhador_sigilo
  for each row execute function public.gp_eventos_identificacao();

-- quem já era próprio antes desta migration entra como inclusão
do $$
declare r record;
begin
  for r in select g.trabalhador_id from public.gp_pessoas g
            where g.vinculo = 'proprio' and g.situacao <> 'desligado' order by g.created_at, g.trabalhador_id loop
    perform public.gp_evento_pessoa(r.trabalhador_id, 'I');
  end loop;
end $$;

-- registros para o AFD, em ordem de NSR, até p_ate (o hash do tipo 7 encadeia desde o primeiro
-- registro, então o app lê desde o início e grava no arquivo só o período pedido). Só o RH.
create function public.gp_afd_registros(p_ate timestamptz)
returns table (nsr bigint, tipo smallint, data_hora timestamptz, gravado_em timestamptz, cpf text, nome text,
               operacao text, origem text, offline boolean, fuso text)
language sql stable security definer set search_path = '' as $$
  select x.* from (
    select m.nsr, 7::smallint, m.data_hora, m.recebida_em,
           coalesce(s.cpf, ''), ''::text, ''::text, m.origem, m.offline,
           coalesce(o.fuso, 'America/Sao_Paulo')
      from public.gp_marcacoes m
      left join public.sst_trabalhador_sigilo s on s.trabalhador_id = m.pessoa_id
      left join public.gp_obras o on o.empreendimento_id = m.empreendimento_id
     where m.empresa_id = public.minha_empresa_id() and m.recebida_em <= p_ate
    union all
    select e.nsr, e.tipo, e.data_hora, e.data_hora, e.cpf, e.nome, e.operacao, ''::text, false, 'America/Sao_Paulo'
      from public.gp_eventos_rep e
     where e.empresa_id = public.minha_empresa_id() and e.data_hora <= p_ate
  ) x
  where public.gp_rh() and public.meu_modulo_contratado('gestao_pessoas')
  order by 1
$$;
revoke execute on function public.gp_afd_registros(timestamptz) from public, anon;
grant execute on function public.gp_afd_registros(timestamptz) to authenticated;
