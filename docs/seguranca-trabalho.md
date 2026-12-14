# Segurança do Trabalho (SST)

Gestão de SST da obra com base nas NRs aplicáveis à construção civil. **O app organiza e registra
a gestão de SST; não substitui o profissional habilitado.** Checklists, requisitos por função,
prazos de validade, pré-requisitos de PT e temas de DDS são **modelos editáveis** pela empresa, com
o aviso "Modelo base — revise com o SESMT/responsável técnico".

## Onde aparece

- Tela de início: card "Segurança" (dias sem acidente, ações atrasadas, documentos vencendo,
  bloqueados, frentes paradas). Menu do "+": "Inspeção de segurança".
- `/seguranca` com abas: Painel | Inspeções | PT | DDS | Ocorrências | EPI | Trabalhadores |
  Documentos. `/configuracoes/seguranca`: horas por dia, início da contagem, requisitos por função e
  papéis de segurança (admin).
- `/tv-seguranca/<token>`: placar sem login (só números).
- RDO: seção automática "Da Segurança do Trabalho" (DDS e ocorrências do dia) em Ocorrências.

## Papéis

- `tecnico_seguranca` e `engenheiro_seguranca` (+ admin) = **gestão SST**: cadastram trabalhadores e
  documentos, veem CPF e ASO, emitem PT, aprovam inspeções, verificam ações, liberam paralisações,
  encerram ocorrências, editam modelos e criam links de TV.
- Engenheiro da obra: inspeciona, trata ações (correção com foto), registra paralisação e investiga
  ocorrências; vê os treinamentos, não o ASO.
- Demais da obra: veem apto/pendente/bloqueado, registram DDS e ocorrências, consultam.
- Almoxarife: catálogo e entregas de EPI.
- Empreiteiro com login próprio: **ainda não** (exige papel ligado a `empreiteiro_id`); o
  empreiteiro recebe as não conformidades por e-mail.

## Regras principais

- **Situação do trabalhador** (`sst_situacao` no banco = `situacaoTrabalhador` em `src/lib/sst.ts`):
  ASO sempre exigido + requisitos da função; vencido ou ASO demissional = bloqueado; faltando =
  pendente.
- **PT**: equipe só com aptos e com o treinamento do tipo (NR-35, NR-33, NR-10, NR-11) válido até o
  fim; emitir exige pré-requisitos marcados e as 3 assinaturas; turno de até 24 h.
- **Inspeção**: nota = conformes ÷ (conformes + não conformes); NC vira ação com prazo pela
  gravidade e e-mail ao empreiteiro; grave e iminente → paralisação com restrição "Segurança" na
  tarefa do Prazo até a liberação.
- **Indicadores** (`sst_indicadores`): dias sem acidente com afastamento; TF e TG pela NBR 14280
  com horas-homem do efetivo do RDO (12 meses × horas por dia).

## Banco

- `20261222000100_papeis_sst.sql`, `20261222000200_sst.sql` (tabelas, RLS, bucket `sst`, módulo
  `sst`), `20261222000300_sst_modelos.sql` (modelos base e `sst_preparar`),
  `20261223000100_sst_tv.sql` (indicadores e TV).
- Dados de saúde: CPF em `sst_trabalhador_sigilo`, ASO visível só para a gestão SST; arquivos de ASO
  em `<empresa>/geral/saude/` (só a gestão SST lê).

## Relatórios

PDF: inspeção, PT/APR, lista de presença do DDS, ficha de EPI, investigação de ocorrência e
relatório mensal da obra. Excel: vencimentos e situação documental por empreiteiro. CSV das
ocorrências com os dados para CAT/eSocial (sem integração).

## Revisar com o profissional de segurança antes de usar em obra

- Os 15 modelos de inspeção (itens e referências citam a NR e o assunto, não o subitem).
- Requisitos por função e validades sugeridas dos treinamentos e do ASO.
- Pré-requisitos e APR sugeridos por tipo de PT; temas de DDS.
- Matriz de risco 5×5 do PGR e os prazos de ação por gravidade.
