-- SST: modelos base semeados por empresa no 1º acesso (sst_preparar). São MODELOS EDITÁVEIS:
-- "Modelo base — revise com o SESMT/responsável técnico". As referências indicam a NR e o assunto
-- (não o subitem), porque as NRs mudam (a NR-18 e a NR-01 tiveram revisões recentes); a empresa
-- deve conferir e, se quiser, detalhar o item na própria referência.

create table public.sst_base_modelos (
  tema text not null,
  nome text not null,
  ordem integer not null,
  texto text not null,
  referencia_nr text not null,
  gravidade text not null default 'media',
  primary key (tema, ordem)
);
revoke all on public.sst_base_modelos from anon, authenticated;

insert into public.sst_base_modelos (tema, nome, ordem, texto, referencia_nr, gravidade) values
  -- área de vivência
  ('area_vivencia', 'Área de vivência e sanitários', 1, 'Instalações sanitárias em número suficiente, limpas e com água, papel e sabão', 'NR-18/NR-24 · Instalações sanitárias', 'media'),
  ('area_vivencia', 'Área de vivência e sanitários', 2, 'Vestiário com armários individuais e bancos', 'NR-18/NR-24 · Vestiários', 'baixa'),
  ('area_vivencia', 'Área de vivência e sanitários', 3, 'Local para refeições coberto, limpo, com mesas, assentos e lavatório próximo', 'NR-18/NR-24 · Local para refeições', 'media'),
  ('area_vivencia', 'Área de vivência e sanitários', 4, 'Água potável e fresca disponível em bebedouros ou recipientes adequados', 'NR-18/NR-24 · Água potável', 'alta'),
  ('area_vivencia', 'Área de vivência e sanitários', 5, 'Alojamento (se houver) ventilado, iluminado e com camas e roupas de cama adequadas', 'NR-18/NR-24 · Alojamento', 'media'),
  ('area_vivencia', 'Área de vivência e sanitários', 6, 'Áreas de vivência separadas das frentes de trabalho e de materiais', 'NR-18 · Áreas de vivência', 'baixa'),
  -- elétrica
  ('eletrica', 'Instalações elétricas temporárias', 1, 'Quadros de distribuição fechados, identificados e com aterramento', 'NR-10/NR-18 · Instalações elétricas', 'alta'),
  ('eletrica', 'Instalações elétricas temporárias', 2, 'Dispositivo DR e disjuntores adequados nos circuitos', 'NR-10/NR-18 · Proteção dos circuitos', 'alta'),
  ('eletrica', 'Instalações elétricas temporárias', 3, 'Cabos sem emendas expostas, isolados e protegidos contra passagem de veículos e água', 'NR-10/NR-18 · Condutores', 'alta'),
  ('eletrica', 'Instalações elétricas temporárias', 4, 'Tomadas e plugues industriais, sem improvisos (benjamins, fios desencapados)', 'NR-10/NR-18 · Ligações', 'media'),
  ('eletrica', 'Instalações elétricas temporárias', 5, 'Serviços em eletricidade feitos por trabalhador qualificado e autorizado', 'NR-10 · Habilitação e autorização', 'alta'),
  ('eletrica', 'Instalações elétricas temporárias', 6, 'Projeto das instalações temporárias disponível na obra', 'NR-18 · Projeto elétrico temporário', 'media'),
  -- proteção periférica e aberturas
  ('protecao_periferica', 'Proteção periférica e aberturas', 1, 'Guarda-corpo e rodapé em toda a periferia com risco de queda', 'NR-18 · Proteção contra quedas', 'grave_iminente'),
  ('protecao_periferica', 'Proteção periférica e aberturas', 2, 'Aberturas no piso fechadas com tampa resistente e fixada ou guarda-corpo', 'NR-18 · Aberturas no piso', 'grave_iminente'),
  ('protecao_periferica', 'Proteção periférica e aberturas', 3, 'Poço do elevador e shafts protegidos em todos os pavimentos', 'NR-18 · Aberturas', 'grave_iminente'),
  ('protecao_periferica', 'Proteção periférica e aberturas', 4, 'Plataformas de proteção (bandejas) instaladas conforme o projeto', 'NR-18 · Proteção coletiva', 'alta'),
  ('protecao_periferica', 'Proteção periférica e aberturas', 5, 'Tela de proteção na fachada sem rasgos e bem fixada', 'NR-18 · Proteção coletiva', 'media'),
  ('protecao_periferica', 'Proteção periférica e aberturas', 6, 'Proteções seguem o projeto dos sistemas de proteção coletiva', 'NR-18 · Projeto de proteção coletiva', 'media'),
  -- andaimes
  ('andaimes', 'Andaimes e plataformas', 1, 'Andaime montado sobre base firme e nivelada, com sapatas', 'NR-18 · Andaimes', 'alta'),
  ('andaimes', 'Andaimes e plataformas', 2, 'Piso completo, travado e sem vãos; guarda-corpo e rodapé em todos os lados abertos', 'NR-18 · Andaimes', 'grave_iminente'),
  ('andaimes', 'Andaimes e plataformas', 3, 'Andaime ancorado à estrutura conforme o fabricante/projeto', 'NR-18 · Andaimes', 'alta'),
  ('andaimes', 'Andaimes e plataformas', 4, 'Acesso por escada própria (sem escalar a estrutura)', 'NR-18 · Andaimes', 'alta'),
  ('andaimes', 'Andaimes e plataformas', 5, 'Andaime suspenso com cabo-guia independente e trava-quedas', 'NR-18/NR-35 · Andaime suspenso', 'grave_iminente'),
  ('andaimes', 'Andaimes e plataformas', 6, 'Peças sem deformação ou corrosão; montagem por equipe treinada', 'NR-18 · Andaimes', 'media'),
  -- altura
  ('altura', 'Trabalho em altura', 1, 'Permissão de trabalho e análise de risco emitidas para a atividade', 'NR-35 · Permissão de trabalho / AR', 'alta'),
  ('altura', 'Trabalho em altura', 2, 'Trabalhadores com treinamento de NR-35 válido e ASO apto para altura', 'NR-35 · Capacitação e aptidão', 'alta'),
  ('altura', 'Trabalho em altura', 3, 'Cinto tipo paraquedista ligado a ponto de ancoragem ou linha de vida adequada', 'NR-35 · Sistemas de proteção contra quedas', 'grave_iminente'),
  ('altura', 'Trabalho em altura', 4, 'Linha de vida e pontos de ancoragem dimensionados e inspecionados', 'NR-35/NR-18 · Ancoragem', 'alta'),
  ('altura', 'Trabalho em altura', 5, 'Área abaixo isolada e sinalizada contra queda de materiais', 'NR-35/NR-18 · Isolamento', 'media'),
  ('altura', 'Trabalho em altura', 6, 'Plano de resgate definido para a atividade', 'NR-35 · Emergência e salvamento', 'alta'),
  -- escavações
  ('escavacoes', 'Escavações', 1, 'Taludes escorados ou com inclinação segura conforme o projeto/avaliação', 'NR-18 · Escavações', 'grave_iminente'),
  ('escavacoes', 'Escavações', 2, 'Material retirado afastado da borda', 'NR-18 · Escavações', 'alta'),
  ('escavacoes', 'Escavações', 3, 'Borda protegida e sinalizada; acesso por escada', 'NR-18 · Escavações', 'alta'),
  ('escavacoes', 'Escavações', 4, 'Redes enterradas (água, gás, energia) localizadas antes de escavar', 'NR-18 · Escavações', 'alta'),
  ('escavacoes', 'Escavações', 5, 'Escavação inspecionada após chuva ou vibração', 'NR-18 · Escavações', 'media'),
  -- elevadores
  ('elevadores', 'Elevadores e cremalheira', 1, 'Elevador com responsável técnico e manutenção registrada', 'NR-18 · Movimentação vertical', 'alta'),
  ('elevadores', 'Elevadores e cremalheira', 2, 'Cancelas nos pavimentos com intertravamento funcionando', 'NR-18 · Elevadores', 'grave_iminente'),
  ('elevadores', 'Elevadores e cremalheira', 3, 'Operador qualificado e identificado', 'NR-18 · Elevadores', 'alta'),
  ('elevadores', 'Elevadores e cremalheira', 4, 'Capacidade de carga indicada e respeitada; transporte de pessoas só em elevador próprio', 'NR-18 · Elevadores', 'alta'),
  ('elevadores', 'Elevadores e cremalheira', 5, 'Dispositivos de segurança (freio, fim de curso) testados', 'NR-18 · Elevadores', 'alta'),
  -- gruas e içamento
  ('icamento', 'Gruas e içamento', 1, 'Plano de rigging/içamento para cargas críticas', 'NR-11/NR-18 · Içamento', 'alta'),
  ('icamento', 'Gruas e içamento', 2, 'Operador e sinaleiro/amarrador qualificados', 'NR-11/NR-18 · Capacitação', 'alta'),
  ('icamento', 'Gruas e içamento', 3, 'Cabos, cintas, ganchos e acessórios inspecionados e com trava de segurança', 'NR-11/NR-18 · Acessórios', 'alta'),
  ('icamento', 'Gruas e içamento', 4, 'Área de giro isolada; ninguém sob a carga suspensa', 'NR-11/NR-18 · Isolamento', 'grave_iminente'),
  ('icamento', 'Gruas e içamento', 5, 'Limitadores de carga e momento funcionando; vento dentro do limite', 'NR-18 · Gruas', 'alta'),
  -- máquinas
  ('maquinas', 'Máquinas e serras', 1, 'Serra circular com coifa, cutelo divisor e empurrador', 'NR-12/NR-18 · Serra circular', 'grave_iminente'),
  ('maquinas', 'Máquinas e serras', 2, 'Partes móveis (correias, polias) protegidas', 'NR-12 · Proteções', 'alta'),
  ('maquinas', 'Máquinas e serras', 3, 'Botão de parada de emergência acessível e funcionando', 'NR-12 · Parada de emergência', 'alta'),
  ('maquinas', 'Máquinas e serras', 4, 'Máquina aterrada e com ligação elétrica adequada', 'NR-12/NR-10 · Instalações elétricas', 'alta'),
  ('maquinas', 'Máquinas e serras', 5, 'Operador capacitado e autorizado', 'NR-12 · Capacitação', 'media'),
  ('maquinas', 'Máquinas e serras', 6, 'Betoneira com proteção do pinhão e da coroa', 'NR-12/NR-18 · Betoneira', 'alta'),
  -- espaço confinado
  ('confinado', 'Espaço confinado', 1, 'Espaço confinado identificado e sinalizado', 'NR-33 · Identificação', 'alta'),
  ('confinado', 'Espaço confinado', 2, 'Permissão de entrada e trabalho (PET) emitida', 'NR-33 · PET', 'grave_iminente'),
  ('confinado', 'Espaço confinado', 3, 'Atmosfera medida antes e durante o trabalho', 'NR-33 · Avaliação atmosférica', 'grave_iminente'),
  ('confinado', 'Espaço confinado', 4, 'Vigia do lado de fora durante todo o trabalho', 'NR-33 · Vigia', 'grave_iminente'),
  ('confinado', 'Espaço confinado', 5, 'Equipe com treinamento NR-33 válido e plano de resgate', 'NR-33 · Capacitação e resgate', 'alta'),
  -- EPI
  ('epi', 'Equipamentos de proteção individual', 1, 'Trabalhadores usando os EPIs exigidos para a atividade', 'NR-06 · Uso de EPI', 'alta'),
  ('epi', 'Equipamentos de proteção individual', 2, 'EPIs com CA válido e em bom estado', 'NR-06 · Certificado de Aprovação', 'media'),
  ('epi', 'Equipamentos de proteção individual', 3, 'Entrega de EPI registrada em ficha', 'NR-06 · Registro de entrega', 'baixa'),
  ('epi', 'Equipamentos de proteção individual', 4, 'Capacete com jugular nos trabalhos em altura', 'NR-06/NR-35 · EPI', 'alta'),
  ('epi', 'Equipamentos de proteção individual', 5, 'Protetor auricular e óculos nas atividades com ruído e projeção', 'NR-06 · EPI', 'media'),
  -- sinalização
  ('sinalizacao', 'Sinalização', 1, 'Sinalização de segurança nas áreas de risco, acessos e saídas', 'NR-26/NR-18 · Sinalização', 'media'),
  ('sinalizacao', 'Sinalização', 2, 'Isolamento e sinalização das áreas de carga suspensa e escavação', 'NR-18 · Sinalização', 'alta'),
  ('sinalizacao', 'Sinalização', 3, 'Placa de uso obrigatório de EPI na entrada da obra', 'NR-18 · Sinalização', 'baixa'),
  ('sinalizacao', 'Sinalização', 4, 'Circulação de veículos e pedestres separada e sinalizada', 'NR-18 · Circulação', 'media'),
  -- ordem e limpeza
  ('ordem_limpeza', 'Ordem e limpeza', 1, 'Passagens e circulação livres de entulho e materiais', 'NR-18 · Ordem e limpeza', 'media'),
  ('ordem_limpeza', 'Ordem e limpeza', 2, 'Pregos e pontas expostas retirados ou rebatidos', 'NR-18 · Ordem e limpeza', 'media'),
  ('ordem_limpeza', 'Ordem e limpeza', 3, 'Entulho removido por calha fechada ou elevador, sem lançamento livre', 'NR-18 · Entulho', 'alta'),
  ('ordem_limpeza', 'Ordem e limpeza', 4, 'Resíduos segregados em baias identificadas', 'NR-18 · Resíduos', 'baixa'),
  -- armazenamento
  ('armazenamento', 'Armazenamento de materiais', 1, 'Materiais empilhados de forma estável, com altura limitada', 'NR-18/NR-11 · Armazenagem', 'media'),
  ('armazenamento', 'Armazenamento de materiais', 2, 'Materiais afastados das bordas e aberturas', 'NR-18 · Armazenagem', 'alta'),
  ('armazenamento', 'Armazenamento de materiais', 3, 'Produtos químicos e inflamáveis em local ventilado, identificado e com FISPQ/FDS', 'NR-18/NR-26 · Produtos químicos', 'alta'),
  ('armazenamento', 'Armazenamento de materiais', 4, 'Cilindros de gás presos, em pé e com capacete', 'NR-18 · Cilindros', 'alta'),
  -- incêndio
  ('incendio', 'Prevenção e combate a incêndio', 1, 'Extintores adequados, carregados, sinalizados e desobstruídos', 'NR-23 · Extintores', 'alta'),
  ('incendio', 'Prevenção e combate a incêndio', 2, 'Rotas de fuga e saídas sinalizadas e livres', 'NR-23 · Saídas', 'alta'),
  ('incendio', 'Prevenção e combate a incêndio', 3, 'Trabalho a quente com PT, área limpa de inflamáveis e extintor ao lado', 'NR-18/NR-23 · Trabalho a quente', 'alta'),
  ('incendio', 'Prevenção e combate a incêndio', 4, 'Brigada/plano de emergência definido e divulgado', 'NR-23/NR-18 · Plano de emergência', 'media');

create table public.sst_base_requisitos (
  funcao text not null,
  requisito text not null,
  primary key (funcao, requisito)
);
revoke all on public.sst_base_requisitos from anon, authenticated;
insert into public.sst_base_requisitos (funcao, requisito) values
  ('Servente', 'nr18'), ('Servente', 'nr06'), ('Servente', 'integracao'),
  ('Pedreiro', 'nr18'), ('Pedreiro', 'nr06'), ('Pedreiro', 'integracao'),
  ('Carpinteiro', 'nr18'), ('Carpinteiro', 'nr06'), ('Carpinteiro', 'nr12'), ('Carpinteiro', 'integracao'),
  ('Armador', 'nr18'), ('Armador', 'nr06'), ('Armador', 'integracao'),
  ('Eletricista', 'nr18'), ('Eletricista', 'nr06'), ('Eletricista', 'nr10'), ('Eletricista', 'integracao'),
  ('Encanador', 'nr18'), ('Encanador', 'nr06'), ('Encanador', 'integracao'),
  ('Montador de andaime', 'nr18'), ('Montador de andaime', 'nr06'), ('Montador de andaime', 'nr35'),
  ('Montador de andaime', 'integracao'),
  ('Operador de grua', 'nr18'), ('Operador de grua', 'nr06'), ('Operador de grua', 'nr11'), ('Operador de grua', 'integracao'),
  ('Sinaleiro/amarrador', 'nr18'), ('Sinaleiro/amarrador', 'nr06'), ('Sinaleiro/amarrador', 'nr11'),
  ('Sinaleiro/amarrador', 'integracao'),
  ('Operador de elevador', 'nr18'), ('Operador de elevador', 'nr06'), ('Operador de elevador', 'integracao'),
  ('Soldador', 'nr18'), ('Soldador', 'nr06'), ('Soldador', 'integracao'),
  ('Pintor', 'nr18'), ('Pintor', 'nr06'), ('Pintor', 'integracao'),
  ('Encarregado', 'nr18'), ('Encarregado', 'nr06'), ('Encarregado', 'integracao'),
  ('Mestre de obras', 'nr18'), ('Mestre de obras', 'nr06'), ('Mestre de obras', 'integracao');

create table public.sst_base_temas (
  titulo text primary key,
  nr text not null,
  conteudo text not null
);
revoke all on public.sst_base_temas from anon, authenticated;
insert into public.sst_base_temas (titulo, nr, conteudo) values
  ('Uso correto de EPI', 'NR-06', 'Quais EPIs a atividade exige, como ajustar, guardar e pedir a troca; o CA e por que não improvisar.'),
  ('Trabalho em altura: ancoragem e cinto', 'NR-35', 'Inspeção do cinto antes do uso, onde ancorar, linha de vida e o que fazer se não houver ponto seguro.'),
  ('Quedas de materiais', 'NR-18', 'Rodapé, telas, isolamento da área abaixo e organização de ferramentas em altura.'),
  ('Aberturas e periferia', 'NR-18', 'Nunca retirar guarda-corpo ou tampa sem autorização; como avisar quando encontrar uma abertura desprotegida.'),
  ('Choque elétrico', 'NR-10', 'Só eletricista autorizado mexe em quadros; extensões, emendas e o risco da água perto da eletricidade.'),
  ('Máquinas e serra circular', 'NR-12', 'Proteções que não podem ser retiradas, empurrador, parada de emergência e uso por quem é capacitado.'),
  ('Carga suspensa e sinalização', 'NR-11', 'Ninguém sob a carga; comunicação com o sinaleiro; inspeção das cintas e ganchos.'),
  ('Escavações e soterramento', 'NR-18', 'Escoramento, distância do material retirado e o que observar depois da chuva.'),
  ('Ordem e limpeza', 'NR-18', 'Pregos, pontas, entulho e passagens livres: a relação com tropeços, cortes e quedas.'),
  ('Ergonomia: levantamento de cargas', 'NR-17', 'Postura, peso máximo, ajuda de colega ou equipamento e pausas.'),
  ('Calor, hidratação e protetor solar', 'NR-21/NR-18', 'Beber água sempre, sinais de exaustão, pausas à sombra e proteção solar.'),
  ('Prevenção de incêndio', 'NR-23', 'Onde ficam os extintores, como usar, rotas de fuga e cuidado com trabalho a quente.'),
  ('Produtos químicos', 'NR-26', 'Rótulo, FDS/FISPQ, armazenamento, luvas e o que fazer em contato com a pele ou os olhos.'),
  ('Saúde mental e respeito no canteiro', 'NR-01', 'Pressão, cansaço e conflitos também são riscos: com quem falar e como apoiar o colega.'),
  ('Quase acidente: por que relatar', 'NR-01', 'Todo quase acidente é um aviso; como registrar sem medo de punição e o que acontece depois.');

-- catálogo base do app (sem empresa): ninguém lê direto, só sst_preparar
alter table public.sst_base_modelos enable row level security;
alter table public.sst_base_requisitos enable row level security;
alter table public.sst_base_temas enable row level security;

-- Prepara a empresa no 1º acesso: configuração, requisitos por função, modelos e temas de DDS.
create function public.sst_preparar() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := public.minha_empresa_id();
  v_tema record;
  v_modelo uuid;
begin
  if v_empresa is null then
    raise exception 'Sem empresa' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('sst_preparar:' || v_empresa::text));
  if exists (select 1 from public.sst_config where empresa_id = v_empresa) then return; end if;
  insert into public.sst_config (empresa_id) values (v_empresa);
  insert into public.sst_requisitos_funcao (empresa_id, funcao, requisito)
    select v_empresa, funcao, requisito from public.sst_base_requisitos;
  insert into public.sst_temas_dds (empresa_id, titulo, nr, conteudo)
    select v_empresa, titulo, nr, conteudo from public.sst_base_temas;
  for v_tema in select distinct tema, nome from public.sst_base_modelos order by nome loop
    insert into public.sst_modelos (empresa_id, tema, nome, descricao, semeado)
    values (v_empresa, v_tema.tema, v_tema.nome, 'Modelo base — revise com o SESMT/responsável técnico.', true)
    returning id into v_modelo;
    insert into public.sst_modelo_itens (empresa_id, modelo_id, ordem, texto, referencia_nr, gravidade_padrao)
      select v_empresa, v_modelo, b.ordem, b.texto, b.referencia_nr, b.gravidade
        from public.sst_base_modelos b where b.tema = v_tema.tema;
  end loop;
end $$;
revoke execute on function public.sst_preparar() from public, anon;
grant execute on function public.sst_preparar() to authenticated;
