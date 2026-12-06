-- Agendamento diário dos avisos da Gestão de Suprimentos (7h de Brasília = 10h UTC).
-- Rode UMA vez no SQL Editor do Supabase, depois de:
--   1. publicar a Edge Function enviar-email-suprimentos;
--   2. cadastrar o secret SUP_CRON_SECRET (supabase secrets set SUP_CRON_SECRET=...).
-- Troque <SEGREDO> pelo MESMO valor do SUP_CRON_SECRET. Ele fica guardado no Vault (criptografado),
-- não no código nem no git.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret('<SEGREDO>', 'sup_cron_secret', 'Segredo do aviso diário de suprimentos');

-- refaz o agendamento se já existir
select cron.unschedule('avisos-suprimentos') where exists (select 1 from cron.job where jobname = 'avisos-suprimentos');

select cron.schedule(
  'avisos-suprimentos',
  '0 10 * * *',
  $$
  select net.http_post(
    url := 'https://gprzlbsyfalpqhqghfwp.supabase.co/functions/v1/enviar-email-suprimentos',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'sup_cron_secret')
    ),
    body := '{"tipo":"diario"}'::jsonb
  );
  $$
);

-- Conferir: select * from cron.job; e, no dia seguinte, select * from cron.job_run_details order by start_time desc limit 5;
