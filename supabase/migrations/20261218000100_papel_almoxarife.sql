-- Estoque: papel "almoxarife". Fica numa migration própria porque um valor novo de enum só pode ser
-- usado depois que a transação que o criou termina.
alter type public.papel_usuario add value if not exists 'almoxarife';
