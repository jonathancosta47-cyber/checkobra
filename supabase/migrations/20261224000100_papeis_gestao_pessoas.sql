-- Gestão de Pessoas: papéis "rh" (trata e fecha o ponto, gera os arquivos), "gestor_obra" (aprova
-- espelhos da obra, vê o efetivo e classifica a alocação), "portaria" (opera o totem do canteiro) e
-- "trabalhador" (só as próprias marcações, comprovantes e espelho). Migration própria porque um
-- valor novo de enum só pode ser usado depois que a transação que o criou termina.
alter type public.papel_usuario add value if not exists 'rh';
alter type public.papel_usuario add value if not exists 'gestor_obra';
alter type public.papel_usuario add value if not exists 'portaria';
alter type public.papel_usuario add value if not exists 'trabalhador';
