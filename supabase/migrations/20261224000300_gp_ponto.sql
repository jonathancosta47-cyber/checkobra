-- Gestão de Pessoas: ajustes para a marcação no celular e no totem.
--  • Foto da marcação no bucket "sst" em <empresa>/ponto/<pessoa>/...: o próprio trabalhador, a
--    portaria (totem) e o RH gravam; o próprio e o RH leem.
--  • O RH vê a situação (apto/pendente/bloqueado) de todos os trabalhadores.
--  • Comprovante da marcação (gp_comprovante): dados da empresa, do trabalhador (CPF só para o
--    próprio e o RH), NSR, data/hora, local e hash. TODO: conferir os campos obrigatórios do
--    comprovante com o Anexo IX da Portaria 671 antes do uso oficial.

create or replace function public.sst_pode_arquivo(p_nome text, p_gravar boolean) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_partes text[] := string_to_array(p_nome, '/');
  v_obra uuid;
begin
  if cardinality(v_partes) < 3 or v_partes[1] <> public.minha_empresa_id()::text then return false; end if;
  if p_nome like '%/saude/%' then return public.sst_gestor(); end if;
  if v_partes[2] = 'ponto' then
    return public.gp_rh()
        or (p_gravar and public.gp_portaria())
        or exists (select 1 from public.gp_pessoas g where g.trabalhador_id::text = v_partes[3] and g.perfil_id = auth.uid());
  end if;
  if v_partes[2] = 'geral' then return not p_gravar or public.sst_trata() or public.tem_papel('almoxarife') or public.gp_rh(); end if;
  begin
    v_obra := v_partes[2]::uuid;
  exception when others then
    return false;
  end;
  return public.pode_ver_empreendimento(v_obra);
end $$;

create or replace function public.sst_pode_ver_trabalhador(p_trab uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.sst_trabalhadores t
     where t.id = p_trab and t.empresa_id = public.minha_empresa_id()
       and (public.sst_trata() or public.gp_rh()
            or exists (select 1 from public.sst_trabalhador_obras o
                        where o.trabalhador_id = t.id and public.pode_ver_empreendimento(o.empreendimento_id)))
  )
$$;

create function public.gp_comprovante(p_marcacao uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  m public.gp_marcacoes;
  v_dono boolean;
begin
  select * into m from public.gp_marcacoes where id = p_marcacao and empresa_id = public.minha_empresa_id();
  if m.id is null then return null; end if;
  v_dono := exists (select 1 from public.gp_pessoas g where g.trabalhador_id = m.pessoa_id and g.perfil_id = auth.uid());
  if not (v_dono or public.gp_rh()) then return null; end if;
  return jsonb_build_object(
    'empresa', (select e.nome from public.empresas e where e.id = m.empresa_id),
    'cnpj', (select e.cnpj from public.empresas e where e.id = m.empresa_id),
    'trabalhador', (select t.nome from public.sst_trabalhadores t where t.id = m.pessoa_id),
    'cpf', (select s.cpf from public.sst_trabalhador_sigilo s where s.trabalhador_id = m.pessoa_id),
    'matricula', (select g.matricula from public.gp_pessoas g where g.trabalhador_id = m.pessoa_id),
    'obra', (select e.nome from public.empreendimentos e where e.id = m.empreendimento_id),
    'cno', (select c.cno from public.gp_cnos c where c.id = m.cno_id),
    'nsr', m.nsr,
    'data_hora', m.data_hora,
    'recebida_em', m.recebida_em,
    'offline', m.offline,
    'origem', m.origem,
    'tipo', m.tipo_sugerido,
    'dentro_cerca', m.dentro_cerca,
    'lat', m.lat,
    'lng', m.lng,
    'precisao_m', m.precisao_m,
    'justificativa', m.justificativa,
    'hash', m.hash,
    'hash_anterior', m.hash_anterior,
    'oficial', coalesce((select c.ponto_oficial_liberado from public.gp_config c where c.empresa_id = m.empresa_id), false)
  );
end $$;
revoke execute on function public.gp_comprovante(uuid) from public, anon;
grant execute on function public.gp_comprovante(uuid) to authenticated;
