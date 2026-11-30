# AT — Assistência Técnica

Atendimento pós-obra a clientes, proprietários, síndicos e administradoras. Substituiu o módulo
de OS (Ordens de Serviço).

## 1. O que já existe

| Parte                                                                                                    | Onde                                                         |
| -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Barra inferior: Início, Planejar, Orçar \| + \| Vistorias, FVS, **AT**                                   | `src/components/barra-itens.ts`                              |
| Rotas `/at`, `/at/novo`, `/at/$id`; `/os*`, `/nova` e `/ordem/$id` redirecionam                          | `src/routes/at.*.tsx`, `os.*.tsx`                            |
| Banco: `at_chamados`, `at_eventos`, `at_fotos` (bucket `at-fotos`), `at_custos`, `at_sistemas`, `at_sla` | `supabase/migrations/20261204000100_assistencia_tecnica.sql` |
| Cópia das OS antigas (mesmo id e número; `ordens_servico` mantida)                                       | `20261204000200_at_copiar_os.sql`                            |
| Fluxo, garantia, SLA, reincidência, filtros, agenda                                                      | `src/lib/assistencia.ts`                                     |
| Indicadores do painel                                                                                    | `src/lib/assistencia-painel.ts`                              |
| Banco (Supabase)                                                                                         | `src/lib/assistencia-store.ts`                               |
| PDFs: abertura, laudo (com carta de improcedência), termo de conclusão e aceite                          | `src/lib/assistencia-pdf.ts`                                 |
| Configuração: sistemas e prazos de garantia, SLA                                                         | `src/routes/configuracoes.assistencia.tsx`                   |

### Fluxo do chamado

```
aberto → triagem → visita_agendada → vistoriado → em_execucao → aguardando_aceite → concluido
   │        │  └──────────────→ vistoriado          ▲                 │
   │        └→ improcedente / cancelado             └─ aceite recusado ┘
   └→ cancelado         vistoriado → improcedente / cancelado;  em_execucao → cancelado
```

O banco confere cada passo (`at_chamados_regras`):

- visita exige data;
- vistoriado exige parecer;
- improcedente não vai para execução;
- cancelar ou encerrar como improcedente exige justificativa;
- concluir exige a assinatura do cliente;
- chamado encerrado só o admin altera.

Cada mudança de status entra em `at_eventos` (linha do tempo).

### Decisões já tomadas

- **Garantia** = data de entrega da unidade + prazo do sistema. A entrega vem da vistoria de
  entrega aprovada mais recente da unidade; se não houver, é informada à mão. Os prazos sugeridos
  (inspirados na ABNT NBR 17170 e no Anexo D da NBR 15575) aparecem marcados como **sugestão para
  revisar**. Não são prazos legais.
- **SLA**:
  - o 1º atendimento corre da abertura até a triagem; a solução, da abertura até a conclusão;
  - os prazos são em horas corridas ou em dias úteis (segunda a sexta, sem feriados).
- **Custos** ficam numa tabela à parte (`at_custos`), com RLS só para admin e engenheiro.
- **Permissões** seguem o padrão da OS:
  - vê e cria quem enxerga o empreendimento;
  - edita o responsável, quem criou e admin/engenheiro;
  - apaga admin/engenheiro;
  - qualquer um que vê o chamado pode comentar e enviar fotos.
- **Rastreabilidade**: mostra as FVS e as tarefas do Last Planner do mesmo local que verificam a
  atividade registrada na vistoria (ou, sem ela, as atividades do sistema), além do empreiteiro
  que executou.
- **FVS de verificação**: `/fvs/nova?chamado=<id>` abre no local do chamado, com o modelo
  recomendado para a atividade, e fica ligada ao chamado.

## 2. Evolução (não implementado)

### a) Portal do cliente (abrir e acompanhar por link)

**Estado atual:** o app não tem acesso sem login. As vistorias de entrega compartilham o PDF
(botão Compartilhar), mas não há link público, e o banco bloqueia todo acesso anônimo. Por isso o
portal precisa de um mecanismo novo.

**Proposta:**

- **Link de acompanhamento por chamado.**
  - Coluna `at_chamados.token_publico` (aleatório, 32+ bytes), gerada ao abrir o chamado e
    revogável.
  - Rota `/acompanhar/$token`, sem login.
  - Leitura por uma função `security definer` `chamado_publico(token)`, que devolve só o que o
    cliente pode ver: número, status, datas, linha do tempo sem comentários internos, fotos e PDFs
    da abertura e do aceite.
  - Nada de liberar tabelas para `anon`.
- **Abertura pelo cliente.**
  - Link por empreendimento (QR code no hall ou no manual) para `/abrir/$token_empreendimento`,
    com unidade, contato, descrição e fotos.
  - Gravação por uma função `abrir_chamado_publico(...)` com limite de envios por IP ou telefone
    e um captcha simples.
  - O chamado entra como `aberto` com `canal = 'app'`.
- **Comentários internos x públicos:** `at_eventos.publico boolean`.
- **Fotos:** URLs assinadas e temporárias geradas pela função; o bucket continua privado.

### b) Notificações (e-mail e WhatsApp) a cada mudança de status

- **Gatilho:** o insert em `at_eventos` com `tipo = 'status'`, que já existe.
- **Envio:** uma Edge Function do Supabase (ou um webhook do banco) envia a mensagem por um
  provedor (e-mail: Resend/SES; WhatsApp: API oficial da Meta ou um BSP).
- **Modelos de mensagem por status**, com o link do portal. Opt-in do cliente (LGPD) guardado no
  chamado.
- **Fila com novas tentativas e registro de entrega:** `at_notificacoes (evento_id, canal,
destino, status, erro)`.
- **Avisos internos:** SLA vencendo (responsável e engenheiro), visita no dia seguinte (técnico).

### c) Cobrança do reparo ao empreiteiro responsável (desconto na medição)

- **Quando:** chamado procedente com causa "falha de execução" e empreiteiro identificado (pela
  rastreabilidade ou escolhido na vistoria). O total vem de `at_custos`.
- **Novo vínculo:** `at_cobrancas (chamado_id, contrato_id, valor, status: proposta | aprovada |
descontada | cancelada, medicao_id)`.
- **Aprovação:** admin ou engenheiro aprova a cobrança. Na próxima medição do contrato, o boletim
  sugere o desconto, somando a `medicoes.descontos` com a descrição "AT #n — reparo de …".
- **Contrato encerrado:** abater da devolução da retenção (fase 4 de Orçamento e Medições), ou
  registrar como cobrança avulsa.
- **Painel:** custo recuperado x custo absorvido por empreiteiro.

### d) Manual do proprietário e plano de manutenção por unidade

- Cadastro por empreendimento:
  - sistemas com orientações de uso;
  - manutenções preventivas (o quê, periodicidade, quem faz), no espírito da NBR 5674;
  - garantias.
- **Plano por unidade:** calendário gerado a partir da data de entrega, com lembretes ao
  proprietário (pelo portal ou por notificação) e registro "manutenção feita" (com foto ou nota).
- **Uso no chamado:** ao abrir, mostrar se a manutenção preventiva do sistema está em dia. Isso
  ajuda no parecer "falta de manutenção" (que pode levar a improcedente) e aparece no laudo.
- **PDF do manual** da unidade, com os prazos de garantia da empresa.

## 3. Decisões (todas as recomendações aprovadas)

| #   | Decisão                                                                                                                                                                                                                   | Situação                                                                    |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| 1   | Portal **só para acompanhar**: link secreto por chamado (`/acompanhar/<token>`, sem login), que a equipe envia e pode trocar (o anterior deixa de valer). Abertura pelo cliente fica para uma 2ª etapa, exigindo telefone | Feito (migration `20261205000100_at_evolucao`)                              |
| 2   | Cliente vê as mudanças de status e só os comentários marcados como **visíveis ao cliente**                                                                                                                                | Feito (`at_eventos.publico`)                                                |
| 3   | Notificações: começar por **e-mail**, WhatsApp depois                                                                                                                                                                     | Pendente: precisa do domínio ativo e de uma conta no serviço de envio       |
| 4   | Cobrança do empreiteiro: **proposta → aprovada → descontada** na medição em rascunho do mesmo contrato, com o valor escolhido em cada caso (sugere o custo total do chamado)                                              | Feito (`at_cobrancas`, `descontar_cobranca`, `remover_cobranca_da_medicao`) |
| 5   | SLA sem feriados: os **nacionais** (com a Sexta-feira Santa) são calculados; a empresa cadastra os municipais, estaduais e próprios                                                                                       | Feito (`at_feriados`)                                                       |
| 6   | Prazos de garantia **por empresa**, com ajuste opcional **por empreendimento**; contam da **entrega da unidade**                                                                                                          | Feito (`at_prazos_empreendimento`)                                          |
| 7   | Área comum: **data de entrega no empreendimento**; aceite do **síndico ou da administradora**                                                                                                                             | Feito (`empreendimentos.entrega_areas_comuns`)                              |
| 8   | OS antigas: conferida a cópia, a tabela `ordens_servico` foi apagada (com trava: não apaga se houver OS sem cópia)                                                                                                        | Feito (migration `20261205000200_apagar_ordens_servico`)                    |
| 9   | Inspetor: **como está** (abre chamados, comenta e envia fotos; avança as etapas dos que abriu ou em que é o responsável)                                                                                                  | Mantido                                                                     |

Ainda em aberto: a abertura de chamados pelo próprio cliente (item 1, 2ª etapa) e as notificações (item 3).
