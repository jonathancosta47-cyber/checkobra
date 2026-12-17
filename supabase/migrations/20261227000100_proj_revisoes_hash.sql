-- Gestão de Projetos: o mesmo arquivo não entra duas vezes no empreendimento.
--  • arquivo_sha256: impressão digital do conteúdo, calculada no aparelho antes do envio.
--  • Índice único por empreendimento: mesmo arquivo com outro nome, código ou revisão é recusado.
--    Arquivos antigos (sem a impressão) são conferidos no aparelho pelo nome e tamanho.

alter table public.proj_revisoes
  add column arquivo_sha256 text check (arquivo_sha256 is null or arquivo_sha256 ~ '^[0-9a-f]{64}$');

create unique index proj_revisoes_mesmo_arquivo
  on public.proj_revisoes (empreendimento_id, arquivo_sha256)
  where arquivo_sha256 is not null;
