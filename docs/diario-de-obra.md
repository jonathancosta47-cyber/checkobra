# Diário de Obra (RDO) — clima e previsão do tempo

## Como o clima é obtido

```
navegador ──(login)──> /api/clima (rota de servidor do TanStack Start, na Vercel)
                          ├─ lê o empreendimento (latitude/longitude) com o login de quem chama (RLS)
                          ├─ olha o cache (tabela clima_cache)
                          └─ só se precisar, chama o provedor (Open-Meteo) com a chave do servidor
```

- **Por que rota de servidor do TanStack Start, e não Edge Function do Supabase:** vai junto com
  o app no mesmo deploy da Vercel (sem uma segunda publicação para manter) e a chave fica nas
  variáveis de ambiente da Vercel. A rota não usa chave de serviço do Supabase: lê e grava com o
  login de quem chama, então ninguém consulta empreendimentos de outra empresa nem coordenadas
  avulsas pela rota.
- **Lógica:** `src/lib/clima.ts`, sem rede: códigos WMO em português, previsão de 7 dias, observado
  por turno e regra de praticável.
- **Orquestração testável:** `src/lib/clima-servico.ts`.
- **Acesso pelo app:** `src/lib/clima-store.ts`.

### Cache (`clima_cache`)

| Chave            | O que guarda                                             | Vale até                                                                |
| ---------------- | -------------------------------------------------------- | ----------------------------------------------------------------------- |
| `previsao`       | Previsão de 7 dias (uma por empreendimento, sobrescrita) | Virar a hora                                                            |
| `dia:AAAA-MM-DD` | Observado do dia, hora a hora agregado por turno         | Hoje: virar a hora. Dia passado buscado depois de terminar: para sempre |

- Se a localização do empreendimento muda, o cache antigo é ignorado.
- Se o provedor cair, a rota devolve o último dado guardado, marcado como desatualizado. Sem nada
  guardado, o RDO mostra "clima não obtido automaticamente" e segue com o preenchimento manual.

### Fontes por período

- **Previsão:** endpoint `forecast`, 7 dias.
- **Dia de hoje e até 5 dias atrás:** `forecast` hora a hora, por `start_date` e `end_date`.
- **Dias mais antigos:** endpoint de histórico (`archive`).

### Atribuição obrigatória (CC BY 4.0)

O texto "Dados meteorológicos: Open-Meteo.com (CC BY 4.0)" (`ATRIBUICAO_CLIMA`) aparece na tela do
diário e no PDF do RDO.

## Licença: gratuito x comercial

A API gratuita da Open-Meteo é **só para uso não comercial**. O CheckObra é um produto comercial,
então em produção é preciso a **API comercial**:

1. Contrate um plano em <https://open-meteo.com/en/pricing>. O plano "Standard" costuma bastar:
   com o cache, cada empreendimento gera no máximo 1 chamada de previsão por hora mais 1 por dia
   observado.
2. Guarde a chave (API key) que a Open-Meteo enviar.
3. Na Vercel, em **Project › Settings › Environment Variables**, em Production (e Preview, se
   quiser):

   | Variável         | Valor                                                                 |
   | ---------------- | --------------------------------------------------------------------- |
   | `CLIMA_PROVEDOR` | `open-meteo`                                                          |
   | `CLIMA_API_KEY`  | a chave da Open-Meteo (nunca no código nem no navegador)              |
   | `CLIMA_API_URL`  | opcional; vazio usa `https://customer-api.open-meteo.com/v1/forecast` |

4. Publique de novo (as variáveis valem a partir do próximo deploy).

**Com chave**, o app usa os endpoints `customer-…` (previsão, histórico e geocodificação) e envia
`&apikey=`. **Sem chave**, usa os endpoints gratuitos, aceitáveis só em desenvolvimento.

Para trocar de provedor no futuro, implemente as URLs e a leitura das respostas em `src/lib/clima.ts`
(hoje `urlsOpenMeteo`, `lerPrevisao` e `lerDiaObservado`) e selecione por `CLIMA_PROVEDOR`.

## Praticabilidade

A sugestão por turno usa `REGRA_PADRAO` em `src/lib/clima.ts`: chuva no turno ≥ 5 mm ou
tempestade = impraticável. É **só sugestão**: quem preenche o RDO confirma cada turno.

## Onde fica e como se usa

- **Barra inferior:** "Diário" (no lugar da Início; a Início abre tocando no nome da empresa no topo).
  O **+** dentro do Diário abre o RDO de hoje. Atalhos: card "RDO de hoje" na Início e "Diário de obra"
  na página do empreendimento.
- **/diario:** previsão de 7 dias, calendário do mês (situação, ícone do tempo, impraticável), últimos
  RDOs e PDF do mês.
- **/diario/AAAA-MM-DD:** o RDO do dia. Fechar e reabrir: só admin/engenheiro (reabrir pede motivo,
  que fica em `rdo_reaberturas`). Ao fechar, os avanços das atividades ligadas ao Planejar podem ser
  lançados em `lp_avancos` com a data do RDO.

## Configuração (Configurações › Diário de obra)

Tabela `rdo_configuracoes` (uma linha por empresa; sem linha = padrão):

- limite de chuva por turno (padrão 5 mm) e se tempestade torna o turno impraticável;
- frentes expostas ao tempo (padrão: Fachada, Cobertura, Áreas comuns descobertas, Área externa,
  Floreiras, Sacadas).

A regra é aplicada no app sobre o observado (o cache do servidor guarda os dados brutos por turno).

## Integrações

- **Planejar:** card "Clima" no painel (dias impraticáveis dos últimos meses, alerta de chuva prevista
  nas frentes externas, tarefas com sugestão de causa); na tarefa não cumprida, sugestão "Clima"
  quando houve dia impraticável no prazo.
- **Medições:** efetivo diário do empreiteiro do contrato no período do boletim.
- **Relatórios:** efetivo médio, pico, dias trabalhados x impraticáveis e histograma diário
  (própria x terceiros), com tabela.
