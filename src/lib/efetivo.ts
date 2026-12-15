// Efetivo e alocação por CNO: quem está no canteiro agora (próprios pelo ponto, terceiros pelo
// acesso), efetivo do dia por empresa e função, quem entrou e não saiu, rateio das horas por CNO e
// por serviço (a classificação do gestor manda; sem ela, o CNO da marcação), e a divergência entre o
// efetivo informado pela empreiteira e o registrado no acesso. Só lógica.

export interface EventoPresenca {
  pessoa_id: string;
  data_hora: string; // ISO
  // próprios: marcações alternam entrada/saída; terceiros: entrada/saída explícita
  tipo?: "entrada" | "saida";
  permitido?: boolean;
}

// Presentes agora: a última passagem permitida de cada pessoa é entrada (terceiros) ou a
// quantidade de marcações da jornada é ímpar (próprios).
export function presentesAgora(p: {
  marcacoes: EventoPresenca[]; // de hoje, próprios
  acessos: EventoPresenca[]; // de hoje, terceiros
}): { proprios: string[]; terceiros: string[] } {
  const porPessoa = new Map<string, number>();
  for (const m of p.marcacoes) porPessoa.set(m.pessoa_id, (porPessoa.get(m.pessoa_id) ?? 0) + 1);
  const proprios = [...porPessoa].filter(([, n]) => n % 2 === 1).map(([id]) => id);
  const ultimo = new Map<string, EventoPresenca>();
  for (const a of [...p.acessos]
    .filter((x) => x.permitido !== false)
    .sort((x, y) => x.data_hora.localeCompare(y.data_hora)))
    ultimo.set(a.pessoa_id, a);
  const terceiros = [...ultimo.values()]
    .filter((a) => a.tipo === "entrada")
    .map((a) => a.pessoa_id);
  return { proprios, terceiros };
}

export interface PessoaEfetivo {
  id: string;
  vinculo: "proprio" | "terceiro";
  empresa: string; // "Própria" ou nome da empreiteira
  funcao: string;
}
// Efetivo do dia agrupado por empresa e função (quem teve marcação ou acesso permitido no dia).
export function efetivoDoDia(pessoas: PessoaEfetivo[], presentesNoDia: ReadonlySet<string>) {
  const m = new Map<
    string,
    { empresa: string; funcao: string; vinculo: string; quantidade: number }
  >();
  for (const p of pessoas) {
    if (!presentesNoDia.has(p.id)) continue;
    const k = `${p.vinculo}|${p.empresa}|${p.funcao}`;
    const a = m.get(k) ?? {
      empresa: p.empresa,
      funcao: p.funcao || "Sem função",
      vinculo: p.vinculo,
      quantidade: 0,
    };
    a.quantidade++;
    m.set(k, a);
  }
  return [...m.values()].sort(
    (a, b) =>
      a.vinculo.localeCompare(b.vinculo) ||
      a.empresa.localeCompare(b.empresa) ||
      a.funcao.localeCompare(b.funcao),
  );
}

// Terceiros que entraram e não saíram (no dia).
export function semSaida(acessos: EventoPresenca[]): string[] {
  return presentesAgora({ marcacoes: [], acessos }).terceiros;
}

// Minutos de permanência de terceiros pelo acesso (pares entrada → saída; sem saída não conta).
export function permanencia(acessos: EventoPresenca[]): Map<string, number> {
  const r = new Map<string, number>();
  const aberta = new Map<string, string>();
  for (const a of [...acessos]
    .filter((x) => x.permitido !== false)
    .sort((x, y) => x.data_hora.localeCompare(y.data_hora))) {
    if (a.tipo === "entrada") aberta.set(a.pessoa_id, a.data_hora);
    else if (a.tipo === "saida" && aberta.has(a.pessoa_id)) {
      const min = Math.round(
        (Date.parse(a.data_hora) - Date.parse(aberta.get(a.pessoa_id)!)) / 60000,
      );
      r.set(a.pessoa_id, (r.get(a.pessoa_id) ?? 0) + Math.max(0, min));
      aberta.delete(a.pessoa_id);
    }
  }
  return r;
}

export interface Alocacao {
  pessoa_id: string;
  data: string;
  cno_id: string | null;
  servico: string; // tarefa do Prazo ou codigo_sequencia ('' = sem serviço)
  minutos: number;
}
// Rateio das horas do dia: as alocações do gestor valem primeiro; o que sobra fica no CNO onde a
// pessoa marcou (ou "sem classificação"). Alocação acima do trabalhado é limitada ao trabalhado.
export function ratearDia(p: {
  pessoa_id: string;
  data: string;
  trabalhado: number;
  cnoDaMarcacao: string | null;
  alocacoes: Alocacao[];
}): Alocacao[] {
  const minhas = p.alocacoes.filter(
    (a) => a.pessoa_id === p.pessoa_id && a.data === p.data && a.minutos > 0,
  );
  const r: Alocacao[] = [];
  let resto = p.trabalhado;
  for (const a of minhas) {
    const m = Math.min(a.minutos, resto);
    if (m <= 0) break;
    r.push({ ...a, minutos: m });
    resto -= m;
  }
  if (resto > 0)
    r.push({
      pessoa_id: p.pessoa_id,
      data: p.data,
      cno_id: p.cnoDaMarcacao,
      servico: "",
      minutos: resto,
    });
  return r;
}

// Soma por chave (CNO, serviço, empresa, função…).
export function somarPor<T>(linhas: T[], chave: (l: T) => string, valor: (l: T) => number) {
  const m = new Map<string, number>();
  for (const l of linhas) m.set(chave(l), (m.get(chave(l)) ?? 0) + valor(l));
  return [...m].map(([k, v]) => ({ chave: k, total: v })).sort((a, b) => b.total - a.total);
}

// Medição × acesso: pessoas-dia informadas pela empreiteira e as registradas na portaria.
export function divergenciaMedicao(informado: number, registrado: number, toleranciaPct = 10) {
  const dif = informado - registrado;
  const pct = registrado ? Math.round((dif / registrado) * 1000) / 10 : informado ? 100 : 0;
  return { dif, pct, alerta: Math.abs(pct) > toleranciaPct };
}

// Minutos trabalhados pelos pares de marcações (entrada→saída) de um dia; marcação ímpar não conta.
export function minutosDosPares(datas: string[]): number {
  const o = [...datas].sort();
  let t = 0;
  for (let k = 0; k + 1 < o.length; k += 2)
    t += Math.max(0, Math.round((Date.parse(o[k + 1]!) - Date.parse(o[k]!)) / 60000));
  return t;
}
