// Configurar o estoque: regras da obra (saldo negativo, reposição desligada/sugerida/automática,
// aprovação de requisições), almoxarifados (nome, responsável, ativo, Central da empresa), locais
// dentro do almoxarifado e quem é almoxarife (só o admin muda papéis).
import { useEffect, useState } from "react";
import { listarPessoasSup, type Pessoa } from "@/lib/suprimentos-store";
import { PAPEL_ROTULO } from "@/lib/fvs-db";
import {
  definirPapelAlmoxarife,
  salvarAlmoxarifado,
  salvarConfigEstoque,
  salvarLocal,
} from "@/lib/estoque-store";
import { nomeAlmox, podeGerir, type CtxEstoque } from "./contexto";

export function ConfigurarEstoque({ ctx }: { ctx: CtxEstoque }) {
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [msg, setMsg] = useState("");
  const admin = ctx.papel === "admin_empresa";
  const gestorSup = admin || ctx.papel === "suprimentos";
  const editaConfig = admin || ctx.papel === "engenheiro" || ctx.papel === "suprimentos";
  const almox = ctx.almox;
  const temCentral = ctx.almoxarifados.some((a) => a.empreendimento_id === null);
  useEffect(() => {
    listarPessoasSup()
      .then(setPessoas)
      .catch(() => undefined);
  }, []);

  const rodar = async (fn: () => Promise<unknown>, ok: string) => {
    setMsg("");
    try {
      await fn();
      await ctx.recarregar();
      setMsg(ok);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Não foi possível salvar.");
    }
  };

  return (
    <div className="space-y-3">
      {msg && (
        <p role="status" className="obra-aviso">
          {msg}
        </p>
      )}
      {almox?.empreendimento_id && ctx.config && (
        <section className="obra-card space-y-3 p-4">
          <h3 className="font-extrabold text-obra-grafite">
            Regras do estoque de {ctx.obras.get(almox.empreendimento_id) ?? "esta obra"}
          </h3>
          <fieldset disabled={!editaConfig} className="space-y-3">
            <label className="block">
              <span className="obra-label">Reposição quando o item chega ao ponto de pedido</span>
              <select
                className="field w-full"
                value={ctx.config.reposicao}
                onChange={(e) =>
                  void rodar(
                    () =>
                      salvarConfigEstoque(almox.empreendimento_id!, { reposicao: e.target.value }),
                    "Reposição atualizada.",
                  )
                }
              >
                <option value="sugerir">Só sugerir (aparece em Relatórios › Reposição)</option>
                <option value="automatica">
                  Automática (cria a demanda em “Nova demanda” e avisa por e-mail)
                </option>
                <option value="desligada">Desligada</option>
              </select>
            </label>
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-5 w-5"
                checked={ctx.config.permite_saldo_negativo}
                onChange={(e) =>
                  void rodar(
                    () =>
                      salvarConfigEstoque(almox.empreendimento_id!, {
                        permite_saldo_negativo: e.target.checked,
                      }),
                    "Regra de saldo atualizada.",
                  )
                }
              />
              Permitir saída com saldo negativo (com aviso; itens com lote nunca ficam negativos)
            </label>
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-5 w-5"
                checked={ctx.config.exige_aprovacao_requisicao}
                onChange={(e) =>
                  void rodar(
                    () =>
                      salvarConfigEstoque(almox.empreendimento_id!, {
                        exige_aprovacao_requisicao: e.target.checked,
                      }),
                    "Regra de requisição atualizada.",
                  )
                }
              />
              Requisições precisam de aprovação do engenheiro antes de serem atendidas
            </label>
          </fieldset>
        </section>
      )}

      <section className="obra-card space-y-3 p-4">
        <h3 className="font-extrabold text-obra-grafite">Almoxarifados</h3>
        <ul className="space-y-2">
          {ctx.almoxarifados.map((a) => (
            <LinhaAlmox
              key={a.id}
              nome={a.nome}
              titulo={nomeAlmox(a, ctx.obras)}
              responsavel={a.responsavel_id}
              ativo={a.ativo}
              pessoas={pessoas}
              podeEditar={podeGerir(ctx.papel, a) || (a.empreendimento_id === null && gestorSup)}
              onSalvar={(d) => void rodar(() => salvarAlmoxarifado(a.id, d), "Almoxarifado salvo.")}
            />
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          {gestorSup && !temCentral && (
            <button
              type="button"
              className="obra-btn-claro text-sm"
              onClick={() =>
                void rodar(
                  () => salvarAlmoxarifado(null, { nome: "Central", empreendimento_id: null }),
                  "Almoxarifado Central criado.",
                )
              }
            >
              Criar almoxarifado Central da empresa
            </button>
          )}
          {ctx.empreendimentoId && podeGerir(ctx.papel, almox) && (
            <button
              type="button"
              className="obra-btn-claro text-sm"
              onClick={() =>
                void rodar(
                  () =>
                    salvarAlmoxarifado(null, {
                      nome: "Almoxarifado 2",
                      empreendimento_id: ctx.empreendimentoId,
                    }),
                  "Almoxarifado criado. Renomeie acima.",
                )
              }
            >
              Outro almoxarifado nesta obra
            </button>
          )}
        </div>
      </section>

      {almox && (
        <Locais
          ctx={ctx}
          podeEditar={podeGerir(ctx.papel, almox)}
          onSalvar={(id, nome, ativo) =>
            void rodar(() => salvarLocal(id, almox.id, nome, ativo), "Local salvo.")
          }
        />
      )}

      {admin && (
        <section className="obra-card space-y-2 p-4">
          <h3 className="font-extrabold text-obra-grafite">Almoxarifes</h3>
          <p className="text-sm text-obra-suave">
            O almoxarife movimenta o estoque das obras em que é membro (adicione-o na equipe do
            empreendimento).
          </p>
          <ul className="divide-y divide-obra-borda">
            {pessoas
              .filter((p) => p.papel === "inspetor" || p.papel === "almoxarife")
              .map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                  <span>
                    <span className="font-bold text-obra-grafite">{p.nome}</span>{" "}
                    <span className="text-obra-suave">
                      {PAPEL_ROTULO[p.papel as keyof typeof PAPEL_ROTULO] ?? p.papel}
                    </span>
                  </span>
                  {p.id !== ctx.usuarioId && (
                    <button
                      type="button"
                      className="obra-btn-claro min-h-11 text-sm"
                      onClick={() =>
                        void rodar(async () => {
                          await definirPapelAlmoxarife(p.id, p.papel !== "almoxarife");
                          setPessoas(await listarPessoasSup());
                        }, "Papel atualizado.")
                      }
                    >
                      {p.papel === "almoxarife" ? "Tirar de almoxarife" : "Tornar almoxarife"}
                    </button>
                  )}
                </li>
              ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function LinhaAlmox({
  nome,
  titulo,
  responsavel,
  ativo,
  pessoas,
  podeEditar,
  onSalvar,
}: {
  nome: string;
  titulo: string;
  responsavel: string | null;
  ativo: boolean;
  pessoas: Pessoa[];
  podeEditar: boolean;
  onSalvar: (d: { nome?: string; responsavel_id?: string | null; ativo?: boolean }) => void;
}) {
  const [n, setN] = useState(nome);
  useEffect(() => setN(nome), [nome]);
  return (
    <li className="space-y-2 rounded-2xl bg-obra-fundo p-3">
      <p className="text-xs font-bold text-obra-suave">{titulo}</p>
      <fieldset disabled={!podeEditar} className="grid gap-2 sm:grid-cols-3">
        <input
          className="obra-input"
          aria-label="Nome do almoxarifado"
          value={n}
          onChange={(e) => setN(e.target.value)}
          onBlur={() => n.trim() && n !== nome && onSalvar({ nome: n.trim() })}
        />
        <select
          className="field w-full"
          aria-label="Responsável"
          value={responsavel ?? ""}
          onChange={(e) => onSalvar({ responsavel_id: e.target.value || null })}
        >
          <option value="">Sem responsável</option>
          {pessoas.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome}
            </option>
          ))}
        </select>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="h-5 w-5"
            checked={ativo}
            onChange={(e) => onSalvar({ ativo: e.target.checked })}
          />
          Ativo
        </label>
      </fieldset>
    </li>
  );
}

function Locais({
  ctx,
  podeEditar,
  onSalvar,
}: {
  ctx: CtxEstoque;
  podeEditar: boolean;
  onSalvar: (id: string | null, nome: string, ativo: boolean) => void;
}) {
  const [novo, setNovo] = useState("");
  const locais = ctx.locais.filter((l) => l.almoxarifado_id === ctx.almox?.id);
  return (
    <section className="obra-card space-y-2 p-4">
      <h3 className="font-extrabold text-obra-grafite">Locais em {ctx.almox?.nome}</h3>
      <p className="text-sm text-obra-suave">
        Ex.: “Container 1 › Prateleira B”, “Pátio”, “Baia de areia”. Opcional.
      </p>
      <ul className="divide-y divide-obra-borda">
        {locais.map((l) => (
          <li key={l.id} className="flex items-center justify-between gap-2 py-2 text-sm">
            <span className={l.ativo ? "" : "text-obra-suave line-through"}>{l.nome}</span>
            {podeEditar && (
              <button
                type="button"
                className="obra-link min-h-11"
                onClick={() => onSalvar(l.id, l.nome, !l.ativo)}
              >
                {l.ativo ? "Desativar" : "Ativar"}
              </button>
            )}
          </li>
        ))}
      </ul>
      {podeEditar && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!novo.trim()) return;
            onSalvar(null, novo.trim(), true);
            setNovo("");
          }}
        >
          <input
            className="obra-input flex-1"
            placeholder="Novo local"
            value={novo}
            onChange={(e) => setNovo(e.target.value)}
            aria-label="Novo local"
          />
          <button type="submit" className="obra-btn">
            Adicionar
          </button>
        </form>
      )}
    </section>
  );
}
