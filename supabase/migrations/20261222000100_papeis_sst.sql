-- Segurança do Trabalho: papéis "tecnico_seguranca" e "engenheiro_seguranca" (emitem PT, aprovam
-- inspeções, encerram ocorrências e veem os dados de saúde). Ficam numa migration própria porque
-- um valor novo de enum só pode ser usado depois que a transação que o criou termina.
alter type public.papel_usuario add value if not exists 'tecnico_seguranca';
alter type public.papel_usuario add value if not exists 'engenheiro_seguranca';
