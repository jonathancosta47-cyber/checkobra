import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { AuthGate } from "@/components/AuthGate";
import { ehErroDeVersao, recarregarParaVersaoNova } from "@/lib/atualizacao";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-obra-fundo px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-extrabold text-obra-grafite">404</h1>
        <h2 className="mt-4 text-xl font-extrabold text-obra-grafite">Página não encontrada</h2>
        <p className="mt-2 text-sm text-obra-suave">O endereço não existe ou mudou de lugar.</p>
        <div className="mt-6">
          <Link to="/" className="obra-btn px-6">
            Ir para o início
          </Link>
        </div>
      </div>
    </div>
  );
}

// Erro numa tela. Se for o app antigo pedindo um pedaço de código que não existe mais (versão
// nova publicada com o app aberto em segundo plano), recarrega sozinho para pegar a versão nova.
function ErrorComponent({ error }: ErrorComponentProps) {
  const versao = ehErroDeVersao(error);
  useEffect(() => {
    if (versao) recarregarParaVersaoNova();
    else console.error(error);
  }, [versao, error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-obra-fundo px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-extrabold text-obra-grafite">
          {versao ? "Atualizando o CheckObra…" : "Esta tela não carregou"}
        </h1>
        <p className="mt-2 text-sm text-obra-suave">
          {versao
            ? "Saiu uma versão nova do app. Se não atualizar sozinho, toque em Tentar de novo."
            : "Algo deu errado. Tente de novo ou volte para o início."}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button type="button" onClick={() => window.location.reload()} className="obra-btn px-6">
            Tentar de novo
          </button>
          <a href="/" className="obra-btn-claro px-6">
            Ir para o início
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title: "CheckObra — Gestão inteligente de obras" },
      {
        name: "description",
        content:
          "Gestão inteligente de obras: diário, prazo, custo, qualidade, projetos, suprimentos e assistência técnica.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "theme-color", content: "#173D32" }, // verde da marca (manifest.webmanifest)
      { name: "apple-mobile-web-app-title", content: "CheckObra" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Carlito:wght@400;700&display=swap",
      },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/icones/apple-touch-icon.png" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  // versão nova publicada com o app aberto: o Vite avisa quando um pedaço antigo não carrega
  useEffect(() => {
    const preload = (e: Event) => {
      e.preventDefault();
      recarregarParaVersaoNova();
    };
    const rejeicao = (e: PromiseRejectionEvent) => {
      if (ehErroDeVersao(e.reason)) recarregarParaVersaoNova();
    };
    window.addEventListener("vite:preloadError", preload);
    window.addEventListener("unhandledrejection", rejeicao);
    return () => {
      window.removeEventListener("vite:preloadError", preload);
      window.removeEventListener("unhandledrejection", rejeicao);
    };
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <AuthGate>
        <Outlet />
      </AuthGate>
    </QueryClientProvider>
  );
}
