// Gantt (SVAR React Gantt, edição open-source MIT). O componente só desenha e devolve os gestos;
// quem decide e grava é a AbaCronograma (reprogramação, vínculos, % e edição pelo FormTarefa).
// Caminho crítico, folgas e linha de base vêm de src/lib/cronograma.ts (sem recursos PRO).
import { rotuloPavimento } from "@/lib/vinculo-cronograma";
import "@svar-ui/react-gantt/all.css";
import "./gantt.css";
import { useMemo, useRef } from "react";
import {
  Gantt,
  Willow,
  type IApi,
  type IColumnConfig,
  type IScaleConfig,
} from "@svar-ui/react-gantt";
import { dataBr } from "@/lib/last-planner";
import { ehDiaUtil, type Calendario } from "@/lib/cronograma";
import { TIPO_DO_SVAR, TIPO_SVAR, type DepBase, type LinhaGantt } from "@/lib/cronograma-gantt";

export type Escala = "dia" | "semana" | "mes" | "trimestre";

const MESES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];
const mesAno = (d: Date) => `${MESES[d.getMonth()]} ${d.getFullYear()}`;
const dd = (n: number) => String(n).padStart(2, "0");
const ESCALAS: Record<Escala, { scales: IScaleConfig[]; cellWidth: number }> = {
  dia: {
    cellWidth: 30,
    scales: [
      { unit: "month", step: 1, format: mesAno },
      { unit: "day", step: 1, format: (d: Date) => String(d.getDate()) },
    ],
  },
  semana: {
    cellWidth: 64,
    scales: [
      { unit: "month", step: 1, format: mesAno },
      { unit: "week", step: 1, format: (d: Date) => `${dd(d.getDate())}/${dd(d.getMonth() + 1)}` },
    ],
  },
  mes: {
    cellWidth: 78,
    scales: [
      { unit: "year", step: 1, format: (d: Date) => String(d.getFullYear()) },
      { unit: "month", step: 1, format: (d: Date) => MESES[d.getMonth()]!.slice(0, 3) },
    ],
  },
  trimestre: {
    cellWidth: 90,
    scales: [
      { unit: "year", step: 1, format: (d: Date) => String(d.getFullYear()) },
      {
        unit: "quarter",
        step: 1,
        format: (d: Date) => `${Math.floor(d.getMonth() / 3) + 1}º trim.`,
      },
    ],
  },
};

const STATUS = ["em_dia", "alerta", "atrasado", "concluido"];
const TIPOS = [
  { id: "task", label: "Tarefa" },
  { id: "summary", label: "Resumo" },
  { id: "milestone", label: "Marco" },
  ...STATUS.flatMap((s) => [
    { id: `st_${s}`, label: "Tarefa" },
    { id: `crit_${s}`, label: "Tarefa crítica" },
  ]),
];

const COLUNAS: IColumnConfig[] = [
  { id: "numero", header: "Nº", width: 48, align: "right" },
  { id: "text", header: "Tarefa", width: 220 },
  { id: "duracaoTxt", header: "Dur", width: 66, align: "right" },
  { id: "inicioTxt", header: "Início", width: 88, align: "center" },
  { id: "fimTxt", header: "Fim", width: 88, align: "center" },
  { id: "pctTxt", header: "%", width: 48, align: "right" },
  { id: "realTxt", header: "Início real", width: 88, align: "center" },
  { id: "fimRealTxt", header: "Fim real", width: 88, align: "center" },
  { id: "antecessoras", header: "Antecessoras", width: 104 },
];

const data = (s: string) => new Date(`${s}T00:00:00`);
const iso = (d: Date) => `${d.getFullYear()}-${dd(d.getMonth() + 1)}-${dd(d.getDate())}`;
const diaAntes = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1);
const diaDepois = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
const DIA = 864e5;

type TarefaSvar = {
  id: string;
  text: string;
  start: Date;
  end: Date;
  progress: number;
  type: string;
  parent?: string;
  open?: boolean;
  linha: LinhaGantt;
  numero: number;
  duracaoTxt: string;
  inicioTxt: string;
  fimTxt: string;
  pctTxt: string;
  pavTxt: string;
  realTxt: string;
  fimRealTxt: string;
  antecessoras: string;
};

// Rótulo e linha de base (barra fina cinza abaixo da atual), desenhados dentro da barra.
function Barra({ data: t }: { data: Record<string, unknown> }) {
  const l = t["linha"] as LinhaGantt | undefined;
  const w = Number(t["$w"] ?? 0);
  const ini = t["start"] as Date | undefined;
  const fim = t["end"] as Date | undefined;
  let base: { left: number; width: number } | null = null;
  if (l?.base && ini && fim && w > 0 && l.tipo !== "marco") {
    const pxDia = w / Math.max(1, Math.round((fim.getTime() - ini.getTime()) / DIA));
    const bi = data(l.base.inicio).getTime();
    const bf = diaDepois(data(l.base.fim)).getTime();
    base = {
      left: ((bi - ini.getTime()) / DIA) * pxDia,
      width: Math.max(2, ((bf - bi) / DIA) * pxDia),
    };
  }
  return (
    <>
      <span className="crono-rotulo">
        {l?.tipo === "tarefa" ? `${Math.round(l.executado)}%` : String(t["text"] ?? "")}
      </span>
      {base && <span className="crono-base" style={{ left: base.left, width: base.width }} />}
    </>
  );
}

export interface GestosGantt {
  onMover: (id: string, inicio: string, termino: string) => void;
  onProgresso: (id: string, pct: number) => void;
  onVincular: (antecessora: string, sucessora: string, tipo: "TI" | "II" | "TT" | "IT") => void;
  onDesvincular: (depId: string) => void;
  onEditar: (id: string) => void;
  onAbrir: (id: string, aberto: boolean) => void;
}

export default function GanttSvar({
  linhas,
  deps,
  cal,
  hoje,
  escala,
  criticas,
  pavimento = true,
  readonly,
  fechados,
  versao,
  gestos,
}: {
  linhas: LinhaGantt[];
  deps: DepBase[];
  cal: Calendario;
  hoje: string;
  escala: Escala;
  criticas: boolean;
  pavimento?: boolean; // coluna Pavimento (lote)
  readonly: boolean;
  fechados: Set<string>;
  versao: number; // muda para redesenhar (ex.: depois de cancelar um arraste)
  gestos: GestosGantt;
}) {
  const colunas = useMemo(
    () =>
      pavimento
        ? COLUNAS.flatMap((c) =>
            c.id === "text"
              ? [c, { id: "pavTxt", header: "Pavimento", width: 92 } as IColumnConfig]
              : [c],
          )
        : COLUNAS,
    [pavimento],
  );
  const ref = useRef(gestos);
  ref.current = gestos;
  const porId = useMemo(() => new Map(linhas.map((l) => [l.id, l])), [linhas]);
  const porIdRef = useRef(porId);
  porIdRef.current = porId;

  const tasks = useMemo<TarefaSvar[]>(
    () =>
      linhas
        .filter((l) => l.inicio)
        .map((l) => {
          const resumo = l.tipo === "grupo" || l.tipo === "resumo";
          return {
            id: l.id,
            text: l.nome,
            start: data(l.inicio),
            end: l.tipo === "marco" ? data(l.inicio) : diaDepois(data(l.termino)),
            progress: Math.round(l.executado),
            type:
              l.tipo === "marco"
                ? "milestone"
                : resumo
                  ? "summary"
                  : `${criticas && l.critica ? "crit" : "st"}_${l.status}`,
            ...(l.pai && porId.has(l.pai) ? { parent: l.pai } : {}),
            ...(resumo ? { open: !fechados.has(l.id) } : {}),
            linha: l,
            numero: l.numero,
            duracaoTxt: `${l.duracao}d`,
            inicioTxt: dataBr(l.inicio),
            fimTxt: dataBr(l.termino),
            pctTxt: `${Math.round(l.executado)}%`,
            pavTxt: l.pavimento ? rotuloPavimento(l.pavimento) : "",
            realTxt: l.inicioReal ? dataBr(l.inicioReal) : "",
            fimRealTxt: l.terminoReal ? dataBr(l.terminoReal) : "",
            antecessoras: l.antecessoras,
          };
        }),
    // versao força um novo array (o componente volta ao estado gravado)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [linhas, criticas, fechados, versao, porId],
  );
  const links = useMemo(
    () =>
      deps
        .filter((d) => porId.has(d.antecessora_id) && porId.has(d.sucessora_id))
        .map((d) => ({
          id: d.id,
          source: d.antecessora_id,
          target: d.sucessora_id,
          type: TIPO_SVAR[d.tipo] ?? "e2s",
        })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [deps, porId, versao],
  );
  const markers = useMemo(() => [{ start: data(hoje), text: "Hoje", css: "crono-hoje" }], [hoje]);
  const conf = ESCALAS[escala];

  const init = (api: IApi) => {
    const editavel = (id: unknown) => !!porIdRef.current.get(String(id))?.editavel;
    // nada de editor/menu do componente: a edição é no FormTarefa
    api.intercept("show-editor", (e: { id?: unknown }) => {
      if (e?.id != null && editavel(e.id)) ref.current.onEditar(String(e.id));
      return false;
    });
    api.intercept("drag-task", (e: { id: unknown }) => editavel(e.id));
    api.intercept(
      "update-task",
      (e: {
        id: unknown;
        task: Record<string, unknown>;
        diff?: number;
        inProgress?: boolean;
        eventSource?: string;
      }) => {
        if (e.inProgress) return editavel(e.id);
        if (!editavel(e.id)) return false;
        const l = porIdRef.current.get(String(e.id))!;
        const t = e.task;
        if (
          typeof t["progress"] === "number" &&
          t["start"] === undefined &&
          t["end"] === undefined
        ) {
          ref.current.onProgresso(l.id, t["progress"] as number);
          return false;
        }
        // ao soltar o arraste o componente manda as datas antigas + diff (dias)
        const n = e.diff ?? 0;
        const mais = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
        const ini = t["start"] instanceof Date ? iso(mais(t["start"])) : l.inicio;
        const fim =
          t["end"] instanceof Date
            ? iso(l.tipo === "marco" ? mais(t["end"]) : diaAntes(mais(t["end"])))
            : l.tipo === "marco"
              ? ini
              : l.termino;
        if (ini !== l.inicio || fim !== l.termino)
          ref.current.onMover(l.id, ini, fim < ini ? ini : fim);
        return false;
      },
    );
    api.intercept("add-link", (e) => {
      const { source, target, type } = e.link;
      if (editavel(source) && editavel(target))
        ref.current.onVincular(String(source), String(target), TIPO_DO_SVAR[type ?? "e2s"] ?? "TI");
      return false;
    });
    api.intercept("delete-link", (e: { id: unknown }) => {
      ref.current.onDesvincular(String(e.id));
      return false;
    });
    api.intercept("delete-task", () => false);
    api.intercept("add-task", () => false);
    api.on("open-task", (e: { id: unknown; mode: boolean }) =>
      ref.current.onAbrir(String(e.id), e.mode),
    );
  };

  return (
    <div className="crono-gantt">
      <Willow>
        <Gantt
          key={escala}
          tasks={tasks}
          links={links}
          columns={colunas}
          scales={conf.scales}
          cellWidth={conf.cellWidth}
          cellHeight={34}
          scaleHeight={30}
          lengthUnit="day"
          durationUnit="day"
          taskTypes={TIPOS}
          markers={markers}
          readonly={readonly}
          taskTemplate={Barra as never}
          highlightTime={(d: Date, unit: string) =>
            unit === "day" && !ehDiaUtil(iso(d), cal) ? "wx-weekend" : ""
          }
          init={init}
        />
      </Willow>
    </div>
  );
}
