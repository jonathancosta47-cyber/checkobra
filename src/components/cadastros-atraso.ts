// Listas usadas nos campos de atraso: causas em uso, empreiteiros e equipe da empresa.
import { useEffect, useState } from "react";
import { listarEmpreiteiros } from "@/lib/configuracoes-store";
import { listarPessoas } from "@/lib/assistencia-store";
import { listarCausas } from "@/lib/reuniao-store";
import { causasEmUso, type Nomes } from "@/lib/reuniao-semanal";

export interface Cadastros {
  causas: string[];
  empreiteiros: { id: string; nome: string }[];
  pessoas: { id: string; nome: string }[];
}

export function useCadastrosAtraso(): Cadastros & { nomes: Nomes } {
  const [c, setC] = useState<Cadastros>({ causas: causasEmUso([]), empreiteiros: [], pessoas: [] });
  useEffect(() => {
    Promise.all([
      listarCausas().catch(() => []),
      listarEmpreiteiros().catch(() => []),
      listarPessoas().catch(() => []),
    ]).then(([causas, emps, pessoas]) =>
      setC({
        causas: causasEmUso(causas),
        empreiteiros: emps.map((e) => ({ id: e.id, nome: e.nome })),
        pessoas: pessoas.map((p) => ({ id: p.id, nome: p.nome })),
      }),
    );
  }, []);
  return {
    ...c,
    nomes: {
      empreiteiro: (id) => c.empreiteiros.find((e) => e.id === id)?.nome,
      usuario: (id) => c.pessoas.find((p) => p.id === id)?.nome,
    },
  };
}
