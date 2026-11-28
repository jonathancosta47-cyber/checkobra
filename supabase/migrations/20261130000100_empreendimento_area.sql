-- Área construída do empreendimento (m²), para o custo por m² do orçamento.
-- Vazia = não cadastrada (o card de custo por m² não aparece). Quem edita o empreendimento edita a área.
alter table public.empreendimentos
  add column area_construida numeric(12, 2) check (area_construida is null or area_construida > 0);
