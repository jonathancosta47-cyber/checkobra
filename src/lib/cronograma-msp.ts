// Exporta o cronograma em XML do MS Project (MSPDI): EAP (OutlineLevel), resumos, marcos, % e
// predecessoras com tipo e defasagem. O pavimento (lote) vai no campo personalizado Texto1, com o
// nome "Pavimento". O importador do app lê o mesmo formato.
import { MSP_DO_TIPO, type TipoVinculo } from "./cronograma";
import type { DepBase, LinhaGantt } from "./cronograma-gantt";
import { rotuloPavimento } from "./vinculo-cronograma";

// campo personalizado Texto1 do MS Project
export const CAMPO_PAVIMENTO = "188743731";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function gerarXmlMsProject(linhas: LinhaGantt[], deps: DepBase[], nome: string): string {
  const uid = new Map(linhas.map((l) => [l.id, l.numero]));
  const antecessoras = new Map<string, DepBase[]>();
  for (const d of deps)
    if (uid.has(d.antecessora_id) && uid.has(d.sucessora_id))
      antecessoras.set(d.sucessora_id, [...(antecessoras.get(d.sucessora_id) ?? []), d]);
  const inicio = linhas.reduce((m, l) => (l.inicio && (!m || l.inicio < m) ? l.inicio : m), "");
  const tarefas = linhas
    .map((l) => {
      const resumo = l.tipo === "grupo" || l.tipo === "resumo";
      const marco = l.tipo === "marco";
      const links = (antecessoras.get(l.id) ?? [])
        .map(
          (d) =>
            `      <PredecessorLink><PredecessorUID>${uid.get(d.antecessora_id)}</PredecessorUID><Type>${MSP_DO_TIPO[(d.tipo as TipoVinculo) ?? "TI"] ?? "1"}</Type><LinkLag>${d.defasagem_dias * 4800}</LinkLag><LagFormat>7</LagFormat></PredecessorLink>`,
        )
        .join("\n");
      return `    <Task>
      <UID>${l.numero}</UID>
      <ID>${l.numero}</ID>
      <Name>${esc(l.nome)}</Name>
      <OutlineLevel>${l.nivel + 1}</OutlineLevel>
      <Summary>${resumo ? 1 : 0}</Summary>
      <Milestone>${marco ? 1 : 0}</Milestone>
      <Start>${l.inicio}T08:00:00</Start>
      <Finish>${l.termino}T${marco ? "08" : "17"}:00:00</Finish>
      <Duration>PT${l.duracao * 8}H0M0S</Duration>
      <PercentComplete>${Math.round(l.executado)}</PercentComplete>${
        l.pavimento && !resumo
          ? `\n      <ExtendedAttribute><FieldID>${CAMPO_PAVIMENTO}</FieldID><Value>${esc(rotuloPavimento(l.pavimento))}</Value></ExtendedAttribute>`
          : ""
      }${links ? `\n${links}` : ""}
    </Task>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Project xmlns="http://schemas.microsoft.com/project">
  <Name>${esc(nome)}</Name>
  <StartDate>${inicio || new Date().toISOString().slice(0, 10)}T08:00:00</StartDate>
  <ExtendedAttributes>
    <ExtendedAttribute><FieldID>${CAMPO_PAVIMENTO}</FieldID><FieldName>Text1</FieldName><Alias>Pavimento</Alias></ExtendedAttribute>
  </ExtendedAttributes>
  <Tasks>
${tarefas}
  </Tasks>
</Project>
`;
}
