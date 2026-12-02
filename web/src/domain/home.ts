/**
 * O Início (Fase 5 do iOS): os números e os cartões que a tela mostra, calculados aqui e
 * compartilhados com o web. Portas do Android: `HomeWeek` e `HomeCoach` (`HomeV2.kt`),
 * `YearOverview` (`closing/YearOverview.kt`), `RecurringSuggestions`, o catálogo e as regras da
 * Caixa (`inbox/InboxCatalog.kt`, `inbox/InboxRules.kt`) e o resumo de `closing/MonthClosing.kt`.
 * Nada aqui grava: dispensar um aviso devolve a lista nova, e quem chama decide onde guardá-la.
 */
import { type ISODate, type YM, MONTHS_PT, addDays, dayOf, dm, lengthOfMonth, weekday, ymAdd, ymAtDay, ymDiff, ymEnd, ymOf } from './civil'
import {
  type FreeToSpend, type Movement, balanceOn, monthCashFlow, monthMovements, monthTotals, project, settled, startMonthFor, variableProvision,
} from './cashflow'
import { normalizeMerchant } from './importer/analyze'
import { brl0 } from './money'
import { isConsumption } from './queries'
import { transactionsInMonth } from './series'
import { ADJUSTMENT_LABEL, DEBT_PAYMENT_CATEGORY, DEBT_PAYMENT_ORIGIN, TIPO, type Snapshot, type Transacao } from './types'
import { spendable } from './wallet'

const SYSTEM_CATEGORIES = [DEBT_PAYMENT_CATEGORY, ADJUSTMENT_LABEL]

// ── saldo hoje · menor saldo · depois do salário ────────────────────────

export interface HomeBalances {
  /** Saldo em conta no fim de hoje (sem vale e investimento). */
  todayCents: number
  /** Menor saldo previsto até a véspera da renda (o mesmo do livre). */
  lowest: { date: ISODate; cents: number }
  /** Saldo previsto no dia da próxima renda, depois dela entrar. */
  afterIncome: { date: ISODate; cents: number }
  /** A estimativa do dia a dia, sempre à parte (fonte própria, fora da Agenda). */
  estimate: { monthlyCents: number; lowestCents: number; lowestDate: ISODate } | null
  /** Soma das saídas previstas até a véspera da renda. */
  billsCents: number
}

export function homeBalances(s: Snapshot, free: FreeToSpend): HomeBalances {
  const v = spendable(s)
  const income = free.nextIncome.date
  const p = project(v.contas, v.transacoes, v.dividas, free.today, income)
  const provision = variableProvision(v.contas, v.transacoes, v.dividas, free.today)
  let estimate: HomeBalances['estimate'] = null
  if (provision) {
    const withEstimate = project(v.contas, v.transacoes, v.dividas, free.today, free.windowEnd, [], provision)
    estimate = { monthlyCents: provision.monthlyAverageCents, lowestCents: withEstimate.lowest.cents, lowestDate: withEstimate.lowest.date }
  }
  return {
    todayCents: free.accountCents,
    lowest: free.lowest,
    afterIncome: { date: income, cents: balanceOn(p, income) },
    estimate,
    billsCents: -free.movements.filter((m) => m.cents < 0).reduce((a, m) => a + m.cents, 0),
  }
}

// ── próximos compromissos (HomeWeek) ────────────────────────────────────

/**
 * Os movimentos da Agenda de hoje até daqui a 7 dias, contas pela data de vencimento. Conta paga
 * continua na lista para poder reabrir; ajuste de conciliação não aparece.
 */
export function homeWeek(s: Snapshot, today: ISODate): Movement[] {
  const v = spendable(s)
  const end = addDays(today, 7)
  return monthMovements(v.contas, v.transacoes, v.dividas, today, 2)
    .filter((m) => !(m.source?.kind === 'lancamento' && m.source.t.tipo === TIPO.Ajuste))
    .map((m) => (m.source?.kind === 'conta' ? { ...m, date: m.source.c.vencimento } : m))
    .filter((m) => m.date >= today && m.date <= end)
    .map((m, i) => ({ m, i }))
    .sort((a, b) => (a.m.date < b.m.date ? -1 : a.m.date > b.m.date ? 1 : b.m.cents - a.m.cents || a.i - b.i))
    .map((w) => w.m)
}

/**
 * O que venceu e continua em aberto: contas a pagar e a receber, faturas e parcelas de dívida, de
 * até 12 meses para trás, pela data de vencimento. O `homeWeek` começa em hoje; sem esta lista,
 * o que atrasou só aparecia como "Atrasado" no Fluxo, sem lugar para pagar.
 */
export function overdueCommitments(s: Snapshot, today: ISODate): Movement[] {
  const v = spendable(s)
  return monthMovements(v.contas, v.transacoes, v.dividas, today, 13, ymAdd(ymOf(today), -12))
    .filter((m) => m.status === 'Atrasado' && (m.source?.kind === 'conta' || m.source?.kind === 'parcela'))
    .map((m) => (m.source?.kind === 'conta' ? { ...m, date: m.source.c.vencimento } : m))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.cents - b.cents))
}

// ── visão do ano (YearOverview) ─────────────────────────────────────────

export interface YearMonthFlow {
  month: YM
  inCents: number
  outCents: number
  leftCents: number
  /** O mês de hoje: entra e sai contam o mês inteiro previsto. */
  partial: boolean
}

export interface CategoryTrend {
  categoria: string
  recentMonthlyCents: number
  previousMonthlyCents: number
  diffCents: number
}

export interface YearOverview {
  year: number
  months: YearMonthFlow[]
  trends: CategoryTrend[]
  closedMonths: number
  inCents: number
  outCents: number
  leftCents: number
  best: YearMonthFlow | null
  worst: YearMonthFlow | null
  isEmpty: boolean
}

function monthFlow(s: Snapshot, month: YM, today: ISODate): YearMonthFlow {
  const v = spendable(s)
  const t = monthTotals(monthCashFlow(v.contas, v.transacoes, v.dividas, month, today))
  return { month, inCents: t.entraCents, outCents: t.saiCents, leftCents: t.entraCents - t.saiCents, partial: month === ymOf(today) }
}

/** Gasto do mês por categoria (consumo, cartão pela data da compra). */
export function monthEntries(transacoes: Transacao[], month: YM): Transacao[] {
  return transactionsInMonth(transacoes, month).filter(isConsumption)
}

const TREND_MIN_DIFF_CENTS = 5_000
const TREND_MIN_DIFF_PERCENT = 20

export function categoryTrends(transacoes: Transacao[], current: YM): CategoryTrend[] {
  const monthly = (from: number, to: number) => {
    const map = new Map<string, number>()
    for (let i = from; i <= to; i++) {
      for (const t of monthEntries(transacoes, ymAdd(current, -i))) map.set(t.categoria, (map.get(t.categoria) ?? 0) + t.valorCentavos)
    }
    for (const [k, v] of map) map.set(k, Math.trunc(v / (to - from + 1)))
    return map
  }
  const recent = monthly(1, 3)
  const previous = monthly(4, 6)
  if ([...previous.values()].reduce((a, b) => a + b, 0) === 0) return []
  const names = [...new Set([...recent.keys(), ...previous.keys()])]
  return names.map((categoria) => {
    const r = recent.get(categoria) ?? 0, p = previous.get(categoria) ?? 0
    return { categoria, recentMonthlyCents: r, previousMonthlyCents: p, diffCents: r - p }
  }).filter((t) => {
    const diff = Math.abs(t.diffCents)
    return diff >= TREND_MIN_DIFF_CENTS && diff * 100 >= Math.max(t.previousMonthlyCents, 1) * TREND_MIN_DIFF_PERCENT
  }).sort((a, b) => Math.abs(b.diffCents) - Math.abs(a.diffCents)).slice(0, 3)
}

export function yearOverview(s: Snapshot, year: number, today: ISODate): YearOverview {
  const current = ymOf(today)
  const all: YearMonthFlow[] = []
  for (let m = 1; m <= 12; m++) {
    const ym = `${year}-${String(m).padStart(2, '0')}`
    if (ym <= current) all.push(monthFlow(s, ym, today))
  }
  // Só o que começou a ser registrado: meses vazios antes do primeiro movimento não entram.
  const first = all.findIndex((m) => m.inCents !== 0 || m.outCents !== 0)
  const months = first < 0 ? [] : all.slice(first)
  const closed = months.filter((m) => !m.partial)
  const inCents = closed.reduce((a, m) => a + m.inCents, 0)
  const outCents = closed.reduce((a, m) => a + m.outCents, 0)
  const best = closed.reduce<YearMonthFlow | null>((b, m) => (!b || m.leftCents > b.leftCents ? m : b), null)
  const worst = closed.length > 1 ? closed.reduce<YearMonthFlow | null>((w, m) => (!w || m.leftCents < w.leftCents ? m : w), null) : null
  return {
    year, months, trends: categoryTrends(s.transacoes, current), closedMonths: closed.length, inCents, outCents,
    leftCents: inCents - outCents, best, worst, isEmpty: months.every((m) => m.inCents === 0 && m.outCents === 0),
  }
}

export function yearHeadline(y: YearOverview): string {
  const n = y.closedMonths
  const meses = n === 1 ? 'mês fechado' : 'meses fechados'
  if (n === 0) return `O primeiro mês de ${y.year} ainda está em andamento.`
  return y.leftCents >= 0 ? `Sobraram ${brl0(y.leftCents)} em ${n} ${meses}.` : `Faltaram ${brl0(-y.leftCents)} em ${n} ${meses}.`
}

export function yearExtremes(y: YearOverview): string | null {
  const b = y.best, w = y.worst
  if (!b || !w || b.month === w.month) return null
  const name = (m: YM) => MONTHS_PT[Number(m.slice(5, 7)) - 1]
  const signed = (c: number) => (c < 0 ? '−' + brl0(-c) : brl0(c))
  return `Melhor mês: ${name(b.month)} (${signed(b.leftCents)}). Mais apertado: ${name(w.month)} (${signed(w.leftCents)}).`
}

// ── o gráfico do Início: Semana · Mês · 3 meses · Ano ───────────────────

export type HomePeriod = 'Semana' | 'Mês' | '3 meses' | 'Ano'
export const HOME_PERIODS: HomePeriod[] = ['Semana', 'Mês', '3 meses', 'Ano']

export interface FlowBar {
  key: string
  /** Rótulo curto embaixo da barra. */
  label: string
  /** Rótulo para leitor de tela. */
  longLabel: string
  inCents: number
  outCents: number
  /** Tem dia futuro: o que é previsto entra junto do realizado. */
  partial: boolean
}

export interface PeriodFlow {
  period: HomePeriod
  bars: FlowBar[]
  inCents: number
  outCents: number
  leftCents: number
  /** Algum pedaço ainda tem previsão (o mês ou o ano em andamento). */
  partial: boolean
  /** Ano: a visão inteira (melhor mês, tendências por categoria). */
  year: YearOverview | null
}

const WEEKDAY_SHORT = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S']

/**
 * Entradas, saídas e sobra no período. Semana e mês vêm dos movimentos da Agenda (realizado e,
 * no mês, também o previsto até o fim dele); 3 meses e ano, do fluxo do mês (`monthTotals`, os
 * números da Agenda › mês e da visão do ano do Android). Transferência entre contas e ajuste de
 * conciliação não entram; aporte em meta é saída, como no fluxo do mês.
 */
export function periodFlow(s: Snapshot, period: HomePeriod, today: ISODate): PeriodFlow {
  let bars: FlowBar[]
  let year: YearOverview | null = null
  if (period === 'Semana' || period === 'Mês') {
    const v = spendable(s)
    const start = startMonthFor(v.transacoes, v.contas, today)
    const from = period === 'Semana' ? addDays(today, -6) : ymAtDay(ymOf(today), 1)
    const to = period === 'Semana' ? today : ymEnd(ymOf(today))
    const firstMonth = ymOf(from) < start ? ymOf(from) : start
    const list = monthMovements(v.contas, v.transacoes, v.dividas, today, ymDiff(firstMonth, ymOf(to)) + 1, firstMonth, true)
      .filter((m) => m.date >= from && m.date <= to)
      .filter((m) => !(m.source?.kind === 'lancamento' && m.source.t.tipo === TIPO.Ajuste))
      // Semana: só o que já aconteceu. Mês: o previsto do resto do mês também (pela data em que cai).
      .filter((m) => (period === 'Semana' ? settled(m, today) : settled(m, today) || m.date >= today))
    if (period === 'Semana') {
      bars = []
      for (let d = from; d <= to; d = addDays(d, 1)) {
        bars.push({ key: d, label: WEEKDAY_SHORT[weekday(d)], longLabel: dm(d), inCents: 0, outCents: 0, partial: false })
      }
    } else {
      const last = dayOf(to)
      bars = [1, 8, 15, 22, 29].filter((d) => d <= last).map((d) => {
        const end = Math.min(d + 6, last)
        const endDate = ymAtDay(ymOf(today), end)
        const label = d === end ? `${d}` : `${d}–${end}`
        return { key: String(d), label, longLabel: `de ${d} a ${end}`, inCents: 0, outCents: 0, partial: endDate > today }
      })
    }
    for (const m of list) {
      const bar = period === 'Semana' ? bars.find((b) => b.key === m.date) : bars[Math.min(bars.length - 1, Math.floor((dayOf(m.date) - 1) / 7))]
      if (!bar) continue
      if (m.cents > 0) bar.inCents += m.cents
      else bar.outCents -= m.cents
    }
  } else if (period === '3 meses') {
    bars = [-2, -1, 0].map((i) => {
      const f = monthFlow(s, ymAdd(ymOf(today), i), today)
      return { key: f.month, label: MONTH_LABEL(f.month), longLabel: MONTHS_PT[Number(f.month.slice(5, 7)) - 1], inCents: f.inCents, outCents: f.outCents, partial: f.partial }
    })
  } else {
    year = yearOverview(s, Number(today.slice(0, 4)), today)
    bars = year.months.map((f) => ({
      key: f.month, label: MONTH_LABEL(f.month).slice(0, 1).toUpperCase(), longLabel: MONTHS_PT[Number(f.month.slice(5, 7)) - 1],
      inCents: f.inCents, outCents: f.outCents, partial: f.partial,
    }))
  }
  const inCents = bars.reduce((a, b) => a + b.inCents, 0)
  const outCents = bars.reduce((a, b) => a + b.outCents, 0)
  return { period, bars, inCents, outCents, leftCents: inCents - outCents, partial: bars.some((b) => b.partial), year }
}

const MONTH_LABEL = (m: YM) => ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][Number(m.slice(5, 7)) - 1]

// ── sugestão de conta fixa (RecurringSuggestions) ───────────────────────

export interface FixedCandidate {
  /** Estabelecimento normalizado: identifica a sugestão (e a dispensa dela) entre um mês e outro. */
  key: string
  name: string
  /** Valor típico (mediana dos meses vistos). */
  cents: number
  day: number
  monthsSeen: number
  /** O lançamento mais recente: o que vira "todo mês" se a pessoa aceitar. */
  latest: Transacao
}

export const FIXED_WINDOW_MONTHS = 4
const FIXED_MIN_MONTHS = 3
const FIXED_VALUE_TOLERANCE_PERCENT = 15
const FIXED_DAY_SPREAD = 7
const FIXED_MIN_CENTS = 1_000

/**
 * Gasto avulso com cara de conta fixa: o mesmo lugar em pelo menos 3 dos últimos 4 meses, uma vez
 * só em cada mês, valor a até 15% da mediana e dias a até 7 dias um do outro. Conservador de
 * propósito: um falso "parece fixo" incomoda mais do que um não visto.
 */
export function fixedSuggestions(s: Snapshot, today: ISODate): FixedCandidate[] {
  const first = ymAdd(ymOf(today), -(FIXED_WINDOW_MONTHS - 1))
  const key = (text: string) => normalizeMerchant(text).trim()
  const covered = new Set([
    ...s.transacoes.filter((t) => t.recorrente).map((t) => key(t.descricao)),
    ...s.contas.filter((c) => c.recorrente).map((c) => key(c.nome)),
  ].filter((k) => k.length > 0))
  const groups = new Map<string, Transacao[]>()
  for (const t of s.transacoes) {
    if (t.tipo !== TIPO.Gasto || t.recorrente || t.faturaId != null || t.compraId != null || t.parcelaNumero != null) continue
    if (t.origem === DEBT_PAYMENT_ORIGIN || t.descricao.includes(' · parcela ') || t.valorCentavos < FIXED_MIN_CENTS) continue
    if (t.data > today || ymOf(t.data) < first) continue
    const k = key(t.descricao)
    groups.set(k, [...(groups.get(k) ?? []), t])
  }
  const out: FixedCandidate[] = []
  for (const [k, list] of groups) {
    if (k.length < 3 || covered.has(k) || [...covered].some((c) => c.includes(k) || k.includes(c))) continue
    const byMonth = new Map<YM, number>()
    for (const t of list) byMonth.set(ymOf(t.data), (byMonth.get(ymOf(t.data)) ?? 0) + 1)
    if (byMonth.size < FIXED_MIN_MONTHS || [...byMonth.values()].some((n) => n !== 1)) continue
    const values = list.map((t) => t.valorCentavos).sort((a, b) => a - b)
    const median = values[Math.floor(values.length / 2)]
    if (values.some((v) => Math.abs(v - median) * 100 > median * FIXED_VALUE_TOLERANCE_PERCENT)) continue
    const days = list.map((t) => dayOf(t.data))
    if (Math.max(...days) - Math.min(...days) > FIXED_DAY_SPREAD) continue
    const latest = list.reduce((a, t) => (t.data > a.data ? t : a))
    out.push({ key: k, name: latest.descricao.trim(), cents: median, day: dayOf(latest.data), monthsSeen: byMonth.size, latest })
  }
  return out.sort((a, b) => b.cents - a.cents)
}

// ── coach (HomeCoach) ───────────────────────────────────────────────────

export interface CoachPattern { id: string; kind: 'estabelecimento' | 'categoria'; title: string; detail: string }

/**
 * Só novidade: o gasto deste mês num lugar ou numa categoria passou de 1,6 vez a média dos três
 * meses completos anteriores. Sem IA. Dispensado não volta.
 */
export function homeCoach(transacoes: Transacao[], today: ISODate, dismissed: Set<string> = new Set()): CoachPattern | null {
  const month = ymOf(today)
  const expenses = (m: YM) => transactionsInMonth(transacoes, m).filter((t) =>
    t.tipo === TIPO.Gasto && t.origem !== DEBT_PAYMENT_ORIGIN && !SYSTEM_CATEGORIES.includes(t.categoria) && t.data <= today && t.valorCentavos > 0)
  const current = expenses(month)
  const history = [1, 2, 3].flatMap((i) => expenses(ymAdd(month, -i)))
  const candidates = (merchant: boolean): { ratio: number; p: CoachPattern }[] => {
    const keyOf = (t: Transacao) => (merchant ? t.descricao.trim().toLowerCase() : t.categoria)
    const group = (list: Transacao[]) => {
      const map = new Map<string, Transacao[]>()
      for (const t of list) map.set(keyOf(t), [...(map.get(keyOf(t)) ?? []), t])
      return map
    }
    const past = group(history)
    const out: { ratio: number; p: CoachPattern }[] = []
    for (const [key, entries] of group(current)) {
      if (!key.trim()) continue
      const total = entries.reduce((a, t) => a + t.valorCentavos, 0)
      const before = past.get(key)
      if (!before) continue
      const baseline = before.reduce((a, t) => a + t.valorCentavos, 0)
      // Comparação exata contra 1,6 × (soma/3), sem arredondar a média.
      if (baseline <= 0 || total * 15 <= baseline * 8) continue
      const id = `coach:v2:${merchant ? 'estabelecimento' : 'categoria'}:${key}`
      if (dismissed.has(id)) continue
      const name = merchant ? entries[0].descricao.trim() : key
      const days = dayOf(today)
      out.push({
        ratio: total / baseline,
        p: {
          id, kind: merchant ? 'estabelecimento' : 'categoria', title: `${name}: ${brl0(total)} em ${days} ${days === 1 ? 'dia' : 'dias'}.`,
          detail: `Nos últimos 3 meses, a média era ${brl0(Math.trunc(baseline / 3))} por mês. ` +
            `No ritmo atual, este mês chega a cerca de ${brl0(Math.trunc(total / days) * lengthOfMonth(today))}.`,
        },
      })
    }
    return out
  }
  const all = [...candidates(true), ...candidates(false)].sort((a, b) => b.ratio - a.ratio)
  return all[0]?.p ?? null
}

// ── fechamento do mês (resumo de MonthClosing) ──────────────────────────

export interface CategoryDiff { categoria: string; cents: number; averageCents: number; diffCents: number }
export interface MissingCharge { name: string; cents: number; categoria: string }

export interface MonthClosing {
  month: YM
  inCents: number
  outCents: number
  leftCents: number
  /** Sobra média dos três meses anteriores com movimento; nula sem histórico. */
  averageLeftCents: number | null
  diffs: CategoryDiff[]
  missing: MissingCharge[]
  empty: boolean
}

/** O cartão do fechamento aparece do dia 1 ao 7. */
export const CLOSING_VISIBLE_UNTIL_DAY = 7

/** O mês que acabou: entrou, saiu, sobrou, as maiores diferenças e a cobrança que não veio. */
export function monthClosing(s: Snapshot, today: ISODate): MonthClosing {
  const month = ymAdd(ymOf(today), -1)
  const flow = monthFlow(s, month, today)
  const previous = [1, 2, 3].map((i) => ymAdd(month, -i))
  const prevFlows = previous.map((m) => monthFlow(s, m, today)).filter((f) => f.inCents !== 0 || f.outCents !== 0)
  const averageLeftCents = prevFlows.length ? Math.trunc(prevFlows.reduce((a, f) => a + f.leftCents, 0) / prevFlows.length) : null

  const now = monthEntries(s.transacoes, month)
  const before = previous.map((m) => monthEntries(s.transacoes, m))
  const withData = before.filter((l) => l.length > 0).length
  let diffs: CategoryDiff[] = []
  if (withData > 0) {
    const names = [...new Set([...now, ...before.flat()].map((t) => t.categoria))]
    const sum = (l: Transacao[], c: string) => l.filter((t) => t.categoria === c).reduce((a, t) => a + t.valorCentavos, 0)
    diffs = names.map((categoria) => {
      const cents = sum(now, categoria), averageCents = Math.trunc(sum(before.flat(), categoria) / withData)
      return { categoria, cents, averageCents, diffCents: cents - averageCents }
    }).filter((d) => Math.abs(d.diffCents) >= 2_000).sort((a, b) => Math.abs(b.diffCents) - Math.abs(a.diffCents)).slice(0, 3)
  }

  // Cobrança vista em pelo menos dois dos três meses anteriores e que não apareceu no mês fechado.
  const key = (t: Transacao) => normalizeMerchant(t.descricao)
  const seenNow = new Set(now.map(key))
  const byKey = new Map<string, Transacao[]>()
  for (const list of before) {
    const seen = new Set<string>()
    for (const t of list) {
      const k = key(t)
      if (seen.has(k)) continue
      seen.add(k)
      byKey.set(k, [...(byKey.get(k) ?? []), t])
    }
  }
  const missing = [...byKey.entries()]
    .filter(([k, list]) => k.length >= 3 && list.length >= 2 && !seenNow.has(k))
    .map(([, list]) => list.reduce((a, t) => (t.data > a.data ? t : a)))
    .filter((t) => t.valorCentavos >= 1_000)
    .sort((a, b) => b.valorCentavos - a.valorCentavos).slice(0, 2)
    .map((t) => ({ name: t.descricao.trim().slice(0, 28), cents: t.valorCentavos, categoria: t.categoria }))

  return {
    month, inCents: flow.inCents, outCents: flow.outCents, leftCents: flow.leftCents, averageLeftCents, diffs, missing,
    empty: flow.inCents === 0 && flow.outCents === 0,
  }
}

export function closingSummary(c: MonthClosing): string {
  const name = MONTHS_PT[Number(c.month.slice(5, 7)) - 1]
  let text = `Em ${name} entraram ${brl0(c.inCents)} e saíram ${brl0(c.outCents)}: ` +
    (c.leftCents >= 0 ? `sobraram ${brl0(c.leftCents)}.` : `faltaram ${brl0(-c.leftCents)}.`)
  if (c.averageLeftCents != null) {
    const d = c.leftCents - c.averageLeftCents
    if (d !== 0) text += ` Isso é ${brl0(Math.abs(d))} ${d > 0 ? 'a mais' : 'a menos'} que a média dos três meses anteriores.`
  }
  const top = c.diffs[0]
  if (top) text += ` A maior diferença foi em ${top.categoria}: ${brl0(top.cents)}, contra uma média de ${brl0(top.averageCents)}.`
  return text
}

// ── "Para você saber" (a Caixa do Android, D3) ──────────────────────────

/** Estado de um aviso, no mesmo formato do Android (`AvisoEntity`): vai e volta no backup. */
export interface Aviso {
  id: string
  /** `${kind}:${level}`: a etapa em que foi dispensado. */
  tipo: string
  estado: 'novo' | 'visto' | 'dispensado' | 'adiado' | 'resolvido' | string
  valorRef: number
  vistoEm?: string | null
  resolvidoEm?: string | null
  dispensadoEm?: string | null
  adiadoAte?: string | null
}

export type InboxKind = 'conta' | 'entrada' | 'limite' | 'falta' | 'fixo' | 'coach' | 'fechamento' | 'acompanhamento'

export interface InboxItem {
  id: string
  kind: InboxKind
  title: string
  body: string
  valueCents: number
  /** "act" pede uma ação (é o que há para confirmar); "watch" é só para saber. */
  group: 'act' | 'watch'
  due: ISODate | null
  /** 0 = previsto; 1 = limite atingido ou conta atrasada. Guardado na dispensa. */
  level: number
  movement?: Movement
  fixed?: FixedCandidate
  closing?: MonthClosing
}

export const stateType = (item: InboxItem) => `${item.kind}:${item.level}`

export interface InboxInput {
  free: FreeToSpend | null
  /** Limites do mês por categoria. */
  limits: Map<string, number>
  coach: CoachPattern | null
  closing: MonthClosing | null
  /** Acompanhamentos pedidos no Intelligence cuja condição vale hoje (`metWatches`). */
  watches?: { watch: { id: number }; title: string; detail: string; key: string }[]
}

/** Os limites do mês: o de cada categoria no mês de hoje. */
export function monthLimits(s: Snapshot, today: ISODate): Map<string, number> {
  const ym = ymOf(today)
  return new Map(s.orcamentos.filter((o) => o.mesReferencia === ym && o.limiteMensalCentavos > 0).map((o) => [o.categoria, o.limiteMensalCentavos]))
}

/** O catálogo do "Para você saber". Não grava nada; a ordem é: o que pede ação, depois por data. */
export function inboxItems(s: Snapshot, today: ISODate, input: InboxInput): InboxItem[] {
  const items: InboxItem[] = []
  const v = spendable(s)
  const current = ymOf(today)
  // Contas antigas vencidas continuam acionáveis mesmo fora do mês da Agenda.
  const old: Movement[] = v.contas.filter((c) => c.status !== 'pago' && ymOf(c.vencimento) < current).map((c) => ({
    date: c.vencimento, descricao: c.nome, cents: (c.tipo === 'a_receber' ? 1 : -1) * c.valorCentavos, status: 'Atrasado',
    balanceAfterCents: null, source: { kind: 'conta', c }, movedFrom: null,
  }))
  const movements = [...monthMovements(v.contas, v.transacoes, v.dividas, today, 2), ...old]
  for (const m of movements) {
    if (['Realizado', 'Pago', 'Recebido'].includes(m.status)) continue
    if (m.date > addDays(today, m.cents > 0 ? 7 : 3)) continue
    if (m.cents > 0 && m.date < today) continue
    const src = m.source
    let id: string
    if (src?.kind === 'conta') id = `conta-${src.c.id}-${ymOf(m.date)}`
    else if (src?.kind === 'parcela') id = `parcela-${src.p.divida.id}-${src.p.numero ?? ymOf(m.date)}`
    else if (src?.kind === 'lancamento') {
      if (src.t.id < 0) continue
      id = `lancamento-${src.t.serieId ?? src.t.id}-${ymOf(m.date)}`
    } else continue
    const overdue = m.date < today
    const title = m.descricao + (overdue ? ' está atrasada' : m.date === today ? (m.cents < 0 ? ' vence hoje' : ' prevista hoje') : ` · ${dm(m.date)}`)
    const body = m.cents < 0 ? 'Já está na previsão do seu saldo. Confirme quando sair da conta.' : 'Entrada prevista; confirme quando receber.'
    items.push({
      id, kind: m.cents < 0 ? 'conta' : 'entrada', title, body, valueCents: Math.abs(m.cents), group: m.cents < 0 ? 'act' : 'watch',
      due: m.date, level: overdue ? 1 : 0, movement: m,
    })
  }

  // Limite: passou, vai passar no ritmo do mês, ou já usou 90%.
  const spent = new Map<string, number>()
  for (const t of monthEntries(s.transacoes, current)) if (t.data <= today) spent.set(t.categoria, (spent.get(t.categoria) ?? 0) + t.valorCentavos)
  for (const [categoria, limit] of input.limits) {
    const cents = spent.get(categoria) ?? 0
    const projected = Math.trunc(cents / dayOf(today) * lengthOfMonth(today))
    const over = cents >= limit
    if (!over && projected <= limit && cents * 10 < limit * 9) continue
    const id = `limite-${categoria}-${current}`
    const title = `${categoria} ${over ? 'atingiu o limite' : 'perto do limite'}`
    const body = `${brl0(cents)} de ${brl0(limit)}. ` + (cents > 0 ? `No ritmo atual: ${brl0(projected)} no mês.` : 'Revise seus gastos do mês.')
    items.push({ id, kind: 'limite', title, body, valueCents: cents, group: 'watch', due: null, level: over ? 1 : 0 })
  }

  const f = input.free
  if (f?.shortfall) {
    const body = `Faltam ${brl0(f.shortfall.cents)} em ${dm(f.shortfall.date)}${f.shortfall.causa ? `, quando sai ${f.shortfall.causa}` : ''}. ` +
      'Vale adiar um gasto ou rever a data de uma conta.'
    items.push({ id: `falta-${f.nextIncome.date}`, kind: 'falta', title: 'Saldo previsto abaixo de zero', body, valueCents: f.shortfall.cents, group: 'act', due: f.shortfall.date, level: 0 })
  }

  for (const c of fixedSuggestions(s, today).slice(0, 3)) {
    items.push({
      id: `fixo-${c.key}`, kind: 'fixo', title: `${c.name} parece uma conta fixa`,
      body: `Apareceu em ${c.monthsSeen} dos últimos ${FIXED_WINDOW_MONTHS} meses, por volta do dia ${c.day}. ` +
        'Marcada como "todo mês", ela entra na previsão dos próximos meses.',
      valueCents: c.cents, group: 'watch', due: null, level: 0, fixed: c,
    })
  }

  // Avisos pedidos no chat: a chave do resultado entra no id, então a regra de categoria volta no
  // mês seguinte mesmo depois de dispensada (como `WatchRules.resultKey` no Android).
  for (const w of input.watches ?? []) {
    items.push({ id: `acomp-${w.watch.id}-${w.key}`, kind: 'acompanhamento', title: w.title, body: w.detail, valueCents: 0, group: 'watch', due: null, level: 0 })
  }

  if (input.coach) items.push({ id: input.coach.id, kind: 'coach', title: input.coach.title, body: input.coach.detail, valueCents: 0, group: 'watch', due: null, level: 0 })

  const closing = input.closing
  if (closing && !closing.empty && dayOf(today) <= CLOSING_VISIBLE_UNTIL_DAY) {
    const name = MONTHS_PT[Number(closing.month.slice(5, 7)) - 1]
    items.push({
      id: `fechamento-${closing.month}`, kind: 'fechamento', title: `Fechamento de ${name}`, body: closingSummary(closing),
      valueCents: closing.leftCents, group: 'watch', due: null, level: 0, closing,
    })
  }

  const seen = new Set<string>()
  return items.filter((i) => (seen.has(i.id) ? false : (seen.add(i.id), true)))
    .map((item, i) => ({ item, i }))
    .sort((a, b) => {
      const g = (x: InboxItem) => (x.group === 'act' ? 0 : 1)
      if (g(a.item) !== g(b.item)) return g(a.item) - g(b.item)
      const da = a.item.due ?? '9999-12-31', db = b.item.due ?? '9999-12-31'
      return da < db ? -1 : da > db ? 1 : a.i - b.i
    })
    .map((w) => w.item)
}

/** Piorou desde a dispensa: subiu de etapa ou o valor mudou mais de 20%. Decisão (fixo, coach) não volta. */
export function worsened(item: InboxItem, state: Aviso): boolean {
  if (item.kind === 'coach' || item.kind === 'fixo' || item.kind === 'fechamento' || item.kind === 'acompanhamento') return false
  const previousLevel = Number(state.tipo.split(':').pop()) || 0
  return item.level > previousLevel || Math.abs(item.valueCents - state.valorRef) > Math.abs(state.valorRef) * 0.2
}

/** O que aparece: dispensado só volta se piorou; adiado volta no dia marcado. */
export function visibleInbox(items: InboxItem[], states: Aviso[], today: ISODate): InboxItem[] {
  const byId = new Map(states.map((a) => [a.id, a]))
  return items.filter((item) => {
    const state = byId.get(item.id)
    switch (state?.estado) {
      case 'resolvido': return false
      case 'dispensado': return worsened(item, state)
      case 'adiado': return !state.adiadoAte || today >= state.adiadoAte
      default: return true
    }
  })
}

/** A lista de avisos com este dispensado (mesmo formato do Android). */
export function dismissInbox(states: Aviso[], item: InboxItem, today: ISODate): Aviso[] {
  const previous = states.find((a) => a.id === item.id)
  const next: Aviso = {
    id: item.id, tipo: stateType(item), estado: 'dispensado', valorRef: item.valueCents,
    vistoEm: previous?.vistoEm ?? today, resolvidoEm: null, dispensadoEm: today, adiadoAte: null,
  }
  return [...states.filter((a) => a.id !== item.id), next]
}

/** Os avisos guardados no snapshot (vindos do backup do Android ou dispensados aqui). */
export function avisosOf(s: Snapshot): Aviso[] {
  const raw = s.meta.preservado?.avisos
  if (!Array.isArray(raw)) return []
  return raw.filter((a): a is Aviso => !!a && typeof a === 'object' && typeof (a as Aviso).id === 'string' && typeof (a as Aviso).estado === 'string')
    .map((a) => ({ ...a, tipo: typeof a.tipo === 'string' ? a.tipo : 'aviso:0', valorRef: typeof a.valorRef === 'number' ? a.valorRef : 0 }))
}

/** O `meta.preservado` com a lista nova de avisos (o resto do que veio do Android fica como está). */
export function withAvisos(s: Snapshot, avisos: Aviso[]): Record<string, unknown> {
  return { ...(s.meta.preservado ?? {}), avisos }
}

export const dismissedIds = (states: Aviso[]) => new Set(states.filter((a) => a.estado === 'dispensado').map((a) => a.id))
