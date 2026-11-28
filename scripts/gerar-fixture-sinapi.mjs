// Gera src/test/fixtures/sinapi-exemplo.xlsx: um relatório SINAPI pequeno, no layout do formato
// novo da Caixa (abas ISD, ICD, CSD, ISE, Analítico; títulos acima do cabeçalho; UF em colunas,
// nas composições com a UF mesclada sobre "Custo (R$)" e "%AS"; números em texto brasileiro,
// linhas de seção e de total). Dados inventados, só para os testes.
// Uso: node scripts/gerar-fixture-sinapi.mjs
import writeExcelFile from "write-excel-file/node";

const titulo = (aba) => [
  ["SINAPI - SISTEMA NACIONAL DE PESQUISA DE CUSTOS E ÍNDICES DA CONSTRUÇÃO CIVIL"],
  [aba],
  ["Mês de referência: 01/2026"],
  [],
];

const isd = [
  ...titulo("Relatório de insumos - sem desoneração"),
  [null, null, null, null, null, "AC", "SP", "IVA estimado"],
  [
    "Classificação",
    "Código do Insumo",
    "Descrição do Insumo",
    "Unidade",
    "Origem de Preço",
    "AC",
    "SP",
    "%",
  ],
  ["MATERIAIS"],
  [
    "MATERIAL",
    "00000370",
    "AREIA MEDIA - POSTO JAZIDA/FORNECEDOR",
    "M3",
    "C",
    "120,50",
    "98,10",
    "12,5",
  ],
  ["MATERIAL", 1379, "CIMENTO PORTLAND COMPOSTO CP II-32", "KG", "CR", "0,82", "0,71", "12,5"],
  ["MÃO DE OBRA"],
  ["MAO DE OBRA", "00004750", "PEDREIRO (HORISTA)", "H", "C", "1.234,56", 25.4, null],
  ["EQUIPAMENTO", "00010535", "BETONEIRA 400 L - LOCAÇÃO", "H", "AS", "3,15", "2,98", null],
  ["TOTAL DE INSUMOS: 4"],
];

const icd = [
  ...titulo("Relatório de insumos - com desoneração"),
  [
    "Classificação",
    "Código do Insumo",
    "Descrição do Insumo",
    "Unidade",
    "Origem de Preço",
    "AC",
    "SP",
  ],
  ["MATERIAL", "00000370", "AREIA MEDIA - POSTO JAZIDA/FORNECEDOR", "M3", "C", "119,00", "97,00"],
];

const csd = [
  ...titulo("Relatório de composições - sem desoneração"),
  [
    null,
    null,
    null,
    null,
    { value: "AC", columnSpan: 2 },
    null,
    { value: "SP", columnSpan: 2 },
    null,
  ],
  [
    "Grupo",
    "Código da Composição",
    "Descrição",
    "Unidade",
    "Custo (R$)",
    "%AS",
    "Custo (R$)",
    "%AS",
  ],
  [
    "ARGAMASSAS",
    "87292",
    "ARGAMASSA TRAÇO 1:2:8 (CIMENTO, CAL E AREIA), PREPARO MECÂNICO",
    "M3",
    "512,34",
    "0,10",
    "480,12",
    "0,08",
  ],
  [
    "ALVENARIA",
    "103324",
    "ALVENARIA DE VEDAÇÃO DE BLOCOS CERÂMICOS 9X19X19 CM",
    "M2",
    "1.075,89",
    "0,20",
    "1.010,00",
    "0,15",
  ],
  ["Subtotal ALVENARIA", null, null, null, "1.588,23"],
];

const ise = [
  ...titulo("Relatório de insumos - sem encargos sociais"),
  ["Classificação", "Código do Insumo", "Descrição do Insumo", "Unidade", "Origem de Preço", "AC"],
  ["MAO DE OBRA", "00004750", "PEDREIRO (HORISTA)", "H", "C", "10,00"],
];

const analitico = [
  ...titulo("Relatório analítico de composições"),
  [
    "Grupo",
    "Código da Composição",
    "Tipo Item",
    "Código do Item",
    "Descrição",
    "Unidade",
    "Coeficiente",
  ],
  [
    "ARGAMASSAS",
    "87292",
    null,
    null,
    "ARGAMASSA TRAÇO 1:2:8 (CIMENTO, CAL E AREIA), PREPARO MECÂNICO",
    "M3",
    null,
  ],
  ["ARGAMASSAS", "87292", "INSUMO", "00000370", "AREIA MEDIA", "M3", "1,1100000"],
  ["ARGAMASSAS", "87292", "INSUMO", "1379", "CIMENTO PORTLAND", "KG", "180,0000000"],
  ["ARGAMASSAS", "87292", "INSUMO", "00004750", "PEDREIRO", "H", "8,1234567"],
  ["ALVENARIA", "103324", null, null, "ALVENARIA DE VEDAÇÃO", "M2", null],
  ["ALVENARIA", "103324", "COMPOSICAO", "87292", "ARGAMASSA TRAÇO 1:2:8", "M3", "0,0122000"],
  ["ALVENARIA", "103324", "INSUMO", "00004750", "PEDREIRO", "H", "0,9000000"],
  ["ALVENARIA", "103324", "SERVIÇO", "999", "ITEM ESTRANHO", "UN", "1,0"],
];

await writeExcelFile([
  { data: [["Menu"], ["Relatório SINAPI de exemplo"]], sheet: "Menu" },
  { data: isd, sheet: "ISD" },
  { data: icd, sheet: "ICD" },
  { data: csd, sheet: "CSD" },
  { data: ise, sheet: "ISE" },
  { data: analitico, sheet: "Analítico" },
]).toFile("src/test/fixtures/sinapi-exemplo.xlsx");
console.log("ok: src/test/fixtures/sinapi-exemplo.xlsx");
