import { useEffect, useState, type ReactNode } from "react";
import { useLocation, useNavigate, useRouterState } from "@tanstack/react-router";
import { getSession, isPublicPath, onSessionChange, type FieldSession } from "@/lib/field-auth";
import { AppShell } from "@/components/AppShell";
import { AdminShell } from "@/components/admin/AdminShell";

// A sessão do Supabase fica no navegador, então a checagem só acontece no cliente.
// Até lá, páginas protegidas não aparecem (evita mostrar conteúdo e depois redirecionar).
export function AuthGate({ children }: { children: ReactNode }) {
  const { pathname, href } = useLocation();
  const navigate = useNavigate();
  // Numa navegação, o endereço muda antes da tela: decidir pela página que ainda está
  // desenhada evita mostrar uma tela logada sem a moldura (ex.: "/" indo para "/login").
  const telaAtual = useRouterState({ select: (s) => (s.resolvedLocation ?? s.location).pathname });
  const isPublic = isPublicPath(telaAtual);
  // undefined = ainda verificando; null = sem login
  const [session, setSession] = useState<FieldSession | null | undefined>(undefined);

  useEffect(() => {
    let active = true;
    getSession().then((s) => active && setSession(s));
    const stop = onSessionChange((s) => setSession(s));
    return () => {
      active = false;
      stop();
    };
  }, []);

  useEffect(() => {
    if (session === null && !isPublicPath(pathname)) {
      navigate({ to: "/login", search: { redirect: href }, replace: true });
    }
  }, [session, pathname, href, navigate]);

  if (isPublic) return <>{children}</>;
  if (!session) return null;
  // painel do administrador master: layout próprio, fora da moldura das obras
  if (telaAtual === "/admin" || telaAtual.startsWith("/admin/"))
    return <AdminShell session={session}>{children}</AdminShell>;
  return <AppShell session={session}>{children}</AppShell>;
}
