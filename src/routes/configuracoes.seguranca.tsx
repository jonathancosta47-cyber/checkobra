// Configurações da Segurança do Trabalho: papéis de segurança (admin), requisitos por função (o que
// cada função precisa ter em dia para ficar apta), horas por dia (horas-homem pelo efetivo do RDO) e
// início da contagem de dias sem acidente. Tudo é modelo editável pela empresa.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, Plus, X } from "lucide-react";
import { Pagina } from "@/components/modulos";
import { usePerfil } from "@/components/PerfilContext";
import { AvisoModelo, useSstPronto } from "@/components/sst/comum";
import { PAPEL_ROTULO } from "@/lib/fvs-db";
import { listarPessoasSup, type Pessoa } from "@/lib/suprimentos-store";
import { gestorSst, ROTULO_REQUISITO } from "@/lib/sst";
import {
  adicionarRequisito,
  definirPapelSst,
  lerConfigSst,
  listarRequisitos,
  removerRequisito,
  salvarConfigSst,
  type ConfigSst,
  type RequisitoRow,
} from "@/lib/sst-store";

const REQUISITOS = ["nr18", "nr35", "nr10", "nr12", "nr33", "nr11", "nr06", "integracao", "os_sst"];

export const Route = createFileRoute("/configuracoes/seguranca")({
  head: () => ({ meta: [{ title: "Segurança do Trabalho — Configurações — CheckObra" }] }),
  component: () => (
    <Pagina>
      <TelaConfigSst />
    </Pagina>
  ),
});

function TelaConfigSst() {
  const perfil = usePerfil();
  const pode = gestorSst(perfil.papel);
  const { pronto } = useSstPronto();
  const [cfg, setCfg] = useState<ConfigSst | null>(null);
  const [reqs, setReqs] = useState<RequisitoRow[]>([]);
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [novaFuncao, setNovaFuncao] = useState("");
  const [novoReq, setNovoReq] = useState("nr18");
  const [erro, setErro] = useState("");
  const [ok, setOk] = useState("");
  const carregar = useCallback(
    () =>
      Promise.all([lerConfigSst(), listarRequisitos(), listarPessoasSup()])
        .then(([c, r, p]) => {
          setCfg(c);
          setReqs(r);
          setPessoas(p);
        })
        .catch(() => setErro("Não foi possível carregar as configurações.")),
    [],
  );
  useEffect(() => {
    if (pronto) void carregar();
  }, [pronto, carregar]);
  const porFuncao = useMemo(() => {
    const m = new Map<string, RequisitoRow[]>();
    for (const r of reqs) m.set(r.funcao, [...(m.get(r.funcao) ?? []), r]);
    return [...m].sort((a, b) => a[0].localeCompare(b[0]));
  }, [reqs]);
  const fazer = (p: Promise<unknown>) =>
    p
      .then(() => {
        setOk("Salvo.");
        setTimeout(() => setOk(""), 1500);
        return carregar();
      })
      .catch((e: unknown) => setErro(e instanceof Error ? e.message : "Não foi possível salvar."));

  if (!cfg)
    return (
      <p role="status" className="obra-card relative z-10 -mt-7 p-5 text-center text-obra-suave">
        {erro || "Carregando…"}
      </p>
    );
  return (
    <div className="relative z-10 -mt-7 space-y-4">
      <div className="obra-card flex items-center gap-2 p-3">
        <Link
          to="/seguranca"
          className="obra-icone-btn"
          aria-label="Voltar à Segurança do Trabalho"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden />
        </Link>
        <p className="flex-1 text-sm text-obra-suave">
          {pode
            ? "Regras da Segurança do Trabalho da empresa."
            : "Só a Segurança do Trabalho e o admin alteram estas regras."}
        </p>
        {ok && <span className="text-sm font-bold text-obra-ok">{ok}</span>}
      </div>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}

      <section className="obra-card space-y-3 p-4">
        <h2 className="font-extrabold text-obra-grafite">Indicadores</h2>
        <div className="grid grid-cols-2 gap-3">
          <label className="obra-label">
            Horas por dia (horas-homem pelo efetivo do RDO)
            <input
              className="obra-input mt-1"
              inputMode="decimal"
              disabled={!pode}
              value={String(cfg.horas_por_dia)}
              onChange={(e) =>
                setCfg({ ...cfg, horas_por_dia: Number(e.target.value.replace(",", ".")) || 0 })
              }
              onBlur={() =>
                void fazer(
                  salvarConfigSst({ horas_por_dia: Math.min(24, Math.max(1, cfg.horas_por_dia)) }),
                )
              }
            />
          </label>
          <label className="obra-label">
            Início da contagem de dias sem acidente
            <input
              type="date"
              className="obra-input mt-1"
              disabled={!pode}
              value={cfg.inicio_contagem ?? ""}
              onChange={(e) => {
                setCfg({ ...cfg, inicio_contagem: e.target.value || null });
                void fazer(salvarConfigSst({ inicio_contagem: e.target.value || null }));
              }}
            />
          </label>
        </div>
      </section>

      <section className="obra-card space-y-3 p-4">
        <h2 className="font-extrabold text-obra-grafite">Requisitos por função</h2>
        <AvisoModelo />
        <p className="text-sm text-obra-suave">
          O ASO é sempre exigido. Aqui ficam os treinamentos e documentos que cada função precisa
          ter em dia para ficar apta. Vencido bloqueia; faltando deixa pendente. A função do
          trabalhador precisa ser escrita igual à daqui.
        </p>
        <ul className="divide-y divide-obra-borda">
          {porFuncao.map(([funcao, rs]) => (
            <li key={funcao} className="space-y-1 py-2">
              <p className="font-bold text-obra-grafite">{funcao}</p>
              <div className="flex flex-wrap gap-1">
                {rs.map((r) => (
                  <span
                    key={r.id}
                    className="inline-flex min-h-9 items-center gap-1 rounded-full bg-obra-fundo px-3 text-xs font-bold"
                  >
                    {ROTULO_REQUISITO(r.requisito)}
                    {pode && (
                      <button
                        type="button"
                        aria-label={`Tirar ${ROTULO_REQUISITO(r.requisito)} de ${funcao}`}
                        onClick={() => void fazer(removerRequisito(r.id))}
                      >
                        <X className="h-3.5 w-3.5" aria-hidden />
                      </button>
                    )}
                  </span>
                ))}
              </div>
            </li>
          ))}
        </ul>
        {pode && (
          <div className="grid grid-cols-[1fr_10rem_auto] gap-2">
            <input
              className="obra-input"
              list="sst-funcoes-cfg"
              aria-label="Função"
              placeholder="Função"
              value={novaFuncao}
              onChange={(e) => setNovaFuncao(e.target.value)}
            />
            <datalist id="sst-funcoes-cfg">
              {porFuncao.map(([f]) => (
                <option key={f} value={f} />
              ))}
            </datalist>
            <select
              className="obra-input"
              aria-label="Requisito"
              value={novoReq}
              onChange={(e) => setNovoReq(e.target.value)}
            >
              {REQUISITOS.map((r) => (
                <option key={r} value={r}>
                  {ROTULO_REQUISITO(r)}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="obra-btn-claro min-h-11 px-3"
              aria-label="Adicionar requisito"
              disabled={!novaFuncao.trim()}
              onClick={() => void fazer(adicionarRequisito(novaFuncao, novoReq))}
            >
              <Plus className="h-5 w-5" aria-hidden />
            </button>
          </div>
        )}
      </section>

      {perfil.papel === "admin_empresa" && (
        <section className="obra-card space-y-2 p-4">
          <h2 className="font-extrabold text-obra-grafite">Papéis de segurança</h2>
          <p className="text-xs text-obra-suave">
            Técnico e engenheiro de segurança cadastram trabalhadores e documentos, emitem PT,
            aprovam inspeções, verificam ações, encerram ocorrências e veem CPF e ASO. Só inspetores
            podem receber o papel aqui (admin e engenheiro continuam como estão). A pessoa precisa
            estar na equipe da obra para vê-la.
          </p>
          <ul className="divide-y divide-obra-borda">
            {pessoas
              .filter((p) =>
                ["inspetor", "tecnico_seguranca", "engenheiro_seguranca"].includes(p.papel),
              )
              .map((p) => (
                <li key={p.id} className="flex min-h-12 flex-wrap items-center gap-2 py-1 text-sm">
                  <span className="min-w-0 flex-1 truncate text-obra-grafite">
                    {p.nome || "(sem nome)"}
                  </span>
                  <select
                    className="field text-sm"
                    aria-label={`Papel de ${p.nome}`}
                    value={p.papel}
                    onChange={(e) =>
                      void fazer(
                        definirPapelSst(
                          p.id,
                          e.target.value === "inspetor"
                            ? null
                            : (e.target.value as "tecnico_seguranca" | "engenheiro_seguranca"),
                        ),
                      )
                    }
                  >
                    {(["inspetor", "tecnico_seguranca", "engenheiro_seguranca"] as const).map(
                      (x) => (
                        <option key={x} value={x}>
                          {PAPEL_ROTULO[x]}
                        </option>
                      ),
                    )}
                  </select>
                </li>
              ))}
          </ul>
        </section>
      )}
    </div>
  );
}
