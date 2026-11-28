// Sequenciamento executivo padrão (TH): frentes de serviço, atividades na ordem de execução e
// as antecessoras de cada uma (inclusive entre frentes, ex.: o emboço externo da sacada depende do
// emboço interno do apartamento). Transcrito do fluxograma "Sequenciamento executivo PADRÃO TH".
// Só dados e consultas simples, sem tela e sem banco.

export type Frente =
  | "infraestrutura"
  | "apartamento"
  | "sacadas"
  | "fachada"
  | "escadas"
  | "poco_elevador"
  | "shafts"
  | "hall"
  | "cobertura"
  | "caixa_agua"
  | "garagens"
  | "areas_descobertas"
  | "area_externa"
  | "floreiras"
  | "vistorias";

export const FRENTES: { id: Frente; nome: string; descricao: string; porPavimento: boolean }[] = [
  {
    id: "infraestrutura",
    nome: "Infraestrutura",
    descricao: "Mobilização, terraplenagem, contenção e fundações",
    porPavimento: false,
  },
  {
    id: "apartamento",
    nome: "Apartamento",
    descricao: "Da estrutura à vistoria com cliente, por pavimento",
    porPavimento: true,
  },
  {
    id: "sacadas",
    nome: "Sacadas",
    descricao: "Emboço externo, impermeabilização, revestimentos e forro",
    porPavimento: true,
  },
  {
    id: "fachada",
    nome: "Fachada",
    descricao: "Emboço externo, revestimento, textura, juntas e limpeza",
    porPavimento: false,
  },
  {
    id: "escadas",
    nome: "Escadas",
    descricao: "Instalações, emboço, PCF, pintura e corrimão",
    porPavimento: true,
  },
  {
    id: "poco_elevador",
    nome: "Poço do elevador",
    descricao: "Regularização, guias, cabine e liberação",
    porPavimento: false,
  },
  {
    id: "shafts",
    nome: "Shafts",
    descricao: "Prumadas, ramais, fire stop e marcenaria",
    porPavimento: true,
  },
  {
    id: "hall",
    nome: "Hall",
    descricao: "Forro, porcelanato, pintura e acabamentos",
    porPavimento: true,
  },
  {
    id: "cobertura",
    nome: "Cobertura",
    descricao: "Impermeabilização, telhado, calhas e para-raios",
    porPavimento: false,
  },
  {
    id: "caixa_agua",
    nome: "Caixa d'água",
    descricao: "Barrilete, impermeabilização e caixas",
    porPavimento: false,
  },
  {
    id: "garagens",
    nome: "Garagens / subsolo",
    descricao: "Drenagem, cisternas, piso de concreto, elétrica e pintura",
    porPavimento: true,
  },
  {
    id: "areas_descobertas",
    nome: "Áreas comuns descobertas",
    descricao: "Piscina, floreiras, impermeabilização e revestimentos",
    porPavimento: false,
  },
  {
    id: "area_externa",
    nome: "Área externa",
    descricao: "Redes enterradas, muros, calçadas e grama",
    porPavimento: false,
  },
  {
    id: "floreiras",
    nome: "Floreiras",
    descricao: "Fachada, sacada, terraço ou térreo",
    porPavimento: false,
  },
  {
    id: "vistorias",
    nome: "Vistorias e liberações",
    descricao: "AVCB, Sanepar, SMOP, Copel, CVCO e condomínio",
    porPavimento: false,
  },
];

export interface AtividadePadrao {
  codigo: string; // único, ex.: "ap.emboco-int"
  frente: Frente;
  nome: string;
  depende: string[]; // códigos das antecessoras
  dias: number; // duração sugerida (dias corridos)
  nota?: string; // condição do fluxograma (ex.: "2 pavimentos abaixo")
}

const A: AtividadePadrao[] = [];
const add = (
  frente: Frente,
  codigo: string,
  nome: string,
  depende: string[] = [],
  dias = 5,
  nota?: string,
) => A.push({ codigo, frente, nome, depende, dias, ...(nota ? { nota } : {}) });
// cadeia simples: cada atividade depende da anterior (a primeira, de "inicio")
function cadeia(
  frente: Frente,
  pre: string,
  itens: [slug: string, nome: string, dias?: number][],
  inicio: string[] = [],
) {
  let ant = inicio;
  for (const [slug, nome, dias] of itens) {
    const cod = `${pre}.${slug}`;
    add(frente, cod, nome, ant, dias ?? 5);
    ant = [cod];
  }
}

// ───────────── Infraestrutura ─────────────
cadeia("infraestrutura", "inf", [
  ["mob-inicial", "Mobilização inicial", 30],
  ["locacao", "Confirmatório / locação", 5],
  ["terraplenagem", "Limpeza superficial / terraplenagem", 10],
  ["contencao", "Contenção", 30],
  ["escavacao", "Escavação do terreno", 20],
  ["fund-profundas", "Fundações profundas", 30],
  ["fund-superficiais", "Fundações superficiais", 20],
]);

// ───────────── Apartamento ─────────────
add("apartamento", "ap.estrutura", "Estrutura", ["inf.fund-superficiais"], 7);
add(
  "apartamento",
  "ap.chapisco-int",
  "Chapisco interno",
  ["ap.estrutura"],
  3,
  "Após retirada do escoramento",
);
add(
  "apartamento",
  "ap.prumada-hid",
  "Prumada hidráulica (esgoto / ventilação / pluvial)",
  ["ap.estrutura"],
  5,
  "Após retirada do escoramento",
);
add("apartamento", "ap.alvenaria", "Alvenarias externas / internas", ["ap.chapisco-int"], 10);
add("apartamento", "ap.encunhamento", "Encunhamento", ["ap.alvenaria"], 3, "2 pavimentos abaixo");
add("apartamento", "ap.taliscas", "Taliscas + ripa para gás", ["ap.encunhamento"], 3);
add(
  "apartamento",
  "ap.infra-eletrica-alv",
  "Infra elétrica em alvenaria + teto (se não tiver drywall) + fundo de quadro",
  ["ap.encunhamento"],
  5,
);
add("apartamento", "ap.contramarco", "Contramarco", ["ap.taliscas"], 3);
add("apartamento", "ap.infra-ac", "Infra de ar-condicionado", ["ap.infra-eletrica-alv"], 3);
add(
  "apartamento",
  "ap.distrib-hid-parede",
  "Distribuição hidráulica em parede",
  ["ap.infra-eletrica-alv"],
  5,
);
add(
  "apartamento",
  "ap.emboco-int",
  "Emboço interno teto / parede",
  ["ap.contramarco", "ap.infra-ac", "ap.distrib-hid-parede"],
  10,
);
add(
  "apartamento",
  "ap.distrib-hidross-teto",
  "Distribuição hidrossanitária no teto (se divisórias em alvenaria)",
  ["ap.emboco-int"],
  5,
);
add("apartamento", "ap.gas", "Gás piso / paredes", ["ap.emboco-int"], 3);
add("apartamento", "ap.teste-gas", "Teste de estanqueidade do gás", ["ap.gas"], 1);
add("apartamento", "ap.manta-acustica", "Manta acústica", ["ap.gas"], 2);
add(
  "apartamento",
  "ap.contrapiso-seco",
  "Contrapiso (área seca apto + hall) e regularização p/ impermeabilização",
  ["ap.manta-acustica"],
  5,
);
add("apartamento", "ap.drywall-perfil", "Drywall (perfil)", ["ap.contrapiso-seco"], 3);
add(
  "apartamento",
  "ap.infra-eletrica-dw",
  "Infra elétrica em drywall + teto + fundo de quadro",
  ["ap.drywall-perfil"],
  3,
);
add(
  "apartamento",
  "ap.infra-hidross-dw",
  "Infra hidrossanitária em drywall + teto",
  ["ap.infra-eletrica-dw"],
  3,
);
add("apartamento", "ap.fiacao", "Fiação", ["ap.infra-eletrica-dw"], 5);
add(
  "apartamento",
  "ap.infra-ac-dw",
  "Infra de ar-condicionado em drywall",
  ["ap.infra-hidross-dw"],
  2,
);
add("apartamento", "ap.drywall-chapa", "Drywall (chapa)", ["ap.infra-ac-dw", "ap.fiacao"], 5);
add(
  "apartamento",
  "ap.imperm-umida",
  "Impermeabilização interna e proteção mecânica (área úmida apto)",
  ["ap.drywall-chapa", "ap.distrib-hidross-teto"],
  5,
  "Distribuição do teto do pavimento acima",
);
add("apartamento", "ap.teste-estanqueidade", "Teste de estanqueidade", ["ap.imperm-umida"], 3);
add("apartamento", "ap.piso-aquecido", "Piso aquecido", ["ap.teste-estanqueidade"], 3);
add("apartamento", "ap.contrapiso-umida", "Contrapiso (área úmida)", ["ap.piso-aquecido"], 3);
add(
  "apartamento",
  "ap.ralos",
  "Aranhas p/ fechamento de ralos",
  ["ap.contrapiso-umida"],
  1,
  "Pavimento abaixo",
);
add("apartamento", "ap.ceramica", "Cerâmica paredes e piso", ["ap.contrapiso-umida"], 10);
add("apartamento", "ap.forro-gesso", "Forro de gesso", ["ap.ceramica", "ap.ralos"], 5);
add("apartamento", "ap.massa-pintura-1", "Massa corrida / pintura 1ª demão", ["ap.forro-gesso"], 7);
add("apartamento", "ap.vento-kit", "Vento kit", ["ap.massa-pintura-1"], 1);
add("apartamento", "ap.tampos", "Tampos / cuba", ["ap.vento-kit"], 3);
add(
  "apartamento",
  "ap.esquadrias-aluminio",
  "Esquadrias de alumínio",
  ["ap.massa-pintura-1", "fac.textura", "sac.textura"],
  5,
);
add("apartamento", "ap.quadros", "Quadros e disjuntores (miolo)", ["ap.fiacao"], 2);
add(
  "apartamento",
  "ap.pintura-2",
  "Pintura 2ª demão",
  ["ap.tampos", "ap.esquadrias-aluminio", "ap.quadros"],
  5,
);
add(
  "apartamento",
  "ap.esquadrias-madeira",
  "Esquadrias de madeira",
  ["ap.pintura-2", "hall.pintura"],
  3,
);
add("apartamento", "ap.acab-eletricos", "Acabamentos elétricos", ["ap.esquadrias-madeira"], 3);
add("apartamento", "ap.loucas", "Louças", ["ap.esquadrias-madeira"], 2);
add("apartamento", "ap.metais", "Metais", ["ap.esquadrias-madeira"], 2);
add(
  "apartamento",
  "ap.luminarias",
  "Luminárias",
  ["ap.acab-eletricos", "ap.loucas", "ap.metais"],
  2,
);
add("apartamento", "ap.retoque-pintura", "Retoque de pintura / 3ª demão", ["ap.luminarias"], 3);
add("apartamento", "ap.checklist", "Checklist", ["ap.retoque-pintura", "sac.forro-madeira"], 1);
add("apartamento", "ap.limpeza-final", "Limpeza final", ["ap.checklist"], 2);
add("apartamento", "ap.vistoria-cliente", "Vistoria com cliente", ["ap.limpeza-final"], 1);

// ───────────── Sacadas ─────────────
cadeia(
  "sacadas",
  "sac",
  [
    ["chapisco-emboco", "Chapisco e emboço externo"],
    ["imperm", "Regularização / impermeabilização da sacada"],
    ["contrapiso", "Contrapiso", 3],
    ["tubulacoes", "Tubulações aéreas", 3],
    ["guarda-corpo", "Guarda-corpo", 3],
    ["soleiras", "Soleiras", 2],
    ["porcelanato", "Porcelanatos piso e paredes (protegidos)"],
    ["forro-gesso", "Forro de gesso", 3],
    ["pintura-forro", "Pintura do forro", 2],
    ["tampos", "Tampos de granito + boca de churrasqueira", 3],
    ["textura", "Textura externa"],
    ["forro-madeira", "Forro de madeira", 3],
  ],
  ["ap.emboco-int"],
);

// ───────────── Fachada ─────────────
add("fachada", "fac.chapisco-emboco", "Chapisco e emboço externo", ["ap.contramarco"], 20);
add(
  "fachada",
  "fac.imperm-esquadrias",
  "Impermeabilização de esquadrias",
  ["fac.chapisco-emboco"],
  5,
);
add(
  "fachada",
  "fac.concreto-aparente",
  "Tratamento do concreto aparente",
  ["fac.imperm-esquadrias"],
  5,
);
add("fachada", "fac.peitoril", "Peitoril / soleiras", ["fac.concreto-aparente"], 5);
add("fachada", "fac.juntas", "Juntas de fachada + impermeabilização", ["fac.peitoril"], 5);
add("fachada", "fac.porcelanato", "Porcelanato / pastilha", ["fac.peitoril"], 20);
add("fachada", "fac.textura", "Textura externa", ["fac.porcelanato", "fac.juntas"], 15);
add(
  "fachada",
  "fac.pu-juntas",
  "Aplicação de PU na junta",
  ["fac.textura"],
  5,
  "Se a junta for trabalhada",
);
add("fachada", "fac.brises", "Brises / serralheria", ["fac.textura"], 5);
add("fachada", "fac.acm", "ACM", ["fac.textura"], 10);
add("fachada", "fac.coifa", "Coifa e exaustor do aquecedor", ["fac.textura"], 3);
add(
  "fachada",
  "fac.balancins",
  "Desmontagem dos balancins",
  ["fac.pu-juntas", "fac.brises", "fac.acm", "fac.coifa"],
  3,
);
add(
  "fachada",
  "fac.limpeza",
  "Limpeza de fachada",
  ["fac.pu-juntas", "fac.brises", "fac.acm", "fac.coifa"],
  5,
);

// ───────────── Escadas ─────────────
cadeia(
  "escadas",
  "esc",
  [
    ["eletrica", "Instalações elétricas", 3],
    ["emboco", "Emboço"],
    ["contramarco-pcf", "Contramarco PCF", 2],
    ["contrapiso", "Contrapiso", 3],
    ["massa", "Massa corrida / 1ª demão", 3],
    ["corrimao", "Corrimão / guarda-corpo", 3],
    ["venezianas", "Venezianas", 2],
    ["pintura", "Pintura de paredes e teto", 3],
    ["acab-eletricos", "Acabamentos elétricos", 2],
    ["pcf", "Portas corta-fogo", 2],
    ["esmalte", "Pintura esmalte PCF, corrimão e piso", 3],
  ],
  ["ap.encunhamento"],
);

// ───────────── Poço do elevador ─────────────
cadeia(
  "poco_elevador",
  "elev",
  [
    ["regularizacao", "Regularização", 3],
    ["imperm", "Impermeabilização interna", 3],
    ["pintura", "Pintura", 3],
    ["eletrica", "Instalações elétricas", 3],
    ["marcos", "Instalação de marcos", 3],
    ["guias", "Instalação das guias", 10],
    ["cabine", "Instalação da cabine", 10],
    ["liberacao", "Liberação do elevador", 5],
    ["granito-portas", "Acabamento de granito das portas dos elevadores", 3],
  ],
  ["ap.alvenaria"],
);
A.find((a) => a.codigo === "elev.regularizacao")!.nota = "Alvenaria 100% do poço";
A.find((a) => a.codigo === "elev.liberacao")!.nota = "Retirada da cremalheira (1º elevador)";

// ───────────── Shafts ─────────────
add(
  "shafts",
  "sh.pintura",
  "Pintura de shaft elétrico / automação / lógica",
  ["ap.contrapiso-seco"],
  2,
);
add("shafts", "sh.prumada-agua", "Prumadas de água quente / fria", ["sh.pintura"], 5);
add("shafts", "sh.prumada-eletrica", "Prumadas elétrica / QM / telefonia", ["sh.pintura"], 5);
add("shafts", "sh.prumada-gas", "Prumada do gás e duto", ["sh.pintura"], 3);
add("shafts", "sh.prumada-incendio", "Prumadas de incêndio", ["sh.pintura"], 3);
add("shafts", "sh.hidrometro", "Hidrômetro de shaft", ["sh.prumada-agua", "cx.barrilete"], 2);
add(
  "shafts",
  "sh.ramais",
  "Ramais alimentadores (elétrica e automação)",
  ["sh.prumada-eletrica"],
  3,
);
add("shafts", "sh.fire-stop", "Fire stop de shaft", ["sh.prumada-eletrica"], 2);
add("shafts", "sh.ventilacao-gas", "Ventilação do gás", ["sh.prumada-gas"], 2);
add(
  "shafts",
  "sh.acab-incendio",
  "Acabamento de incêndio + iluminação de emergência + extintores",
  ["sh.prumada-incendio"],
  2,
);
add(
  "shafts",
  "sh.marcenaria",
  "Marcenaria do shaft",
  ["sh.hidrometro", "sh.ramais", "sh.fire-stop", "sh.ventilacao-gas"],
  3,
);

// ───────────── Hall ─────────────
add("hall", "hall.hidrometro-forro", "Hidrômetro de forro", ["ap.distrib-hidross-teto"], 2);
add("hall", "hall.forro", "Forro do hall", ["hall.hidrometro-forro", "sh.ramais"], 3);
add("hall", "hall.porcelanato", "Porcelanato de piso no hall", ["hall.forro"], 3);
add("hall", "hall.pintura", "Pintura do hall", ["hall.porcelanato", "sh.acab-incendio"], 3);
add("hall", "hall.luminarias", "Luminárias", ["hall.pintura"], 1);
add("hall", "hall.comunicacao", "Comunicação visual", ["hall.pintura"], 1);

// ───────────── Cobertura ─────────────
add("cobertura", "cob.imperm", "Impermeabilização", ["ap.alvenaria"], 5, "Alvenaria perimetral");
add("cobertura", "cob.cobertura", "Cobertura", ["cob.imperm"], 10);
add("cobertura", "cob.calhas", "Calhas e rufos", ["cob.cobertura"], 5);
add("cobertura", "cob.para-raios", "Para-raios", ["cob.calhas"], 3);
add(
  "cobertura",
  "cob.laudo-aterramento",
  "Laudo de aterramento dos quadros",
  ["cob.para-raios"],
  2,
);
add("cobertura", "cob.laudo-spda", "Laudo SPDA", ["cob.para-raios"], 2);

// ───────────── Caixa d'água ─────────────
cadeia(
  "caixa_agua",
  "cx",
  [
    ["barrilete", "Tubulações do barrilete", 5],
    ["imperm", "Impermeabilização da caixa d'água", 3],
    ["caixa", "Caixa d'água (fibra)", 3],
    ["limpeza", "Limpeza da caixa d'água", 1],
  ],
  ["sh.prumada-agua"],
);

// ───────────── Garagens / subsolo ─────────────
add("garagens", "gar.spda-malha", "SPDA malha de cobre enterrada", ["ap.estrutura"], 3);
add("garagens", "gar.spda-bloco", "SPDA embutido no bloco", ["inf.fund-superficiais"], 3);
add(
  "garagens",
  "gar.imperm-baldrames",
  "Impermeabilização de baldrames",
  ["inf.fund-superficiais"],
  3,
);
add(
  "garagens",
  "gar.imperm-poco",
  "Impermeabilização externa do poço do elevador",
  ["inf.fund-superficiais"],
  3,
);
add(
  "garagens",
  "gar.retoque-teto",
  "Retoque de teto de laje",
  ["ap.estrutura"],
  5,
  "Após retirada do escoramento",
);
add("garagens", "gar.pintura-teto", "Pintura de teto de garagem", ["gar.retoque-teto"], 5);
add("garagens", "gar.drenagem-vertical", "Drenagem vertical (cortina)", ["ap.estrutura"], 5);
add("garagens", "gar.cisterna-enterrada", "Cisterna enterrada", ["ap.estrutura"], 10);
add(
  "garagens",
  "gar.drenagem-horizontal",
  "Drenagem horizontal enterrada",
  ["gar.cisterna-enterrada"],
  5,
);
add(
  "garagens",
  "gar.base-piso",
  "Base para piso de concreto",
  ["gar.drenagem-horizontal", "gar.drenagem-vertical", "gar.spda-malha", "gar.imperm-baldrames"],
  5,
);
add("garagens", "gar.piso-concreto", "Piso de concreto", ["gar.base-piso"], 10);
add("garagens", "gar.cisterna-laje", "Cisterna sobre laje", ["gar.piso-concreto"], 5);
add(
  "garagens",
  "gar.imperm-cisternas",
  "Regularização / impermeabilização das cisternas",
  ["gar.cisterna-laje"],
  5,
);
add("garagens", "gar.bombas", "Bombas", ["gar.imperm-cisternas"], 3);
add("garagens", "gar.tubulacoes-100", "100% tubulações hidráulicas", ["gar.bombas"], 5);
add("garagens", "gar.infra-eletrica", "Infra aérea elétrica", ["gar.piso-concreto"], 5);
add("garagens", "gar.cabeamento", "Cabeamento", ["gar.infra-eletrica"], 5);
add("garagens", "gar.quadros", "Quadros / CM", ["gar.cabeamento"], 3);
add("garagens", "gar.gerador", "Gerador", ["gar.quadros"], 3);
add("garagens", "gar.comissionamento", "Comissionamento de elétrica", ["gar.gerador"], 2);
add("garagens", "gar.subestacao", "Subestação", ["gar.quadros", "ap.contrapiso-seco"], 10);
add("garagens", "gar.gradil", "Gradil (subestação)", ["gar.subestacao"], 2);
add("garagens", "gar.tubulacoes-hid", "Tubulações aéreas hidráulicas", ["gar.piso-concreto"], 5);
add(
  "garagens",
  "gar.pintura-tubulacoes",
  "Pintura de tubulações aéreas",
  ["gar.tubulacoes-hid"],
  3,
);
add(
  "garagens",
  "gar.imperm-rampas",
  "Regularização / impermeabilização de rampas",
  ["gar.piso-concreto"],
  3,
);
add("garagens", "gar.contrapiso-rampa", "Contrapiso da rampa", ["gar.imperm-rampas"], 3);
add("garagens", "gar.ladrilho", "Ladrilho hidráulico", ["gar.contrapiso-rampa"], 5);
add("garagens", "gar.mureta", "Mureta da parede falsa", ["gar.piso-concreto"], 3);
add("garagens", "gar.imperm-parede-falsa", "Impermeabilização de parede falsa", ["gar.mureta"], 3);
add(
  "garagens",
  "gar.pintura-paredes",
  "Pintura de paredes / pilares",
  ["gar.imperm-parede-falsa"],
  5,
);
add("garagens", "gar.parede-falsa", "Parede falsa (PVC)", ["gar.pintura-paredes"], 3);
add("garagens", "gar.pressurizacao", "Pressurização da escada", ["gar.parede-falsa"], 3);
add(
  "garagens",
  "gar.pintura-piso",
  "Pintura de piso de garagens / epóxi",
  ["gar.pintura-tubulacoes", "gar.parede-falsa", "gar.pintura-teto", "gar.subestacao"],
  7,
);

// ───────────── Áreas comuns descobertas ─────────────
add(
  "areas_descobertas",
  "acd.estrutura-piscina-ext",
  "Estrutura da piscina (externa)",
  ["ap.estrutura"],
  7,
);
add("areas_descobertas", "acd.muretas", "Muretas", ["ap.estrutura"], 3);
add(
  "areas_descobertas",
  "acd.chapisco-emboco",
  "Chapisco e emboço externo",
  ["acd.muretas", "ap.contramarco"],
  5,
);
add(
  "areas_descobertas",
  "acd.ralos",
  "Ralos das áreas descobertas e floreiras",
  ["gar.retoque-teto"],
  2,
);
add(
  "areas_descobertas",
  "acd.imperm",
  "Regularização / impermeabilização do piso e parede",
  ["acd.estrutura-piscina-ext", "acd.chapisco-emboco", "acd.ralos"],
  5,
);
add(
  "areas_descobertas",
  "acd.protecao-neoprene",
  "Proteção mecânica + neoprene",
  ["acd.imperm"],
  3,
);
add(
  "areas_descobertas",
  "acd.estrutura-piscina-int",
  "Estrutura da piscina (interna)",
  ["acd.protecao-neoprene"],
  5,
);
add(
  "areas_descobertas",
  "acd.imp-piscina-manta",
  "Regularização / impermeabilização / proteção interna da piscina (manta)",
  ["acd.estrutura-piscina-int"],
  5,
);
add(
  "areas_descobertas",
  "acd.imp-piscina-poli",
  "Impermeabilização interna da piscina (polimérica)",
  ["acd.imp-piscina-manta"],
  3,
);
add(
  "areas_descobertas",
  "acd.revest-piscina",
  "Revestimento da piscina",
  ["acd.imp-piscina-poli"],
  5,
);
add("areas_descobertas", "acd.protecao-mecanica", "Proteção mecânica", ["acd.imperm"], 3);
add("areas_descobertas", "acd.contrapiso", "Contrapiso", ["acd.protecao-mecanica"], 3);
add("areas_descobertas", "acd.porcelanato", "Porcelanato", ["acd.contrapiso"], 5);
add("areas_descobertas", "acd.soleiras", "Soleiras", ["acd.porcelanato"], 2);
add("areas_descobertas", "acd.guarda-corpo", "Guarda-corpo", ["acd.soleiras"], 3);
add("areas_descobertas", "acd.textura", "Textura externa", ["acd.soleiras"], 3);
add("areas_descobertas", "acd.rufos", "Rufos", ["acd.textura"], 2);

// ───────────── Área externa ─────────────
const REDES: [string, string][] = [
  ["esgoto", "Caixas, PV e tubulação de esgoto e drenagem"],
  ["eletrica", "Caixas e tubulação de elétrica"],
  ["agua", "Caixas e tubulação de água"],
  ["incendio", "Caixa e tubulação de hidrante / recalque"],
  ["pluvial", "Caixa e infra de pluvial"],
];
for (const [s, n] of REDES)
  add("area_externa", `ext.${s}`, n, ["fac.balancins"], 5, "Após retirada do tapume");
cadeia(
  "area_externa",
  "ext",
  [
    ["baldrame-muros", "Baldrame para muros", 5],
    ["imperm-baldrames", "Impermeabilização de baldrames (muros)", 3],
    ["muro", "Muro frontal", 10],
    ["calcadas", "Calçadas", 5],
    ["grama", "Grama", 3],
  ],
  REDES.map(([s]) => `ext.${s}`),
);

// ───────────── Floreiras ─────────────
cadeia("floreiras", "flor", [
  ["mureta", "Mureta", 2],
  ["passantes", "Passantes", 1],
  ["imp-int", "Impermeabilização interna", 2],
  ["prot-mecanica", "Proteção mecânica", 2],
  ["chapisco-emboco", "Chapisco e emboço", 3],
  ["fechamento", "Fechar floreira e drenagem", 2],
  ["terra", "Terra", 1],
  ["plantio", "Plantio", 2],
  ["irrigacao", "Irrigação", 2],
  ["iluminacao", "Iluminação", 2],
]);
A.find((a) => a.codigo === "flor.plantio")!.depende.push("acd.guarda-corpo");

// ───────────── Vistorias e liberações ─────────────
add("vistorias", "vist.avcb", "AVCB", ["esc.pcf", "gar.pressurizacao", "sh.acab-incendio"], 15);
add("vistorias", "vist.sanepar", "Sanepar", ["ap.metais", "gar.tubulacoes-100"], 15);
add("vistorias", "vist.smop", "SMOP", ["gar.bombas"], 15);
add("vistorias", "vist.copel", "Copel", ["cob.laudo-aterramento", "gar.gradil"], 15);
add(
  "vistorias",
  "vist.cvco",
  "CVCO (habite-se)",
  [
    "vist.avcb",
    "vist.sanepar",
    "vist.smop",
    "ext.grama",
    "gar.pintura-piso",
    "elev.granito-portas",
    "hall.comunicacao",
  ],
  30,
);
add(
  "vistorias",
  "vist.condominio",
  "Vistoria com o condomínio",
  ["vist.cvco", "vist.copel", "gar.ladrilho"],
  5,
);

export const ATIVIDADES: readonly AtividadePadrao[] = A;
const POR_CODIGO = new Map(A.map((a) => [a.codigo, a]));

export const atividade = (codigo: string) => POR_CODIGO.get(codigo);
export const atividadesDaFrente = (f: Frente) => A.filter((a) => a.frente === f);
export const nomeFrente = (f: string) => FRENTES.find((x) => x.id === f)?.nome ?? f;
export const frenteDe = (codigo: string) => POR_CODIGO.get(codigo)?.frente;
export const rotuloAtividade = (codigo: string) => {
  const a = POR_CODIGO.get(codigo);
  return a ? `${a.nome} (${nomeFrente(a.frente)})` : codigo;
};

// Passo de cada atividade dentro da frente (1, 2, 3...): atividades no mesmo passo podem ser paralelas.
export function passosDaFrente(f: Frente): Map<string, number> {
  const itens = atividadesDaFrente(f);
  const passo = new Map<string, number>();
  for (const a of itens) {
    const internas = a.depende.filter((d) => frenteDe(d) === f).map((d) => passo.get(d) ?? 0);
    passo.set(a.codigo, (internas.length ? Math.max(...internas) : 0) + 1);
  }
  return passo;
}

// Antecessoras que estão na seleção: segue a cadeia através das atividades não escolhidas.
export function antecessorasNaSelecao(codigo: string, selecionadas: Set<string>): string[] {
  const achadas = new Set<string>();
  const vistos = new Set<string>();
  const pilha = [...(POR_CODIGO.get(codigo)?.depende ?? [])];
  while (pilha.length) {
    const c = pilha.pop()!;
    if (vistos.has(c)) continue;
    vistos.add(c);
    if (selecionadas.has(c)) achadas.add(c);
    else pilha.push(...(POR_CODIGO.get(c)?.depende ?? []));
  }
  return [...achadas];
}
