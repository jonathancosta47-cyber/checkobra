-- AT — cópia das OS antigas (ordens_servico) para at_chamados. NÃO apaga ordens_servico.
-- Mantém o mesmo id (links e PDFs antigos /os/<id> continuam abrindo o chamado em /at/<id>) e o
-- mesmo número. cliente → solicitante, problema → descrição, serviço → solução, técnico →
-- responsável (texto), checklist e assinaturas; o conteúdo original inteiro fica em dados_legado
-- (inclusive fotos, que eram imagens dentro da OS). Rodar de novo não duplica (origem_os_id).
-- Status: aberta → aberto; em_andamento → em_execucao (parecer "procedente"); concluida →
-- concluido. OS sem local (unidade/área comum) não são copiadas e aparecem no aviso.

do $$
declare
  antes integer;
  depois integer;
  sem_local integer;
begin
  select count(*) into antes from public.at_chamados where origem_os_id is not null;
  select count(*) into sem_local from public.ordens_servico where local_id is null;
  perform set_config('checkobra.migrando_os', 'sim', true);

  insert into public.at_chamados (
    id, empresa_id, empreendimento_id, local_id, numero, status, prioridade, canal,
    solicitante_nome, solicitante_telefone, solicitante_email, solicitante_documento,
    descricao, solucao, responsavel_nome, parecer, checklist,
    aberto_em, execucao_inicio, concluido_em, aceite_em,
    abertura_assinatura, abertura_nome, tecnico_assinatura, tecnico_nome,
    aceite_assinatura, aceite_nome, origem_os_id, dados_legado, criado_por, created_at)
  select
    o.id, o.empresa_id, o.empreendimento_id, o.local_id, o.numero,
    case o.status when 'aberta' then 'aberto' when 'em_andamento' then 'em_execucao' else 'concluido' end,
    'normal', 'presencial',
    coalesce(o.dados->'client'->>'name', ''), coalesce(o.dados->'client'->>'phone', ''),
    coalesce(o.dados->'client'->>'email', ''), coalesce(o.dados->'client'->>'document', ''),
    concat_ws(E'\n', nullif(trim(coalesce(o.dados->>'equipment', '')), ''), nullif(trim(coalesce(o.dados->>'problem', '')), '')),
    coalesce(o.dados->>'service', ''), coalesce(o.dados->>'technician', ''),
    case when o.status = 'aberta' then null else 'procedente' end,
    case when jsonb_typeof(o.dados->'checks') = 'array' then o.dados->'checks' else '[]'::jsonb end,
    o.created_at,
    case when o.status <> 'aberta' then o.created_at end,
    case when o.status = 'concluida' then o.updated_at end,
    case when o.status = 'concluida' then o.updated_at end,
    nullif(o.dados->>'openerSignature', ''), coalesce(o.dados->>'openerName', ''),
    nullif(o.dados->>'techSignature', ''), coalesce(o.dados->>'technician', ''),
    nullif(o.dados->>'signature', ''), coalesce(o.dados->>'signedBy', ''),
    o.id, o.dados, o.criado_por, o.created_at
  from public.ordens_servico o
  where o.local_id is not null
    and not exists (select 1 from public.at_chamados c where c.origem_os_id = o.id);

  perform set_config('checkobra.migrando_os', '', true);
  select count(*) into depois from public.at_chamados where origem_os_id is not null;
  raise notice 'OS copiadas para a AT: antes %, depois % (OS sem local, não copiadas: %)', antes, depois, sem_local;
end $$;
