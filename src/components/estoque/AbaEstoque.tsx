// Aba Estoque de /suprimentos: prepara o almoxarifado da obra atual no 1º acesso, escolhe o
// almoxarifado (da obra, de outra obra ou o Central) e mostra as seções: Saldo, Movimentar,
// Inventário, Retiradas (pedidos de material ao almoxarifado), Relatórios, Etiquetas e Configurar.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePerfil } from "@/components/PerfilContext";
import { useEmpreendimentos } from "@/components/EmpreendimentoContext";
import { Pilulas } from "@/components/modulos";
import { hojeLocal } from "@/lib/last-planner";
import { lerConfigSup, listarLeadTimes } from "@/lib/suprimentos-store";
import type { LeadTime } from "@/lib/suprimentos";
import {
  carregarSaldos,
  lerConfigEstoque,
  listarAlmoxarifados,
  listarItensEstoque,
  listarLocais,
  prepararEstoque,
  type Almoxarifado,
  type ConfigEstoque,
  type DadosSaldo,
  type ItemEstoqueRow,
  type LocalEstoque,
} from "@/lib/estoque-store";
import { SaldoEstoque } from "./SaldoEstoque";
import { Movimentar } from "./Movimentar";
import { ConfigurarEstoque } from "./ConfigurarEstoque";
import { InventarioEstoque } from "./InventarioEstoque";
import { RequisicoesEstoque } from "./RequisicoesEstoque";
import { RelatoriosEstoque } from "./RelatoriosEstoque";
import { EtiquetasEstoque } from "./EtiquetasEstoque";
import { nomeAlmox, type CtxEstoque } from "./contexto";

export type SecaoEstoque =
  "saldo" | "movimentar" | "inventario" | "requisicoes" | "relatorios" | "etiquetas" | "configurar";

const CHAVE_ALMOX = "checkobra:estoque:almox";

export function AbaEstoque({
  secao,
  onSecao,
  item,
}: {
  secao: SecaoEstoque;
  onSecao: (s: SecaoEstoque) => void;
  item?: string | null;
}) {
  const perfil = usePerfil();
  const { atual, lista: obrasLista } = useEmpreendimentos();
  const [almoxarifados, setAlmoxarifados] = useState<Almoxarifado[]>([]);
  const [almoxId, setAlmoxId] = useState<string | null>(null);
  const [itens, setItens] = useState<ItemEstoqueRow[]>([]);
  const [locais, setLocais] = useState<LocalEstoque[]>([]);
  const [saldo, setSaldo] = useState<DadosSaldo>({ saldos: [], lotes: [], parametros: [] });
  const [config, setConfig] = useState<ConfigEstoque | null>(null);
  const [leadTimes, setLeadTimes] = useState<LeadTime[]>([]);
  const [leadTimePadrao, setLeadTimePadrao] = useState(15);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [carregado, setCarregado] = useState(false);
  const hoje = hojeLocal();
  const almoxRef = useRef<string | null>(null);
  almoxRef.current = almoxId;

  const recarregar = useCallback(async () => {
    try {
      let padrao: string | null = null;
      if (atual) padrao = await prepararEstoque(atual.id).catch(() => null);
      const [as, is] = await Promise.all([listarAlmoxarifados(), listarItensEstoque()]);
      setAlmoxarifados(as);
      setItens(is);
      const lembrado =
        typeof localStorage !== "undefined" ? localStorage.getItem(CHAVE_ALMOX) : null;
      const escolhido =
        (almoxRef.current && as.find((a) => a.id === almoxRef.current)?.id) ||
        (lembrado &&
          as.find(
            (a) => a.id === lembrado && a.empreendimento_id === (atual?.id ?? a.empreendimento_id),
          )?.id) ||
        padrao ||
        as.find((a) => a.empreendimento_id === atual?.id)?.id ||
        as[0]?.id ||
        null;
      setAlmoxId(escolhido);
      const ids = as.map((a) => a.id);
      const [s, l] = await Promise.all([carregarSaldos(ids), listarLocais(ids)]);
      setSaldo(s);
      setLocais(l);
      setErro("");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível carregar o estoque.");
    } finally {
      setCarregado(true);
    }
  }, [atual]);

  useEffect(() => {
    void recarregar();
  }, [recarregar]);
  // configuração da obra do almoxarifado escolhido
  const empDoAlmox = almoxarifados.find((a) => a.id === almoxId)?.empreendimento_id ?? null;
  const [versaoConfig, setVersaoConfig] = useState(0);
  useEffect(() => {
    if (!empDoAlmox) return setConfig(null);
    lerConfigEstoque(empDoAlmox)
      .then(setConfig)
      .catch(() => setConfig(null));
  }, [empDoAlmox, versaoConfig]);
  useEffect(() => {
    listarLeadTimes()
      .then((l) =>
        setLeadTimes(
          l.map((x) => ({
            categoria: x.categoria,
            insumo_codigo: x.insumo_codigo,
            palavras: x.palavras,
            total: x.total ?? x.prazo_cotacao + x.prazo_aprovacao + x.prazo_entrega,
          })),
        ),
      )
      .catch(() => undefined);
    lerConfigSup()
      .then((c) => c && setLeadTimePadrao(c.lead_time_padrao))
      .catch(() => undefined);
  }, []);

  const obras = useMemo(() => new Map((obrasLista ?? []).map((e) => [e.id, e.nome])), [obrasLista]);
  const itensPorId = useMemo(() => new Map(itens.map((i) => [i.id, i])), [itens]);
  const almox = almoxarifados.find((a) => a.id === almoxId) ?? null;
  const ctx: CtxEstoque = useMemo(
    () => ({
      empresaId: perfil.empresaId,
      usuarioId: perfil.id,
      papel: perfil.papel,
      empreendimentoId: atual?.id ?? null,
      almoxarifados,
      almox,
      itens,
      itensPorId,
      locais,
      saldo,
      config,
      obras,
      leadTimes,
      leadTimePadrao,
      hoje,
      recarregar: async () => {
        await recarregar();
        setVersaoConfig((v) => v + 1);
      },
      avisar: (m: string) => {
        setAviso(m);
        window.setTimeout(() => setAviso((x) => (x === m ? "" : x)), 8000);
      },
    }),
    [
      perfil,
      atual,
      almoxarifados,
      almox,
      itens,
      itensPorId,
      locais,
      saldo,
      config,
      obras,
      leadTimes,
      leadTimePadrao,
      hoje,
      recarregar,
    ],
  );

  if (!carregado)
    return <p className="obra-card p-4 text-center text-obra-suave">Carregando o estoque…</p>;

  return (
    <div className="space-y-3">
      <div className="obra-card space-y-3 p-3">
        {almoxarifados.length > 1 ? (
          <label className="block">
            <span className="obra-label">Almoxarifado</span>
            <select
              className="field w-full"
              value={almoxId ?? ""}
              onChange={(e) => {
                setAlmoxId(e.target.value);
                try {
                  localStorage.setItem(CHAVE_ALMOX, e.target.value);
                } catch {
                  /* só nesta visita */
                }
              }}
            >
              {almoxarifados.map((a) => (
                <option key={a.id} value={a.id}>
                  {nomeAlmox(a, obras)}
                  {a.ativo ? "" : " (inativo)"}
                </option>
              ))}
            </select>
          </label>
        ) : almox ? (
          <p className="text-sm font-bold text-obra-grafite">{nomeAlmox(almox, obras)}</p>
        ) : (
          <p className="text-sm text-obra-suave">
            Escolha um empreendimento no topo para abrir o estoque da obra.
          </p>
        )}
        <Pilulas
          label="Seção do estoque"
          opcoes={[
            { v: "saldo" as const, l: "Saldo" },
            { v: "movimentar" as const, l: "Movimentar" },
            { v: "requisicoes" as const, l: "Retiradas" },
            { v: "inventario" as const, l: "Inventário" },
            { v: "relatorios" as const, l: "Relatórios" },
            { v: "etiquetas" as const, l: "Etiquetas" },
            { v: "configurar" as const, l: "Configurar" },
          ]}
          valor={secao}
          onChange={onSecao}
        />
      </div>
      {erro && (
        <p role="alert" className="obra-alerta-erro">
          {erro}
        </p>
      )}
      {aviso && (
        <p role="status" className="obra-aviso">
          {aviso}
        </p>
      )}
      {almox && secao === "saldo" && <SaldoEstoque ctx={ctx} itemInicial={item ?? null} />}
      {almox && secao === "movimentar" && <Movimentar ctx={ctx} />}
      {almox && secao === "requisicoes" && <RequisicoesEstoque ctx={ctx} />}
      {almox && secao === "inventario" && <InventarioEstoque ctx={ctx} />}
      {almox && secao === "relatorios" && <RelatoriosEstoque ctx={ctx} />}
      {almox && secao === "etiquetas" && <EtiquetasEstoque ctx={ctx} />}
      {secao === "configurar" && <ConfigurarEstoque ctx={ctx} />}
    </div>
  );
}
