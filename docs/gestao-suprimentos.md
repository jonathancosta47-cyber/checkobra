# Gestão de Suprimentos

Fluxo real da obra, em abas com rota própria:

**REQUISIÇÃO** (almoxarife/engenharia) → **COTAÇÃO/EQUALIZAÇÃO** (suprimentos) → **PEDIDO DE
COMPRA** (suprimentos) → **RECEBIMENTO NO ESTOQUE** (obra), acompanhado na aba Demandas.

## Abas

| Aba                     | Rota                       | Módulo                    |
| ----------------------- | -------------------------- | ------------------------- |
| Demandas                | `/suprimentos`             | `suprimentos`             |
| Requisições             | `/suprimentos/requisicoes` | `suprimentos_requisicoes` |
| Cotações (Equalizações) | `/suprimentos/cotacoes`    | `suprimentos_cotacoes`    |
| Pedidos                 | `/suprimentos/pedidos`     | `suprimentos_pedidos`     |
| Estoque                 | `/suprimentos/estoque`     | `estoque`                 |

- A barra (`src/components/suprimentos/AbasSuprimentos.tsx`) rola na horizontal e centraliza a aba
  ativa no celular; abas de módulos não liberados somem.
- Endereços antigos redirecionam: `?aba=estoque` e `?aba=cotacoes` para a aba certa;
  `/suprimentos?nova=1&tarefa=` e `?demanda=<id>` para Requisições.
- No Estoque, a antiga seção "Requisições" (pedido ao almoxarifado) se chama **Retiradas**.

## Quem faz o quê

- **Almoxarife e engenharia da obra:** criam requisições e recebem pedidos no estoque da obra; veem
  cotações e pedidos das suas obras só para leitura (sem preços de outras obras).
- **Engenheiro:** aprova a requisição quando a aprovação da obra está ligada e o valor estimado
  passa do limite (Configurações › Suprimentos).
- **Suprimentos (comprador) e admin:** recebem ou recusam requisições, fazem as cotações, geram e
  enviam os pedidos, de todas as obras.
- **Aprovação da cotação por alçada:** comprador, engenheiro e admin, pelos valores configurados;
  exceção aos 3 fornecedores só com o admin.

## Requisições

- Nova requisição (celular): itens do cadastro ou livres, cada um material ou mão de obra; data
  necessária com lead time e data limite calculados na hora; tarefa do Prazo/`codigo_sequencia`;
  prioridade, anexos e observação. Atalhos: da tarefa do Prazo, do orçamento e do estoque abaixo do
  mínimo (o estoque também gera a requisição sozinho).
- Situação: rascunho → (aguardando aprovação da obra) → enviada → recebida por suprimentos → em
  cotação → em pedido → entregue parcial → entregue | recusada (com motivo) | cancelada. Da
  recebida em diante, a situação é calculada pelas quantidades cotada/pedida/recebida
  (`sup_req_atualizar`).
- Lista com "Esperando por mim" e filtros por situação, obra, solicitante, categoria e data
  necessária. O detalhe mostra a linha do tempo e as quantidades pedida e recebida por item.

## Cotações (Equalizações)

- **Caixa de entrada:** requisições enviadas/recebidas com o que falta cotar de cada item.
- **Nova cotação:** uma ou várias requisições (de uma ou mais obras); itens iguais da mesma obra
  somam, e cada parte fica em `sup_cotacao_item_origens` (um item pode ir em partes para cotações
  diferentes; o banco não deixa passar do pedido).
- Dentro da cotação: convites com link para o fornecedor, propostas, mapa de equalização com a regra
  dos 3 fornecedores, aprovação por alçada e **Gerar pedido de compra** (um por fornecedor vencedor
  e obra; a mão de obra vira contrato em Custo › Contratos).

## Pedidos

- Pedido de compra (OC) numerado por empresa, com itens (pedida, recebida, pendente), frete,
  impostos, desconto, pagamento, local e entrega prevista (editáveis por suprimentos via
  `sup_pedido_editar`), requisições atendidas e cotação de origem.
- Situação: emitido → enviado → confirmado → em trânsito → entregue parcial → entregue | cancelado
  (`sup_pedido_status`; parcial/entregue vêm do recebimento). Alerta de entrega atrasada.
- PDF com QR (`checkobra:oc:<id>`) e envio por e-mail ao fornecedor com o PDF em anexo.
- **Pedido avulso** de emergência: justificativa e limite configurável; pode atender uma
  requisição.

## Recebimento (Estoque)

- "Receber pedido" (no pedido, pelo QR ou pelo atalho no Estoque): confere item a item, liga ao item
  do estoque, NF, foto, lote/validade e divergências (falta, avaria, item errado) —
  `est_receber_pedido`. Entradas pelo custo do pedido; parcial mantém o pedido aberto.

## Demandas (acompanhamento)

- Indicadores: requisições aguardando suprimentos, cotações abertas, convites sem resposta, prazo de
  propostas vencendo, cotações com menos de 3 propostas, aguardando aprovação, pedidos atrasados,
  recebimentos com divergência e itens a pedir na semana.
- Cartão por requisição com a linha do tempo Requisição → Cotação (x de 3) → Aprovação → Pedido →
  Entrega e cor pela situação do prazo. Kanban por etapa (sem arrastar), Lista (Excel) e Calendário
  (pedir até, entrega prevista, necessário na obra). O quadro só acompanha.

## Banco

- `20261212000100_papel_suprimentos.sql`, `20261212000200_gestao_suprimentos.sql`,
  `20261219000100_cotacoes.sql`, `20261220000100_fluxo_suprimentos.sql` (fluxo, partes da cotação,
  itens do pedido, recebimentos, divergências, migração das demandas antigas) e
  `20261221000100_pedido_editar.sql`.
- A requisição continua em `sup_demandas` (o quadro antigo só acompanha a situação); a cotação é
  `sup_pedidos`; o pedido de compra é `sup_ordens_compra` + `sup_oc_itens`.

## E-mail (Edge Function `enviar-email-suprimentos`)

- Modelos em `supabase/functions/_shared/suprimentos-email.ts` (testados no vitest).
- Ao solicitante: requisição em cotação, pedido de compra emitido, material entregue (todo ou em
  parte). Ao fornecedor: pedido com o PDF anexo (marca "enviado"). Ao comprador: divergência no
  recebimento. Os avisos automáticos não travam o fluxo.
- Secrets: `RESEND_API_KEY`, `EMAIL_REMETENTE`, `SUP_CRON_SECRET` e, opcional, `APP_URL`. Sem a
  chave, a função responde "Envio de e-mail não configurado" e grava a tentativa.
- Aviso diário: `supabase/sql/agendar-avisos-suprimentos.sql` (rodar uma vez no SQL Editor).

## Regras puras

- `src/lib/suprimentos-fluxo.ts` (testes em `src/test/suprimentos-fluxo.test.ts`): quantidades por
  item, situação pelas quantidades, etapa e linha do tempo, prazo, indicadores, pedidos da cotação,
  falta cotar e partes escolhidas, QR e passos do pedido, calendário e migração.
- `src/lib/suprimentos.ts`: lead time, categoria sugerida, data limite (corridos ou úteis).
