import { useEffect, useState } from "react";
import { Crosshair, MapPin, Search } from "lucide-react";
import { geocodificar, lerLocalizacao, salvarLocalizacao } from "@/lib/clima-store";
import { textoDaCoordenada, type LugarGeo } from "@/lib/clima";
import { lerNumero } from "@/lib/importar-cronograma";

// Localização do empreendimento (para a previsão do tempo e o clima do Diário de Obra): buscar pela
// cidade ou endereço, usar o GPS do celular ou digitar as coordenadas.
export function LocalizacaoEmpreendimento({
  empreendimentoId,
  podeEditar,
}: {
  empreendimentoId: string;
  podeEditar: boolean;
}) {
  const [atual, setAtual] = useState<Awaited<ReturnType<typeof lerLocalizacao>>>(null);
  const [editando, setEditando] = useState(false);
  const [v, setV] = useState({ cidade: "", uf: "", lat: "", lon: "" });
  const [busca, setBusca] = useState("");
  const [lugares, setLugares] = useState<LugarGeo[]>([]);
  const [msg, setMsg] = useState("");
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    lerLocalizacao(empreendimentoId)
      .then(setAtual)
      .catch(() => undefined);
  }, [empreendimentoId]);

  const abrir = () => {
    setV({
      cidade: atual?.cidade ?? "",
      uf: atual?.uf ?? "",
      lat:
        atual?.latitude === null || atual?.latitude === undefined
          ? ""
          : String(atual.latitude).replace(".", ","),
      lon:
        atual?.longitude === null || atual?.longitude === undefined
          ? ""
          : String(atual.longitude).replace(".", ","),
    });
    setMsg("");
    setEditando(true);
  };
  const lat = v.lat.trim() ? lerNumero(v.lat) : null;
  const lon = v.lon.trim() ? lerNumero(v.lon) : null;
  const coordOk =
    (lat === null && lon === null) ||
    (lat !== null &&
      lon !== null &&
      !Number.isNaN(lat) &&
      !Number.isNaN(lon) &&
      Math.abs(lat) <= 90 &&
      Math.abs(lon) <= 180);

  return (
    <section className="obra-card space-y-3 p-4" aria-labelledby="t-local">
      <h2 id="t-local" className="flex items-center gap-2 font-extrabold text-obra-grafite">
        <MapPin className="h-5 w-5" aria-hidden /> Localização
      </h2>
      {atual?.latitude !== null && atual?.latitude !== undefined && atual.longitude !== null ? (
        <p className="text-sm text-obra-grafite">
          <strong>
            {[atual.cidade, atual.uf].filter(Boolean).join(" / ") || "Ponto definido"}
          </strong>
          <span className="block text-xs text-obra-suave">
            {textoDaCoordenada(atual.latitude, atual.longitude)}
          </span>
        </p>
      ) : (
        <p className="text-sm text-obra-suave">
          Sem localização: a previsão do tempo e o clima do Diário de Obra precisam dela.
        </p>
      )}
      {podeEditar && !editando && (
        <button type="button" className="obra-btn-claro w-full" onClick={abrir}>
          {atual?.latitude !== null && atual?.latitude !== undefined
            ? "Alterar localização"
            : "Definir localização"}
        </button>
      )}
      {editando && (
        <div className="space-y-3 rounded-2xl bg-obra-fundo p-3">
          <div className="flex gap-2">
            <label className="block min-w-0 flex-1">
              <span className="sr-only">Buscar cidade ou endereço</span>
              <input
                className="obra-input"
                placeholder="Buscar cidade (ex.: Campinas)"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
              />
            </label>
            <button
              type="button"
              className="obra-icone-btn bg-obra-card"
              aria-label="Buscar"
              disabled={busca.trim().length < 2}
              onClick={async () => {
                setMsg("");
                try {
                  const l = await geocodificar(busca);
                  setLugares(l);
                  if (!l.length) setMsg("Nenhum lugar encontrado. Tente só o nome da cidade.");
                } catch (e) {
                  setMsg(
                    e instanceof Error ? e.message : "Busca indisponível: digite as coordenadas.",
                  );
                }
              }}
            >
              <Search className="h-5 w-5" aria-hidden />
            </button>
          </div>
          {lugares.length > 0 && (
            <ul className="divide-y divide-obra-borda rounded-2xl border border-obra-borda bg-obra-card">
              {lugares.map((l, k) => (
                <li key={k}>
                  <button
                    type="button"
                    className="flex min-h-11 w-full flex-col items-start px-3 py-2 text-left text-sm hover:bg-obra-fundo"
                    onClick={() => {
                      setV({
                        cidade: l.nome,
                        uf: l.uf,
                        lat: String(l.latitude).replace(".", ","),
                        lon: String(l.longitude).replace(".", ","),
                      });
                      setLugares([]);
                    }}
                  >
                    <span className="font-bold text-obra-grafite">
                      {l.nome} / {l.uf}
                    </span>
                    <span className="text-xs text-obra-suave">
                      {textoDaCoordenada(l.latitude, l.longitude)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            className="obra-btn-claro w-full text-sm"
            onClick={() => {
              if (!("geolocation" in navigator))
                return setMsg("Este aparelho não informa a localização.");
              setMsg("Obtendo a localização do aparelho…");
              navigator.geolocation.getCurrentPosition(
                (p) => {
                  setV((x) => ({
                    ...x,
                    lat: p.coords.latitude.toFixed(6).replace(".", ","),
                    lon: p.coords.longitude.toFixed(6).replace(".", ","),
                  }));
                  setMsg("Localização do aparelho usada. Confira a cidade e a UF.");
                },
                () =>
                  setMsg("Não foi possível usar a localização (permissão negada ou sem sinal)."),
                { enableHighAccuracy: true, timeout: 15000 },
              );
            }}
          >
            <Crosshair className="h-4 w-4" aria-hidden /> Usar minha localização
          </button>
          <div className="grid grid-cols-[1fr_4.5rem] gap-2">
            <label className="block">
              <span className="obra-label">Cidade</span>
              <input
                className="obra-input"
                value={v.cidade}
                onChange={(e) => setV({ ...v, cidade: e.target.value })}
              />
            </label>
            <label className="block">
              <span className="obra-label">UF</span>
              <input
                className="obra-input uppercase"
                maxLength={2}
                value={v.uf}
                onChange={(e) =>
                  setV({ ...v, uf: e.target.value.toUpperCase().replace(/[^A-Z]/g, "") })
                }
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="obra-label">Latitude</span>
              <input
                className="obra-input tabular-nums"
                inputMode="decimal"
                placeholder="-22,905560"
                value={v.lat}
                onChange={(e) => setV({ ...v, lat: e.target.value })}
              />
            </label>
            <label className="block">
              <span className="obra-label">Longitude</span>
              <input
                className="obra-input tabular-nums"
                inputMode="decimal"
                placeholder="-47,060830"
                value={v.lon}
                onChange={(e) => setV({ ...v, lon: e.target.value })}
              />
            </label>
          </div>
          {lat !== null && lon !== null && coordOk && (
            <p className="text-sm text-obra-grafite" role="status">
              Ponto: <strong>{[v.cidade, v.uf].filter(Boolean).join(" / ") || "sem cidade"}</strong>{" "}
              · {textoDaCoordenada(lat, lon)}
            </p>
          )}
          {!coordOk && (
            <p className="text-sm text-obra-nc">
              Informe latitude e longitude válidas (ou deixe as duas em branco).
            </p>
          )}
          {msg && <p className="text-sm text-obra-grafite">{msg}</p>}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="obra-btn-claro" onClick={() => setEditando(false)}>
              Cancelar
            </button>
            <button
              type="button"
              className="obra-btn"
              disabled={!coordOk || ocupado || (v.uf !== "" && v.uf.length !== 2)}
              onClick={async () => {
                setOcupado(true);
                try {
                  await salvarLocalizacao(empreendimentoId, {
                    latitude: lat,
                    longitude: lon,
                    cidade: v.cidade,
                    uf: v.uf,
                  });
                  setAtual(await lerLocalizacao(empreendimentoId));
                  setEditando(false);
                } catch {
                  setMsg("Não foi possível salvar a localização.");
                } finally {
                  setOcupado(false);
                }
              }}
            >
              Salvar localização
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
