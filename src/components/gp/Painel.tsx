// Painel da Gestão de Pessoas (obra atual): quem está no canteiro agora, sinais do dia que pedem
// conferência (fora da área, offline, acesso negado, marcação ímpar de ontem) e o fechamento do
// período anterior. Quem só bate ponto vai direto para a aba Ponto.
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, CalendarCheck, HardHat, Users } from "lucide-react";
import { usePerfil } from "@/components/PerfilContext";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { presentesAgora } from "@/lib/efetivo";
import { periodoDe } from "@/lib/ponto";
import {
  acessosDaObra,
  fechamentosDoPeriodo,
  marcacoesDaObra,
  type AcessoRow,
  type ConfigGp,
  type FechamentoRow,
  type MarcacaoRow,
} from "@/lib/gp-store";
import { ehGestorGp, SemObra } from "./comum";

const hojeBr = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const inicioDoDia = (d: string) => new Date(`${d}T00:00:00-03:00`).toISOString();
const somar = (d: string, n: number) => {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
const dataBr = (d: string) => d.split("-").reverse().join("/");

function Numero({
  rotulo,
  valor,
  alerta,
}: {
  rotulo: string;
  valor: number | string;
  alerta?: boolean;
}) {
  return (
    <div className="rounded-xl bg-obra-fundo p-3">
      <dt className="text-xs font-bold text-obra-suave">{rotulo}</dt>
      <dd className={`text-2xl font-extrabold tabular-nums ${alerta ? "text-obra-nc" : ""}`}>
        {valor}
      </dd>
    </div>
  );
}

export function Painel({ cfg }: { cfg: ConfigGp }) {
  const perfil = usePerfil();
  const gestor = ehGestorGp(perfil.papel);
  const { atual } = useEmpreendimentos();
  const obra = atual?.id ?? null;
  const hoje = hojeBr();
  const anterior = periodoDe(
    somar(periodoDe(hoje, cfg.dia_fechamento).inicio, -1),
    cfg.dia_fechamento,
  );
  const [marc, setMarc] = useState<MarcacaoRow[]>([]);
  const [ontem, setOntem] = useState<MarcacaoRow[]>([]);
  const [aces, setAces] = useState<AcessoRow[]>([]);
  const [fechs, setFechs] = useState<FechamentoRow[] | null>(null);
  const [erro, setErro] = useState("");
  useEffect(() => {
    if (!obra) return;
    setErro("");
    const desde = inicioDoDia(hoje);
    const ate = inicioDoDia(somar(hoje, 1));
    Promise.all([
      acessosDaObra(obra, desde, ate).catch(() => []),
      gestor ? marcacoesDaObra(obra, desde, ate) : Promise.resolve([]),
      gestor ? marcacoesDaObra(obra, inicioDoDia(somar(hoje, -1)), desde) : Promise.resolve([]),
      gestor ? fechamentosDoPeriodo(anterior.inicio) : Promise.resolve(null),
    ])
      .then(([a, m, o, f]) => {
        setAces(a);
        setMarc(m);
        setOntem(o);
        setFechs(f);
      })
      .catch((e: unknown) => setErro(e instanceof Error ? e.message : "Erro ao carregar."));
  }, [obra, hoje, gestor, anterior.inicio]);
  if (!obra) return <SemObra />;
  const agora = presentesAgora({
    marcacoes: marc.map((m) => ({ pessoa_id: m.pessoa_id, data_hora: m.data_hora })),
    acessos: aces.map((a) => ({
      pessoa_id: a.pessoa_id,
      data_hora: a.data_hora,
      tipo: a.tipo as "entrada" | "saida",
      permitido: a.permitido,
    })),
  });
  const fora = marc.filter((m) => m.dentro_cerca === false).length;
  const offline = marc.filter((m) => m.offline).length;
  const negados = aces.filter((a) => !a.permitido).length;
  const porPessoaOntem = new Map<string, number>();
  for (const m of ontem)
    porPessoaOntem.set(m.pessoa_id, (porPessoaOntem.get(m.pessoa_id) ?? 0) + 1);
  const impares = [...porPessoaOntem.values()].filter((n) => n % 2 === 1).length;
  const contar = (s: string) => fechs?.filter((f) => f.status === s).length ?? 0;
  return (
    <div className="space-y-3">
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      <section className="obra-card space-y-2 p-4" aria-label="No canteiro agora">
        <h3 className="flex items-center gap-2 font-extrabold text-obra-grafite">
          <HardHat className="h-4 w-4" aria-hidden /> No canteiro agora
        </h3>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {gestor && <Numero rotulo="Próprios (ponto)" valor={agora.proprios.length} />}
          <Numero rotulo="Terceiros (acesso)" valor={agora.terceiros.length} />
          <Numero rotulo="Acessos negados hoje" valor={negados} alerta={negados > 0} />
        </dl>
        <Link to="/pessoas/efetivo" className="obra-link text-sm">
          Ver o efetivo por empresa e função
        </Link>
      </section>
      {gestor && (
        <section className="obra-card space-y-2 p-4" aria-label="Conferir">
          <h3 className="flex items-center gap-2 font-extrabold text-obra-grafite">
            <AlertTriangle className="h-4 w-4" aria-hidden /> Para conferir
          </h3>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Numero rotulo="Fora da área hoje" valor={fora} alerta={fora > 0} />
            <Numero rotulo="Coletadas offline hoje" valor={offline} />
            <Numero rotulo="Marcação ímpar ontem" valor={impares} alerta={impares > 0} />
          </dl>
          <Link to="/pessoas/espelhos" className="obra-link text-sm">
            Tratar nos espelhos
          </Link>
        </section>
      )}
      {gestor && fechs && (
        <section className="obra-card space-y-2 p-4" aria-label="Fechamento">
          <h3 className="flex items-center gap-2 font-extrabold text-obra-grafite">
            <CalendarCheck className="h-4 w-4" aria-hidden /> Fechamento de{" "}
            {dataBr(anterior.inicio)} a {dataBr(anterior.fim)}
          </h3>
          {!fechs.length ? (
            <p className="text-sm text-obra-suave">Período ainda não aberto.</p>
          ) : (
            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Numero rotulo="Em aberto" valor={contar("aberto")} alerta={contar("aberto") > 0} />
              <Numero rotulo="Aguardando ciência" valor={contar("aprovado")} />
              <Numero
                rotulo="Recusados"
                valor={contar("recusado")}
                alerta={contar("recusado") > 0}
              />
              <Numero rotulo="Fechados" valor={contar("fechado") + contar("ciente")} />
            </dl>
          )}
          <Link to="/pessoas/fechamento" className="obra-link text-sm">
            Ir para o fechamento
          </Link>
        </section>
      )}
      <p className="flex items-center gap-2 text-xs text-obra-suave">
        <Users className="h-4 w-4" aria-hidden /> Terceiros: controle de acesso e efetivo, não
        ponto.
      </p>
    </div>
  );
}
