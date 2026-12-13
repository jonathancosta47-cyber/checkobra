-- Pedido de compra: suprimentos ajusta a entrega prevista (confirmada pelo fornecedor), o local de
-- entrega, a condição de pagamento e as observações. A tabela só tem regra de leitura; a gravação
-- passa por esta função, como a mudança de situação (sup_pedido_status).
create function public.sup_pedido_editar(p_oc uuid, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_o public.sup_ordens_compra;
begin
  select * into v_o from public.sup_ordens_compra where id = p_oc and empresa_id = public.minha_empresa_id() for update;
  if v_o.id is null or not public.sup_gestor() then
    raise exception 'Só suprimentos muda o pedido' using errcode = '42501';
  end if;
  if not public.posso_gravar_modulo('suprimentos_pedidos') then
    raise exception 'Módulo de pedidos de compra indisponível' using errcode = '42501';
  end if;
  if v_o.status in ('entregue', 'cancelado') then
    raise exception 'Pedido entregue ou cancelado não muda' using errcode = '22023';
  end if;
  update public.sup_ordens_compra
     set data_entrega_prevista = case when p ? 'data_entrega_prevista'
                                      then nullif(p ->> 'data_entrega_prevista', '')::date
                                      else data_entrega_prevista end,
         local_entrega = case when p ? 'local_entrega' then left(coalesce(p ->> 'local_entrega', ''), 300)
                              else local_entrega end,
         condicao_pagamento = case when p ? 'condicao_pagamento'
                                   then left(coalesce(p ->> 'condicao_pagamento', ''), 300)
                                   else condicao_pagamento end,
         observacoes = case when p ? 'observacoes' then left(coalesce(p ->> 'observacoes', ''), 2000)
                            else observacoes end
   where id = p_oc;
end $$;
revoke execute on function public.sup_pedido_editar(uuid, jsonb) from public, anon;
grant execute on function public.sup_pedido_editar(uuid, jsonb) to authenticated;
