// Resumo para a folha de pagamento (só funcionários próprios): horas e eventos do período por
// pessoa e por CNO. O dia vai para o CNO da primeira marcação da jornada que tiver CNO; dia sem
// marcação (falta) vai para o CNO padrão da pessoa. O app não calcula valores em R$: entrega horas
// para o sistema de folha, que aplica salário, adicionais e encargos.
import { agruparJornadas, type Dia } from "./ponto";

export interface HorasFolha {
  dias: number; // dias com trabalho
  normais: number;
  extras50: number;
  extras100: number;
  noturnas: number;
  atraso: number;
  saidaAntecipada: number;
  falta: number;
  diasComFalta: number;
  abono: number;
}
export const HORAS_ZERO: HorasFolha = {
  dias: 0,
  normais: 0,
  extras50: 0,
  extras100: 0,
  noturnas: 0,
  atraso: 0,
  saidaAntecipada: 0,
  falta: 0,
  diasComFalta: 0,
  abono: 0,
};
export function somarHoras(a: HorasFolha, d: Dia): HorasFolha {
  return {
    dias: a.dias + (d.trabalhado > 0 ? 1 : 0),
    normais: a.normais + d.normais,
    extras50: a.extras50 + d.extras50,
    extras100: a.extras100 + d.extras100,
    noturnas: a.noturnas + d.noturnas,
    atraso: a.atraso + d.atraso,
    saidaAntecipada: a.saidaAntecipada + d.saidaAntecipada,
    falta: a.falta + d.falta,
    diasComFalta: a.diasComFalta + (d.falta > 0 && d.falta >= d.previsto ? 1 : 0),
    abono: a.abono + d.abono,
  };
}

// Horas da pessoa separadas por CNO (chave "" = sem CNO).
export function horasPorCno(
  dias: Dia[],
  marcacoes: { data_hora: string; cno_id: string | null }[],
  cnoPadrao: string | null,
  fuso?: string,
): Map<string, HorasFolha> {
  const cnoDoDia = new Map<string, string>();
  for (const [data, ms] of agruparJornadas(marcacoes, fuso)) {
    const c = ms.find((m) => m.cno_id)?.cno_id;
    if (c) cnoDoDia.set(data, c);
  }
  const r = new Map<string, HorasFolha>();
  for (const d of dias) {
    const k = cnoDoDia.get(d.data) ?? cnoPadrao ?? "";
    r.set(k, somarHoras(r.get(k) ?? HORAS_ZERO, d));
  }
  return r;
}

// minutos → horas decimais com 2 casas (o formato que os sistemas de folha importam)
export const horasDecimais = (min: number) => Math.round((min / 60) * 100) / 100;
