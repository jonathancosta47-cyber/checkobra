// Seleção em listas (hook) e as mensagens da exclusão em lote (pura, testada).
import { useState } from "react";

export function useSelecao() {
  const [ativo, setAtivo] = useState(false);
  const [ids, setIds] = useState<Set<string>>(new Set());
  return {
    ativo,
    ids,
    iniciar: () => setAtivo(true),
    sair: () => {
      setAtivo(false);
      setIds(new Set());
    },
    alternar: (id: string) =>
      setIds((s) => {
        const n = new Set(s);
        if (n.has(id)) n.delete(id);
        else n.add(id);
        return n;
      }),
    definir: (lista: string[]) => setIds(new Set(lista)),
  };
}
export type Selecao = ReturnType<typeof useSelecao>;

export function resultadoExclusao(pedidos: number, apagados: number) {
  if (apagados >= pedidos)
    return {
      erro: "",
      mensagem: pedidos === 1 ? "Excluído." : `${pedidos} itens excluídos.`,
    };
  const faltam = pedidos - apagados;
  const quais = faltam === 1 ? "1 item não foi excluído" : `${faltam} itens não foram excluídos`;
  return {
    erro: `${apagados ? `${apagados} excluído${apagados === 1 ? "" : "s"}; ` : ""}${quais} (sem permissão ou já apagado${faltam === 1 ? "" : "s"}).`,
    mensagem: "",
  };
}
