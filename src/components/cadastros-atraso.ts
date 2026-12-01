// Listas usadas nos campos de atraso: causas em uso, empreiteiros e equipe da empresa; e incluir
// uma causa nova na hora (admin/engenheiro: entra na lista da empresa).
import { useCallback, useEffect, useMemo, useState } from "react";
import { listarEmpreiteiros } from "@/lib/configuracoes-store";
import { listarPessoas } from "@/lib/assistencia-store";
import { criarCausas, listarCausas } from "@/lib/reuniao-store";
import {
  causasEmUso,
  causasPadrao,
  normalizarCausa,
  type CausaCadastro,
  type Nomes,
} from "@/lib/reuniao-semanal";

export interface Cadastros {
  causas: string[];
  empreiteiros: { id: string; nome: string }[];
  pessoas: { id: string; nome: string }[];
  // grava a causa na lista da empresa (a primeira vez grava também a lista padrão)
  incluirCausa?: (nome: string) => Promise<void>;
}

export function useCadastrosAtraso(): Cadastros & { nomes: Nomes } {
  const [cadastro, setCadastro] = useState<CausaCadastro[]>([]);
  const [empreiteiros, setEmpreiteiros] = useState<Cadastros["empreiteiros"]>([]);
  const [pessoas, setPessoas] = useState<Cadastros["pessoas"]>([]);
  useEffect(() => {
    listarCausas()
      .then(setCadastro)
      .catch(() => undefined);
    listarEmpreiteiros()
      .then((l) => setEmpreiteiros(l.map((e) => ({ id: e.id, nome: e.nome }))))
      .catch(() => undefined);
    listarPessoas()
      .then((l) => setPessoas(l.map((p) => ({ id: p.id, nome: p.nome }))))
      .catch(() => undefined);
  }, []);

  const incluirCausa = useCallback(
    async (nome: string) => {
      if (!cadastro.length) await criarCausas(causasPadrao());
      const ordem = cadastro.length
        ? Math.max(...cadastro.map((c) => c.ordem))
        : causasPadrao().length;
      await criarCausas([normalizarCausa(nome)], ordem + 1);
      setCadastro(await listarCausas());
    },
    [cadastro],
  );

  const nomes = useMemo<Nomes>(
    () => ({
      empreiteiro: (id) => empreiteiros.find((e) => e.id === id)?.nome,
      usuario: (id) => pessoas.find((p) => p.id === id)?.nome,
    }),
    [empreiteiros, pessoas],
  );
  const causas = useMemo(() => causasEmUso(cadastro), [cadastro]);
  return { causas, empreiteiros, pessoas, incluirCausa, nomes };
}
