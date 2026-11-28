-- Orçamento e Medições — fase 4: programação de pagamentos.
--  • pagamentos: parcelas a pagar ao empreiteiro, de uma medição aprovada (tipo 'medicao') ou a
--    devolução da retenção de um contrato encerrado (tipo 'retencao'). Status programado → pago
--    (com data, valor e comprovante) ou cancelado. "Atrasado" é calculado (programado vencido).
--  • Sem integração bancária: programação, alertas e baixa manual.
-- O líquido da medição e o retido do contrato são calculados aqui com o MESMO arredondamento da
-- tela (src/lib/medicoes.ts): cada item arredondado a centavos, retenção arredondada sobre o bruto.
-- Só admin e engenheiro, nos empreendimentos que enxergam.

-- Líquido de uma medição: Σ round(qtd × preço, 2) − round(bruto × retenção%, 2) − descontos.
create function public.liquido_da_medicao(p_medicao uuid) returns numeric
language sql stable set search_path = '' as $$
  with b as (
    select coalesce(sum(round(mi.quantidade * ci.preco_unitario, 2)), 0) as bruto
      from public.medicao_itens mi
      join public.contrato_itens ci on ci.id = mi.contrato_item_id
     where mi.medicao_id = p_medicao
  )
  select b.bruto - round(b.bruto * c.retencao_percentual / 100, 2) - m.descontos
    from b, public.medicoes m join public.contratos c on c.id = m.contrato_id
   where m.id = p_medicao
$$;

-- Total retido de um contrato: soma das retenções das medições aprovadas.
create function public.retido_do_contrato(p_contrato uuid) returns numeric
language sql stable set search_path = '' as $$
  select coalesce(sum(r.retencao), 0) from (
    select round(coalesce(sum(round(mi.quantidade * ci.preco_unitario, 2)), 0) * c.retencao_percentual / 100, 2) as retencao
      from public.medicoes m
      join public.contratos c on c.id = m.contrato_id
      left join public.medicao_itens mi on mi.medicao_id = m.id
      left join public.contrato_itens ci on ci.id = mi.contrato_item_id
     where m.contrato_id = p_contrato and m.status = 'aprovada'
     group by m.id, c.retencao_percentual
  ) r
$$;

create table public.pagamentos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null default public.minha_empresa_id() references public.empresas (id) on delete cascade,
  empreendimento_id uuid not null,
  contrato_id uuid not null,
  medicao_id uuid, -- null = devolução da retenção
  tipo text not null default 'medicao' check (tipo in ('medicao', 'retencao')),
  parcela integer not null default 1 check (parcela >= 1),
  vencimento date not null,
  valor numeric(18, 2) not null check (valor > 0),
  forma text not null default 'pix' check (forma in ('pix', 'boleto', 'transferencia', 'outro')),
  status text not null default 'programado' check (status in ('programado', 'pago', 'cancelado')),
  pago_em date,
  valor_pago numeric(18, 2) check (valor_pago is null or valor_pago >= 0),
  comprovante_caminho text,
  observacao text not null default '',
  criado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((tipo = 'medicao') = (medicao_id is not null)),
  check (status <> 'pago' or pago_em is not null),
  unique (empresa_id, id),
  foreign key (empresa_id, empreendimento_id) references public.empreendimentos (empresa_id, id) on delete cascade,
  foreign key (empresa_id, contrato_id) references public.contratos (empresa_id, id) on delete restrict,
  foreign key (empresa_id, medicao_id) references public.medicoes (empresa_id, id) on delete restrict
);
create index pagamentos_vencimento on public.pagamentos (empresa_id, empreendimento_id, vencimento);
create index pagamentos_medicao on public.pagamentos (medicao_id) where medicao_id is not null;
create trigger pagamentos_updated before update on public.pagamentos
  for each row execute function public.tocar_updated_at();

revoke all on public.pagamentos from anon, authenticated;
grant select, insert, update, delete on public.pagamentos to authenticated;
grant all on public.pagamentos to service_role;
alter table public.pagamentos enable row level security;
create policy pagamentos_gerencia on public.pagamentos for all to authenticated
  using (empresa_id = (select public.minha_empresa_id())
         and (select public.tem_papel('admin_empresa', 'engenheiro'))
         and public.pode_ver_empreendimento(empreendimento_id))
  with check (empresa_id = (select public.minha_empresa_id())
              and (select public.tem_papel('admin_empresa', 'engenheiro'))
              and public.pode_ver_empreendimento(empreendimento_id));

create function public.pagamentos_regras() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_contrato public.contratos;
  v_medicao public.medicoes;
  v_limite numeric;
  v_soma numeric;
begin
  if tg_op = 'DELETE' then
    if old.status <> 'programado' then
      raise exception 'Só parcela programada pode ser apagada (pago: estorne; cancelado fica no histórico)' using errcode = '42501';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' then
    if old.status = 'cancelado' then
      raise exception 'Parcela cancelada não muda' using errcode = '42501';
    end if;
    if (new.contrato_id, new.medicao_id, new.tipo, new.empreendimento_id)
       is distinct from (old.contrato_id, old.medicao_id, old.tipo, old.empreendimento_id) then
      raise exception 'A parcela não muda de contrato, medição ou tipo' using errcode = '42501';
    end if;
    if old.status = 'pago' then
      if new.status = 'programado' then
        if not public.tem_papel('admin_empresa') then
          raise exception 'Só o admin da empresa estorna um pagamento' using errcode = '42501';
        end if;
        new.pago_em := null;
        new.valor_pago := null;
      elsif new.status = 'pago' then
        -- pago: só comprovante e observação mudam
        if (new.vencimento, new.valor, new.forma, new.pago_em, new.valor_pago, new.parcela)
           is distinct from (old.vencimento, old.valor, old.forma, old.pago_em, old.valor_pago, old.parcela) then
          raise exception 'Parcela paga: só comprovante e observação mudam (estorne para corrigir)' using errcode = '42501';
        end if;
        return new;
      else
        raise exception 'Parcela paga não pode ser cancelada (estorne antes)' using errcode = '42501';
      end if;
    end if;
    if new.status = 'pago' and new.valor_pago is null then
      new.valor_pago := new.valor;
    end if;
  elsif new.status <> 'programado' then
    raise exception 'Parcela nova começa programada' using errcode = '23514';
  end if;

  select * into v_contrato from public.contratos where id = new.contrato_id;
  if v_contrato.empreendimento_id is distinct from new.empreendimento_id then
    raise exception 'A parcela precisa ser do mesmo empreendimento do contrato' using errcode = '23514';
  end if;

  if new.status = 'cancelado' then
    return new; -- cancelar libera o valor para outras parcelas
  end if;

  if new.tipo = 'medicao' then
    select * into v_medicao from public.medicoes where id = new.medicao_id;
    if v_medicao.status is distinct from 'aprovada' or v_medicao.contrato_id <> new.contrato_id then
      raise exception 'Só medição aprovada deste contrato gera pagamento' using errcode = '23514';
    end if;
    v_limite := public.liquido_da_medicao(new.medicao_id);
    select coalesce(sum(valor), 0) into v_soma from public.pagamentos
     where medicao_id = new.medicao_id and status <> 'cancelado' and id <> new.id;
  else
    if v_contrato.status <> 'encerrado' then
      raise exception 'A devolução da retenção é programada com o contrato encerrado' using errcode = '23514';
    end if;
    v_limite := public.retido_do_contrato(new.contrato_id);
    select coalesce(sum(valor), 0) into v_soma from public.pagamentos
     where contrato_id = new.contrato_id and tipo = 'retencao' and status <> 'cancelado' and id <> new.id;
  end if;
  if v_soma + new.valor > v_limite then
    raise exception 'As parcelas passam do valor a pagar (limite % , já programado %)', v_limite, v_soma using errcode = '23514';
  end if;
  return new;
end $$;
create trigger pagamentos_regras before insert or update or delete on public.pagamentos
  for each row execute function public.pagamentos_regras();
revoke execute on function public.pagamentos_regras() from public, anon, authenticated;

-- ───────────── Storage: comprovantes ─────────────

create function public.pode_usar_arquivo_pagamento(p_nome text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.pagamentos p
     where p.id = public.uuid_ou_nulo((storage.foldername(p_nome))[3])
       and p.empreendimento_id = public.uuid_ou_nulo((storage.foldername(p_nome))[2])
       and p.empresa_id = public.uuid_ou_nulo((storage.foldername(p_nome))[1])
       and p.empresa_id = public.minha_empresa_id()
       and public.tem_papel('admin_empresa', 'engenheiro')
       and public.pode_ver_empreendimento(p.empreendimento_id)
  )
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pagamentos', 'pagamentos', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

create policy pagamentos_arquivos_ver on storage.objects for select to authenticated
  using (bucket_id = 'pagamentos' and public.pode_usar_arquivo_pagamento(name));
create policy pagamentos_arquivos_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'pagamentos' and public.pode_usar_arquivo_pagamento(name));
create policy pagamentos_arquivos_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'pagamentos' and public.pode_usar_arquivo_pagamento(name));
