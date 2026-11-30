import { createFileRoute, redirect } from "@tanstack/react-router";

// Endereço antigo: /nova → /at/novo (mantém ?id= da edição).
export const Route = createFileRoute("/nova")({
  validateSearch: (s: Record<string, unknown>): { id?: string } =>
    typeof s["id"] === "string" ? { id: s["id"] } : {},
  beforeLoad: ({ search }) => {
    throw redirect({ to: "/at/novo", search, replace: true });
  },
});
