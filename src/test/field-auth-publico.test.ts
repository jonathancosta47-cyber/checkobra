import { describe, expect, it } from "vitest";
import { isPublicPath } from "@/lib/field-auth";

describe("páginas sem login", () => {
  it("login, senha e o acompanhamento do chamado pelo cliente; o resto pede login", () => {
    expect(isPublicPath("/login")).toBe(true);
    expect(isPublicPath("/entregas/senha/")).toBe(true);
    expect(isPublicPath("/acompanhar/abc123")).toBe(true);
    expect(isPublicPath("/acompanhar/")).toBe(false);
    expect(isPublicPath("/acompanhar")).toBe(false);
    expect(isPublicPath("/at")).toBe(false);
    expect(isPublicPath("/at/abc")).toBe(false);
    expect(isPublicPath("/")).toBe(false);
  });
});
