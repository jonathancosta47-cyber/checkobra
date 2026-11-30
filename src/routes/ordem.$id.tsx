import { createFileRoute, redirect } from "@tanstack/react-router";

// Endereço antigo: /ordem/$id → /at/$id.
export const Route = createFileRoute("/ordem/$id")({
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/at/$id", params, replace: true });
  },
});
