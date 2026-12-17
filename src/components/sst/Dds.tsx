// DDS (diálogo diário de segurança): tema da biblioteca ou livre, data, duração, lista de presença
// (marcar os trabalhadores ou ler o QR do crachá), foto do grupo. Aparece sozinho no RDO do dia.
import { useCallback, useEffect, useMemo, useState } from "react";
import { FileText, Plus, QrCode, Trash2, Users, X } from "lucide-react";
import { listarEmpreiteiros } from "@/lib/configuracoes-store";
import { listarPessoasSup } from "@/lib/suprimentos-store";
import { baixarArquivo } from "@/lib/pdf";
import { usePerfil } from "@/components/PerfilContext";
import {
  AreaSelecao,
  BarraSelecao,
  BotaoSelecionar,
  ConfirmarExclusao,
  ItemSelecionavel,
} from "@/components/Selecao";
import { useSelecao } from "@/lib/selecao";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { LeitorCodigo } from "@/components/estoque/LeitorCodigo";
import { dataBr, hojeLocal } from "@/lib/last-planner";
import { gestorSst, trabalhadorDoQr } from "@/lib/sst";
import {
  apagarDds,
  apagarVariosDds,
  enviarArquivoSst,
  listarDds,
  listarTemasDds,
  listarTrabalhadores,
  salvarDds,
  urlsArquivosSst,
  type Dds as DdsT,
  type TemaDdsRow,
  type Trabalhador,
} from "@/lib/sst-store";
import { SemObra, SeloSituacao } from "./comum";

export function Dds() {
  const { atual } = useEmpreendimentos();
  const perfil = usePerfil();
  const selecao = useSelecao();
  const [excluir, setExcluir] = useState<string[] | null>(null);
  const [lista, setLista] = useState<DdsT[] | null>(null);
  const [temas, setTemas] = useState<TemaDdsRow[]>([]);
  const [trabs, setTrabs] = useState<Trabalhador[]>([]);
  const [fotos, setFotos] = useState<Record<string, string>>({});
  const [aberto, setAberto] = useState<string | "novo" | null>(null);
  const [aviso, setAviso] = useState("");
  const [erro, setErro] = useState("");
  const obra = atual?.id ?? null;
  const carregar = useCallback(async () => {
    if (!obra) return;
    try {
      const [l, t, w] = await Promise.all([
        listarDds(obra),
        listarTemasDds(),
        listarTrabalhadores(),
      ]);
      setLista(l);
      setTemas(t);
      setTrabs(w.filter((x) => x.obras.includes(obra) && x.ativo));
      setFotos(
        await urlsArquivosSst(l.map((d) => d.foto_path).filter((x): x is string => !!x)).catch(
          () => ({}),
        ),
      );
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao carregar.");
    }
  }, [obra]);
  useEffect(() => {
    void carregar();
  }, [carregar]);
  if (!obra) return <SemObra />;
  const hoje = hojeLocal();
  const mes = hoje.slice(0, 7);
  const doMes = (lista ?? []).filter((d) => d.data.startsWith(mes));
  const sel = aberto && aberto !== "novo" ? (lista ?? []).find((d) => d.id === aberto) : null;
  // Segurança do Trabalho, ou quem conduziu o DDS (regra do banco)
  const pode = (d: DdsT) => gestorSst(perfil.papel) || d.responsavel_id === perfil.id;
  const selecionaveis = (lista ?? []).filter(pode).map((d) => d.id);
  return (
    <div className="space-y-2">
      <div className="obra-card flex flex-wrap items-center gap-2 p-3">
        <p className="min-w-0 flex-1 text-sm">
          <b>{doMes.length}</b> DDS no mês · {doMes.reduce((s, d) => s + d.presentes.length, 0)}{" "}
          participações
          {(lista ?? []).some((d) => d.data === hoje)
            ? " · hoje já teve"
            : " · hoje ainda não teve"}
        </p>
        {selecionaveis.length > 0 && <BotaoSelecionar selecao={selecao} className="min-h-12" />}
        <button type="button" className="obra-btn min-h-12 px-4" onClick={() => setAberto("novo")}>
          <Plus className="h-5 w-5" aria-hidden /> DDS
        </button>
      </div>
      <BarraSelecao
        selecao={selecao}
        selecionaveis={selecionaveis}
        onExcluir={() => setExcluir([...selecao.ids])}
      />
      {aviso && (
        <p role="status" className="obra-aviso">
          {aviso}
        </p>
      )}
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {lista === null ? (
        <p className="obra-card p-4 text-sm text-obra-suave">Carregando…</p>
      ) : !lista.length ? (
        <p className="obra-card p-4 text-sm text-obra-suave">Nenhum DDS registrado nesta obra.</p>
      ) : (
        <AreaSelecao selecao={selecao} habilitado={selecionaveis.length > 0}>
          <ul className="space-y-2">
            {lista.map((d) => (
              <ItemSelecionavel
                key={d.id}
                selecao={selecao}
                id={d.id}
                rotulo={`DDS ${d.tema} · ${dataBr(d.data)}`}
                podeExcluir={pode(d)}
                onExcluir={() => setExcluir([d.id])}
              >
                <button
                  type="button"
                  className={`obra-card flex w-full items-center gap-3 p-3 text-left hover:border-obra-laranja ${pode(d) && !selecao.ativo ? "pr-14" : ""}`}
                  onClick={() => setAberto(d.id)}
                >
                  {d.foto_path && fotos[d.foto_path] ? (
                    <img
                      src={fotos[d.foto_path]}
                      alt=""
                      className="h-14 w-14 shrink-0 rounded-xl object-cover"
                    />
                  ) : (
                    <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-obra-fundo">
                      <Users className="h-6 w-6 text-obra-suave" aria-hidden />
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block break-words font-bold text-obra-grafite [overflow-wrap:anywhere]">
                      {d.tema}
                    </span>
                    <span className="text-xs text-obra-suave">
                      {dataBr(d.data)} · {d.duracao_min} min · {d.presentes.length}{" "}
                      {d.presentes.length === 1 ? "presente" : "presentes"}
                    </span>
                  </span>
                </button>
              </ItemSelecionavel>
            ))}
          </ul>
        </AreaSelecao>
      )}
      {excluir && (
        <ConfirmarExclusao
          titulo={excluir.length === 1 ? "Excluir este DDS?" : `Excluir ${excluir.length} DDS?`}
          texto="A lista de presença e a foto do grupo são apagadas junto."
          quantidade={excluir.length}
          excluir={() => apagarVariosDds(excluir)}
          onCancelar={() => setExcluir(null)}
          onFeito={(m) => {
            setExcluir(null);
            setAviso(m);
            selecao.sair();
            void carregar();
          }}
        />
      )}
      {aberto && (
        <EditorDds
          key={aberto}
          dds={sel ?? null}
          obra={obra}
          temas={temas}
          trabs={trabs}
          foto={sel?.foto_path ? (fotos[sel.foto_path] ?? null) : null}
          onFechar={() => setAberto(null)}
          onMudou={async (msg) => {
            setAviso(msg);
            setAberto(null);
            await carregar();
          }}
        />
      )}
    </div>
  );
}

function EditorDds({
  dds,
  obra,
  temas,
  trabs,
  foto,
  onFechar,
  onMudou,
}: {
  dds: DdsT | null;
  obra: string;
  temas: TemaDdsRow[];
  trabs: Trabalhador[];
  foto: string | null;
  onFechar: () => void;
  onMudou: (msg: string) => Promise<void>;
}) {
  const perfil = usePerfil();
  const { atual } = useEmpreendimentos();
  const pode = !dds || gestorSst(perfil.papel) || dds.responsavel_id === perfil.id;
  const [data, setData] = useState(dds?.data ?? hojeLocal());
  const [temaId, setTemaId] = useState(dds?.tema_id ?? "");
  const [tema, setTema] = useState(dds?.tema ?? "");
  const [conteudo, setConteudo] = useState(dds?.conteudo ?? "");
  const [duracao, setDuracao] = useState(String(dds?.duracao_min ?? 10));
  const [obs, setObs] = useState(dds?.observacao ?? "");
  const [presentes, setPresentes] = useState<string[]>(dds?.presentes ?? []);
  const [novaFoto, setNovaFoto] = useState<File | null>(null);
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState("");
  const [ok, setOk] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const porId = useMemo(() => new Map(trabs.map((t) => [t.id, t])), [trabs]);
  const escolherTema = (id: string) => {
    setTemaId(id);
    const t = temas.find((x) => x.id === id);
    if (t) {
      setTema(t.titulo);
      setConteudo(t.conteudo);
    }
  };
  const marcar = (id: string, on: boolean) =>
    setPresentes((p) => (on ? [...new Set([...p, id])] : p.filter((x) => x !== id)));
  const salvar = async () => {
    if (!tema.trim()) return setErro("Escolha ou escreva o tema.");
    setOcupado(true);
    setErro("");
    try {
      const foto_path = novaFoto
        ? await enviarArquivoSst({
            empresaId: perfil.empresaId,
            obraId: obra,
            pasta: "dds",
            arquivo: novaFoto,
          })
        : undefined;
      await salvarDds(
        dds?.id ?? null,
        {
          empreendimento_id: obra,
          data,
          tema: tema.trim(),
          tema_id: temaId || null,
          conteudo: conteudo.trim(),
          duracao_min: Math.min(240, Math.max(1, Number(duracao) || 10)),
          observacao: obs.trim(),
          ...(foto_path ? { foto_path } : {}),
        },
        presentes,
      );
      await onMudou(
        `DDS de ${dataBr(data)} salvo com ${presentes.length} presente(s). Ele aparece no RDO do dia.`,
      );
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível salvar.");
      setOcupado(false);
    }
  };
  return (
    <div className="no-print fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label="DDS">
      <button
        type="button"
        className="absolute inset-0 hidden bg-obra-grafite/40 sm:block"
        aria-label="Fechar"
        onClick={onFechar}
      />
      <div className="absolute inset-0 overflow-y-auto bg-obra-card sm:inset-y-0 sm:left-auto sm:right-0 sm:w-[34rem] sm:shadow-obra">
        <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-obra-borda bg-obra-card px-4 py-2">
          <h2 className="min-w-0 flex-1 truncate font-extrabold text-obra-grafite">
            {dds ? dds.tema : "Novo DDS"}
          </h2>
          <button type="button" className="obra-icone-btn" aria-label="Fechar" onClick={onFechar}>
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <div className="space-y-4 p-4 pb-28">
          {foto && !novaFoto && (
            <img
              src={foto}
              alt="Foto do grupo"
              className="max-h-56 w-full rounded-xl object-cover"
            />
          )}
          <div className="grid grid-cols-2 gap-2">
            <label className="obra-label">
              Data
              <input
                type="date"
                className="obra-input mt-1"
                value={data}
                disabled={!pode}
                onChange={(e) => setData(e.target.value)}
              />
            </label>
            <label className="obra-label">
              Duração (min)
              <input
                className="obra-input mt-1"
                inputMode="numeric"
                value={duracao}
                disabled={!pode}
                onChange={(e) => setDuracao(e.target.value.replace(/\D/g, ""))}
              />
            </label>
          </div>
          <label className="obra-label">
            Tema da biblioteca
            <select
              className="obra-input mt-1"
              value={temaId}
              disabled={!pode}
              onChange={(e) => escolherTema(e.target.value)}
            >
              <option value="">Tema livre</option>
              {temas.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.titulo}
                  {t.nr ? ` (${t.nr})` : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="obra-label">
            Tema
            <input
              className="obra-input mt-1"
              value={tema}
              disabled={!pode}
              onChange={(e) => setTema(e.target.value)}
            />
          </label>
          <label className="obra-label">
            O que foi falado
            <textarea
              className="obra-input mt-1 min-h-20"
              value={conteudo}
              disabled={!pode}
              onChange={(e) => setConteudo(e.target.value)}
            />
          </label>
          <section className="space-y-2" aria-label="Presença">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="flex-1 font-extrabold text-obra-grafite">
                Presença ({presentes.length}/{trabs.length})
              </h3>
              {pode && (
                <>
                  <button
                    type="button"
                    className="obra-btn-claro min-h-11 px-3 text-sm"
                    onClick={() => setLendo(true)}
                  >
                    <QrCode className="h-4 w-4" aria-hidden /> Ler crachá
                  </button>
                  <button
                    type="button"
                    className="obra-link min-h-11 text-sm"
                    onClick={() => setPresentes(trabs.map((t) => t.id))}
                  >
                    Todos
                  </button>
                </>
              )}
            </div>
            {ok && (
              <p role="status" className="text-sm font-bold text-obra-ok">
                {ok}
              </p>
            )}
            {!trabs.length ? (
              <p className="text-sm text-obra-suave">Nenhum trabalhador ativo nesta obra.</p>
            ) : (
              <ul className="space-y-1">
                {trabs.map((t) => (
                  <li key={t.id}>
                    <label className="flex min-h-11 items-center gap-2 rounded-xl bg-obra-fundo px-2 text-sm">
                      <input
                        type="checkbox"
                        className="h-5 w-5"
                        disabled={!pode}
                        checked={presentes.includes(t.id)}
                        onChange={(e) => marcar(t.id, e.target.checked)}
                      />
                      <span className="min-w-0 flex-1 truncate">
                        {t.nome} <span className="text-obra-suave">· {t.funcao}</span>
                      </span>
                      {t.situacao !== "apto" && <SeloSituacao s={t.situacao} />}
                    </label>
                  </li>
                ))}
              </ul>
            )}
            {presentes.some((id) => porId.get(id)?.situacao === "bloqueado") && (
              <p className="rounded-xl bg-obra-nc-fundo p-2 text-xs font-bold text-obra-nc">
                Há trabalhador bloqueado na presença: ASO ou treinamento vencido. Avise a Segurança
                do Trabalho.
              </p>
            )}
          </section>
          {pode && (
            <label className="obra-btn-claro flex min-h-11 cursor-pointer items-center justify-center text-sm">
              {novaFoto ? `Foto: ${novaFoto.name}` : "Foto do grupo"}
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => setNovaFoto(e.target.files?.[0] ?? null)}
              />
            </label>
          )}
          <label className="obra-label">
            Observação
            <input
              className="obra-input mt-1"
              value={obs}
              disabled={!pode}
              onChange={(e) => setObs(e.target.value)}
            />
          </label>
          {dds && (
            <button
              type="button"
              className="obra-btn-claro min-h-11 px-3 text-sm"
              onClick={() =>
                void (async () => {
                  const [{ pdfDds }, emps, pessoas] = await Promise.all([
                    import("@/lib/sst-pdf"),
                    listarEmpreiteiros().catch(() => []),
                    listarPessoasSup().catch(() => []),
                  ]);
                  const blob = await pdfDds({
                    empresa: perfil.empresaNome,
                    obra: atual?.nome ?? "",
                    dds,
                    responsavel: pessoas.find((p) => p.id === dds.responsavel_id)?.nome ?? "",
                    presentes: dds.presentes
                      .map((id) => porId.get(id))
                      .filter((t): t is Trabalhador => !!t)
                      .map((t) => ({
                        nome: t.nome,
                        funcao: t.funcao,
                        empresa: t.empreiteiro_id
                          ? (emps.find((e) => e.id === t.empreiteiro_id)?.nome ?? "")
                          : "Própria",
                      })),
                    foto,
                  });
                  baixarArquivo(blob, `DDS-${dds.data}.pdf`);
                })().catch((e: unknown) =>
                  setErro(e instanceof Error ? e.message : "Não foi possível gerar o PDF."),
                )
              }
            >
              <FileText className="h-4 w-4" aria-hidden /> Lista de presença (PDF)
            </button>
          )}
          {erro && (
            <p role="alert" className="obra-alerta-erro">
              {erro}
            </p>
          )}
        </div>
        {pode && (
          <div className="fixed inset-x-0 bottom-0 flex gap-2 border-t border-obra-borda bg-obra-card p-3 sm:left-auto sm:w-[34rem]">
            <button
              type="button"
              className="obra-btn min-h-12 flex-1"
              disabled={ocupado}
              onClick={() => void salvar()}
            >
              {ocupado ? "Salvando…" : "Salvar DDS"}
            </button>
            {dds && (
              <button
                type="button"
                className="obra-btn-claro min-h-12 px-3 text-obra-nc"
                aria-label="Apagar DDS"
                onClick={() => {
                  if (window.confirm("Apagar este DDS?"))
                    void apagarDds(dds.id).then(() => onMudou("DDS apagado."));
                }}
              >
                <Trash2 className="h-5 w-5" aria-hidden />
              </button>
            )}
          </div>
        )}
      </div>
      {lendo && (
        <LeitorCodigo
          onFechar={() => setLendo(false)}
          onLer={(c) => {
            setLendo(false);
            const id = trabalhadorDoQr(c);
            const t = id ? porId.get(id) : undefined;
            if (!t) return setErro("Crachá não reconhecido ou trabalhador não é desta obra.");
            setErro("");
            marcar(t.id, true);
            setOk(`${t.nome} presente.`);
          }}
        />
      )}
    </div>
  );
}
