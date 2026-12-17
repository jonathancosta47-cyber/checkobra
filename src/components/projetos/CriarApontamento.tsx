// "Criar apontamento" a partir do elemento selecionado no visualizador BIM ou de uma marcação no
// visualizador de PDF: cria um cartão do tipo apontamento na 1ª lista do quadro escolhido (de
// preferência um quadro de Compatibilização), com os vínculos recebidos (modelo e GlobalId, ou
// revisão, página e marcação do PDF).
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { usePerfil } from "@/components/PerfilContext";
import { PRIORIDADES, porOrdem, PASSO_ORDEM, type Prioridade } from "@/lib/projetos";
import {
  carregarQuadro,
  criarCartao,
  listarQuadros,
  type CamposCartao,
  type Quadro,
} from "@/lib/projetos-store";

export function CriarApontamento({
  empreendimentoId,
  tituloSugerido,
  descricao,
  vinculo,
  onCriado,
}: {
  empreendimentoId: string;
  tituloSugerido: string;
  descricao: string;
  vinculo: CamposCartao;
  onCriado?: (cartao: { id: string; quadro_id: string }) => void;
}) {
  const perfil = usePerfil();
  const [quadros, setQuadros] = useState<Quadro[] | null>(null);
  const [quadroId, setQuadroId] = useState("");
  const [titulo, setTitulo] = useState(tituloSugerido);
  const [prioridade, setPrioridade] = useState<Prioridade>("media");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [criado, setCriado] = useState<{ quadro: string; cartao: string } | null>(null);

  useEffect(() => {
    listarQuadros(empreendimentoId)
      .then((qs) => {
        const ativos = qs.filter((q) => !q.arquivado);
        setQuadros(ativos);
        setQuadroId((ativos.find((q) => q.modelo === "compatibilizacao") ?? ativos[0])?.id ?? "");
      })
      .catch(() => setErro("Não foi possível carregar os quadros de projeto."));
  }, [empreendimentoId]);

  const criar = async () => {
    if (!titulo.trim() || !quadroId) return;
    setSalvando(true);
    setErro("");
    try {
      const d = await carregarQuadro(quadroId);
      const lista = d ? [...d.listas].sort(porOrdem)[0] : undefined;
      if (!d || !lista) throw new Error("O quadro não tem listas.");
      const naLista = d.cartoes.filter((c) => c.lista_id === lista.id);
      const c = await criarCartao({
        empreendimento_id: empreendimentoId,
        quadro_id: quadroId,
        lista_id: lista.id,
        titulo,
        descricao,
        ordem: naLista.length
          ? Math.min(...naLista.map((x) => x.ordem)) - PASSO_ORDEM
          : PASSO_ORDEM,
        ...vinculo,
        tipo: "apontamento",
        prioridade,
        criado_por: perfil.id,
      });
      setCriado({ quadro: quadroId, cartao: c.id });
      onCriado?.({ id: c.id, quadro_id: quadroId });
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível criar o apontamento.");
    } finally {
      setSalvando(false);
    }
  };

  if (criado)
    return (
      <div className="space-y-2 rounded-xl bg-obra-ok-fundo p-3 text-sm">
        <p className="font-bold text-obra-ok">Apontamento criado.</p>
        <Link
          to="/projetos/$quadroId"
          params={{ quadroId: criado.quadro }}
          search={{ cartao: criado.cartao }}
          className="obra-btn-claro min-h-11 w-full text-sm"
        >
          Abrir o cartão
        </Link>
      </div>
    );
  if (quadros === null)
    return <p className="text-xs text-obra-suave">{erro || "Carregando quadros…"}</p>;
  if (!quadros.length)
    return (
      <p className="rounded-xl bg-obra-fundo p-3 text-xs text-obra-suave">
        Nenhum quadro de projetos neste empreendimento.{" "}
        <Link to="/projetos" className="font-bold text-obra-acao underline">
          Criar um quadro
        </Link>
      </p>
    );
  return (
    <div className="space-y-2 rounded-xl bg-obra-fundo p-3">
      <label className="obra-label text-xs">
        Quadro
        <select
          className="obra-input mt-1 text-sm"
          value={quadroId}
          onChange={(e) => setQuadroId(e.target.value)}
        >
          {quadros.map((q) => (
            <option key={q.id} value={q.id}>
              {q.nome}
            </option>
          ))}
        </select>
      </label>
      <label className="obra-label text-xs">
        Título
        <input
          className="obra-input mt-1 text-sm"
          value={titulo}
          maxLength={200}
          onChange={(e) => setTitulo(e.target.value)}
        />
      </label>
      <label className="obra-label text-xs">
        Prioridade
        <select
          className="obra-input mt-1 text-sm"
          value={prioridade}
          onChange={(e) => setPrioridade(e.target.value as Prioridade)}
        >
          {PRIORIDADES.map((p) => (
            <option key={p.v} value={p.v}>
              {p.l}
            </option>
          ))}
        </select>
      </label>
      {erro && <p className="text-xs text-obra-nc">{erro}</p>}
      <button
        type="button"
        className="obra-btn min-h-11 w-full text-sm"
        disabled={salvando || !titulo.trim() || !quadroId}
        onClick={() => void criar()}
      >
        {salvando ? "Criando…" : "Criar apontamento"}
      </button>
    </div>
  );
}
