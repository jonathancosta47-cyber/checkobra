import { createFileRoute, redirect } from "@tanstack/react-router";

// Endereço antigo: /os/$id → /at/$id (links antigos e PDFs continuam funcionando).
export const Route = createFileRoute("/os/$id")({
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/at/$id", params, replace: true });
  },
});
