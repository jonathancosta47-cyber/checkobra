-- FVS × sequenciamento executivo × Last Planner
--  • modelos_fvs.codigos_sequencia: atividades do sequenciamento padrão que o modelo verifica
--    (ex.: {'ap.contrapiso-seco','sac.contrapiso'}). Padrão do sistema ou da empresa.
--  • inspecoes.tarefa_id: a FVS feita para uma tarefa do Last Planner (opcional).
--  • Modelos padrão com os checklists dos serviços do sequenciamento.

-- ───────────── modelos ligados às atividades ─────────────

alter table public.modelos_fvs add column codigos_sequencia text[] not null default '{}';
create index modelos_fvs_codigos on public.modelos_fvs using gin (codigos_sequencia);

-- nova versão (salvar_modelo) herda as atividades da versão anterior do mesmo grupo
create function public.herdar_codigos_sequencia() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if cardinality(new.codigos_sequencia) = 0 then
    select m.codigos_sequencia into new.codigos_sequencia
      from public.modelos_fvs m
     where m.grupo_id = new.grupo_id and m.id <> new.id
     order by m.versao desc
     limit 1;
    new.codigos_sequencia := coalesce(new.codigos_sequencia, '{}');
  end if;
  return new;
end $$;
-- roda depois de modelos_fvs_grupo (ordem alfabética), quando o grupo já está definido
create trigger modelos_fvs_herdar_codigos before insert on public.modelos_fvs
  for each row execute function public.herdar_codigos_sequencia();
revoke execute on function public.herdar_codigos_sequencia() from public, anon, authenticated;

-- ligar/desligar atividades: mesmas regras de ativar (admin/engenheiro nos da empresa; super admin nos padrão)
grant update (codigos_sequencia) on public.modelos_fvs to authenticated;

-- duplicar também copia as atividades ligadas
create or replace function public.duplicar_modelo(p_modelo_id uuid, p_nome text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  origem public.modelos_fvs;
  minha uuid := public.minha_empresa_id();
  novo uuid := gen_random_uuid();
begin
  if minha is null or not public.tem_papel('admin_empresa', 'engenheiro') then
    raise exception 'Só admin ou engenheiro da empresa duplica modelos' using errcode = '42501';
  end if;
  select * into origem from public.modelos_fvs where id = p_modelo_id;
  if not found or (origem.empresa_id is not null and origem.empresa_id <> minha) then
    raise exception 'Modelo não encontrado' using errcode = 'P0002';
  end if;
  insert into public.modelos_fvs (id, empresa_id, nome, servico, descricao, versao, grupo_id, atual, ativo, criado_por, codigos_sequencia)
  values (novo, minha, coalesce(nullif(trim(p_nome), ''), origem.nome || ' (cópia)'), origem.servico, origem.descricao, 1, novo, true, true, auth.uid(),
          origem.codigos_sequencia);
  insert into public.modelo_itens (empresa_id, modelo_id, ordem, texto, criterio, exige_foto)
  select minha, novo, i.ordem, i.texto, i.criterio, i.exige_foto from public.modelo_itens i where i.modelo_id = origem.id;
  return novo;
end $$;

-- ───────────── FVS ligada à tarefa do Last Planner ─────────────

alter table public.inspecoes add column tarefa_id uuid;
alter table public.inspecoes add constraint inspecoes_tarefa_fk
  foreign key (empresa_id, empreendimento_id, tarefa_id)
  references public.lp_tarefas (empresa_id, empreendimento_id, id) on delete set null (tarefa_id);
create index inspecoes_tarefa on public.inspecoes (empresa_id, tarefa_id) where tarefa_id is not null;

-- ───────────── modelos padrão do sequenciamento ─────────────
-- Os 3 modelos padrão que já existiam passam a cobrir as atividades equivalentes.
update public.modelos_fvs set codigos_sequencia = array['ap.alvenaria', 'acd.muretas', 'gar.mureta', 'flor.mureta']
 where empresa_id is null and nome = 'Alvenaria de vedação' and cardinality(codigos_sequencia) = 0;
update public.modelos_fvs set codigos_sequencia = array['ap.contrapiso-seco', 'ap.contrapiso-umida', 'sac.contrapiso', 'esc.contrapiso', 'acd.contrapiso', 'gar.contrapiso-rampa']
 where empresa_id is null and nome = 'Contrapiso' and cardinality(codigos_sequencia) = 0;
update public.modelos_fvs set codigos_sequencia = array['ap.ceramica', 'sac.porcelanato', 'acd.porcelanato', 'hall.porcelanato']
 where empresa_id is null and nome = 'Revestimento cerâmico' and cardinality(codigos_sequencia) = 0;

do $seed$
declare
  modelos constant jsonb := $json$[
    {"nome": "Locação da obra", "servico": "Infraestrutura", "codigos": ["inf.locacao"], "itens": [
      ["Marcos de referência (RN) implantados e protegidos", "Conforme projeto de locação", false],
      ["Gabarito nivelado e travado", "Desnível até 0,5 cm", true],
      ["Eixos conferidos com trena / estação total", "Desvio máx. 1 cm entre eixos", false],
      ["Esquadro da locação", "Diagonais iguais (±1 cm)", false],
      ["Locação conferida e liberada pelo engenheiro", "Registro de liberação", true]]},
    {"nome": "Contenção / cortina", "servico": "Infraestrutura", "codigos": ["inf.contencao"], "itens": [
      ["Posição e prumo dos elementos", "Conforme projeto; prumo até 1%", true],
      ["Tirantes: inclinação, comprimento e protensão", "Conforme projeto e boletim de protensão", true],
      ["Drenagem da contenção", "Barbacãs / drenos desobstruídos", false],
      ["Concreto projetado ou vigas de coroamento", "Espessura e cobrimento conforme projeto", false],
      ["Monitoramento de deslocamentos", "Leituras registradas dentro do limite", false]]},
    {"nome": "Fundações profundas (estacas)", "servico": "Infraestrutura", "codigos": ["inf.fund-profundas"], "itens": [
      ["Locação de cada estaca", "Desvio máx. 10% do diâmetro ou 5 cm", true],
      ["Diâmetro e profundidade atingida", "Conforme projeto / boletim de cravação", false],
      ["Armadura posicionada e com espaçadores", "Comprimento e bitola conforme projeto", true],
      ["Concretagem contínua", "Slump e volume registrados no boletim", false],
      ["Arrasamento na cota de projeto", "Cota conforme projeto ±2 cm", false]]},
    {"nome": "Blocos e baldrames", "servico": "Infraestrutura", "codigos": ["inf.fund-superficiais"], "itens": [
      ["Escavação e lastro de concreto magro", "Fundo limpo e nivelado; lastro mín. 5 cm", false],
      ["Fôrmas: dimensões, travamento e estanqueidade", "Dimensões conforme projeto ±1 cm", false],
      ["Armadura: bitola, espaçamento e cobrimento", "Conforme projeto; espaçadores instalados", true],
      ["Esperas de pilares posicionadas", "Locação e comprimento de ancoragem conforme projeto", true],
      ["Concretagem e adensamento", "Sem segregação; corpos de prova moldados", false]]},
    {"nome": "Estrutura de concreto (fôrma, armação e concretagem)", "servico": "Estrutura", "codigos": ["ap.estrutura"], "itens": [
      ["Fôrmas: prumo, nível, travamento e limpeza", "Prumo até 0,5 cm em 3 m; sem frestas", true],
      ["Escoramento conforme projeto", "Espaçamento e contraventamento conforme projeto", false],
      ["Armadura: bitolas, espaçamentos e cobrimento", "Conforme projeto; espaçadores a cada 50 cm", true],
      ["Embutidos (elétrica, hidráulica, SPDA) conferidos", "Liberados pelas instalações antes da concretagem", true],
      ["Concreto: nota fiscal, slump e corpos de prova", "fck e slump conforme especificação", false],
      ["Adensamento e cura", "Sem ninhos; cura úmida mín. 7 dias", false]]},
    {"nome": "Chapisco", "servico": "Revestimento", "codigos": ["ap.chapisco-int"], "itens": [
      ["Base limpa e umedecida", "Sem pó, desmoldante ou partes soltas", false],
      ["Traço / produto conforme especificação", "Conforme ficha técnica", false],
      ["Cobertura uniforme da superfície", "Sem falhas; textura áspera", true],
      ["Cura antes do emboço", "Mín. 3 dias", false]]},
    {"nome": "Encunhamento", "servico": "Alvenaria", "codigos": ["ap.encunhamento"], "itens": [
      ["Prazo após a elevação respeitado", "Conforme sequência (2 pavimentos acima concluídos)", false],
      ["Material conforme especificação", "Argamassa expansiva / tijolo inclinado / espuma, conforme projeto", false],
      ["Preenchimento completo da junta", "Sem vazios entre alvenaria e estrutura", true],
      ["Sem fissuras na alvenaria após o encunhamento", "Nenhuma fissura visível", false]]},
    {"nome": "Taliscamento e mestras", "servico": "Revestimento", "codigos": ["ap.taliscas"], "itens": [
      ["Prumo e alinhamento das taliscas", "Prumo até 0,3 cm", true],
      ["Espessura prevista do revestimento", "Entre 1,5 e 2,5 cm (interno)", false],
      ["Ripa para o gás posicionada", "Conforme projeto de gás", false],
      ["Esquadro dos cantos", "Desvio máx. 0,3 cm em 1 m", false]]},
    {"nome": "Infraestrutura elétrica (eletrodutos e caixas)", "servico": "Instalações elétricas", "codigos": ["ap.infra-eletrica-alv", "ap.infra-eletrica-dw", "esc.eletrica", "gar.infra-eletrica"], "itens": [
      ["Caixas na altura e posição de projeto", "Altura conforme projeto ±1 cm; niveladas", true],
      ["Eletrodutos: bitola e percurso", "Conforme projeto; sem amassamentos", false],
      ["Fixação e proteção dos eletrodutos", "Fixos; sem rasgos excessivos na alvenaria", false],
      ["Guia passada e caixas tampadas", "Sem obstrução", false],
      ["Quadro de distribuição posicionado", "Altura e prumo conforme projeto", true]]},
    {"nome": "Instalações hidrossanitárias (tubulação)", "servico": "Instalações hidráulicas", "codigos": ["ap.prumada-hid", "ap.distrib-hid-parede", "ap.distrib-hidross-teto", "ap.infra-hidross-dw", "sh.prumada-agua", "cx.barrilete", "gar.tubulacoes-hid"], "itens": [
      ["Diâmetros e materiais conforme projeto", "Conforme projeto hidrossanitário", false],
      ["Pontos na altura e posição de projeto", "Altura ±1 cm; esperas niveladas", true],
      ["Caimento do esgoto", "Mín. 1% (ramais) / 2% (até 75 mm)", false],
      ["Fixação e suportes", "Espaçamento conforme fabricante", false],
      ["Teste de pressão / estanqueidade antes de fechar", "Sem vazamento por 1 h (água) / sem perda (esgoto)", true]]},
    {"nome": "Contramarco", "servico": "Esquadrias", "codigos": ["ap.contramarco", "esc.contramarco-pcf"], "itens": [
      ["Dimensões do vão conforme projeto", "±0,5 cm", false],
      ["Prumo, nível e esquadro", "Prumo e nível até 0,2 cm", true],
      ["Posição em relação à face da parede", "Conforme detalhe da esquadria", false],
      ["Chumbamento / fixação", "Grapas preenchidas; sem folga", false]]},
    {"nome": "Infraestrutura de ar-condicionado", "servico": "Instalações", "codigos": ["ap.infra-ac", "ap.infra-ac-dw"], "itens": [
      ["Tubulação frigorígena: bitolas e isolamento", "Conforme projeto; isolamento contínuo", true],
      ["Dreno com caimento", "Mín. 1%; ligado ao ponto previsto", false],
      ["Pontos de evaporadora e condensadora", "Posição e altura conforme projeto", false],
      ["Teste de estanqueidade (nitrogênio)", "Pressão mantida pelo tempo especificado", true]]},
    {"nome": "Emboço / reboco interno", "servico": "Revestimento", "codigos": ["ap.emboco-int", "esc.emboco"], "itens": [
      ["Chapisco curado e instalações embutidas liberadas", "Instalações testadas antes", false],
      ["Espessura do emboço", "1,5 a 2,5 cm", false],
      ["Prumo e planeza", "Desvio até 3 mm com régua de 2 m", true],
      ["Cantos e quinas no esquadro", "Desvio até 3 mm em 1 m", false],
      ["Sem fissuras, som cavo ou desagregação", "Nenhum ponto com som cavo", true]]},
    {"nome": "Tubulação de gás", "servico": "Instalações", "codigos": ["ap.gas", "ap.teste-gas", "sh.prumada-gas", "sh.ventilacao-gas"], "itens": [
      ["Material e diâmetro conforme projeto", "Conforme projeto de gás", false],
      ["Pontos de consumo na posição de projeto", "Altura e posição ±1 cm", false],
      ["Afastamento de instalações elétricas", "Mín. conforme norma / projeto", false],
      ["Teste de estanqueidade", "Pressão mantida sem queda pelo tempo da norma", true],
      ["Ventilação permanente prevista", "Conforme projeto", false]]},
    {"nome": "Manta acústica", "servico": "Piso", "codigos": ["ap.manta-acustica"], "itens": [
      ["Laje limpa e regular", "Sem saliências ou entulho", false],
      ["Manta conforme especificação", "Espessura e produto conforme projeto", false],
      ["Sobreposição / fita nas emendas", "Sem frestas", true],
      ["Rodapé acústico subindo na parede", "Altura mín. acima do contrapiso", true]]},
    {"nome": "Drywall (estrutura e fechamento)", "servico": "Vedação", "codigos": ["ap.drywall-perfil", "ap.drywall-chapa"], "itens": [
      ["Guias e montantes: locação e espaçamento", "Espaçamento máx. 60 cm (ou projeto)", true],
      ["Prumo e nível da estrutura", "Prumo até 0,3 cm", false],
      ["Reforços para peças suspensas", "Conforme projeto (bancadas, armários)", true],
      ["Chapa correta (ST / RU / RF)", "RU em áreas molhadas", false],
      ["Parafusamento e tratamento de juntas", "Fita e massa sem trincas", false]]},
    {"nome": "Fiação e cabeamento", "servico": "Instalações elétricas", "codigos": ["ap.fiacao", "gar.cabeamento", "sh.ramais"], "itens": [
      ["Bitolas conforme projeto", "Conforme projeto elétrico", false],
      ["Cores padronizadas (fase, neutro, terra)", "Conforme NBR 5410", false],
      ["Emendas isoladas, só dentro das caixas", "Sem emendas no eletroduto", false],
      ["Circuitos identificados no quadro", "Etiquetas conforme projeto", true],
      ["Teste de continuidade / isolamento", "Valores registrados", false]]},
    {"nome": "Impermeabilização", "servico": "Impermeabilização", "codigos": ["ap.imperm-umida", "sac.imperm", "acd.imperm", "cob.imperm", "cx.imperm", "elev.imperm", "gar.imperm-cisternas", "gar.imperm-rampas", "gar.imperm-baldrames", "gar.imperm-poco", "flor.imp-int", "acd.imp-piscina-manta", "acd.imp-piscina-poli"], "itens": [
      ["Regularização com caimento e cantos arredondados", "Caimento mín. 1% para o ralo; meia-cana", true],
      ["Base seca, limpa e sem fissuras", "Sem pó ou partes soltas", false],
      ["Sistema e consumo conforme projeto", "Número de demãos / manta conforme especificação", false],
      ["Arremates em ralos, tubos e rodapés", "Subida mín. 30 cm no rodapé (ou projeto)", true],
      ["Proteção mecânica executada", "Sem danos à impermeabilização", false]]},
    {"nome": "Teste de estanqueidade (lâmina d'água)", "servico": "Impermeabilização", "codigos": ["ap.teste-estanqueidade"], "itens": [
      ["Ralos vedados e lâmina d'água aplicada", "Lâmina mín. 5 cm no ponto mais alto", true],
      ["Duração do teste", "Mín. 72 h", false],
      ["Verificação do pavimento de baixo", "Sem manchas ou gotejamento", true],
      ["Teste liberado e registrado", "Data e responsável", false]]},
    {"nome": "Piso aquecido", "servico": "Instalações", "codigos": ["ap.piso-aquecido"], "itens": [
      ["Isolamento térmico sob o sistema", "Conforme fabricante", false],
      ["Espaçamento dos cabos / tubos", "Conforme projeto", true],
      ["Sensor de temperatura instalado", "Posição conforme fabricante", false],
      ["Teste elétrico antes do contrapiso", "Resistência / isolamento dentro do especificado", true]]},
    {"nome": "Forro de gesso", "servico": "Forro", "codigos": ["ap.forro-gesso", "sac.forro-gesso", "hall.forro"], "itens": [
      ["Instalações acima do forro liberadas", "Testadas e aprovadas", false],
      ["Nível do forro", "Desvio até 0,3 cm em 2 m", true],
      ["Tabicas, sancas e alçapões conforme projeto", "Posições conforme projeto", false],
      ["Juntas tratadas, sem trincas ou ondulações", "Superfície uniforme", true]]},
    {"nome": "Pintura interna", "servico": "Pintura", "codigos": ["ap.massa-pintura-1", "ap.pintura-2", "ap.retoque-pintura", "esc.massa", "esc.pintura", "hall.pintura", "sac.pintura-forro", "gar.pintura-paredes", "gar.pintura-teto"], "itens": [
      ["Base curada, seca e lixada", "Emboço com mín. 28 dias", false],
      ["Massa corrida uniforme", "Sem ondulações sob luz rasante", true],
      ["Tinta e cor conforme especificação", "Conforme memorial", false],
      ["Número de demãos e cobertura", "Sem manchas ou transparência", true],
      ["Arremates e limpeza", "Sem respingos em esquadrias, pisos e louças", false]]},
    {"nome": "Tampos e bancadas de granito", "servico": "Acabamento", "codigos": ["ap.tampos", "sac.tampos"], "itens": [
      ["Material e espessura conforme especificação", "Conforme projeto", false],
      ["Nível e fixação", "Nível até 0,2 cm; sem balanço", true],
      ["Recortes de cuba e metais", "Alinhados e polidos", false],
      ["Rejunte / silicone de vedação", "Contínuo, sem falhas", false]]},
    {"nome": "Esquadrias de alumínio", "servico": "Esquadrias", "codigos": ["ap.esquadrias-aluminio"], "itens": [
      ["Modelo, cor e vidro conforme projeto", "Conforme memorial", false],
      ["Prumo, nível e esquadro", "Até 0,2 cm", false],
      ["Funcionamento (abrir, fechar, travar)", "Sem esforço ou ruído", true],
      ["Vedação com silicone e drenos livres", "Sem infiltração no teste de água", true],
      ["Sem riscos ou amassados", "Protegida até a entrega", false]]},
    {"nome": "Portas de madeira", "servico": "Esquadrias", "codigos": ["ap.esquadrias-madeira"], "itens": [
      ["Batente no prumo e esquadro", "Até 0,2 cm", false],
      ["Folgas da folha", "Uniformes, 2 a 3 mm", false],
      ["Ferragens e fechaduras funcionando", "Abre e fecha sem atrito", true],
      ["Guarnições e acabamento", "Sem lascas, manchas ou frestas", false]]},
    {"nome": "Acabamentos elétricos e luminárias", "servico": "Instalações elétricas", "codigos": ["ap.acab-eletricos", "esc.acab-eletricos", "ap.luminarias", "hall.luminarias", "ap.quadros"], "itens": [
      ["Tomadas e interruptores nivelados", "Espelhos sem folga", false],
      ["Teste de funcionamento de todos os pontos", "Todos funcionando", true],
      ["Polaridade e aterramento das tomadas", "Conforme NBR 5410", false],
      ["Quadro identificado e disjuntores conforme projeto", "Etiquetas e DR instalados", true]]},
    {"nome": "Louças e metais", "servico": "Instalações hidráulicas", "codigos": ["ap.loucas", "ap.metais"], "itens": [
      ["Modelos conforme memorial", "Conforme especificação", false],
      ["Fixação e nivelamento", "Sem balanço", false],
      ["Vedação e ausência de vazamentos", "Teste com uso por 15 min", true],
      ["Funcionamento de descargas, registros e torneiras", "Vazão e fechamento adequados", true]]},
    {"nome": "Guarda-corpo e corrimão", "servico": "Serralheria", "codigos": ["sac.guarda-corpo", "esc.corrimao", "acd.guarda-corpo"], "itens": [
      ["Altura conforme norma / projeto", "Mín. 1,10 m (guarda-corpo)", true],
      ["Vão entre elementos", "Máx. 11 cm", false],
      ["Fixação e resistência", "Sem folga ao empurrar", true],
      ["Acabamento e proteção contra corrosão", "Pintura / anodização sem falhas", false]]},
    {"nome": "Soleiras e peitoris", "servico": "Acabamento", "codigos": ["sac.soleiras", "acd.soleiras", "fac.peitoril"], "itens": [
      ["Material e dimensões conforme projeto", "Conforme memorial", false],
      ["Caimento para fora (peitoris)", "Mín. 1%; com pingadeira", true],
      ["Assentamento sem som cavo", "Nenhum ponto oco", false],
      ["Rejunte / vedação", "Contínuo, sem falhas", false]]},
    {"nome": "Emboço externo (fachada)", "servico": "Fachada", "codigos": ["fac.chapisco-emboco", "sac.chapisco-emboco", "acd.chapisco-emboco", "flor.chapisco-emboco"], "itens": [
      ["Chapisco aplicado e curado", "Mín. 3 dias", false],
      ["Tela nas interfaces estrutura × alvenaria", "Transpasse mín. 15 cm para cada lado", true],
      ["Espessura do emboço", "2 a 3 cm (ou projeto); acima disso, em camadas com tela", false],
      ["Prumo e planeza", "Desvio até 3 mm com régua de 2 m", true],
      ["Frisos e juntas conforme projeto", "Alinhados e na profundidade prevista", false]]},
    {"nome": "Revestimento de fachada (porcelanato / pastilha)", "servico": "Fachada", "codigos": ["fac.porcelanato"], "itens": [
      ["Argamassa colante ACIII e dupla colagem", "Conforme especificação", false],
      ["Alinhamento e espessura das juntas", "Juntas uniformes conforme projeto", true],
      ["Juntas de movimentação respeitadas", "Posição conforme projeto", false],
      ["Teste de percussão", "Nenhuma peça com som cavo", true]]},
    {"nome": "Textura / pintura externa", "servico": "Fachada", "codigos": ["fac.textura", "sac.textura", "acd.textura"], "itens": [
      ["Base curada e selada", "Emboço com mín. 28 dias", false],
      ["Produto e cor conforme especificação", "Conforme memorial", false],
      ["Uniformidade da textura e emendas", "Sem marcas de emenda", true],
      ["Proteção de esquadrias e limpeza", "Sem respingos", false]]},
    {"nome": "Juntas de movimentação", "servico": "Fachada", "codigos": ["fac.juntas", "fac.pu-juntas"], "itens": [
      ["Posição e largura das juntas", "Conforme projeto", false],
      ["Limpeza e primer", "Laterais limpas e secas", false],
      ["Limitador de profundidade", "Fator de forma conforme fabricante", false],
      ["Selante contínuo e aderido", "Sem bolhas ou descolamento", true]]},
    {"nome": "Revestimento em ACM", "servico": "Fachada", "codigos": ["fac.acm"], "itens": [
      ["Estrutura auxiliar alinhada e fixada", "Conforme projeto", false],
      ["Paginação e alinhamento das placas", "Juntas uniformes", true],
      ["Vedação das juntas", "Sem frestas", false],
      ["Película de proteção removida sem danos", "Sem riscos", false]]},
    {"nome": "Cobertura, calhas e rufos", "servico": "Cobertura", "codigos": ["cob.cobertura", "cob.calhas", "acd.rufos"], "itens": [
      ["Estrutura e inclinação conforme projeto", "Inclinação mín. do fabricante", false],
      ["Telhas fixadas e com sobreposição correta", "Conforme fabricante", true],
      ["Calhas com caimento e bocais desobstruídos", "Caimento mín. 0,5%", true],
      ["Rufos e contrarrufos vedados", "Sem pontos de infiltração", false]]},
    {"nome": "SPDA (para-raios e aterramento)", "servico": "Instalações elétricas", "codigos": ["cob.para-raios", "gar.spda-malha", "gar.spda-bloco"], "itens": [
      ["Captores e descidas conforme projeto", "Posições e bitolas conforme projeto", true],
      ["Conexões e emendas (solda / conectores)", "Firmes e protegidas", false],
      ["Malha de aterramento e caixas de inspeção", "Conforme projeto", false],
      ["Medição de resistência / continuidade", "Valores registrados no laudo", true]]},
    {"nome": "Portas corta-fogo", "servico": "Esquadrias", "codigos": ["esc.pcf"], "itens": [
      ["Porta certificada e classe conforme projeto", "Selo / etiqueta de conformidade", true],
      ["Prumo e folgas", "Conforme fabricante", false],
      ["Fechamento automático (mola)", "Fecha sozinha e trava", true],
      ["Barra antipânico e sinalização", "Conforme projeto", false]]},
    {"nome": "Fire stop", "servico": "Instalações", "codigos": ["sh.fire-stop"], "itens": [
      ["Todas as passagens do shaft seladas", "Sem frestas entre pavimentos", true],
      ["Material conforme especificação", "Produto certificado", false],
      ["Espessura / profundidade do selo", "Conforme fabricante", false]]},
    {"nome": "Piso de concreto", "servico": "Garagens", "codigos": ["gar.base-piso", "gar.piso-concreto"], "itens": [
      ["Base compactada e regularizada", "Grau de compactação conforme projeto", false],
      ["Armadura / tela e espaçadores", "Conforme projeto", true],
      ["Nível e caimentos", "Conforme projeto; sem empoçamento", false],
      ["Acabamento superficial e juntas serradas", "Juntas no prazo e espaçamento de projeto", true],
      ["Cura", "Mín. 7 dias", false]]},
    {"nome": "Pintura de piso (epóxi)", "servico": "Garagens", "codigos": ["gar.pintura-piso"], "itens": [
      ["Piso preparado (lixado / limpo / seco)", "Umidade dentro do limite do fabricante", false],
      ["Produto e espessura conforme especificação", "Consumo conforme fabricante", false],
      ["Demarcação de vagas e sinalização", "Conforme projeto", true],
      ["Uniformidade e aderência", "Sem bolhas ou descolamento", false]]},
    {"nome": "Drenagem", "servico": "Garagens", "codigos": ["gar.drenagem-vertical", "gar.drenagem-horizontal", "acd.ralos"], "itens": [
      ["Material drenante e manta geotêxtil", "Conforme projeto", false],
      ["Tubos com caimento e conexões", "Caimento conforme projeto", true],
      ["Caixas de passagem limpas", "Sem obstrução", false],
      ["Teste de escoamento", "Água escoando sem acúmulo", true]]}
  ]$json$;
  m jsonb;
  it jsonb;
  novo uuid;
  k integer;
  cods text[];
begin
  for m in select * from jsonb_array_elements(modelos) loop
    select coalesce(array_agg(x), '{}') into cods from jsonb_array_elements_text(m->'codigos') x;
    if exists (select 1 from public.modelos_fvs where empresa_id is null and nome = m->>'nome') then
      update public.modelos_fvs set codigos_sequencia = cods
       where empresa_id is null and nome = m->>'nome' and cardinality(codigos_sequencia) = 0;
      continue;
    end if;
    novo := gen_random_uuid();
    insert into public.modelos_fvs (id, empresa_id, nome, servico, descricao, versao, grupo_id, atual, ativo, codigos_sequencia)
    values (novo, null, m->>'nome', m->>'servico', 'Modelo padrão CheckObra (sequenciamento executivo)', 1, novo, true, true, cods);
    k := 0;
    for it in select * from jsonb_array_elements(m->'itens') loop
      k := k + 1;
      insert into public.modelo_itens (empresa_id, modelo_id, ordem, texto, criterio, exige_foto)
      values (null, novo, k, it->>0, it->>1, (it->>2)::boolean);
    end loop;
  end loop;
end $seed$;
