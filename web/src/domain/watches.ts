/**
 * Fase 9 do iOS: o que o Intelligence calcula que nenhuma tela calculava.
 *
 * - "Quais gastos aumentaram neste mês?": cada categoria do mês até hoje contra o mês anterior
 *   até o mesmo dia (mesmo número de dias, para não comparar meio mês com um mês inteiro).
 * - Acompanhamentos: a avaliação das regras pedidas no chat. A de categoria ("avisar aos 80% de
 *   Restaurantes") é a `WatchRules.CATEGORY` do Android: tipo "categoria", alvo = a categoria,
 *   valor = o teto em centavos. Volta no backup como o Android grava, e vale de novo a cada mês.
 *
 * Nada aqui grava; a escrita é o comando `addWatch`, com o pedido da pessoa.
 */
import { freeToSpend, paymentWindow, project } from './cashflow'
import { addDays, dayOf, type ISODate, type YM, ymAdd, ymAtDay, ymLength, ymOf } from './civil'
import { monthEntries } from './home'
import { brl0 } from './money'
import { type Acompanhamento, type Snapshot } from './types'
import { engine } from './wallet'

// ── gastos que subiram ──────────────────────────────────────────────────

export interface IncreaseLine {
  categoria: string
  beforeCents: number
  nowCents: number
  diffCents: number
  nBefore: number
  nNow: number
}

export interface SpendingIncrease {
  month: YM
  previous: YM
  /**
   * Nos primeiros dias do mês há pouco a comparar: a resposta passa a ser o mês que acabou,
   * inteiro, contra o anterior.
   */
  fechado: boolean
  /** Até que dia de cada mês a comparação vai. */
  day: number
  previousDay: number
  /** Todas as categorias com gasto em um dos dois meses, da que mais subiu para a que mais caiu. */
  lines: IncreaseLine[]
  /** A que mais subiu, se alguma subiu. */
  top: IncreaseLine | null
}

/** Antes deste dia, "neste mês" compara o mês que acabou com o anterior. */
export const INCREASE_MIN_DAYS = 7

export function spendingIncrease(s: Snapshot, today: ISODate): SpendingIncrease {
  const fechado = dayOf(today) < INCREASE_MIN_DAYS
  const month = fechado ? ymAdd(ymOf(today), -1) : ymOf(today)
  const until = fechado ? ymAtDay(month, ymLength(month)) : today
  const previous = ymAdd(month, -1)
  const day = dayOf(until)
  const previousDay = Math.min(day, ymLength(previous))
  const cutoff = ymAtDay(previous, previousDay)
  const by = new Map<string, IncreaseLine>()
  const line = (categoria: string) => {
    let l = by.get(categoria)
    if (!l) by.set(categoria, (l = { categoria, beforeCents: 0, nowCents: 0, diffCents: 0, nBefore: 0, nNow: 0 }))
    return l
  }
  for (const t of monthEntries(s.transacoes, month)) {
    if (t.data > until) continue
    const l = line(t.categoria)
    l.nowCents += t.valorCentavos
    l.nNow++
  }
  for (const t of monthEntries(s.transacoes, previous)) {
    if (t.data > cutoff) continue
    const l = line(t.categoria)
    l.beforeCents += t.valorCentavos
    l.nBefore++
  }
  const lines = [...by.values()].map((l) => ({ ...l, diffCents: l.nowCents - l.beforeCents }))
    .sort((a, b) => b.diffCents - a.diffCents || b.nowCents - a.nowCents || a.categoria.localeCompare(b.categoria))
  return { month, previous, fechado, day, previousDay, lines, top: lines[0] && lines[0].diffCents > 0 ? lines[0] : null }
}

/** Variação em porcentagem contra o mês anterior; nula quando não houve gasto antes. */
export const increasePercent = (l: IncreaseLine): number | null => (l.beforeCents > 0 ? (l.diffCents / l.beforeCents) * 100 : null)

// ── acompanhamentos ─────────────────────────────────────────────────────

export const WATCH_CATEGORY = 'categoria'
export const WATCH_ACTIVE = 'ativo'
/** A porcentagem do limite que o Intelligence oferece para o aviso de categoria. */
export const CATEGORY_WATCH_PERCENT = 80

export interface WatchOutcome {
  watch: Acompanhamento
  met: boolean
  title: string
  detail: string
  /** Muda quando o aviso deve aparecer de novo (a regra de categoria volta a cada mês). */
  key: string
}

/** Quanto já saiu numa categoria no mês de hoje (gastos e compras do cartão pela data). */
export function categorySpent(s: Snapshot, categoria: string, today: ISODate): number {
  return monthEntries(s.transacoes, ymOf(today)).filter((t) => t.categoria === categoria && t.data <= today).reduce((a, t) => a + t.valorCentavos, 0)
}

/** O aviso de categoria ativo, se a pessoa já pediu um. */
export function categoryWatch(s: Snapshot, categoria: string): Acompanhamento | null {
  return s.acompanhamentos.find((a) => a.tipo === WATCH_CATEGORY && a.estado === WATCH_ACTIVE && a.alvo === categoria) ?? null
}

/**
 * Porta de `WatchRules.evaluate` (Android) para as regras que o iPhone e o web criam: categoria,
 * compra e saldo do Android, e "cabe guardar/comprar" do agente do web (livre de pelo menos X).
 */
export function evaluateWatch(s: Snapshot, a: Acompanhamento, today: ISODate): WatchOutcome {
  const margin = s.meta.margemCentavos
  const v = engine(s)
  switch (a.tipo) {
    case WATCH_CATEGORY: {
      const spent = categorySpent(s, a.alvo, today)
      return {
        watch: a, met: spent > a.valorCentavos, key: `atendido:${ymOf(today)}`,
        title: `${a.alvo} passou de ${brl0(a.valorCentavos)}`,
        detail: `Já são ${brl0(spent)} em ${a.alvo} neste mês. Você pediu este aviso no Intelligence.`,
      }
    }
    case 'compra': {
      const p = project(...v, today, addDays(today, 183))
      const fits = paymentWindow(p, a.valorCentavos, margin).firstWithMargin === today
      return { watch: a, met: fits, key: 'atendido', title: `Já cabe: ${a.alvo.trim() || brl0(a.valorCentavos)}`, detail: `${brl0(a.valorCentavos)} cabem hoje mantendo a margem de ${brl0(margin)}.` }
    }
    case 'saldo': {
      const f = freeToSpend(...v, today, margin)
      const low = f?.lowest.cents ?? project(...v, today, addDays(today, 30)).lowest.cents
      return { watch: a, met: low < a.valorCentavos, key: 'atendido', title: `Saldo previsto abaixo de ${brl0(a.valorCentavos)}`, detail: `O menor saldo previsto é ${brl0(low)}.` }
    }
    case 'cabe_guardar':
    case 'cabe_comprar': {
      const free = freeToSpend(...v, today, margin)?.freeCents ?? 0
      return {
        watch: a, met: a.valorCentavos > 0 && free >= a.valorCentavos, key: 'atendido',
        title: a.tipo === 'cabe_guardar' ? `Já cabe guardar ${brl0(a.valorCentavos)}` : `Já cabe comprar algo de ${brl0(a.valorCentavos)}`,
        detail: `O livre de hoje é ${brl0(free)}.`,
      }
    }
    default:
      return { watch: a, met: false, key: 'aguardando', title: a.descricao, detail: '' }
  }
}

/** As regras ativas cuja condição vale hoje. */
export function metWatches(s: Snapshot, today: ISODate): WatchOutcome[] {
  return s.acompanhamentos.filter((a) => a.estado === WATCH_ACTIVE).map((a) => evaluateWatch(s, a, today)).filter((o) => o.met)
}

/** Texto curto de uma regra, para listas ("Avisar quando Restaurantes passar de R$ 400 no mês"). */
export function describeWatch(a: Acompanhamento): string {
  if (a.tipo === WATCH_CATEGORY) return `Avisar quando ${a.alvo} passar de ${brl0(a.valorCentavos)} no mês`
  return a.descricao || `Acompanhamento de ${brl0(a.valorCentavos)}`
}
