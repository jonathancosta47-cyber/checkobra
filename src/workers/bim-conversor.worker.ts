// Web Worker: converte IFC em Fragments (IfcImporter do @thatopen/fragments) sem travar a tela e
// lê os pavimentos (IfcBuildingStorey: expressID = localId no Fragments, GlobalId, nome, elevação)
// para sugerir o casamento com a estrutura do empreendimento.
// O .wasm do web-ifc vem do próprio site (/web-ifc/, copiado de node_modules no build).
import { IfcImporter } from "@thatopen/fragments";
import { IfcAPI, IFCBUILDINGSTOREY, IFCCONVERSIONBASEDUNIT, IFCSIUNIT } from "web-ifc";

type Pedido = { bytes: ArrayBuffer };
export interface PavimentoLido {
  localId: number;
  globalId: string;
  nome: string;
  elevacao: number | null;
}
export type RespostaConversor =
  | { tipo: "progresso"; fracao: number }
  | { tipo: "pronto"; frag: ArrayBuffer; pavimentos: PavimentoLido[] }
  | { tipo: "erro"; mensagem: string };

const enviar = (r: RespostaConversor, transferir: Transferable[] = []) =>
  (self as unknown as Worker).postMessage(r, transferir);
const wasm = () => `${self.location.origin}/web-ifc/`;

// Fator para metros da unidade de comprimento do arquivo (Revit costuma exportar em mm).
function fatorParaMetros(api: IfcAPI, modelo: number) {
  const PREFIXO: Record<string, number> = { MILLI: 0.001, CENTI: 0.01, DECI: 0.1, KILO: 1000 };
  const si = api.GetLineIDsWithType(modelo, IFCSIUNIT);
  for (let i = 0; i < si.size(); i++) {
    const u = api.GetLine(modelo, si.get(i)) as {
      UnitType?: { value?: string };
      Prefix?: { value?: string } | null;
    };
    if (u.UnitType?.value === "LENGTHUNIT") return PREFIXO[u.Prefix?.value ?? ""] ?? 1;
  }
  const conv = api.GetLineIDsWithType(modelo, IFCCONVERSIONBASEDUNIT);
  for (let i = 0; i < conv.size(); i++) {
    const u = api.GetLine(modelo, conv.get(i)) as {
      UnitType?: { value?: string };
      Name?: { value?: string };
    };
    if (u.UnitType?.value === "LENGTHUNIT")
      return /inch/i.test(u.Name?.value ?? "") ? 0.0254 : 0.3048;
  }
  return 1;
}

async function lerPavimentos(bytes: Uint8Array): Promise<PavimentoLido[]> {
  const api = new IfcAPI();
  api.SetWasmPath(wasm(), true);
  await api.Init(undefined, true);
  const modelo = api.OpenModel(bytes);
  try {
    const fator = fatorParaMetros(api, modelo);
    const ids = api.GetLineIDsWithType(modelo, IFCBUILDINGSTOREY);
    const r: PavimentoLido[] = [];
    for (let i = 0; i < ids.size(); i++) {
      const id = ids.get(i);
      const l = api.GetLine(modelo, id) as {
        GlobalId?: { value?: string };
        Name?: { value?: string };
        LongName?: { value?: string };
        Elevation?: { value?: number };
      };
      const el = Number(l.Elevation?.value);
      r.push({
        localId: id,
        globalId: String(l.GlobalId?.value ?? ""),
        nome: String(l.Name?.value ?? l.LongName?.value ?? "").trim(),
        elevacao: Number.isFinite(el) ? Math.round(el * fator * 1000) / 1000 : null,
      });
    }
    return r;
  } finally {
    api.CloseModel(modelo);
  }
}

self.onmessage = async (e: MessageEvent<Pedido>) => {
  try {
    const bytes = new Uint8Array(e.data.bytes);
    const importer = new IfcImporter();
    importer.wasm = { absolute: true, path: wasm() };
    let ultima = -1;
    const frag = await importer.process({
      bytes,
      progressCallback: (p) => {
        const f = Math.round(p * 95) / 100; // os últimos 5% são a leitura dos pavimentos
        if (f !== ultima) {
          ultima = f;
          enviar({ tipo: "progresso", fracao: f });
        }
      },
    });
    let pavimentos: PavimentoLido[] = [];
    try {
      pavimentos = await lerPavimentos(bytes);
    } catch {
      /* sem pavimentos: o casamento fica para fazer à mão */
    }
    enviar({ tipo: "progresso", fracao: 1 });
    const copia = frag.slice().buffer;
    enviar({ tipo: "pronto", frag: copia, pavimentos }, [copia]);
  } catch (err) {
    enviar({ tipo: "erro", mensagem: err instanceof Error ? err.message : String(err) });
  }
};
