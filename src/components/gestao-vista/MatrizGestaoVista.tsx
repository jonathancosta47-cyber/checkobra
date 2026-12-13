// Matriz da Gestão à Vista: colunas = atividades, linhas = pavimentos (de cima para baixo).
// Cabeçalho e primeira coluna fixos, rolagem dentro do box. Status com cor, ícone e texto.
import { forwardRef } from "react";
import { ESTILO_STATUS } from "./estilo-status";
import {
  chaveCelula,
  dataGV,
  pctGV,
  ROTULO_STATUS_GV,
  STATUS_GV,
  type CelulaGV,
  type MatrizGV,
  type OpcoesGV,
  type StatusGV,
} from "@/lib/gestao-vista";

export function LegendaGV({
  contagem,
  tv,
}: {
  contagem?: Record<StatusGV, number> | undefined;
  tv?: boolean | undefined;
}) {
  return (
    <ul
      className={`flex flex-wrap gap-x-3 gap-y-1 ${tv ? "text-base" : "text-xs"} font-semibold text-obra-grafite`}
      aria-label="Legenda"
    >
      {STATUS_GV.map((s) => {
        const { classe, Icone } = ESTILO_STATUS[s];
        return (
          <li key={s} className="flex items-center gap-1">
            <span className={`inline-flex h-5 w-5 items-center justify-center rounded ${classe}`}>
              <Icone className="h-3.5 w-3.5" aria-hidden />
            </span>
            {ROTULO_STATUS_GV[s]}
            {contagem ? <span className="text-obra-suave">({contagem[s]})</span> : null}
          </li>
        );
      })}
    </ul>
  );
}

export const MatrizGestaoVista = forwardRef<
  HTMLDivElement,
  {
    matriz: MatrizGV;
    opcoes: OpcoesGV;
    tv?: boolean;
    altura?: string;
    onCelula?: (c: CelulaGV) => void;
  }
>(function MatrizGestaoVista({ matriz, opcoes, tv, altura, onCelula }, ref) {
  const { colunas, linhas, celulas } = matriz;
  return (
    <div
      ref={ref}
      className={`overflow-auto rounded-2xl border border-obra-borda bg-obra-card ${altura ?? "max-h-[70vh]"}`}
      tabIndex={0}
      role="region"
      aria-label="Matriz atividades × pavimentos"
    >
      <table className={`border-separate border-spacing-0 ${tv ? "text-base" : "text-xs"}`}>
        <thead>
          <tr>
            <th
              scope="col"
              className="sticky left-0 top-0 z-30 border-b border-r border-obra-borda bg-obra-bege px-2 py-2 text-left font-extrabold text-obra-grafite"
            >
              Pavimento
            </th>
            {colunas.map((c) => (
              <th
                key={c.chave}
                scope="col"
                className={`sticky top-0 z-20 border-b border-obra-borda bg-obra-bege px-2 py-2 text-left align-bottom font-extrabold text-obra-grafite ${tv ? "min-w-36" : "min-w-24 max-w-32"}`}
                title={c.rotulo}
              >
                <span className={`line-clamp-3 ${c.frente ? "" : "italic"}`}>{c.rotulo}</span>
                {!c.frente && (
                  <span className="mt-0.5 block text-[10px] font-bold uppercase text-obra-nc">
                    sem vínculo
                  </span>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {linhas.map((l) => (
            <tr key={l.chave}>
              <th
                scope="row"
                className="sticky left-0 z-10 whitespace-nowrap border-b border-r border-obra-borda bg-obra-card px-2 py-1 text-left font-extrabold text-obra-grafite"
              >
                {l.rotulo}
              </th>
              {colunas.map((c) => {
                const cel = celulas.get(chaveCelula(l.chave, c.chave));
                return (
                  <td key={c.chave} className="border-b border-obra-borda p-0.5 align-top">
                    {cel ? (
                      <Celula
                        cel={cel}
                        opcoes={opcoes}
                        tv={!!tv}
                        rotulo={`${l.rotulo}, ${c.rotulo}`}
                        onClick={onCelula}
                      />
                    ) : null}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
});

function Celula({
  cel,
  opcoes,
  tv,
  rotulo,
  onClick,
}: {
  cel: CelulaGV;
  opcoes: OpcoesGV;
  tv: boolean;
  rotulo: string;
  onClick?: ((c: CelulaGV) => void) | undefined;
}) {
  const { classe, barra, Icone } = ESTILO_STATUS[cel.status];
  const pct = cel.executado === null ? 0 : Math.max(0, Math.min(100, cel.executado));
  const conteudo = (
    <>
      <span className="flex items-center gap-1 font-extrabold">
        <Icone className={tv ? "h-4 w-4" : "h-3 w-3"} aria-hidden />
        {dataGV(cel.inicio)}
      </span>
      <span className="font-semibold">{pctGV(cel.executado)}</span>
      {opcoes.termino && <span className="block opacity-80">Fim {dataGV(cel.termino)}</span>}
      {opcoes.inicioReal && (
        <span className="block opacity-80">
          Real {cel.inicioReal ? dataGV(cel.inicioReal) : "—"}
        </span>
      )}
      {opcoes.base && (
        <span className="block opacity-80">
          Base {cel.baseInicio ? dataGV(cel.baseInicio) : "—"}
        </span>
      )}
      <span className="mt-0.5 block h-1 w-full overflow-hidden rounded bg-black/10" aria-hidden>
        <span className={`block h-full ${barra}`} style={{ width: `${pct}%` }} />
      </span>
    </>
  );
  const titulo = `${rotulo}: início ${dataGV(cel.inicio)}, ${pctGV(cel.executado)}, ${ROTULO_STATUS_GV[cel.status]}`;
  const base = `block w-full rounded-lg px-1.5 py-1 text-left leading-tight ${classe} ${tv ? "min-h-14" : "min-h-11"}`;
  return onClick ? (
    <button
      type="button"
      className={base}
      onClick={() => onClick(cel)}
      aria-label={titulo}
      title={titulo}
    >
      {conteudo}
    </button>
  ) : (
    <div className={base} title={titulo} aria-label={titulo}>
      {conteudo}
    </div>
  );
}
