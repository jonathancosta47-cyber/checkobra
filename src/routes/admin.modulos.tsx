// Painel master › Módulos: catálogo, ligar/desligar na plataforma (ex.: beta) e a descrição
// exibida ao assinante.
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Secao } from "@/components/admin/comum";
import { atualizarModulo, listarModulosCatalogo, type ModuloRow } from "@/lib/assinatura-store";

export const Route = createFileRoute("/admin/modulos")({
  head: () => ({ meta: [{ title: "Módulos — Painel master" }] }),
  component: Modulos,
});

function Modulos() {
  const [lista, setLista] = useState<ModuloRow[]>([]);
  const [erro, setErro] = useState("");
  const carregar = () =>
    listarModulosCatalogo()
      .then(setLista)
      .catch((e: unknown) =>
        setErro(e instanceof Error ? e.message : "Não foi possível carregar."),
      );
  useEffect(() => {
    void carregar();
  }, []);
  const salvar = (chave: string, campos: Partial<ModuloRow>) =>
    atualizarModulo(chave, campos)
      .then(carregar)
      .catch((e: unknown) => setErro(e instanceof Error ? e.message : "Não foi possível salvar."));
  return (
    <Secao titulo="Catálogo de módulos">
      {erro && <p className="obra-alerta-erro">{erro}</p>}
      <p className="text-xs text-obra-suave">
        Desligar um módulo na plataforma tira o acesso de todos os assinantes (mesmo os que têm o
        módulo no plano). Os essenciais ficam sempre liberados.
      </p>
      <ul className="divide-y divide-obra-borda">
        {lista.map((m) => (
          <li
            key={m.chave}
            className="grid gap-2 py-3 md:grid-cols-[12rem_1fr_auto] md:items-center"
          >
            <div>
              <input
                className="field w-full text-sm font-bold"
                aria-label={`Nome de ${m.chave}`}
                defaultValue={m.nome}
                onBlur={(e) =>
                  e.target.value.trim() &&
                  e.target.value !== m.nome &&
                  void salvar(m.chave, { nome: e.target.value.trim() })
                }
              />
              <p className="mt-1 text-xs text-obra-suave">
                {m.chave} · {m.grupo}
                {m.essencial ? " · essencial" : ""}
              </p>
            </div>
            <input
              className="field w-full text-sm"
              aria-label={`Descrição de ${m.nome}`}
              defaultValue={m.descricao}
              onBlur={(e) =>
                e.target.value !== m.descricao &&
                void salvar(m.chave, { descricao: e.target.value })
              }
            />
            <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
              <input
                type="checkbox"
                className="h-5 w-5"
                disabled={m.essencial}
                checked={m.ativo_na_plataforma}
                onChange={(e) => void salvar(m.chave, { ativo_na_plataforma: e.target.checked })}
              />
              Ativo na plataforma
            </label>
          </li>
        ))}
      </ul>
    </Secao>
  );
}
