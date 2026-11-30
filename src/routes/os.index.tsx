import { createFileRoute, redirect } from "@tanstack/react-router";

// Endereço antigo: /os → /at (o módulo OS virou AT — Assistência Técnica).
export const Route = createFileRoute("/os/")({
  beforeLoad: () => {
    throw redirect({ to: "/at", replace: true });
  },
});
