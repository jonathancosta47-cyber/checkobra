# Gestão de Pessoas

Ponto eletrônico com geolocalização para **funcionários próprios** (REP-P, Portaria MTP nº 671/2021)
e **controle de acesso e efetivo para terceiros** (empreiteiros). **Terceiros não têm ponto:** não
geram AFD, AEJ, espelho nem banco de horas.

> **Ponto em implantação — validar requisitos da Portaria 671 antes de usar como registro oficial.**
> O aviso aparece em todas as telas até o admin master liberar a empresa
> (`gp_definir_ponto_oficial`). Libere só depois de cumprir os requisitos que estão
> em "O que depende do dono do CheckObra", mais abaixo.

## Onde aparece

- Tela de início: card "Pessoas" (pessoas na obra hoje, agregado).
- `/pessoas` com abas: Painel | Ponto | Espelhos | Fechamento | Efetivo | Alocação CNO | Pessoas |
  Configurações (cada papel vê só as suas; o trabalhador cai direto em Ponto).
- RDO: o efetivo do dia entra sozinho (ponto + acesso). Medição: pessoas-dia por empreiteiro na
  portaria. SST: horas-homem (TF/TG) vêm do ponto/acesso quando houver registro.

## Papéis

- `rh` (e admin): cadastro, CPF, configurações, fechamento, arquivos (folha, AFD, AEJ).
- `gestor_obra` / engenheiro: espelhos, tratamentos, aprovação do fechamento, alocação por CNO.
- `portaria`: totem (próprio marca ponto, terceiro registra acesso; inapto no SST é barrado).
- `trabalhador`: bate o próprio ponto no celular (login por convite), vê o próprio espelho e
  comprovantes, dá ciência ou recusa o fechamento.

## Regras principais

- **Marcações invioláveis**: `gp_marcacoes`, `gp_acessos`, `gp_tratamentos`, `gp_banco_horas`,
  `gp_fechamento_historico` e `gp_eventos_rep` não aceitam UPDATE, DELETE nem TRUNCATE de ninguém
  (nem do admin). Correção = tratamento (inclusão, desconsiderar, abono), sempre com motivo.
- **NSR** único por empresa, sem buraco nem repetição (trava de linha em `gp_nsr`), compartilhado
  entre marcações (tipo 7) e eventos de empregado (tipo 5). Hash SHA-256 encadeado interno.
- **Geolocalização só no momento da marcação** (nunca rastreio contínuo). Cerca por obra (círculo
  ou polígono); fora da área = permitir com justificativa ou bloquear (configurável).
- **Foto opcional**, sem reconhecimento facial nem biometria. **Termo de ciência** no primeiro uso.
- Offline: guarda no aparelho e envia depois, com a hora do aparelho, até o limite configurado.
- Cálculo (parâmetros configuráveis, confira com o jurídico e a convenção): tolerância do art. 58
  §1º, hora noturna reduzida (art. 73), interjornada (art. 66), intervalo mínimo, extras em dia útil
  e folga, banco de horas.
- Fechamento: abrir → revisar → gestor aprova → trabalhador dá ciência/recusa → RH fecha; reabrir
  só com justificativa.

## Arquivos (Fechamento → Arquivos do período, só RH)

- **Resumo para a folha** (Excel com abas "Por pessoa" e "Por CNO"; CSV por CNO): horas em decimal,
  só próprios. O dia vai para o CNO da primeira marcação da jornada; falta vai para o CNO padrão.
- **AFD** (leiaute "004") e **AEJ** (leiaute "002"), montados em `src/lib/ponto-rep.ts` pelos
  leiautes publicados pelo MTE em
  [Registro Eletrônico de Ponto - REP](https://www.gov.br/trabalho-e-emprego/pt-br/assuntos/inspecao-do-trabalho/fiscalizacao-do-trabalho/rep)
  ([AFD](https://www.gov.br/trabalho-e-emprego/pt-br/assuntos/inspecao-do-trabalho/fiscalizacao-do-trabalho/leiaute-do-arquivo-fonte-de-dados-afd.pdf),
  [AEJ](https://www.gov.br/trabalho-e-emprego/pt-br/assuntos/inspecao-do-trabalho/fiscalizacao-do-trabalho/leiaute-do-arquivo-eletronico-de-jornada-aej.pdf)).
  Testes em `src/test/ponto-rep.test.ts` conferem posições e tamanhos de cada campo, CRC-16/KERMIT
  (exemplo "123456789" → 2189), data/hora no formato do exemplo, CR LF e ISO 8859-1.
- Sem o registro no INPI ou sem o desenvolvedor preenchido (`DESENVOLVEDOR_REP` em
  `src/lib/ponto-rep.ts`), os dois saem com o nome começando por `PREVIA_`.

A Portaria Consolidada MTE nº 1/2025 (em vigor desde 02/01/2026) revogou, da Portaria 671, apenas o
art. 1º (incisos I e XII), os arts. 2º a 23 e 140 a 184-F (art. 116). As regras do REP (arts. 73 a 101) continuam na Portaria 671.

## Requisitos da Portaria 671 (REP-P)

### O que o código já cumpre

- Marcação inalterável e sem exclusão; correções só como tratamento à parte, com motivo.
- NSR sequencial sem buraco, por empregador.
- AFD no leiaute 004: cabeçalho (tipo 1), inclusão/alteração/exclusão de empregado (tipo 5), marcação
  do REP-P (tipo 7) com hash SHA-256 encadeado, trailer (tipo 9), linha
  "ASSINATURA_DIGITAL_EM_ARQUIVO_P7S", CRC-16/KERMIT, ISO 8859-1, CR LF, nome
  "AFD + INPI + CNPJ + REP_P".
- AEJ no leiaute 002: registros 01, 02, 03, 04, 05 (E/S/D, fonte O/I, motivo), 07 (falta e banco de
  horas), 08 (PTRP), 99 e linha de assinatura.
- Comprovante de cada marcação disponível ao trabalhador no app, a qualquer momento (inclusive as
  últimas 48 h), em PDF.
- Espelho de ponto, tratamento e fechamento com ciência do trabalhador.
- Marcação offline guardada e identificada como offline (campo 7 do tipo 7).

### O que depende do dono do CheckObra (antes de usar como registro oficial)

1. **Registro do programa no INPI** (certificado de registro de programa de computador). O número
   vai em Configurações → Regras → "Registro do programa (REP-P)".
2. **Certificado digital ICP-Brasil** (A1 ou A3) do desenvolvedor para:
   - assinar o **AFD** e o **AEJ** em arquivo **.p7s destacado, padrão CAdES**;
   - assinar o **comprovante** de registro de ponto em **PDF com assinatura PAdES**.
     O app ainda não assina: hoje o comprovante sai com o aviso "sem assinatura digital".
3. **Atestado Técnico e Termo de Responsabilidade** emitido pelo desenvolvedor, que o empregador
   precisa guardar (art. 89 da Portaria 671 e modelo no anexo próprio), assinado com certificado
   digital.
4. Preencher **`DESENVOLVEDOR_REP`** (CNPJ, razão social, e-mail) em `src/lib/ponto-rep.ts`.

### Pendências técnicas (TODO no código, conferir no validador do MTE)

- Comprovante: conferir os campos obrigatórios com o Anexo IX (`gp_comprovante`).
- AFD: zeros à esquerda no NSR e nas quantidades do trailer; CRC sobre o registro sem o campo de
  CRC e em maiúsculas; concatenação dos campos e do hash anterior no SHA-256 do tipo 7 (e se
  "registro anterior" é o tipo 7 anterior); coletor "02" (browser) para celular e totem; extensão
  `.txt`.
- AFD: registro tipo 2 (identificação da empresa no REP) e tipo 6 (eventos 07/08 de disponibilidade
  do serviço) ainda não são gravados; tipo 5 sai sem o CPF do responsável (o app não guarda o CPF
  de quem cadastra) e sem "demais dados de identificação".
- NSR por estabelecimento: hoje é por empresa (um CNPJ); empresa com filiais precisa de um contador
  por CNPJ.
- AEJ: a escala guarda só a duração do intervalo, então o horário contratual (04) vai com um par
  entrada/saída; `seqEntSaida` "0" na marcação desconsiderada; DSR (1) e folga de feriado (4) não
  são lançados; nome do arquivo não definido no leiaute.
- Dígito verificador do CNO não é conferido (só o formato de 12 dígitos).

## Banco

Migrations `20261224000100` a `20261224000500`. As funções novas ainda sem tipos gerados
(`gp_comprovante`, `gp_efetivo_do_dia`, `gp_pessoas_dia`, `gp_afd_registros`, coluna `rep_inpi`)
são chamadas sem tipo em `src/lib/gp-store.ts`; regenerar os tipos depois de aplicar.
