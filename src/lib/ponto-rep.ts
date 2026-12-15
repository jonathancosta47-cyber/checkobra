// Arquivos fiscais do ponto, montados pelos leiautes publicados pelo MTE na página "Registro
// Eletrônico de Ponto - REP" (gov.br/trabalho-e-emprego → Inspeção do Trabalho → Fiscalização):
//  • AFD (Arquivo Fonte de Dados), leiaute "004" — gerado pelo REP-P (o registro das marcações).
//  • AEJ (Arquivo Eletrônico de Jornada), leiaute "002" — gerado pelo programa de tratamento (PTRP).
// Os dois são texto ISO 8859-1, uma linha por registro terminada em CR LF, sem linha em branco, e
// terminam com a linha de assinatura "ASSINATURA_DIGITAL_EM_ARQUIVO_P7S": a assinatura de verdade
// vai num arquivo .p7s destacado (CAdES) feito com certificado ICP-Brasil — NÃO gerado aqui.
//
// Pontos que o texto do leiaute não fecha e que precisam ser conferidos no validador do MTE antes do
// uso oficial estão marcados com TODO(validar). Nada aqui substitui o Atestado Técnico e Termo de
// Responsabilidade nem o registro do programa no INPI.
import {
  agruparJornadas,
  aplicarTratamentos,
  jornadaDoDia,
  sha256Hex,
  soDigitos,
  type Dia,
  type Escala,
  type Marcacao,
  type Tratamento,
} from "./ponto";

// Desenvolvedor do programa (AFD campos 12–13; AEJ registro 08). TODO(dono do CheckObra): preencher
// com o CNPJ, a razão social e o e-mail de quem registrou o programa no INPI e assina o Atestado
// Técnico e Termo de Responsabilidade. Enquanto estiver vazio, os arquivos saem como prévia.
export const DESENVOLVEDOR_REP: Identificacao & { nome: string; email: string } = {
  tipo: "1",
  documento: "",
  nome: "",
  email: "",
};
export const PTRP_NOME = "CheckObra";
export const PTRP_VERSAO = "1.0";

export const LEIAUTE_AFD = "004";
export const LEIAUTE_AEJ = "002";
export const LINHA_ASSINATURA = "ASSINATURA_DIGITAL_EM_ARQUIVO_P7S".padEnd(100, " ");
const CRLF = "\r\n";

// ───────────── utilitários do leiaute ─────────────

// CRC-16/KERMIT (CCITT-TRUE), exigido para o AFD do REP-A e do REP-P: "123456789" → 0x2189.
export function crc16Kermit(bytes: Uint8Array): number {
  let crc = 0;
  for (const b of bytes) {
    crc ^= b;
    for (let k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0x8408 : crc >>> 1;
  }
  return crc & 0xffff;
}
// os 4 caracteres hexadecimais "nesta ordem" (ex.: "2189"). TODO(validar): maiúsculas ou minúsculas
// — o leiaute só mostra dígitos; usamos maiúsculas.
export const crcHex = (texto: string) =>
  crc16Kermit(paraLatin1(texto)).toString(16).toUpperCase().padStart(4, "0");

// Texto → bytes ISO 8859-1 (caractere fora da tabela vira "?").
export function paraLatin1(texto: string): Uint8Array<ArrayBuffer> {
  const r = new Uint8Array(texto.length);
  for (let k = 0; k < texto.length; k++) {
    const c = texto.charCodeAt(k);
    r[k] = c <= 0xff ? c : 0x3f;
  }
  return r;
}
const limpar = (s: string) => s.replace(/[\r\n|]/g, " ");

// Item 7 do AFD: "O preenchimento dos campos deve se iniciar pela esquerda e posições não
// utilizadas devem ser preenchidas com espaço."
export const campo = (valor: string, tamanho: number) =>
  limpar(valor).slice(0, tamanho).padEnd(tamanho, " ");
// NSR e contadores do trailer ocupam o campo todo (como os literais "000000000" e "999999999" do
// cabeçalho e do trailer). TODO(validar): zeros à esquerda no NSR e nas quantidades.
export const numero = (n: number, tamanho: number) => String(n).padStart(tamanho, "0");

// Data e hora "AAAA-MM-ddThh:mm:00ZZZZZ" no fuso indicado (ex.: 2021-04-27T16:44:00-0300). Os
// segundos são fixos em "00", como manda o leiaute.
export function dataHoraLeiaute(iso: string, fuso = "America/Sao_Paulo"): string {
  const d = new Date(iso);
  const partes: Record<string, string> = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: fuso,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  );
  const comoUtc = Date.UTC(
    Number(partes["year"]),
    Number(partes["month"]) - 1,
    Number(partes["day"]),
    Number(partes["hour"]),
    Number(partes["minute"]),
    Number(partes["second"]),
  );
  const off = Math.round((comoUtc - Math.floor(d.getTime() / 1000) * 1000) / 60000);
  const a = Math.abs(off);
  const z = `${off < 0 ? "-" : "+"}${String(Math.floor(a / 60)).padStart(2, "0")}${String(a % 60).padStart(2, "0")}`;
  return `${partes["year"]}-${partes["month"]}-${partes["day"]}T${partes["hour"]}:${partes["minute"]}:00${z}`;
}
const dataLocal = (iso: string, fuso = "America/Sao_Paulo") =>
  dataHoraLeiaute(iso, fuso).slice(0, 10);

const linhasParaTexto = (linhas: string[]) => linhas.map((l) => l + CRLF).join("");

// ───────────── AFD ─────────────

export interface Identificacao {
  tipo: "1" | "2"; // 1 = CNPJ, 2 = CPF
  documento: string;
}
export interface RegistroRep {
  nsr: number;
  tipo: 5 | 7;
  data_hora: string; // tipo 7: hora da marcação; tipo 5: hora da gravação
  gravado_em: string; // tipo 7: chegada ao servidor
  cpf: string;
  nome: string; // tipo 5
  operacao: "" | "I" | "A" | "E"; // tipo 5
  origem: string; // tipo 7: celular | totem
  offline: boolean;
  fuso: string;
}
export interface DadosAfd {
  empregador: Identificacao & { nome: string; cno?: string };
  inpi: string; // número de registro do programa no INPI (só dígitos)
  desenvolvedor: Identificacao;
  inicio: string; // AAAA-MM-DD
  fim: string;
  geradoEm: string; // ISO
  // TODOS os registros desde o NSR 1 (o hash do tipo 7 encadeia desde o primeiro); vão para o
  // arquivo só os do período.
  registros: RegistroRep[];
}

// Identificador do coletor (campo 6 do tipo 7). O CheckObra roda no navegador (celular e totem são
// a mesma aplicação web), então "02" (browser). TODO(validar): se o app instalado (PWA) conta como
// "01" aplicativo mobile e se o totem deveria ser "04" dispositivo eletrônico.
export const coletorDe = (_origem: string) => "02";

export function registro1(d: DadosAfd): string {
  const c =
    numero(0, 9) +
    "1" +
    d.empregador.tipo +
    campo(soDigitos(d.empregador.documento), 14) +
    campo(soDigitos(d.empregador.cno ?? ""), 14) +
    campo(d.empregador.nome, 150) +
    campo(soDigitos(d.inpi), 17) +
    campo(d.inicio, 10) +
    campo(d.fim, 10) +
    dataHoraLeiaute(d.geradoEm) +
    LEIAUTE_AFD +
    d.desenvolvedor.tipo +
    campo(soDigitos(d.desenvolvedor.documento), 14) +
    campo("", 30); // modelo: só REP-C
  // TODO(validar): o CRC é calculado sobre o registro sem o próprio campo de CRC.
  return c + crcHex(c);
}

export function registro5(r: RegistroRep): string {
  const c =
    numero(r.nsr, 9) +
    "5" +
    dataHoraLeiaute(r.data_hora, r.fuso) +
    (r.operacao || "A") +
    campo(soDigitos(r.cpf), 12) +
    campo(r.nome, 52) +
    campo("", 4) + // "Demais dados de identificação do empregado" — TODO(validar): conteúdo
    campo("", 11); // CPF do responsável — TODO: o CheckObra ainda não guarda o CPF de quem cadastra
  return c + crcHex(c);
}

// Tipo 7 sem o hash (campos 1 a 7).
export function registro7SemHash(r: RegistroRep): string {
  return (
    numero(r.nsr, 9) +
    "7" +
    dataHoraLeiaute(r.data_hora, r.fuso) +
    campo(soDigitos(r.cpf), 12) +
    dataHoraLeiaute(r.gravado_em, r.fuso) +
    coletorDe(r.origem) +
    (r.offline ? "1" : "0")
  );
}
// Hash SHA-256 do tipo 7: campos 1 a 7 + hash do registro anterior, "caso exista".
// TODO(validar): (a) os campos entram concatenados como estão no arquivo, sem separador;
// (b) "registro anterior" = o tipo 7 anterior (os tipos 2 a 6 não têm hash); (c) hexadecimal em
// minúsculas.
export const hashRegistro7 = (semHash: string, anterior: string) => sha256Hex(semHash + anterior);

export function registro9(cont: Record<number, number>): string {
  return (
    numero(999999999, 9) + [2, 3, 4, 5, 6, 7].map((t) => numero(cont[t] ?? 0, 9)).join("") + "9"
  );
}

export async function gerarAfd(d: DadosAfd): Promise<{ linhas: string[]; texto: string }> {
  const linhas = [registro1(d)];
  const cont: Record<number, number> = {};
  let anterior = "";
  for (const r of [...d.registros].sort((a, b) => a.nsr - b.nsr)) {
    const dia = dataLocal(r.data_hora, r.fuso);
    const noPeriodo = dia >= d.inicio && dia <= d.fim;
    if (r.tipo === 7) {
      const semHash = registro7SemHash(r);
      const h = await hashRegistro7(semHash, anterior);
      anterior = h;
      if (!noPeriodo) continue;
      linhas.push(semHash + campo(h, 64));
    } else {
      if (!noPeriodo) continue;
      linhas.push(registro5(r));
    }
    cont[r.tipo] = (cont[r.tipo] ?? 0) + 1;
  }
  linhas.push(registro9(cont), LINHA_ASSINATURA);
  return { linhas, texto: linhasParaTexto(linhas) };
}

// Nome: "AFD" + número de registro no INPI + CNPJ/CPF do empregador + "REP_P".
// TODO(validar): o leiaute não diz a extensão; usamos .txt.
export const nomeAfd = (inpi: string, documento: string) =>
  `AFD${soDigitos(inpi)}${soDigitos(documento)}REP_P.txt`;

// ───────────── AEJ ─────────────

export interface Ptrp {
  nome: string;
  versao: string;
  desenvolvedor: Identificacao & { nome: string; email: string };
}
export interface PessoaAej {
  cpf: string;
  nome: string;
  escala: Escala | null;
  fuso?: string;
  dias: Dia[]; // do espelho (previsto já com a hora noturna reduzida)
  marcacoes: Marcacao[]; // originais (do REP)
  tratamentos: Tratamento[];
  banco: { competencia: string; minutos: number }[];
}
export interface DadosAej {
  empregador: Identificacao & { nome: string; caepf?: string; cno?: string };
  inpi: string;
  inicio: string;
  fim: string;
  geradoEm: string;
  ptrp: Ptrp;
  pessoas: PessoaAej[];
}

const linhaAej = (campos: (string | number)[]) => campos.map((c) => limpar(String(c))).join("|");
const hm = (min: number) =>
  `${String(Math.floor((((min % 1440) + 1440) % 1440) / 60)).padStart(2, "0")}${String(
    (((min % 1440) + 1440) % 1440) % 60,
  ).padStart(2, "0")}`;

export function gerarAej(d: DadosAej): { linhas: string[]; texto: string; avisos: string[] } {
  const avisos: string[] = [];
  const r01 = linhaAej([
    "01",
    d.empregador.tipo,
    soDigitos(d.empregador.documento),
    soDigitos(d.empregador.caepf ?? ""),
    soDigitos(d.empregador.cno ?? ""),
    d.empregador.nome.slice(0, 150),
    d.inicio,
    d.fim,
    dataHoraLeiaute(d.geradoEm),
    LEIAUTE_AEJ,
  ]);
  // um REP: o próprio CheckObra (REP-P), identificado pelo registro no INPI
  const r02 = linhaAej(["02", 1, 3, soDigitos(d.inpi)]);
  const r03: string[] = [];
  const horarios = new Map<string, string>();
  const r05: string[] = [];
  const r07: string[] = [];
  d.pessoas.forEach((p, k) => {
    const vinc = k + 1;
    r03.push(linhaAej(["03", vinc, soDigitos(p.cpf), p.nome.slice(0, 150)]));
    const anulados = new Set(
      p.tratamentos.filter((t) => t.tipo === "anular").map((t) => t.tratamento_id),
    );
    const vivos = p.tratamentos.filter((t) => t.tipo !== "anular" && !anulados.has(t.id));
    const motivoDe = new Map(vivos.map((t) => [t.id, t.motivo]));
    const ef = aplicarTratamentos(p.marcacoes, p.tratamentos);
    const grupos = agruparJornadas(ef, p.fuso);
    const diaDe = new Map(p.dias.map((x) => [x.data, x]));
    for (const [data, ms] of [...grupos].sort((a, b) => a[0].localeCompare(b[0]))) {
      if (data < d.inicio || data > d.fim) continue;
      const dia = diaDe.get(data);
      let cod = "";
      if (p.escala && dia && dia.previsto > 0) {
        const j = jornadaDoDia(p.escala, data, new Set());
        // TODO(validar): a escala do CheckObra guarda só a duração do intervalo, não o horário dele;
        // o horário contratual vai como um par entrada/saída e a duração já sem o intervalo.
        cod = `${hm(j.entrada)}-${hm(j.saida)}-${j.intervalo}`;
        horarios.set(cod, linhaAej(["04", cod, dia.previsto, hm(j.entrada), hm(j.saida)]));
      } else {
        avisos.push(
          `${p.nome}, ${data}: marcação em dia sem horário contratual (folga/feriado) — o código do horário fica vazio.`,
        );
      }
      ms.forEach((m, i) => {
        const original = m.origem === "registro";
        r05.push(
          linhaAej([
            "05",
            vinc,
            dataHoraLeiaute(m.data_hora, p.fuso),
            original ? 1 : "",
            i % 2 === 0 ? "E" : "S",
            Math.floor(i / 2) + 1,
            original ? "O" : "I",
            i === 0 ? cod : "",
            original ? "" : (motivoDe.get(m.id) ?? "").slice(0, 150),
          ]),
        );
      });
    }
    // marcações originais desconsideradas no tratamento: tipo "D" com o motivo
    for (const t of vivos.filter((x) => x.tipo === "desconsiderar" && x.marcacao_id)) {
      const m = p.marcacoes.find((x) => x.id === t.marcacao_id);
      if (!m) continue;
      const data = dataLocal(m.data_hora, p.fuso);
      if (data < d.inicio || data > d.fim) continue;
      // TODO(validar): o leiaute não diz qual seqEntSaida usar numa marcação desconsiderada; vai "0".
      r05.push(
        linhaAej([
          "05",
          vinc,
          dataHoraLeiaute(m.data_hora, p.fuso),
          1,
          "D",
          0,
          "O",
          "",
          t.motivo.slice(0, 150),
        ]),
      );
    }
    // falta não justificada: dia com jornada prevista, sem trabalho e sem abono
    for (const x of p.dias)
      if (x.previsto > 0 && x.trabalhado === 0 && x.abono === 0 && x.falta > 0)
        r07.push(linhaAej(["07", vinc, 2, x.data, "", ""]));
    // movimentos do banco de horas no período (TODO(validar): DSR "1" e folga de feriado "4" ainda
    // não são lançados — o CheckObra não registra esses eventos à parte)
    for (const b of p.banco)
      if (b.minutos && b.competencia >= d.inicio && b.competencia <= d.fim)
        r07.push(
          linhaAej(["07", vinc, 3, b.competencia, Math.abs(b.minutos), b.minutos > 0 ? 1 : 2]),
        );
  });
  const r08 = linhaAej([
    "08",
    d.ptrp.nome.slice(0, 150),
    d.ptrp.versao.slice(0, 8),
    d.ptrp.desenvolvedor.tipo,
    soDigitos(d.ptrp.desenvolvedor.documento),
    d.ptrp.desenvolvedor.nome.slice(0, 150),
    d.ptrp.desenvolvedor.email.slice(0, 50),
  ]);
  const r04 = [...horarios.values()];
  const r99 = linhaAej(["99", 1, 1, r03.length, r04.length, r05.length, 0, r07.length, 1]);
  const linhas = [r01, r02, ...r03, ...r04, ...r05, ...r07, r08, r99, LINHA_ASSINATURA];
  return { linhas, texto: linhasParaTexto(linhas), avisos };
}

// TODO(validar): o leiaute do AEJ não define o nome do arquivo.
export const nomeAej = (documento: string, inicio: string, fim: string) =>
  `AEJ_${soDigitos(documento)}_${inicio}_${fim}.txt`;
