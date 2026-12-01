// Conferir o casamento dos pavimentos do IFC com a estrutura do empreendimento (admin/engenheiro).
// Sugere pelo nome e pela ordem de elevação; se a estrutura ainda não tem pavimentos, oferece
// "Criar estrutura a partir do IFC" (com confirmação).
import { useCallback, useEffect, useMemo, useState } from "react";
import { Building2, Wand2 } from "lucide-react";
import {
  listarPavimentosBim,
  salvarPavimentosBim,
  type ModeloBim,
  type PavimentoBim,
} from "@/lib/bim-store";
import { adicionarLocal, listarLocais } from "@/lib/empreendimentos-store";
import { pavimentosParaCriar, sugerirCasamento } from "@/lib/bim-estrutura";
import type { Local } from "@/lib/empreendimentos";

export function PavimentosModelo({
  modelo,
  onFechar,
}: {
  modelo: ModeloBim;
  onFechar: () => void;
}) {
  const [pavs, setPavs] = useState<PavimentoBim[] | null>(null);
  const [locais, setLocais] = useState<Local[]>([]);
  const [escolha, setEscolha] = useState<Record<string, string>>({}); // pavimento bim → local
  const [torre, setTorre] = useState<string>("");
  const [criar, setCriar] = useState<{ torreNome: string } | null>(null);
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    const [p, l] = await Promise.all([
      listarPavimentosBim(modelo.id),
      listarLocais([modelo.empreendimento_id]),
    ]);
    setPavs([...p].sort((a, b) => Number(b.elevacao ?? 0) - Number(a.elevacao ?? 0)));
    setLocais(l);
    setEscolha(Object.fromEntries(p.map((x) => [x.id, x.local_id ?? ""])));
    const torres = l.filter((x) => x.tipo === "torre");
    const daLigacao = l.find((x) => p.some((pp) => pp.local_id === x.id))?.pai_id;
    setTorre((t) => t || daLigacao || torres[0]?.id || "");
  }, [modelo.id, modelo.empreendimento_id]);
  useEffect(() => {
    carregar().catch(() =>
      setMsg({ tipo: "erro", texto: "Não foi possível carregar os pavimentos." }),
    );
  }, [carregar]);

  const torres = locais.filter((l) => l.tipo === "torre").sort((a, b) => a.ordem - b.ordem);
  const opcoes = useMemo(
    () =>
      locais
        .filter((l) => l.tipo === "pavimento" && (torres.length === 0 || l.pai_id === torre))
        .sort((a, b) => a.ordem - b.ordem),
    [locais, torre, torres.length],
  );

  const sugerir = () => {
    if (!pavs) return;
    const s = sugerirCasamento(
      pavs.map((p) => ({
        localId: p.storey_local_id,
        nome: p.nome_ifc,
        elevacao: p.elevacao === null ? null : Number(p.elevacao),
      })),
      opcoes.map((o) => ({ id: o.id, nome: o.nome, ordem: o.ordem })),
    );
    const porStorey = new Map(s.map((c) => [c.storeyLocalId, c.localId]));
    setEscolha(Object.fromEntries(pavs.map((p) => [p.id, porStorey.get(p.storey_local_id) ?? ""])));
  };

  const salvar = async (mapa = escolha) => {
    if (!pavs) return;
    setOcupado(true);
    setMsg(null);
    try {
      await salvarPavimentosBim(
        modelo.id,
        pavs.map((p) => ({
          storey_local_id: p.storey_local_id,
          global_id: p.global_id,
          nome_ifc: p.nome_ifc,
          elevacao: p.elevacao === null ? null : Number(p.elevacao),
          local_id: mapa[p.id] || null,
        })),
      );
      setMsg({ tipo: "ok", texto: "Pavimentos ligados." });
      await carregar();
    } catch {
      setMsg({ tipo: "erro", texto: "Não foi possível salvar. Verifique a internet." });
    } finally {
      setOcupado(false);
    }
  };

  const criarEstrutura = async () => {
    if (!pavs || !criar) return;
    setOcupado(true);
    setMsg(null);
    try {
      let paiId = torre || null;
      if (!paiId) {
        const t = await adicionarLocal({
          empreendimentoId: modelo.empreendimento_id,
          paiId: null,
          tipo: "torre",
          nome: criar.torreNome.trim() || "Torre",
          ordem: torres.length + 1,
        });
        paiId = t.id;
        setTorre(t.id);
      }
      const novos = pavimentosParaCriar(
        pavs.map((p) => ({
          localId: p.storey_local_id,
          nome: p.nome_ifc,
          elevacao: p.elevacao === null ? null : Number(p.elevacao),
        })),
      );
      const mapa: Record<string, string> = {};
      for (const n of novos) {
        const l = await adicionarLocal({
          empreendimentoId: modelo.empreendimento_id,
          paiId,
          tipo: "pavimento",
          nome: n.nome,
          ordem: n.ordem,
        });
        const p = pavs.find((x) => x.storey_local_id === n.storeyLocalId);
        if (p) mapa[p.id] = l.id;
      }
      setCriar(null);
      await salvar(mapa);
      setMsg({
        tipo: "ok",
        texto: `${novos.length} pavimentos criados na estrutura e ligados ao modelo.`,
      });
    } catch {
      setMsg({ tipo: "erro", texto: "Não foi possível criar a estrutura. Verifique a internet." });
    } finally {
      setOcupado(false);
    }
  };

  if (!pavs)
    return <p className="text-sm text-obra-suave">{msg?.texto ?? "Carregando pavimentos…"}</p>;
  const ligados = pavs.filter((p) => escolha[p.id]).length;

  return (
    <div className="space-y-3 rounded-2xl bg-obra-fundo p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-extrabold text-obra-grafite">Pavimentos do modelo</h3>
        <button type="button" className="obra-link text-sm" onClick={onFechar}>
          Fechar
        </button>
      </div>
      {pavs.length === 0 ? (
        <p className="text-sm text-obra-suave">
          O IFC não trouxe pavimentos (IfcBuildingStorey). Converta de novo ou confira a exportação.
        </p>
      ) : (
        <>
          <p className="text-xs text-obra-suave">
            Confira a qual pavimento da estrutura cada pavimento do IFC corresponde. {ligados} de{" "}
            {pavs.length} ligados.
          </p>
          {torres.length > 1 && (
            <label className="obra-label">
              Torre deste modelo
              <select
                className="obra-input mt-1"
                value={torre}
                onChange={(e) => setTorre(e.target.value)}
              >
                {torres.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nome}
                  </option>
                ))}
              </select>
            </label>
          )}
          {opcoes.length === 0 ? (
            criar ? (
              <div className="space-y-2 rounded-xl bg-obra-card p-3">
                <p className="text-sm text-obra-grafite">
                  Serão criados {pavs.length} pavimentos{!torre ? " numa torre nova" : ""}, na ordem
                  da elevação:{" "}
                  <b>
                    {pavimentosParaCriar(
                      pavs.map((p) => ({
                        localId: p.storey_local_id,
                        nome: p.nome_ifc,
                        elevacao: Number(p.elevacao ?? 0),
                      })),
                    )
                      .map((n) => n.nome)
                      .join(", ")}
                  </b>
                  .
                </p>
                {!torre && (
                  <label className="obra-label">
                    Nome da torre
                    <input
                      className="obra-input mt-1"
                      value={criar.torreNome}
                      onChange={(e) => setCriar({ torreNome: e.target.value })}
                    />
                  </label>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    className="obra-btn-claro text-sm"
                    onClick={() => setCriar(null)}
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    className="obra-btn text-sm"
                    disabled={ocupado}
                    onClick={() => void criarEstrutura()}
                  >
                    Criar pavimentos
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-sm text-obra-grafite">
                  {torres.length
                    ? "Esta torre ainda não tem pavimentos."
                    : "O empreendimento ainda não tem estrutura."}
                </p>
                <button
                  type="button"
                  className="obra-btn-claro w-full text-sm"
                  onClick={() => setCriar({ torreNome: "Torre" })}
                >
                  <Building2 className="h-4 w-4" aria-hidden /> Criar estrutura a partir do IFC
                </button>
              </div>
            )
          ) : (
            <>
              <ul className="space-y-2">
                {pavs.map((p) => (
                  <li key={p.id} className="grid grid-cols-[1fr_1.2fr] items-center gap-2">
                    <span className="min-w-0 text-sm">
                      <span className="block truncate font-bold text-obra-grafite">
                        {p.nome_ifc || `Pavimento #${p.storey_local_id}`}
                      </span>
                      <span className="text-xs text-obra-suave">
                        elevação{" "}
                        {p.elevacao === null
                          ? "—"
                          : `${Number(p.elevacao).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} m`}
                      </span>
                    </span>
                    <select
                      className="obra-input"
                      aria-label={`Pavimento da estrutura para ${p.nome_ifc}`}
                      value={escolha[p.id] ?? ""}
                      onChange={(e) => setEscolha({ ...escolha, [p.id]: e.target.value })}
                    >
                      <option value="">Nenhum</option>
                      {opcoes.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.nome}
                        </option>
                      ))}
                    </select>
                  </li>
                ))}
              </ul>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" className="obra-btn-claro text-sm" onClick={sugerir}>
                  <Wand2 className="h-4 w-4" aria-hidden /> Sugerir
                </button>
                <button
                  type="button"
                  className="obra-btn text-sm"
                  disabled={ocupado}
                  onClick={() => void salvar()}
                >
                  Salvar
                </button>
              </div>
            </>
          )}
        </>
      )}
      {msg && (
        <p
          role={msg.tipo === "erro" ? "alert" : "status"}
          className={msg.tipo === "erro" ? "obra-alerta-erro" : "obra-aviso"}
        >
          {msg.texto}
        </p>
      )}
    </div>
  );
}
