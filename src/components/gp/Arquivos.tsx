// Arquivos do período para o RH (só funcionários próprios): resumo para a folha (Excel/CSV, por
// pessoa e por CNO), AFD (leiaute 004, do REP-P) e AEJ (leiaute 002, do tratamento). Sem a
// assinatura .p7s (certificado ICP-Brasil), sem o registro no INPI e sem o desenvolvedor preenchido,
// AFD e AEJ saem marcados como PRÉVIA — não valem como arquivo oficial.
import { useState } from "react";
import { Download, FileText } from "lucide-react";
import { baixarArquivo } from "@/lib/pdf";
import { horasDecimais, horasPorCno, HORAS_ZERO, somarHoras, type HorasFolha } from "@/lib/folha";
import {
  DESENVOLVEDOR_REP,
  gerarAej,
  gerarAfd,
  nomeAej,
  nomeAfd,
  paraLatin1,
  PTRP_NOME,
  PTRP_VERSAO,
  type PessoaAej,
  type RegistroRep,
} from "@/lib/ponto-rep";
import type { Escala } from "@/lib/ponto";
import {
  bancoDaPessoa,
  cpfsDasPessoas,
  dadosEmpregador,
  listarCnos,
  registrosAfd,
  type ConfigGp,
} from "@/lib/gp-store";
import { calcularEspelho, tratamentoDe } from "./Espelho";

interface PessoaArq {
  id: string;
  nome: string;
  matricula: string | null;
  escala_id: string | null;
  cno_padrao_id: string | null;
  obras: string[];
}

const somar = (d: string, n: number) => {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
const COLUNAS: [keyof HorasFolha, string][] = [
  ["dias", "Dias trabalhados"],
  ["normais", "Horas normais"],
  ["extras50", "Extras dia útil"],
  ["extras100", "Extras folga/feriado"],
  ["noturnas", "Noturnas (computadas)"],
  ["atraso", "Atrasos"],
  ["saidaAntecipada", "Saídas antecipadas"],
  ["falta", "Faltas (h)"],
  ["diasComFalta", "Dias de falta"],
  ["abono", "Abonos (h)"],
];
const valor = (k: keyof HorasFolha, h: HorasFolha) =>
  k === "dias" || k === "diasComFalta" ? h[k] : horasDecimais(h[k]);

export function ArquivosPeriodo({
  cfg,
  inicio,
  fim,
  pessoas,
  escalas,
}: {
  cfg: ConfigGp;
  inicio: string;
  fim: string;
  pessoas: PessoaArq[];
  escalas: Map<string, Escala>;
}) {
  const [ocupado, setOcupado] = useState("");
  const [avisos, setAvisos] = useState<string[]>([]);
  const [erro, setErro] = useState("");
  const inpi = cfg.rep_inpi ?? "";
  const previa = !inpi || !DESENVOLVEDOR_REP.documento;
  const rodar = async (nome: string, f: () => Promise<string[]>) => {
    setErro("");
    setAvisos([]);
    setOcupado(nome);
    try {
      setAvisos(await f());
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível gerar.");
    } finally {
      setOcupado("");
    }
  };
  const espelhos = async () => {
    const r = [];
    for (const p of pessoas) {
      setOcupado(`Calculando ${r.length + 1}/${pessoas.length}…`);
      r.push({
        p,
        e: await calcularEspelho({
          pessoaId: p.id,
          escala: p.escala_id ? (escalas.get(p.escala_id) ?? null) : null,
          obraId: p.obras[0] ?? null,
          inicio,
          fim,
          cfg,
        }),
      });
    }
    return r;
  };
  const avisosPrevia = (cpfs: Map<string, string>) => [
    ...(previa
      ? [
          `PRÉVIA: ${!inpi ? "falta o registro no INPI (Configurações → Regras)" : ""}${
            !inpi && !DESENVOLVEDOR_REP.documento ? "; " : ""
          }${!DESENVOLVEDOR_REP.documento ? "falta a identificação do desenvolvedor do programa" : ""}.`,
        ]
      : []),
    "Sem assinatura digital: o arquivo .p7s (CAdES, certificado ICP-Brasil) precisa ser gerado à parte. Sem ele, o arquivo não vale como oficial.",
    ...pessoas.filter((p) => !cpfs.get(p.id)).map((p) => `${p.nome}: sem CPF cadastrado.`),
  ];

  const folha = (formato: "xlsx" | "csv") =>
    rodar("folha", async () => {
      const [lista, cnos] = await Promise.all([espelhos(), listarCnos()]);
      const nomeCno = new Map(cnos.map((c) => [c.id, `${c.cno} ${c.descricao}`.trim()]));
      const cabP = ["Matrícula", "Nome", ...COLUNAS.map((c) => c[1])];
      const porPessoa = lista.map(({ p, e }) => {
        const h = e.dias.reduce(somarHoras, HORAS_ZERO);
        return [p.matricula ?? "", p.nome, ...COLUNAS.map(([k]) => valor(k, h))];
      });
      const cabC = ["CNO", "Matrícula", "Nome", ...COLUNAS.map((c) => c[1])];
      const porCno = lista.flatMap(({ p, e }) =>
        [...horasPorCno(e.dias, e.marcacoes, p.cno_padrao_id)].map(([cno, h]) => [
          cno ? (nomeCno.get(cno) ?? cno) : "Sem CNO",
          p.matricula ?? "",
          p.nome,
          ...COLUNAS.map(([k]) => valor(k, h)),
        ]),
      );
      const arq = `folha-${inicio}-a-${fim}`;
      if (formato === "csv") {
        const csv = (l: (string | number)[]) =>
          l.map((v) => `"${String(v).replace(/"/g, '""').replace(".", ",")}"`).join(";");
        const texto = [cabC, ...porCno].map(csv).join("\r\n");
        baixarArquivo(new Blob(["﻿" + texto], { type: "text/csv;charset=utf-8" }), `${arq}.csv`);
      } else {
        const { default: writeXlsxFile } = await import("write-excel-file/browser");
        const planilha = (linhas: (string | number)[][]) =>
          linhas.map((l, i) =>
            l.map((v) => ({ value: v, ...(i === 0 ? { fontWeight: "bold" as const } : {}) })),
          );
        const blob = await writeXlsxFile([
          { data: planilha([cabP, ...porPessoa]), sheet: "Por pessoa", stickyRowsCount: 1 },
          { data: planilha([cabC, ...porCno]), sheet: "Por CNO", stickyRowsCount: 1 },
        ]).toBlob();
        baixarArquivo(blob, `${arq}.xlsx`);
      }
      return [
        "Horas em formato decimal (1,5 = 1h30). Confira os eventos com o sistema de folha antes de importar.",
      ];
    });

  const afd = () =>
    rodar("afd", async () => {
      const [emp, regs, cpfs] = await Promise.all([
        dadosEmpregador(),
        registrosAfd(new Date(`${somar(fim, 2)}T00:00:00-03:00`).toISOString()),
        cpfsDasPessoas(pessoas.map((p) => p.id)),
      ]);
      if (!emp.cnpj) throw new Error("Cadastre o CNPJ da empresa antes de gerar o AFD.");
      const { texto } = await gerarAfd({
        empregador: { tipo: "1", documento: emp.cnpj, nome: emp.nome },
        inpi,
        desenvolvedor: DESENVOLVEDOR_REP,
        inicio,
        fim,
        geradoEm: new Date().toISOString(),
        registros: regs.map((r): RegistroRep => ({
          ...r,
          tipo: r.tipo === 5 ? 5 : 7,
          operacao: (["I", "A", "E"].includes(r.operacao)
            ? r.operacao
            : "") as RegistroRep["operacao"],
        })),
      });
      const nome = nomeAfd(inpi || "PREVIA", emp.cnpj);
      baixarArquivo(
        new Blob([paraLatin1(texto)], { type: "text/plain;charset=ISO-8859-1" }),
        previa ? nome.replace(/^AFD/, "PREVIA_AFD") : nome,
      );
      const semCpf = regs.filter((r) => r.tipo === 7 && !r.cpf).length;
      return [
        ...avisosPrevia(cpfs),
        ...(semCpf
          ? [`${semCpf} marcação(ões) de pessoa sem CPF: o campo CPF sai em branco.`]
          : []),
        "Registros tipo 2 (identificação da empresa no REP) e 6 (disponibilidade do serviço) ainda não são gravados — ver docs/gestao-pessoas.md.",
      ];
    });

  const aej = () =>
    rodar("aej", async () => {
      const [emp, lista, cpfs] = await Promise.all([
        dadosEmpregador(),
        espelhos(),
        cpfsDasPessoas(pessoas.map((p) => p.id)),
      ]);
      if (!emp.cnpj) throw new Error("Cadastre o CNPJ da empresa antes de gerar o AEJ.");
      const ps: PessoaAej[] = [];
      for (const { p, e } of lista) {
        const banco = cfg.banco_horas ? await bancoDaPessoa(p.id) : [];
        ps.push({
          cpf: cpfs.get(p.id) ?? "",
          nome: p.nome,
          escala: p.escala_id ? (escalas.get(p.escala_id) ?? null) : null,
          dias: e.dias,
          marcacoes: e.marcacoes.map((m) => ({
            id: m.id,
            nsr: m.nsr,
            data_hora: m.data_hora,
            dentro_cerca: m.dentro_cerca,
            offline: m.offline,
          })),
          tratamentos: e.tratamentos.map(tratamentoDe),
          banco: banco.map((b) => ({ competencia: b.competencia, minutos: b.minutos })),
        });
      }
      const r = gerarAej({
        empregador: { tipo: "1", documento: emp.cnpj, nome: emp.nome },
        inpi,
        inicio,
        fim,
        geradoEm: new Date().toISOString(),
        ptrp: { nome: PTRP_NOME, versao: PTRP_VERSAO, desenvolvedor: DESENVOLVEDOR_REP },
        pessoas: ps,
      });
      const nome = nomeAej(emp.cnpj, inicio, fim);
      baixarArquivo(
        new Blob([paraLatin1(r.texto)], { type: "text/plain;charset=ISO-8859-1" }),
        previa ? `PREVIA_${nome}` : nome,
      );
      return [...avisosPrevia(cpfs), ...r.avisos];
    });

  return (
    <section className="obra-card space-y-3 p-4" aria-label="Arquivos do período">
      <h3 className="flex items-center gap-2 font-extrabold text-obra-grafite">
        <FileText className="h-4 w-4" aria-hidden /> Arquivos do período
      </h3>
      <p className="text-xs text-obra-suave">
        Só funcionários próprios. Terceiros não entram na folha, no AFD nem no AEJ.
        {previa &&
          " AFD e AEJ saem como PRÉVIA enquanto faltar o registro no INPI ou o desenvolvedor."}
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="obra-btn min-h-12 px-4"
          disabled={!!ocupado || !pessoas.length}
          onClick={() => void folha("xlsx")}
        >
          <Download className="h-4 w-4" aria-hidden /> Resumo para a folha (Excel)
        </button>
        <button
          type="button"
          className="obra-btn-claro min-h-12 px-4"
          disabled={!!ocupado || !pessoas.length}
          onClick={() => void folha("csv")}
        >
          CSV por CNO
        </button>
        <button
          type="button"
          className="obra-btn-claro min-h-12 px-4"
          disabled={!!ocupado}
          onClick={() => void afd()}
        >
          AFD (REP-P)
        </button>
        <button
          type="button"
          className="obra-btn-claro min-h-12 px-4"
          disabled={!!ocupado || !pessoas.length}
          onClick={() => void aej()}
        >
          AEJ
        </button>
      </div>
      {ocupado && (
        <p role="status" className="text-sm text-obra-suave">
          {ocupado.startsWith("Calculando") ? ocupado : "Gerando…"}
        </p>
      )}
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {avisos.length > 0 && (
        <ul className="list-disc space-y-1 rounded-xl bg-obra-bege p-3 pl-6 text-xs text-obra-grafite">
          {avisos.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
