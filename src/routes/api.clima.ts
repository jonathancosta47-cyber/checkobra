import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import {
  atenderClima,
  configDoAmbiente,
  hojeNoBrasil,
  type PedidoClima,
} from "@/lib/clima-servico";

// Rota de servidor do clima: GET /api/clima?tipo=previsao|dia|geocodificar&emp=&data=&q=
// A chave do provedor (CLIMA_API_KEY) só existe aqui, no servidor. O empreendimento e o cache são
// lidos com o login de quem chama (Authorization: Bearer <token do Supabase>), sob as mesmas
// permissões (RLS) do app.
const env = (k: string) => (typeof process !== "undefined" ? process.env[k] : undefined);

function clienteDoUsuario(token: string) {
  const url = env("SUPABASE_URL") || import.meta.env["VITE_SUPABASE_URL"];
  const chave = env("SUPABASE_PUBLISHABLE_KEY") || import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
  return createClient<Database>(url, chave, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

const json = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

export const Route = createFileRoute("/api/clima")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const token = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
        if (!token) return json(401, { erro: "Faça login." });
        const sp = new URL(request.url).searchParams;
        const tipo = sp.get("tipo");
        if (tipo !== "previsao" && tipo !== "dia" && tipo !== "geocodificar")
          return json(400, { erro: "Tipo inválido." });
        const db = clienteDoUsuario(token);
        const { data: u, error: eu } = await db.auth.getUser(token);
        if (eu || !u.user) return json(401, { erro: "Sessão expirada. Entre de novo." });

        const pedido: PedidoClima = {
          tipo,
          ...(sp.get("emp") ? { empreendimentoId: sp.get("emp")! } : {}),
          ...(sp.get("data") ? { data: sp.get("data")! } : {}),
          ...(sp.get("q") ? { termo: sp.get("q")! } : {}),
        };
        const agora = new Date();
        const r = await atenderClima(pedido, {
          cfg: configDoAmbiente({
            CLIMA_PROVEDOR: env("CLIMA_PROVEDOR"),
            CLIMA_API_URL: env("CLIMA_API_URL"),
            CLIMA_API_KEY: env("CLIMA_API_KEY"),
          }),
          agora,
          hoje: hojeNoBrasil(agora),
          lerEmpreendimento: async (id) => {
            const { data } = await db
              .from("empreendimentos")
              .select("latitude, longitude")
              .eq("id", id)
              .maybeSingle();
            return data
              ? {
                  latitude: data.latitude === null ? null : Number(data.latitude),
                  longitude: data.longitude === null ? null : Number(data.longitude),
                }
              : null;
          },
          lerCache: async (empId, chave) => {
            const { data } = await db
              .from("clima_cache")
              .select("chave, tipo, data, latitude, longitude, dados, obtido_em")
              .eq("empreendimento_id", empId)
              .eq("chave", chave)
              .maybeSingle();
            return data
              ? {
                  ...data,
                  tipo: data.tipo as "previsao" | "dia",
                  latitude: Number(data.latitude),
                  longitude: Number(data.longitude),
                }
              : null;
          },
          gravarCache: async (empId, reg) => {
            const { error } = await db.from("clima_cache").upsert(
              {
                empreendimento_id: empId,
                ...reg,
                dados: reg.dados as never,
                obtido_em: agora.toISOString(),
              },
              { onConflict: "empreendimento_id,chave" },
            );
            if (error) throw new Error(error.message);
          },
          buscar: async (url) => {
            const ctrl = new AbortController();
            const t = setTimeout(() => ctrl.abort(), 8000);
            try {
              const resp = await fetch(url, { signal: ctrl.signal });
              if (!resp.ok) throw new Error(`provedor ${resp.status}`);
              return await resp.json();
            } finally {
              clearTimeout(t);
            }
          },
        });
        return json(r.status, r.corpo);
      },
    },
  },
});
