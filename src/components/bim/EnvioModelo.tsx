// Enviar IFC (admin/engenheiro): valida o arquivo, cria a revisão, envia o .ifc (retomável),
// converte em Fragments num Web Worker e envia o .frag. Se a conversão falhar, guarda o erro
// e permite tentar de novo (com o arquivo ainda aberto ou baixando o IFC já enviado).
// Plano B: se o IFC não couber no limite, oferece enviar só o modelo convertido (sem o original).
import { useRef, useState } from "react";
import { FileUp, X } from "lucide-react";
import { usePerfil } from "@/components/PerfilContext";
import {
  DISCIPLINAS,
  formatarTamanho,
  lerSchemaIfc,
  LIMITE_ENVIO as LIMITE,
  nomeSugerido,
  pareceIfc,
  progressoTotal,
  ROTULO_FASE,
  validarArquivoIfc,
  validarCompactado,
  avisoConversaoPesada,
  maiorIfcAceito,
  LimiteExcedido,
  oferecePlanoB,
  rotuloLimite,
  type Disciplina,
  type FaseEnvio,
} from "@/lib/bim";
import { atualizarModelo, criarModelo, enviarArquivo, type ModeloBim } from "@/lib/bim-store";
import { converterEEnviar, type Progresso } from "@/lib/bim-envio";
import { compactar } from "@/lib/bim-compactacao";

export function EnvioModelo({
  empreendimentoId,
  revisaoDe,
  onFim,
  onCancelar,
}: {
  empreendimentoId: string;
  revisaoDe?: { grupoId: string; nome: string; disciplina: string; proxima: string };
  onFim: () => void;
  onCancelar: () => void;
}) {
  const perfil = usePerfil();
  const entrada = useRef<HTMLInputElement>(null);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [schema, setSchema] = useState<string | null>(null);
  const [nome, setNome] = useState(revisaoDe?.nome ?? "");
  const [disciplina, setDisciplina] = useState<Disciplina>(
    (revisaoDe?.disciplina as Disciplina) ?? "arquitetura",
  );
  const [revisao, setRevisao] = useState(revisaoDe?.proxima ?? "R00");
  const [erro, setErro] = useState("");
  const [prog, setProg] = useState<Progresso | null>(null);
  const [modelo, setModelo] = useState<ModeloBim | null>(null);
  const [planoB, setPlanoB] = useState(false);
  const ocupado = !!prog && prog.fase !== "erro" && prog.fase !== "pronto";

  const escolher = async (f: File | undefined) => {
    setErro("");
    setArquivo(null);
    if (!f) return;
    const p = validarArquivoIfc(f.name, f.size, LIMITE);
    if (p) return setErro(p);
    const inicio = await f.slice(0, 4096).text();
    if (!pareceIfc(inicio))
      return setErro("O arquivo não parece um IFC válido (cabeçalho ISO-10303-21 ausente).");
    setSchema(lerSchemaIfc(inicio));
    setArquivo(f);
    if (!revisaoDe && !nome.trim()) setNome(nomeSugerido(f.name));
  };

  const enviar = async (semIfc = false) => {
    if (!arquivo) return;
    if (!nome.trim()) return setErro("Dê um nome ao modelo.");
    if (!revisao.trim()) return setErro("Informe a revisão.");
    setErro("");
    setPlanoB(false);
    try {
      setProg({ fase: "validando", fracao: 1 });
      const bytes = await arquivo.arrayBuffer();
      const m =
        modelo ??
        (await criarModelo({
          empreendimentoId,
          nome,
          disciplina,
          revisao,
          tamanho: arquivo.size,
          enviadoPor: perfil.id,
          ...(revisaoDe ? { grupoId: revisaoDe.grupoId } : {}),
        }));
      setModelo(m);
      let atual = m;
      if (semIfc) {
        // plano B: o IFC original não vai para o Supabase (arquivo_ifc_path fica nulo)
        atual = await atualizarModelo(m.id, {
          schema_ifc: (schema as "IFC2X3" | "IFC4" | "IFC4X3" | null) ?? null,
          status: "convertendo",
          mensagem_erro: "",
        });
        setModelo(atual);
      } else if (!m.arquivo_ifc_path) {
        setProg({ fase: "compactando", fracao: 0 });
        const gz = await compactar(arquivo);
        const problema = validarCompactado(gz.size, LIMITE);
        if (problema) throw new LimiteExcedido(problema, "app");
        const reducao = `${formatarTamanho(arquivo.size)} → ${formatarTamanho(gz.size)}`;
        setProg({ fase: "enviando_ifc", fracao: 0, mensagem: `IFC compactado: ${reducao}` });
        const caminho = await enviarArquivo(m, "ifc.gz", gz, (f) =>
          setProg({ fase: "enviando_ifc", fracao: f, mensagem: `IFC compactado: ${reducao}` }),
        );
        atual = await atualizarModelo(m.id, {
          arquivo_ifc_path: caminho,
          schema_ifc: (schema as "IFC2X3" | "IFC4" | "IFC4X3" | null) ?? null,
          status: "convertendo",
        });
        setModelo(atual);
      }
      await converterEEnviar(atual, bytes, setProg);
      onFim();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setProg({ fase: "erro", fracao: 0, mensagem: msg });
      if (!semIfc && oferecePlanoB(e)) setPlanoB(true);
      if (/duplicate|unique/i.test(msg)) setErro("Já existe essa revisão para este modelo.");
    }
  };

  const total = prog ? progressoTotal(prog.fase, prog.fracao) : 0;
  return (
    <section className="obra-card space-y-3 p-4" aria-label="Enviar IFC">
      <div className="flex items-center justify-between">
        <h2 className="font-extrabold text-obra-grafite">
          {revisaoDe ? `Nova revisão — ${revisaoDe.nome}` : "Enviar modelo IFC"}
        </h2>
        {!ocupado && (
          <button type="button" className="obra-icone-btn" aria-label="Fechar" onClick={onCancelar}>
            <X className="h-5 w-5" aria-hidden />
          </button>
        )}
      </div>
      <input
        ref={entrada}
        type="file"
        accept=".ifc"
        className="hidden"
        onChange={(e) => void escolher(e.target.files?.[0])}
      />
      <button
        type="button"
        className="obra-btn-claro w-full"
        disabled={ocupado || !!modelo}
        onClick={() => entrada.current?.click()}
      >
        <FileUp className="h-5 w-5" aria-hidden />
        {arquivo ? `${arquivo.name} · ${formatarTamanho(arquivo.size)}` : "Escolher arquivo .ifc"}
      </button>
      <p className="text-xs text-obra-suave">
        O IFC é compactado antes de enviar: cabem arquivos de até cerca de{" "}
        {formatarTamanho(maiorIfcAceito(LIMITE))}.{schema && ` Schema detectado: ${schema}.`}
      </p>
      <p className="text-xs text-obra-suave">{rotuloLimite(LIMITE)} (já compactado).</p>
      {arquivo && avisoConversaoPesada(arquivo.size) && (
        <p className="obra-aviso text-sm">{avisoConversaoPesada(arquivo.size)}</p>
      )}
      {!revisaoDe && (
        <>
          <label className="obra-label">
            Nome
            <input
              className="obra-input mt-1"
              value={nome}
              disabled={ocupado || !!modelo}
              onChange={(e) => setNome(e.target.value)}
            />
          </label>
          <label className="obra-label">
            Disciplina
            <select
              className="obra-input mt-1"
              value={disciplina}
              disabled={ocupado || !!modelo}
              onChange={(e) => setDisciplina(e.target.value as Disciplina)}
            >
              {DISCIPLINAS.map((d) => (
                <option key={d.v} value={d.v}>
                  {d.l}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      <label className="obra-label">
        Revisão
        <input
          className="obra-input mt-1"
          value={revisao}
          disabled={ocupado || !!modelo}
          onChange={(e) => setRevisao(e.target.value)}
        />
      </label>
      {prog && (
        <div className="space-y-1" role="status">
          <div className="flex justify-between text-sm font-bold text-obra-grafite">
            <span>{prog.fase === "erro" ? "Falhou" : ROTULO_FASE[prog.fase]}</span>
            {prog.fase !== "erro" && <span className="tabular-nums">{total}%</span>}
          </div>
          <div className="h-3 overflow-hidden rounded-full bg-obra-fundo">
            <div
              className={`h-full rounded-full transition-all ${prog.fase === "erro" ? "bg-obra-nc" : "bg-obra-destaque-forte"}`}
              style={{ width: `${prog.fase === "erro" ? 100 : total}%` }}
            />
          </div>
          {prog.mensagem && (
            <p className={`text-xs ${prog.fase === "erro" ? "text-obra-nc" : "text-obra-suave"}`}>
              {prog.mensagem}
            </p>
          )}
          {ocupado && <p className="text-xs text-obra-suave">Não feche esta tela até terminar.</p>}
        </div>
      )}
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      <button
        type="button"
        className="obra-btn w-full"
        disabled={!arquivo || ocupado}
        onClick={() => void enviar()}
      >
        {prog?.fase === "erro" ? "Tentar de novo" : ocupado ? "Enviando…" : "Enviar e converter"}
      </button>
      {planoB && !ocupado && (
        <div className="space-y-1">
          <button type="button" className="obra-btn-claro w-full" onClick={() => void enviar(true)}>
            Enviar só o modelo convertido (sem guardar o IFC original)
          </button>
          <p className="text-xs text-obra-suave">
            O modelo abre normalmente no 3D, mas o IFC original não poderá ser baixado nem
            convertido de novo por aqui.
          </p>
        </div>
      )}
    </section>
  );
}
