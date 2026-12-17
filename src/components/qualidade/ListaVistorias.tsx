// Lista de vistorias de entrega do empreendimento (painel, busca e filtros). Usada em /qualidade.
import { useEffect, useState } from "react";
import type { Empreendimento } from "@/lib/empreendimentos";
import { listarVistoriasComLocal, removeDeliveries } from "@/lib/delivery-store";
import { gerencia } from "@/lib/fvs-db";
import { usePerfil } from "@/components/PerfilContext";
import {
  AreaSelecao,
  BarraSelecao,
  BotaoSelecionar,
  ConfirmarExclusao,
} from "@/components/Selecao";
import { useSelecao } from "@/lib/selecao";
import { listarLocais } from "@/lib/empreendimentos-store";
import type { Local } from "@/lib/empreendimentos";
import { PainelVistorias } from "@/components/PainelVistorias";
import { pendingCount, type Delivery } from "@/lib/delivery";
import { filtrarVistorias, progressoVistoria, type FiltroPendencia } from "@/lib/modules";
import { BuscaCard, CardItem, Etiqueta, Pilulas, Vazio } from "@/components/modulos";

const FILTROS: { v: FiltroPendencia; l: string }[] = [
  { v: "todas", l: "Todas" },
  { v: "com", l: "Com pendências" },
  { v: "sem", l: "Sem pendências" },
];

export function ListaVistorias({
  emp,
  embutido = false,
}: {
  emp: Empreendimento;
  embutido?: boolean;
}) {
  const perfil = usePerfil();
  const selecao = useSelecao();
  const [excluir, setExcluir] = useState<string[] | null>(null);
  const [mensagem, setMensagem] = useState("");
  const [vistorias, setVistorias] = useState<
      { delivery: Delivery; localId: string | null; donoId: string | null }[]
    >([]),
    [locais, setLocais] = useState<Local[]>([]),
    [q, setQ] = useState(""),
    [pendencia, setPendencia] = useState<FiltroPendencia>("todas"),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true);
  const carregar = () =>
    Promise.all([listarVistoriasComLocal(emp.id), listarLocais([emp.id])])
      .then(([vs, ls]) => {
        setVistorias(vs);
        setLocais(ls);
      })
      .catch(() => setError("Não foi possível carregar as vistorias."))
      .finally(() => setLoading(false));
  useEffect(() => {
    void carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [emp.id]);
  const list = vistorias.map((v) => v.delivery);
  const lista = filtrarVistorias(list, { q, pendencia });
  // admin/engenheiro, ou quem criou a vistoria (regra do banco)
  const dono = new Map(vistorias.map((v) => [v.delivery.id, v.donoId]));
  const pode = (id: string) => gerencia(perfil.papel) || dono.get(id) === perfil.id;
  const selecionaveis = lista.map((d) => d.id).filter(pode);

  return (
    <div>
      <div className={`relative z-10 ${embutido ? "" : "-mt-7"}`}>
        {loading ? (
          <p role="status" className="obra-card p-4 text-center text-obra-suave">
            Carregando painel…
          </p>
        ) : (
          !error && <PainelVistorias locais={locais} vistorias={vistorias} />
        )}
      </div>
      <div className="mt-4">
        <BuscaCard
          label="Buscar vistorias"
          placeholder="Torre, apartamento ou cliente"
          value={q}
          onChange={setQ}
          sobreposto={false}
        />
      </div>
      <div className="mt-4 space-y-3">
        <Pilulas
          label="Filtrar por pendências"
          opcoes={FILTROS}
          valor={pendencia}
          onChange={setPendencia}
        />
      </div>
      {error && (
        <p role="alert" className="obra-alerta-erro mt-4">
          {error}
        </p>
      )}
      {loading ? (
        <p role="status" className="mt-6 text-center text-obra-suave">
          Carregando…
        </p>
      ) : (
        <>
          <div className="mb-3 mt-4 flex flex-wrap items-center gap-2">
            <p className="flex-1 text-sm font-bold text-obra-suave">
              {lista.length} de {list.length} vistorias
            </p>
            {list.length > 0 && <BotaoSelecionar selecao={selecao} />}
          </div>
          <BarraSelecao
            selecao={selecao}
            selecionaveis={selecionaveis}
            onExcluir={() => setExcluir([...selecao.ids])}
          />
          {mensagem && (
            <p role="status" className="obra-aviso my-3">
              {mensagem}
            </p>
          )}
          {lista.length === 0 ? (
            <Vazio
              modulo="vistorias"
              titulo={
                list.length ? "Nenhuma vistoria com esses filtros" : "Nenhuma vistoria de entrega"
              }
              texto={
                list.length
                  ? "Limpe a busca ou escolha outro filtro."
                  : "Toque no + para registrar a primeira."
              }
            />
          ) : (
            <AreaSelecao selecao={selecao} habilitado={selecionaveis.length > 0}>
              <ul className="mt-3 grid gap-4 sm:grid-cols-2">
                {lista.map((d) => {
                  const pend = pendingCount(d);
                  return (
                    <CardItem
                      key={d.id}
                      modulo="vistorias"
                      id={d.id}
                      foto={d.photos[0]}
                      numero={[d.unit.tower, d.unit.date].filter(Boolean).join(" · ") || undefined}
                      titulo={`${d.unit.development || "Empreendimento"} · Apto ${d.unit.apartment || "—"}`}
                      detalhe={d.unit.buyer || d.result || "Em vistoria"}
                      etiqueta={
                        pend ? (
                          <Etiqueta tom="nc">{pend} pendências</Etiqueta>
                        ) : (
                          <Etiqueta tom="ok">{d.result ? "Concluída" : "Sem pendências"}</Etiqueta>
                        )
                      }
                      progresso={progressoVistoria(d)}
                      selecao={selecao}
                      podeExcluir={pode(d.id)}
                      onExcluir={() => setExcluir([d.id])}
                    />
                  );
                })}
              </ul>
            </AreaSelecao>
          )}
        </>
      )}
      {excluir && (
        <ConfirmarExclusao
          titulo={
            excluir.length === 1 ? "Excluir esta vistoria?" : `Excluir ${excluir.length} vistorias?`
          }
          texto="Itens, pendências e fotos da vistoria são apagados junto."
          quantidade={excluir.length}
          excluir={() => removeDeliveries(excluir)}
          onCancelar={() => setExcluir(null)}
          onFeito={(m) => {
            setExcluir(null);
            setMensagem(m);
            selecao.sair();
            void carregar();
          }}
        />
      )}
    </div>
  );
}
