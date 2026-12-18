-- Agenda e Tarefas: ciclo dos e-mails a cada 10 minutos (pg_cron → Edge Function).
-- O ciclo faz: avisos de prazo (a partir das 7h, uma vez por dia), lembretes de compromisso,
-- e-mails das notificações (pelas preferências de cada um), resumo diário (na hora escolhida por
-- cada pessoa) e o envio automático da semana (dia e hora de cada agendamento). Horário de Brasília.
--
-- Rode UMA vez no SQL Editor do Supabase, depois de:
--   1. publicar a Edge Function enviar-email-suprimentos (npx supabase functions deploy
--      enviar-email-suprimentos);
--   2. cadastrar os secrets RESEND_API_KEY, EMAIL_REMETENTE, APP_URL e SUP_CRON_SECRET.
-- Se o agendamento de Suprimentos (agendar-avisos-suprimentos.sql) já foi rodado, o segredo
-- 'sup_cron_secret' já está no Vault e a linha do vault.create_secret abaixo pode ser pulada.
-- Senão, troque <SEGREDO> pelo MESMO valor do SUP_CRON_SECRET.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret('<SEGREDO>', 'sup_cron_secret', 'Segredo dos avisos agendados')
 where not exists (select 1 from vault.secrets where name = 'sup_cron_secret');

-- refaz o agendamento se já existir
select cron.unschedule('ciclo-tarefas') where exists (select 1 from cron.job where jobname = 'ciclo-tarefas');

select cron.schedule(
  'ciclo-tarefas',
  '*/10 * * * *',
  $$
  select net.http_post(
    url := 'https://gprzlbsyfalpqhqghfwp.supabase.co/functions/v1/enviar-email-suprimentos',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'sup_cron_secret')
    ),
    body := '{"tipo":"tarefas_ciclo"}'::jsonb,
    timeout_milliseconds := 55000
  );
  $$
);
