# Plataforma SaaS e administrador master

O administrador master é o dono da plataforma, acima das empresas assinantes. Ele não é um papel
dentro de uma empresa: fica na tabela `plataforma_admins` e acessa o painel `/admin`.

## Tornar-se master

Só por SQL (SQL Editor do Supabase). Ninguém consegue se inserir pelo app: a tabela não tem
policy de escrita para usuários.

```sql
insert into public.plataforma_admins (user_id) select id from auth.users where email = 'voce@exemplo.com';
```

Para tirar: `update public.plataforma_admins set ativo = false where user_id = '…';`

## Como a liberação funciona

- `modulos`: catálogo. Essenciais (`inicio`, `empreendimentos`, `configuracoes`, `relatorios`)
  ficam sempre liberados. `ativo_na_plataforma = false` desliga para todos.
- `planos` + `plano_modulos`: módulos e limites de cada plano (limite `null` = ilimitado).
- `assinaturas`: uma por empresa (`teste`, `ativa`, `inadimplente`, `suspensa`, `cancelada`).
- `empresa_modulos`: exceção por assinante — liberado extra (com prazo opcional) ou bloqueado.
- `empresa_limites`: exceção de limite (`null` = herda do plano; `-1` = ilimitado).
- `modulo_contratado(empresa, módulo)`: no plano ou extra válido, sem bloqueio. Libera a LEITURA.
- `modulo_liberado(empresa, módulo)`: contratado e assinatura em dia (teste no prazo, ativa ou
  inadimplente dentro da carência). Libera a ESCRITA, junto com `empresa_pode_escrever`.
- Suspensa, cancelada, teste vencido ou inadimplente fora da carência = **somente leitura**: a
  empresa consulta e exporta o que era contratado, mas não grava nem apaga.

### No banco (não só na tela)

As tabelas de cada módulo ganharam policies **restritivas** (`plat_ler`, `plat_inserir`,
`plat_alterar`, `plat_apagar`), combinadas por "E" com as policies que já existiam:

| Módulo              | Tabelas                                                                                     |
| ------------------- | ------------------------------------------------------------------------------------------- |
| planejamento        | `lp_tarefas`, `lp_avancos`, `lp_restricoes`, `lp_causas`, `lp_reunioes`, `lp_configuracoes` |
| importacoes         | `importacoes`, `lp_importacoes`                                                             |
| orcamento           | `orcamentos`, `orcamento_itens`, `insumos_empresa`, `composicao_itens_empresa`              |
| medicoes            | `contratos`, `contrato_*`, `medicoes`, `medicao_*`, `pagamentos`                            |
| diario_obra         | `rdo_*`                                                                                     |
| bim                 | `bim_*`                                                                                     |
| projetos            | `proj_*`                                                                                    |
| suprimentos         | `sup_*`                                                                                     |
| assistencia_tecnica | `at_*`                                                                                      |
| vistorias           | `delivery_inspections`                                                                      |
| fvs                 | `inspecoes`, `respostas`, `nao_conformidades`, `fvs_fotos`, `modelos_fvs`, `modelo_itens`   |

Tabelas comuns (`empreendimentos`, `locais`, `empreendimento_membros`, `empreiteiros`, `seq_*`,
`convites`, `perfis`, `empresas`) só ganham o bloqueio de escrita do modo somente leitura. Os
buckets do Storage seguem o módulo (`bucket_permitido`).

### Limites

Triggers recusam acima do limite com a mensagem "Seu plano permite N … Fale com o administrador
para ampliar.": convites e perfis (usuários; convites pendentes contam), empreendimentos e modelos
BIM (conta modelos, não revisões). Armazenamento: só mostrado (Configurações › Assinatura e painel).

### Autocadastro

Quem cria a própria empresa ganha assinatura `teste` no plano padrão
(`plataforma_config.plano_padrao_id`) pelos dias de teste configurados.

## LGPD

O master vê o nome/CNPJ das empresas, a assinatura, contagens de uso e a lista de usuários (nome,
e-mail, papel e último acesso). Não vê os dados das obras. Suporte com acesso aos dados fica para
depois, com consentimento do assinante.

## Painel `/admin`

Visão geral (assinantes por situação, testes vencendo, inadimplentes, MRR estimado), Assinantes
(lista e detalhe com plano, situação, grade de módulos, limites, uso, usuários e auditoria), Planos,
Módulos, Plataforma (teste, carência, plano padrão, contato comercial), Nova empresa e Auditoria.

## Cobrança

`assinaturas` tem `gateway`, `id_cliente_gateway` e `id_assinatura_gateway` reservados. Nenhum
gateway está integrado: o master muda a situação à mão.
