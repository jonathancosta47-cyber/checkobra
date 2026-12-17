// Lista de FVS do empreendimento (filtros por NC, status, obra, modelo e atividade). Usada em /qualidade.
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { excluirInspecao, listarInspecoes, listarModelos } from "@/lib/fvs-store";
import { usePerfil } from "@/components/PerfilContext";
import {
  AreaSelecao,
  BarraSelecao,
  BotaoSelecionar,
  ConfirmarExclusao,
} from "@/components/Selecao";
import { useSelecao } from "@/lib/selecao";
import { atividadePrincipal, modeloCobre } from "@/lib/fvs-planejamento";
import { agruparPorSequencia, rotuloAtividade } from "@/lib/sequenciamento";
import { gerencia, numeroFvs, podeExcluir, type InspecaoResumo } from "@/lib/fvs-db";
import type { Empreendimento } from "@/lib/empreendimentos";
import {
  filtrarFvs,
  modelosDasFvs,
  progressoFvs,
  type FiltroPendencia,
  type FiltroStatusFvs,
} from "@/lib/modules";
import { BuscaCard, CardItem, Etiqueta, Pilulas, SeletorFiltro, Vazio } from "@/components/modulos";

const FILTRO_NC: { v: FiltroPendencia; l: string }[] = [
  { v: "todas", l: "Todas" },
  { v: "com", l: "Com NC" },
  { v: "sem", l: "Sem NC" },
];
const FILTRO_STATUS: { v: FiltroStatusFvs; l: string }[] = [
  { v: "todas", l: "Qualquer status" },
  { v: "rascunho", l: "Em andamento" },
  { v: "concluida", l: "Concluídas" },
];

export function ListaFvs({
  emp,
  atividade,
  embutido = false,
}: {
  emp: Empreendimento;
  atividade?: string | undefined;
  embutido?: boolean;
}) {
  const perfil = usePerfil();
  const selecao = useSelecao();
  const [excluir, setExcluir] = useState<string[] | null>(null);
  const [mensagem, setMensagem] = useState("");
  const [list, setList] = useState<InspecaoResumo[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [q, setQ] = useState("");
  const [nc, setNc] = useState<FiltroPendencia>("todas");
  const [status, setStatus] = useState<FiltroStatusFvs>("todas");
  const [modelo, setModelo] = useState("");
  const [modelosDaAtividade, setModelosDaAtividade] = useState<Set<string> | null>(null);
  const [visao, setVisao] = useState<"lista" | "atividade">("lista");
  const [codigosDoModelo, setCodigosDoModelo] = useState<Map<string, string[]>>(new Map());

  useEffect(() => {
    listarInspecoes(emp.id)
      .then(setList)
      .catch(() => setErro("Não foi possível carregar as FVS."))
      .finally(() => setCarregando(false));
    listarModelos()
      .then((ms) => setCodigosDoModelo(new Map(ms.map((m) => [m.nome, m.codigos_sequencia ?? []]))))
      .catch(() => undefined);
    if (atividade)
      listarModelos()
        .then((ms) =>
          setModelosDaAtividade(
            new Set(ms.filter((m) => modeloCobre(m, atividade)).map((m) => m.nome)),
          ),
        )
        .catch(() => setModelosDaAtividade(new Set()));
  }, [emp.id, atividade]);
  const lista = filtrarFvs(list, { q, nc, status, modelo }).filter(
    (i) => !atividade || !modelosDaAtividade || modelosDaAtividade.has(i.modelo),
  );
  // admin/engenheiro, ou o próprio inspetor enquanto está em andamento (regra do banco)
  const pode = (i: InspecaoResumo) => podeExcluir(perfil, i);
  const selecionaveis = lista.filter(pode).map((i) => i.id);
  const recarregar = () =>
    listarInspecoes(emp.id)
      .then(setList)
      .catch(() => setErro("Não foi possível carregar as FVS."));
  // uma por vez: a regra do Storage confere a FVS antes de apagar as fotos
  const excluirVarias = async (ids: string[]) => {
    let n = 0;
    for (const id of ids) if (await excluirInspecao(id).catch(() => false)) n++;
    return n;
  };

  return (
    <>
      <BuscaCard
        sobreposto={!embutido}
        label="Buscar FVS"
        placeholder="Nº, modelo, obra ou local"
        value={q}
        onChange={setQ}
      />

      {atividade && (
        <div className="obra-card mt-4 flex items-center gap-3 border-l-4 border-obra-laranja p-3">
          <div className="min-w-0 flex-1 text-sm">
            <p className="text-xs font-bold text-obra-suave">FVS da atividade</p>
            <p className="font-extrabold text-obra-grafite">{rotuloAtividade(atividade)}</p>
          </div>
          <div className="flex shrink-0 flex-col gap-1">
            <Link
              to="/sequenciamento/$codigo"
              params={{ codigo: atividade }}
              className="obra-btn-claro text-sm"
            >
              Visão da atividade
            </Link>
            <Link to="/qualidade" search={{ aba: "fvs" }} className="obra-btn-claro text-sm">
              Ver todas
            </Link>
          </div>
        </div>
      )}

      <div className="mt-4 space-y-3">
        <Pilulas
          label="Filtrar por não conformidade"
          opcoes={FILTRO_NC}
          valor={nc}
          onChange={setNc}
        />
        <Pilulas
          label="Filtrar por status"
          opcoes={FILTRO_STATUS}
          valor={status}
          onChange={setStatus}
        />
        <SeletorFiltro
          label="Filtrar por modelo"
          todos="Todos os modelos"
          valor={modelo}
          onChange={setModelo}
          opcoes={modelosDasFvs(list)}
        />
      </div>

      {erro && (
        <p role="alert" className="obra-alerta-erro mt-4">
          {erro}
        </p>
      )}
      {carregando ? (
        <p role="status" className="mt-6 text-center text-obra-suave">
          Carregando…
        </p>
      ) : (
        <>
          <div className="mt-4">
            <Pilulas
              label="Visão das FVS"
              opcoes={[
                { v: "lista" as const, l: "Mais recentes" },
                { v: "atividade" as const, l: "Por atividade" },
              ]}
              valor={visao}
              onChange={setVisao}
            />
          </div>
          <div className="mb-3 mt-3 flex flex-wrap items-center gap-2">
            <p className="flex-1 text-sm font-bold text-obra-suave">
              {lista.length} de {list.length} fichas
            </p>
            {selecionaveis.length > 0 && <BotaoSelecionar selecao={selecao} />}
          </div>
          <BarraSelecao
            selecao={selecao}
            selecionaveis={selecionaveis}
            onExcluir={() => setExcluir([...selecao.ids])}
            aviso={
              gerencia(perfil.papel)
                ? undefined
                : "Você só pode excluir as suas FVS que ainda estão em andamento."
            }
          />
          {mensagem && (
            <p role="status" className="obra-aviso my-3">
              {mensagem}
            </p>
          )}
          <AreaSelecao selecao={selecao} habilitado={selecionaveis.length > 0}>
            {lista.length === 0 ? (
              <Vazio
                modulo="fvs"
                titulo={list.length ? "Nenhuma FVS com esses filtros" : "Nenhuma FVS ainda"}
                texto={
                  list.length
                    ? "Limpe a busca ou escolha outro filtro."
                    : "Toque no + para preencher a primeira."
                }
              />
            ) : visao === "atividade" ? (
              <div className="space-y-5">
                {(() => {
                  const g = agruparPorSequencia(lista, (i) =>
                    atividadePrincipal(codigosDoModelo.get(i.modelo)),
                  );
                  const cards = (xs: typeof lista) => (
                    <ul className="grid gap-4 sm:grid-cols-2">
                      {xs.map((i) => (
                        <CardItem
                          key={i.id}
                          modulo="fvs"
                          id={i.id}
                          numero={`${numeroFvs(i.numero)} · ${new Date(i.criadaEm).toLocaleDateString("pt-BR")}`}
                          titulo={i.modelo || "Sem modelo"}
                          detalhe={i.local || "—"}
                          etiqueta={
                            i.nc ? (
                              <Etiqueta tom="nc">{i.nc} NC</Etiqueta>
                            ) : i.status === "rascunho" ? (
                              <Etiqueta tom="andamento">Em andamento</Etiqueta>
                            ) : (
                              <Etiqueta tom="ok">Conforme</Etiqueta>
                            )
                          }
                          progresso={progressoFvs(i)}
                          selecao={selecao}
                          podeExcluir={pode(i)}
                          onExcluir={() => setExcluir([i.id])}
                        />
                      ))}
                    </ul>
                  );
                  return (
                    <>
                      {g.grupos.map((f) => (
                        <section key={f.frente} className="space-y-3" aria-label={f.nome}>
                          <h2 className="text-base font-extrabold text-obra-grafite">{f.nome}</h2>
                          {f.atividades.map((a) => (
                            <div key={a.codigo} className="space-y-2">
                              <p className="text-sm font-bold text-obra-suave">
                                {a.nome} ({a.itens.length})
                              </p>
                              {cards(a.itens)}
                            </div>
                          ))}
                        </section>
                      ))}
                      {g.semAtividade.length > 0 && (
                        <section className="space-y-2" aria-label="Sem atividade">
                          <h2 className="text-base font-extrabold text-obra-grafite">
                            Modelos sem atividade
                          </h2>
                          {cards(g.semAtividade)}
                        </section>
                      )}
                    </>
                  );
                })()}
              </div>
            ) : (
              <ul className="grid gap-4 sm:grid-cols-2">
                {lista.map((i) => (
                  <CardItem
                    key={i.id}
                    modulo="fvs"
                    id={i.id}
                    numero={`${numeroFvs(i.numero)} · ${new Date(i.criadaEm).toLocaleDateString("pt-BR")}`}
                    titulo={i.modelo || "Sem modelo"}
                    detalhe={i.local || "—"}
                    etiqueta={
                      i.nc ? (
                        <Etiqueta tom="nc">{i.nc} NC</Etiqueta>
                      ) : i.status === "rascunho" ? (
                        <Etiqueta tom="andamento">Em andamento</Etiqueta>
                      ) : (
                        <Etiqueta tom="ok">Conforme</Etiqueta>
                      )
                    }
                    progresso={progressoFvs(i)}
                    selecao={selecao}
                    podeExcluir={pode(i)}
                    onExcluir={() => setExcluir([i.id])}
                  />
                ))}
              </ul>
            )}
          </AreaSelecao>
        </>
      )}
      {excluir && (
        <ConfirmarExclusao
          titulo={excluir.length === 1 ? "Excluir esta FVS?" : `Excluir ${excluir.length} FVS?`}
          texto="Itens, fotos, assinaturas e o PDF salvo são apagados junto."
          quantidade={excluir.length}
          excluir={() => excluirVarias(excluir)}
          onCancelar={() => setExcluir(null)}
          onFeito={(m) => {
            setExcluir(null);
            setMensagem(m);
            selecao.sair();
            void recarregar();
          }}
        />
      )}
    </>
  );
}
