# Orçamento e Medições — desenho das próximas fases

> Documento para revisão. **Nada disto está implementado**: as tabelas, telas e regras abaixo são
> a proposta para as fases 2 (contratos), 3 (medições) e 4 (pagamentos). A fase 1 (exibir bem o
> orçamento) está no ar em `/orcamento`.

## 0. O que já existe e serve de base

| Peça                                      | Onde                                       | Por que importa para as medições                                                                                                                                                              |
| ----------------------------------------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Orçamento por empreendimento, com versões | `orcamentos`, `orcamento_itens`            | O **aprovado vigente** (o aprovado mais recente) é a base das medições.                                                                                                                       |
| Ids estáveis dos itens                    | `orcamento_itens.id` (uuid)                | As medições apontam para o item. `nova_versao_orcamento()` cria **ids novos** para cada versão (testado em `src/test/db/orcamento-rls.test.ts`), então medir na v1 nunca se mistura com a v2. |
| Aprovado é só leitura                     | trigger `orcamento_aprovado_bloqueia`      | O item medido não muda de quantidade ou preço depois de contratado.                                                                                                                           |
| Empreiteiros                              | `empreiteiros`                             | O contratado de cada contrato.                                                                                                                                                                |
| FVS                                       | `inspecoes` (status `aprovada`)            | Condição opcional para liberar a medição de um serviço.                                                                                                                                       |
| Last Planner                              | `lp_tarefas.executado`, `codigo_sequencia` | Sugere a quantidade medida a partir do % executado das tarefas da mesma atividade.                                                                                                            |
| Cálculo em centavos                       | `src/lib/moeda.ts`                         | Valor bruto, retenção e líquido sem erro de arredondamento.                                                                                                                                   |
| Abas do módulo                            | `ABAS_ORCAMENTO` em `src/lib/modules.ts`   | Todas as abas (Orçamento, Contratos, Medições, Pagamentos) estão prontas.                                                                                                                     |

Regra de acesso de todo o módulo (igual ao orçamento): **só `admin_empresa` e `engenheiro`**, na
própria empresa e nos empreendimentos que enxergam (`pode_ver_empreendimento`). Inspetor não vê.

---

## a) Contratos de empreiteiros (fase 2) — implementada

> **Decisões tomadas:** preço contratado livre, com o custo do orçamento (sem BDI) como sugestão;
> contratar acima do orçado é permitido, com aviso na tela; **aditivos entraram nesta fase**
> (`contrato_aditivos` e `contrato_aditivo_itens`, aplicados por `aplicar_aditivo()`, que guarda os
> valores anteriores). Migration `20261201000100_contratos.sql`; telas em `/orcamento` (aba
> Contratos), `/orcamento/contratos/novo` e `/orcamento/contratos/$id`.

Um contrato liga um empreiteiro a um conjunto de itens do orçamento vigente, com a quantidade e o
preço contratados (que podem ser diferentes do orçamento: negociação).

### Tabelas

```sql
contratos (
  id uuid pk,
  empresa_id, empreendimento_id,
  empreiteiro_id uuid not null  -> empreiteiros (empresa_id, id),
  orcamento_id uuid not null    -> orcamentos (empresa_id, id)  -- a versão aprovada usada
  numero text not null,          -- "CT-001", único por empreendimento
  objeto text not null,          -- "Alvenaria e reboco das torres A e B"
  retencao_percentual numeric(5,2) not null default 5,  -- caução retida em cada medição
  inicio date, termino date,
  status text check in ('rascunho','vigente','encerrado','cancelado'),
  observacoes text, criado_por, created_at, updated_at,
  unique (empreendimento_id, numero)
)

contrato_itens (
  id uuid pk,
  empresa_id, contrato_id -> contratos on delete cascade,
  orcamento_item_id uuid not null -> orcamento_itens (id),   -- item folha do orçamento
  quantidade numeric(20,7) not null check (> 0),             -- contratada
  preco_unitario numeric(18,2) not null check (>= 0),        -- contratado (sem ou com BDI: decidir, ver dúvidas)
  unique (contrato_id, orcamento_item_id)
)
```

Regras:

- O `orcamento_item_id` precisa ser de um item (não etapa) do `orcamento_id` do contrato, e esse
  orçamento precisa estar **aprovado** (trigger).
- A soma das quantidades contratadas de um item, em todos os contratos vigentes, não pode passar da
  quantidade orçada sem confirmação (aviso na tela; decidir se é bloqueio no banco).
- Contrato `vigente` só pode ter itens alterados por aditivo (ver dúvidas).

## b) Medições — boletim de medição (fase 3) — implementada

> **Decisões tomadas:** aprova o admin da empresa ou um engenheiro diferente de quem enviou;
> medir acima do contratado é permitido com justificativa (o banco não deixa enviar sem ela); FVS
> só informativa (o boletim mostra as FVS concluídas no período ligadas às tarefas da atividade).
> Migration `20261202000100_medicoes.sql` (com o bucket `medicoes` para fotos e PDFs); telas em
> `/orcamento` (aba Medições) e `/orcamento/medicoes/$id`, com PDF do boletim e sugestão da
> quantidade pelo % executado do Last Planner. Lógica em `src/lib/medicoes.ts`.

### Tabelas

```sql
medicoes (
  id uuid pk,
  empresa_id, empreendimento_id,
  contrato_id -> contratos,
  numero integer not null,                 -- 1, 2, 3... por contrato
  periodo_inicio date not null, periodo_fim date not null,
  status text check in ('rascunho','enviada','aprovada','rejeitada'),
  enviada_em timestamptz, enviada_por uuid,
  aprovada_em timestamptz, aprovada_por uuid,
  motivo_rejeicao text,
  descontos numeric(18,2) not null default 0,     -- multas, materiais fornecidos etc.
  descricao_descontos text,
  observacoes text, created_at, updated_at,
  unique (contrato_id, numero),
  check (periodo_fim >= periodo_inicio)
)

medicao_itens (
  id uuid pk,
  empresa_id, medicao_id -> medicoes on delete cascade,
  contrato_item_id -> contrato_itens,
  quantidade numeric(20,7) not null check (>= 0),  -- medida NO PERÍODO
  quantidade_sugerida numeric(20,7),               -- do Last Planner, para comparar
  fvs_id uuid null -> inspecoes,                   -- FVS aprovada que libera o serviço (opcional)
  observacao text,
  unique (medicao_id, contrato_item_id)
)

medicao_anexos (
  id uuid pk, empresa_id, medicao_id -> medicoes on delete cascade,
  medicao_item_id uuid null,               -- foto de um item, ou anexo da medição inteira
  caminho text not null,                   -- Storage: empresa/empreendimento/medicoes/<id>/...
  tipo text check in ('foto','documento'),
  legenda text, created_at
)
```

### Valores (calculados em `src/lib/medicoes.ts`, nunca gravados)

Para cada item do contrato, na medição _n_:

| Campo                  | Fórmula                                                               |
| ---------------------- | --------------------------------------------------------------------- |
| Medido no período      | `medicao_itens.quantidade`                                            |
| Acumulado anterior     | soma das medições **aprovadas** anteriores (número < _n_)             |
| Acumulado              | anterior + período                                                    |
| Saldo                  | contratado − acumulado (aviso se negativo)                            |
| % físico               | acumulado ÷ contratado                                                |
| Valor bruto do período | Σ quantidade do período × preço contratado (centavos, meio para cima) |
| Retenção               | bruto × `retencao_percentual`                                         |
| Líquido                | bruto − retenção − descontos                                          |

### Fluxo

`rascunho` → (engenheiro envia) → `enviada` → (admin aprova ou rejeita) → `aprovada` | `rejeitada`
→ (rejeitada volta a rascunho para corrigir).

- Só uma medição em `rascunho`/`enviada` por contrato de cada vez.
- `aprovada` é só leitura (trigger, igual ao orçamento) e gera as parcelas de pagamento (fase 4).
- Quem aprova: decidir se só `admin_empresa` ou também `engenheiro` diferente de quem enviou.

### Ligações opcionais

- **Last Planner:** para cada item contratado com `codigo_sequencia`, sugerir a quantidade do
  período = contratado × (% executado ponderado no fim do período − % no fim da medição anterior),
  usando `executadoEm` das tarefas da mesma atividade (e do mesmo local, quando o item tiver local).
  Mostrar a sugestão ao lado; a pessoa confirma ou corrige.
- **FVS:** se o item tem atividade com FVS recomendada, mostrar as FVS aprovadas do período; opção
  por empresa "exigir FVS aprovada para medir" (bloqueia o envio sem FVS).

## c) Programação de pagamentos (fase 4) — implementada

Migration `20261203000100_pagamentos.sql`; lógica em `src/lib/pagamentos.ts`, banco em
`src/lib/pagamentos-store.ts`, tela em `src/components/ListaPagamentos.tsx` (aba **Pagamentos**).

### Tabela

```sql
pagamentos (
  id, empresa_id, empreendimento_id, contrato_id,
  medicao_id,                             -- null = devolução da retenção
  tipo text check in ('medicao','retencao'),
  parcela integer >= 1, vencimento date,
  valor numeric(18,2) > 0,
  forma text check in ('pix','boleto','transferencia','outro'),
  status text check in ('programado','pago','cancelado'),   -- "atrasado" é calculado
  pago_em date, valor_pago numeric(18,2), comprovante_caminho text,
  observacao, criado_por, created_at, updated_at
)
```

Funções `liquido_da_medicao(medicao)` e `retido_do_contrato(contrato)` calculam no banco com o
mesmo arredondamento da tela (cada item em centavos; retenção arredondada sobre o bruto).

### Regras (trigger `pagamentos_regras`)

- Parcela de medição só de medição **aprovada**; a soma das parcelas não canceladas não passa do
  líquido da medição (pode ficar abaixo: o resto aparece em "A programar").
- **Devolução da retenção** (decidido): parcela(s) do tipo `retencao`, só com o contrato
  **encerrado**, até o total retido nas medições aprovadas.
- Parcela nova começa programada; marcar pago exige data (`valor_pago` = valor se não informado).
- Parcela paga: só comprovante e observação mudam; só o **admin estorna** (volta a programada).
- Cancelada é final e libera o valor; só parcela programada pode ser apagada.
- Comprovantes no bucket `pagamentos` (10 MB; jpeg/png/webp/pdf), caminho
  `<empresa>/<empreendimento>/<pagamento>/arquivo`.
- **Sugestão** (decidido): 1 parcela com o saldo, vencendo 30 dias depois da aprovação; dá para
  dividir em até 6 parcelas (a cada 30 dias, sobra do arredondamento na última) e mudar datas,
  valores e formas.
- **Sem integração bancária** (decidido): programação, alertas e baixa manual com comprovante.

### Telas e visões

- Alertas no topo (atrasadas e que vencem em até 3 dias) e resumo: a pagar, atrasado, pago no mês.
- **A programar**: medições aprovadas e retenções de contratos encerrados com saldo sem parcela.
- **Lista** (a pagar / pagas / todas), com marcar como pago, cancelar, apagar, comprovante e estorno.
- **Calendário** do mês com o total por dia (vermelho = atrasado).
- **Fluxo de caixa** por mês ou semana: previsto (vencimento) × realizado (data paga), acumulado.
- Fica para depois: previsto × realizado contra o cronograma físico-financeiro do orçamento e
  notificação de vencimento fora da aba.

## d) RLS, telas e ordem sugerida

### RLS (todas as tabelas novas)

Mesmo padrão de `orcamentos`:

```sql
using (empresa_id = minha_empresa_id()
       and tem_papel('admin_empresa','engenheiro')
       and pode_ver_empreendimento(empreendimento_id))
```

Filhas (`contrato_itens`, `medicao_itens`, `medicao_anexos`) checam a mãe por `exists`. Triggers de
só leitura para contrato encerrado, medição aprovada e pagamento pago. Storage em
`empresa/empreendimento/medicoes/<medicao>/`, com a mesma regra.

### Telas

| Rota                                                     | Conteúdo                                                                                                                |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `/orcamento` aba **Medições**                            | contratos do empreendimento (status, % físico, valor medido) e medições recentes                                        |
| `/orcamento/contratos/novo` e `/orcamento/contratos/$id` | escolher empreiteiro e itens do vigente; quantidades e preços contratados                                               |
| `/orcamento/medicoes/$id`                                | boletim: itens do contrato com anterior, período (editável), acumulado, saldo, %; fotos; enviar/aprovar; PDF do boletim |
| `/orcamento` aba **Pagamentos**                          | calendário, lista por semana, fluxo de caixa, alertas; marcar como pago com comprovante                                 |

Celular primeiro: o boletim é uma lista de cards por item (como a planilha do orçamento) com o campo
"medido no período" grande; computador: tabela com as colunas da tabela acima.

### Ordem de implementação sugerida

1. **Contratos** (tabelas, RLS, telas, testes de lógica e de RLS). Pequeno e destrava o resto.
2. **Medições sem ligações**: boletim, valores, fluxo de aprovação, PDF do boletim.
3. **Fotos e anexos** da medição (Storage).
4. **Sugestão pelo Last Planner** e **ligação com FVS**.
5. **Pagamentos**: parcelas ao aprovar, lista, marcar pago.
6. **Calendário, fluxo de caixa e alertas**.

Cada passo com migration própria (com a sua confirmação antes), testes de RLS no PGlite e de lógica
em `src/test`.

### Riscos

- **Mudança do vigente com contratos ativos:** aprovar uma nova versão do orçamento muda o vigente,
  mas os contratos continuam apontando para os itens da versão antiga. Proposta: o contrato fica
  preso à versão em que foi feito; contratos novos usam o novo vigente; aditivo para migrar.
- **Volume de fotos** no Storage gratuito do Supabase (1 GB): comprimir no aparelho (como já é
  feito nas FVS) e limitar o tamanho.
- **Sugestão pelo % executado** depende de as tarefas terem `codigo_sequencia` e local corretos.
- **Arredondamento:** medir em quantidades com 7 casas e valorar em centavos por item; o total da
  medição é a soma dos itens (não a quantidade total × preço).

### Dúvidas para você decidir

1. ~~O preço contratado é sem BDI ou com BDI?~~ **Decidido:** livre, sugerindo o custo (sem BDI). Em obra própria
   costuma ser o preço negociado com o empreiteiro, sem relação direta com o BDI.
2. ~~Quem aprova medições?~~ **Decidido:** o admin ou um engenheiro diferente de quem enviou.
3. ~~Medir acima do contratado?~~ **Decidido:** permitido com justificativa. (Contratar acima do orçado: permitido, com aviso.)
4. ~~Retenção: liberação?~~ **Decidido:** percentual por contrato; devolução programada com o contrato encerrado.
5. ~~FVS obrigatória para medir?~~ **Decidido:** só informativa.
6. ~~Integração bancária?~~ **Decidido:** não por enquanto; só programação e baixa manual.
7. ~~Aditivos entram na fase 2 ou depois?~~ **Decidido:** entraram na fase 2.
