/**
 * Planejar (Fase 7 do iOS, compartilhado com o web): o Fluxo (calendário do mês, projeção em
 * degraus até o fim do mês seguinte, dia mais apertado), o comprometimento da renda (regra nova,
 * aviso acima de 60%), o simulador de compra (porta do `PurchaseSimulatorV2` do Android) e a lista
 * de desejos. Tudo é cálculo sobre `project`: a compra simulada entra como movimento extra na
 * memória e nada é gravado.
 */
import {
  type DayBalance, type ExtraMovement, type FreeToSpend, type Movement, freeToSpend, isMainIncome, monthCashFlow, monthLows,
  paymentWindow, project, variableProvision,
} from './cashflow'
import { type ISODate, type YM, MONTHS_PT, addDays, addMonths, maxDate, minDate, weekday, ymAdd, ymAtDay, ymEnd, ymOf } from './civil'
import { brl0 } from './money'
import { type AgendaDay, agenda } from './queries'
import { TIPO, type Snapshot } from './types'
import { engine, resolveInvoice } from './wallet'

const monthName = (ym: YM) => MONTHS_PT[Number(ym.slice(5, 7)) - 1]

// ── Fluxo: o calendário do mês ──────────────────────────────────────────

export interface FlowCalendar {
  month: YM
  /** Dias em branco antes do dia 1 (domingo = 0). */
  leading: number
  days: AgendaDay[]
}

/** O mês da Agenda dia a dia: o que entrou e saiu, o previsto e o saldo ao fim de cada dia. */
export function flowCalendar(s: Snapshot, today: ISODate, month: YM): FlowCalendar {
  const first = ymAtDay(month, 1)
  const map = agenda(s, today, first, ymEnd(month))
  return { month, leading: weekday(first), days: [...map.values()] }
}

export const dayHasIn = (d: AgendaDay) => d.movements.some((m) => m.cents > 0)
export const dayHasOut = (d: AgendaDay) => d.movements.some((m) => m.cents < 0) || d.emAberto.length > 0

// ── Fluxo: a projeção em degraus ────────────────────────────────────────

export interface FlowProjection {
  today: ISODate
  end: ISODate
  marginCents: number
  /** Saldo em conta hoje, antes do que ainda vai acontecer hoje. */
  startCents: number
  series: DayBalance[]
  movements: Movement[]
  /** O dia mais apertado do período e o que leva o saldo até ele. */
  tightest: DayBalance & { causa: string | null }
  belowMargin: boolean
  negative: boolean
}

/** De hoje até o fim do mês seguinte, pela Agenda (sem estimativa do dia a dia). */
export function flowProjection(s: Snapshot, today: ISODate): FlowProjection {
  const end = ymEnd(ymAdd(ymOf(today), 1))
  const p = project(...engine(s), today, end)
  const low = p.lowest
  const lastOut = [...p.movements].filter((m) => m.date <= low.date && m.cents < 0).pop()
  const margin = s.meta.margemCentavos
  return {
    today, end: p.end, marginCents: margin, startCents: p.accountCents, series: p.series, movements: p.movements,
    tightest: { ...low, causa: lastOut?.descricao || null }, belowMargin: low.cents < margin, negative: low.cents < 0,
  }
}

// ── comprometimento da renda ────────────────────────────────────────────

export const COMMITMENT_WARN = 0.6

export type CommitmentPart = 'Faturas do cartão' | 'Contas a pagar' | 'Gastos fixos' | 'Parcelas de dívidas'

export interface IncomeCommitment {
  month: YM
  /** Entradas do mês que se repetem: renda principal, receitas fixas e a receber fixo. */
  incomeCents: number
  committedCents: number
  parts: { label: CommitmentPart; cents: number }[]
  /** Parte da renda já comprometida (0,54 = 54%); nula sem renda no mês. */
  ratio: number | null
  high: boolean
}

/**
 * Quanto da renda do mês já tem destino: faturas, contas a pagar, gastos fixos e parcelas de
 * dívidas. O gasto do dia a dia e o aporte em meta não entram (aporte é escolha, não compromisso).
 * `extraCents` soma um compromisso simulado (a parcela de uma compra) sem gravar.
 */
export function incomeCommitment(s: Snapshot, month: YM, today: ISODate, extraCents = 0): IncomeCommitment {
  const [contas, transacoes, dividas] = engine(s)
  const flow = monthCashFlow(contas, transacoes, dividas, month, today)
  const sum = (l: { valorCentavos: number }[]) => l.reduce((a, x) => a + x.valorCentavos, 0)
  const invoiceIds = new Set(s.faturas.map((f) => f.contaId))
  const lanc = [...flow.recorrentes, ...flow.avulsas]
  const income = sum(lanc.filter((t) => t.tipo === TIPO.Receita && !t.extra && (t.recorrente || isMainIncome(t)))) +
    sum(flow.receivable.filter((c) => c.recorrente))
  const parts: { label: CommitmentPart; cents: number }[] = [
    { label: 'Faturas do cartão', cents: sum(flow.payable.filter((c) => invoiceIds.has(c.id) || c.nome.startsWith('Fatura '))) + extraCents },
    { label: 'Contas a pagar', cents: sum(flow.payable.filter((c) => !invoiceIds.has(c.id) && !c.nome.startsWith('Fatura '))) },
    { label: 'Gastos fixos', cents: sum(flow.recorrentes.filter((t) => t.tipo === TIPO.Gasto)) },
    { label: 'Parcelas de dívidas', cents: sum(flow.debtsDue) },
  ]
  const committed = parts.reduce((a, p) => a + p.cents, 0)
  const ratio = income > 0 ? committed / income : null
  return { month, incomeCents: income, committedCents: committed, parts: parts.filter((p) => p.cents > 0), ratio, high: ratio != null && ratio > COMMITMENT_WARN }
}

export const percent = (ratio: number) => `${Math.round(ratio * 100)}%`

// ── simulador de compra ─────────────────────────────────────────────────

export const SIM_HORIZON_MONTHS = 6
/** Folga abaixo disso (depois da margem) é "Apertado", como no Android. */
export const TIGHT_CENTS = 30_000
export const MAX_SIM_PARCELS = 24

export type Verdict = 'Cabe' | 'Apertado' | 'Não cabe'

export interface PurchaseInput {
  valorCentavos: number
  /** Dia da compra (à vista: o dia em que o dinheiro sai). */
  data: ISODate
  /** Nulo = à vista (PIX ou débito). */
  cartao: string | null
  parcelas: number
}

export interface PurchasePayment {
  date: ISODate
  cents: number
  numero: number
  total: number
}

export interface PurchaseSchedule {
  payments: PurchasePayment[]
  /** As datas saem do fechamento e do vencimento informados do cartão (falso: estimadas). */
  certa: boolean
}

/**
 * Quando cada parte da compra sai da conta: à vista no dia; no cartão, no vencimento da fatura
 * que recebe cada parcela (a mesma regra de `addCardPurchase`). Sem dia de vencimento conhecido,
 * a parcela 1 vence um mês depois da compra. A diferença de centavos vai nas primeiras parcelas.
 */
export function purchaseSchedule(s: Snapshot, input: PurchaseInput): PurchaseSchedule {
  const total = input.valorCentavos
  if (!input.cartao) return { payments: [{ date: input.data, cents: total, numero: 1, total: 1 }], certa: true }
  const n = Math.max(1, Math.min(MAX_SIM_PARCELS, Math.trunc(input.parcelas)))
  const base = Math.trunc(total / n)
  const remainder = total % n
  let certa = true
  const payments = Array.from({ length: n }, (_, i) => {
    const r = resolveInvoice(s, input.cartao!, input.data, i)
    if (!r?.certa) certa = false
    return { date: r?.vencimento ?? addMonths(input.data, i + 1), cents: base + (i < remainder ? 1 : 0), numero: i + 1, total: n }
  })
  return { payments, certa }
}

export interface MonthLow { month: YM; withoutCents: number; withCents: number; date: ISODate }

export interface PurchaseSimulation {
  input: PurchaseInput
  schedule: PurchaseSchedule
  marginCents: number
  horizonEnd: ISODate
  /** Menor saldo previsto de cada mês, sem e com a compra (do mês de hoje até 6 meses à frente). */
  months: MonthLow[]
  worst: MonthLow
  verdict: Verdict
  sentence: string
  free: { before: FreeToSpend | null; after: FreeToSpend | null }
  /** No cartão, o mês em que a parcela pesa mais na renda, antes e depois dela. Nulo à vista ou sem renda. */
  commitment: { before: IncomeCommitment; after: IncomeCommitment } | null
  /** Primeiro dia de compra, a partir do escolhido, em que ela cabe mantendo a margem. */
  firstViable: ISODate | null
  /** A segunda conta, ao lado: com a estimativa do dia a dia. Não muda o veredito. */
  estimate: { monthlyCents: number; worst: MonthLow; note: string | null } | null
}

const asExtra = (payments: PurchasePayment[], end: ISODate, label: string): ExtraMovement[] =>
  // Parcelas depois do horizonte pesam no último dia dele: não somem da conta (como no Android).
  payments.map((p) => ({ date: minDate(p.date, end), cents: -p.cents, label: p.total > 1 ? `${label} · parcela ${p.numero}/${p.total}` : label }))

function verdictOf(worstCents: number, marginCents: number): Verdict {
  const slack = worstCents - marginCents
  return slack < 0 ? 'Não cabe' : slack < TIGHT_CENTS ? 'Apertado' : 'Cabe'
}

function zipLows(base: { month: YM; low: DayBalance }[], other: { month: YM; low: DayBalance }[]): MonthLow[] {
  const by = new Map(other.map((m) => [m.month, m.low]))
  return base.map((m) => {
    const w = by.get(m.month) ?? m.low
    return { month: m.month, withoutCents: m.low.cents, withCents: w.cents, date: w.date }
  })
}

const worstOf = (months: MonthLow[]) => months.reduce((a, b) => (b.withCents < a.withCents ? b : a))

export function verdictSentence(verdict: Verdict, worst: MonthLow, marginCents: number): string {
  const month = monthName(worst.month)
  const low = brl0(worst.withCents)
  if (verdict === 'Cabe') return `O menor saldo fica em ${low} em ${month}, acima da margem de segurança.`
  if (verdict === 'Apertado') return `Cabe, mas o menor saldo fica em ${low} em ${month}, perto da margem de segurança.`
  return worst.withCents < 0
    ? `Faltariam ${brl0(-worst.withCents)} em ${month}.`
    : `O saldo de ${month} ficaria em ${low}, abaixo da sua margem de segurança de ${brl0(marginCents)}.`
}

/** O primeiro dia, de `from` até `end`, em que a compra não deixa o saldo abaixo da margem. */
function firstViableDate(s: Snapshot, input: PurchaseInput, base: DayBalance[], from: ISODate, end: ISODate, margin: number): ISODate | null {
  const index = new Map(base.map((d, i) => [d.date, i]))
  for (let day = from; day <= end; day = addDays(day, 1)) {
    const { payments } = purchaseSchedule(s, { ...input, data: day })
    const cut = new Array<number>(base.length).fill(0)
    for (const p of payments) {
      const i = index.get(maxDate(minDate(p.date, end), base[0].date))
      if (i != null) cut[i] += p.cents
    }
    let paid = 0
    let ok = true
    for (let i = 0; i < base.length && ok; i++) {
      paid += cut[i]
      if (base[i].cents - paid < margin) ok = false
    }
    if (ok) return day
  }
  return null
}

export function simulatePurchase(s: Snapshot, today: ISODate, input: PurchaseInput, label = 'Compra simulada'): PurchaseSimulation {
  const margin = s.meta.margemCentavos
  const end = ymEnd(ymAdd(ymOf(today), SIM_HORIZON_MONTHS))
  const data = maxDate(input.data, today)
  const fixed = { ...input, data }
  const schedule = purchaseSchedule(s, fixed)
  const extra = asExtra(schedule.payments, end, label)
  const v = engine(s)
  const base = project(...v, today, end)
  const withP = project(...v, today, end, extra)
  const months = zipLows(monthLows(base), monthLows(withP))
  const worst = worstOf(months)
  const verdict = verdictOf(worst.withCents, margin)

  // Compromissos por mês: o mês em que a parcela pesa mais. À vista não vira compromisso.
  const byMonth = new Map<YM, number>()
  if (input.cartao) for (const p of schedule.payments) if (p.date <= end) byMonth.set(ymOf(p.date), (byMonth.get(ymOf(p.date)) ?? 0) + p.cents)
  let commitment: PurchaseSimulation['commitment'] = null
  for (const [month, cents] of byMonth) {
    const before = incomeCommitment(s, month, today)
    if (before.ratio == null) continue
    const after = incomeCommitment(s, month, today, cents)
    if (!commitment || (after.ratio ?? 0) > (commitment.after.ratio ?? 0)) commitment = { before, after }
  }

  let firstViable: ISODate | null
  if (verdict !== 'Não cabe') firstViable = data
  else if (!input.cartao) firstViable = paymentWindow(base, input.valorCentavos, margin, data).firstWithMargin
  else firstViable = firstViableDate(s, fixed, base.series, addDays(data, 1), addDays(today, 183), margin)

  let estimate: PurchaseSimulation['estimate'] = null
  const provision = variableProvision(...v, today)
  if (provision) {
    const eBase = project(...v, today, end, [], provision)
    const eWith = project(...v, today, end, extra, provision)
    const eWorst = worstOf(zipLows(monthLows(eBase), monthLows(eWith)))
    let note: string | null = null
    if (verdict !== 'Não cabe' && eWorst.withCents < margin) {
      const month = monthName(eWorst.month)
      const tail = eWorst.withCents < 0
        ? `faltariam ${brl0(-eWorst.withCents)} em ${month}`
        : `o menor saldo ficaria em ${brl0(eWorst.withCents)} em ${month}, abaixo da margem de segurança`
      note = `Contando seus gastos do dia a dia (cerca de ${brl0(provision.monthlyAverageCents)} por mês, estimativa fora da Agenda), ${tail}.`
    }
    estimate = { monthlyCents: provision.monthlyAverageCents, worst: eWorst, note }
  }

  return {
    input: fixed, schedule, marginCents: margin, horizonEnd: end, months, worst, verdict,
    sentence: verdictSentence(verdict, worst, margin),
    free: { before: freeToSpend(...v, today, margin), after: freeToSpend(...v, today, margin, extra) },
    commitment, firstViable, estimate,
  }
}

// ── lista de desejos ────────────────────────────────────────────────────

export interface Desejo { id: string; nome: string; valorCentavos: number }

export interface WishLine {
  desejo: Desejo
  /** Primeiro dia em que cabe à vista mantendo a margem, depois dos anteriores da lista. */
  quando: ISODate | null
  /** Sem caber com a margem: o primeiro dia em que cabe usando ela. */
  soUsandoMargem: ISODate | null
  menor: DayBalance | null
}

export const WISHLIST_DAYS = 183

/**
 * A lista de desejos em ordem: cada item entra na primeira data em que cabe à vista, depois dos
 * anteriores (o que um usa, o próximo não tem). Só na memória; os itens que cabem voltam como
 * `extras` para a Agenda desenhar a simulação.
 */
export function wishlistPlan(s: Snapshot, today: ISODate, desejos: Desejo[]): { linhas: WishLine[]; extras: ExtraMovement[]; horizon: ISODate } {
  const horizon = addDays(today, WISHLIST_DAYS)
  const extras: ExtraMovement[] = []
  const linhas = desejos.map((desejo) => {
    const p = project(...engine(s), today, horizon, extras)
    const w = paymentWindow(p, desejo.valorCentavos, s.meta.margemCentavos)
    const quando = w.firstWithMargin
    if (quando) extras.push({ date: quando, cents: -desejo.valorCentavos, label: desejo.nome })
    return { desejo, quando, soUsandoMargem: !quando && w.firstViable ? w.firstViable : null, menor: w.lowestAfter }
  })
  return { linhas, extras, horizon }
}
