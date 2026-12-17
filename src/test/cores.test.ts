// Contraste dos pares de cores usados no app (WCAG AA): texto 4,5:1; ícones e texto grande 3:1.
import { describe, expect, it } from "vitest";
import { contraste, MARCA, STATUS } from "@/lib/cores";

const FUNDOS_STATUS = {
  ok: "#EEF7F1",
  info: "#E3EAFB",
  alerta: "#FDF3E6",
  erro: "#F9E5E5",
};

// [descrição, frente, fundo, mínimo]
export const PARES: [string, string, string, number][] = [
  ["Texto no fundo creme", MARCA.texto, MARCA.fundo, 4.5],
  ["Texto no card branco", MARCA.texto, MARCA.superficie, 4.5],
  ["Texto suave no fundo creme", MARCA.textoSuave, MARCA.fundo, 4.5],
  ["Texto suave no card branco", MARCA.textoSuave, MARCA.superficie, 4.5],
  ["Texto suave na coluna do Kanban", MARCA.textoSuave, MARCA.coluna, 4.5],
  ["Branco no verde (cabeçalho, barra)", "#FFFFFF", MARCA.verde, 4.5],
  ["Inativo da barra no verde", MARCA.sobreVerdeInativo, MARCA.verde, 4.5],
  ["Ativo da barra (dourado claro) no verde", MARCA.douradoClaro, MARCA.verde, 4.5],
  ["Ativo da barra no realce verde", MARCA.douradoClaro, MARCA.verdeClaro, 4.5],
  ["Branco no realce verde (hover)", "#FFFFFF", MARCA.verdeClaro, 4.5],
  ["Branco no bordô (botões)", "#FFFFFF", MARCA.bordo, 4.5],
  ["Branco no bordô escuro (hover)", "#FFFFFF", MARCA.bordoEscuro, 4.5],
  ["Bordô (links) no branco", MARCA.bordo, MARCA.superficie, 4.5],
  ["Bordô (links) no fundo creme", MARCA.bordo, MARCA.fundo, 4.5],
  ["Dourado texto no branco", MARCA.douradoTexto, MARCA.superficie, 4.5],
  ["Dourado (ícone/barrinha) no verde", MARCA.dourado, MARCA.verde, 3],
  ["Dourado escuro (barras e séries) no creme", MARCA.douradoTexto, MARCA.fundo, 3],
  ["Dourado escuro (barras) na trilha da barra", MARCA.douradoTexto, "#F4EEE1", 3],
  ["Verde (ícone) no dourado (logo)", MARCA.verde, MARCA.dourado, 3],
  ["Bordô (barra/série) no creme", MARCA.bordo, MARCA.fundo, 3],
  ["Verde (série) no creme", MARCA.verde, MARCA.fundo, 3],
  ["Borda de campo no branco", "#8C8578", MARCA.superficie, 3],
  ["Ok no fundo do ok", STATUS.ok, FUNDOS_STATUS.ok, 4.5],
  ["Info no fundo do info", STATUS.info, FUNDOS_STATUS.info, 4.5],
  ["Alerta no fundo do alerta", STATUS.alerta, FUNDOS_STATUS.alerta, 4.5],
  ["Erro no fundo do erro", STATUS.erro, FUNDOS_STATUS.erro, 4.5],
  ["Branco na barra de status ok (Gantt)", "#FFFFFF", STATUS.ok, 4.5],
  ["Branco na barra de status info", "#FFFFFF", STATUS.info, 4.5],
  ["Branco na barra de status alerta", "#FFFFFF", STATUS.alerta, 4.5],
  ["Branco na barra de status erro", "#FFFFFF", STATUS.erro, 4.5],
  ["Neutro no branco", STATUS.neutro, MARCA.superficie, 4.5],
];

describe("contraste da paleta", () => {
  it("calcula a razão WCAG (preto × branco = 21)", () => {
    expect(contraste("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
    expect(contraste("#FFFFFF", "#FFFFFF")).toBeCloseTo(1, 5);
  });
  it.each(PARES)("%s", (_d, frente, fundo, minimo) => {
    expect(contraste(frente, fundo)).toBeGreaterThanOrEqual(minimo);
  });
  it("dourado nunca é fundo de texto pequeno branco (reprova o AA)", () => {
    expect(contraste("#FFFFFF", MARCA.dourado)).toBeLessThan(3);
  });
});
