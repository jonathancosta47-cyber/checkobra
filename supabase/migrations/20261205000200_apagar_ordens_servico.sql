-- AT — fim das OS antigas: as OS já estão copiadas para at_chamados (mesmo id e número; o conteúdo
-- original inteiro ficou em at_chamados.dados_legado). Apaga a tabela ordens_servico, a função de
-- numeração e o tipo do status. Trava de segurança: se houver alguma OS sem cópia, não apaga nada.

do $$
declare
  faltam integer;
begin
  select count(*) into faltam
    from public.ordens_servico o
   where not exists (select 1 from public.at_chamados c where c.origem_os_id = o.id);
  if faltam > 0 then
    raise exception 'Há % OS sem cópia na AT: nada foi apagado', faltam;
  end if;
end $$;

drop table public.ordens_servico;
drop function public.numerar_os();
drop type public.status_os;
