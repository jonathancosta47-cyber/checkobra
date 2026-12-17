// Layout do painel do administrador master (/admin): fora do AppShell das obras. A tela só abre
// para quem passa em eh_admin_master(); mesmo assim, toda escrita é conferida no banco.
import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "@tanstack/react-router";
import { ArrowLeft, LogOut, ShieldCheck } from "lucide-react";
import { signOut, type FieldSession } from "@/lib/field-auth";
import { souMaster } from "@/lib/assinatura-store";

const MENU = [
  { to: "/admin", rotulo: "Visão geral" },
  { to: "/admin/assinantes", rotulo: "Assinantes" },
  { to: "/admin/planos", rotulo: "Planos" },
  { to: "/admin/modulos", rotulo: "Módulos" },
  { to: "/admin/configuracoes", rotulo: "Plataforma" },
  { to: "/admin/auditoria", rotulo: "Auditoria" },
] as const;

export function AdminShell({ session, children }: { session: FieldSession; children: ReactNode }) {
  const { pathname } = useLocation();
  const [master, setMaster] = useState<boolean | null>(null);
  useEffect(() => {
    void souMaster().then(setMaster);
  }, [session.userId]);
  const ativo = (to: string) =>
    to === "/admin" ? pathname.replace(/\/+$/, "") === "/admin" : pathname.startsWith(to);
  return (
    <div className="min-h-dvh bg-obra-fundo">
      <header className="bg-obra-marca text-white">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <ShieldCheck className="h-6 w-6 text-obra-dourado" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="font-extrabold leading-tight">CheckObra · Painel master</p>
            <p className="truncate text-xs opacity-75">{session.email}</p>
          </div>
          <a
            href="/"
            className="flex min-h-11 items-center gap-1 rounded-xl px-3 text-sm font-bold hover:bg-white/10"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden /> App
          </a>
          <button
            type="button"
            className="flex min-h-11 items-center rounded-xl px-3 hover:bg-white/10"
            aria-label="Sair"
            onClick={() => void signOut()}
          >
            <LogOut className="h-5 w-5" aria-hidden />
          </button>
        </div>
        {master && (
          <nav
            className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-2 pb-2"
            aria-label="Painel master"
          >
            {MENU.map((m) => (
              <Link
                key={m.to}
                to={m.to}
                className={`flex min-h-11 shrink-0 items-center rounded-xl px-3 text-sm font-bold ${
                  ativo(m.to)
                    ? "bg-obra-verde-claro text-obra-dourado-claro shadow-[inset_0_-3px_0_var(--obra-dourado)]"
                    : "text-white/80 hover:bg-white/10"
                }`}
              >
                {m.rotulo}
              </Link>
            ))}
          </nav>
        )}
      </header>
      <main className="mx-auto max-w-6xl px-4 py-5">
        {master === null ? (
          <p role="status" className="text-center text-obra-suave">
            Carregando…
          </p>
        ) : master ? (
          children
        ) : (
          <div className="obra-card mx-auto max-w-md space-y-2 p-6 text-center">
            <p className="font-extrabold text-obra-grafite">Acesso restrito</p>
            <p className="text-sm text-obra-suave">
              Esta área é só do administrador da plataforma.
            </p>
            <a href="/" className="obra-btn-claro w-full">
              Voltar ao app
            </a>
          </div>
        )}
      </main>
    </div>
  );
}
