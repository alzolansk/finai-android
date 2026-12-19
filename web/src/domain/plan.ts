/**
 * Planejar (Fase 7 do iOS, compartilhado com o web): o Fluxo (calendário do mês, projeção em
 * degraus até o fim do mês seguinte, dia mais apertado), o comprometimento da renda (regra nova,
 * aviso acima de 60%), o simulador de compra (porta do `PurchaseSimulatorV2` do Android) e a lista
 * de desejos. Tudo é cálculo sobre `project`: a compra simulada entra como movimento extra na
 * memória e nada é gravado.
 */
import {
  type DayBalance, type ExtraMovement, type FreeToSpend, type Movement, type Projection, freeToSpend, isMainIncome, monthCashFlow, monthLows,
  paymentWindow, project, variableProvision,
} from './cashflow'
import { type ISODate, type YM, MONTHS_PT, addDays, addMonths, dm, maxDate, minDate, weekday, ymAdd, ymAtDay, ymEnd, ymOf } from './civil'
import { limitsOf } from './budget'
import { periodSummaries, periodsUntil } from './cycles'
import { monthEntries } from './home'
import { brl0 } from './money'
import { planningOf } from './split'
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

// ── "Posso comprar?": o conselho ────────────────────────────────────────
//
// O veredito do fluxo (`simulatePurchase`) só olha o que está lançado: uma compra que deixa o saldo
// positivo pode ainda comer o dia a dia do mês, o dinheiro das metas ou o limite da categoria. O
// conselho junta tudo, só aqui (as projeções gerais, os ciclos e o calendário seguem sem
// estimativa). Cada camada entra uma vez, na ordem das prioridades:
//   1. contas lançadas: contas, faturas, parcelas e aportes agendados;
//   2. margem de segurança: o colchão que você escolheu;
//   3. dia a dia: a média dos gastos variáveis menos o que já foi lançado em cada mês
//      (`variableProvision`, o que já saiu não é contado de novo);
//   4. metas: o que cada ciclo (ou mês) ainda pede e não foi lançado, separado no início dele;
//   5. limite da categoria: o gasto lançado no mês da compra + a compra, contra o limite.
//
// Critérios (sem percentuais arbitrários; cada um diz qual regra sua a compra quebra):
//   - faltar dinheiro para o que está lançado, ou usar a margem de segurança: Não recomendado;
//   - contando o dia a dia, faltar dinheiro: Não recomendado; usar parte da margem: Apertado;
//   - tirar do que as metas pedem: Não recomendado se as metas vêm antes (padrão), Apertado se
//     você marcou que elas podem esperar (`Planejamento.metasNaCompra`);
//   - passar do limite da categoria: Apertado se o excesso cabe na sobra dos outros limites do mês
//     (dá para compensar), Não recomendado se passa também do total dos limites.

export type AdviceLevel = 'Confortável' | 'Apertado' | 'Não recomendado'
export type ReasonTone = 'ok' | 'warn' | 'bad'

export interface AdviceReason {
  /** De onde vem o motivo: fluxo lançado, dia a dia, metas ou limite da categoria. */
  topic: 'fluxo' | 'dia_a_dia' | 'metas' | 'categoria'
  tone: ReasonTone
  text: string
  /** A regra aplicada, em uma frase (para o "Por quê?"). */
  rule: string
}

export interface GoalCut {
  cents: number
  /** O período em que o corte cai (ciclo ou mês). */
  where: string
  /** Pela ordem das suas metas, de quem sai primeiro (a de prioridade mais baixa). */
  goals: { nome: string; cents: number; monthlyCents: number }[]
}

export interface PurchaseAdvice {
  sim: PurchaseSimulation
  level: AdviceLevel
  sentence: string
  /** Do mais grave para o mais leve. */
  reasons: AdviceReason[]
  /** Média mensal do dia a dia e o que ainda falta sair neste mês; nulo sem 2 meses de histórico. */
  daily: { monthlyCents: number; remainingMonthCents: number } | null
  /** O que as metas pedem e ainda não foi lançado, de hoje até o fim do horizonte. */
  goalsPendingCents: number
  goalCut: GoalCut | null
  category: { categoria: string; limitCents: number; spentCents: number; afterCents: number; otherRoomCents: number } | null
  /** Menor saldo em cada camada, com a compra: lançado, + dia a dia, + metas. */
  lows: { cashCents: number; dailyCents: number; goalsCents: number }
  /**
   * O gráfico, nas duas perspectivas, sem e com a compra: `lancado` só com o que está na Agenda;
   * `realista` com a estimativa do dia a dia e os aportes que as metas ainda pedem.
   */
  perspectives: { lancado: MonthLow[]; realista: MonthLow[] }
  metasNaCompra: 'proteger' | 'flexivel'
}

export interface AdviceInput extends PurchaseInput {
  /** A categoria da compra (para o limite); nula ou sem limite, não pesa. */
  categoria?: string | null
}

export function purchaseAdvice(s: Snapshot, today: ISODate, input: AdviceInput, label = 'Compra simulada'): PurchaseAdvice {
  const sim = simulatePurchase(s, today, input, label)
  const margin = sim.marginCents
  const end = sim.horizonEnd
  const v = engine(s)
  const extra = asExtra(sim.schedule.payments, end, label)
  const provision = variableProvision(...v, today)
  const { metasNaCompra } = planningOf(s.meta)

  // As metas: o pendente de cada período de hoje até o fim, separado no primeiro dia dele.
  const goalPeriods = periodSummaries(s, today, periodsUntil(s, today, end)).filter((p) => p.goalsPendingCents > 0)
  const goalExtras: ExtraMovement[] = goalPeriods.map((p) => ({ date: maxDate(p.period.from, today), cents: -p.goalsPendingCents, label: 'Metas' }))
  const goalsPending = goalExtras.reduce((a, g) => a - g.cents, 0)

  const cash1 = project(...v, today, end, extra)
  const daily0 = provision ? project(...v, today, end, [], provision) : project(...v, today, end)
  const daily1 = provision ? project(...v, today, end, extra, provision) : cash1
  const goals0 = project(...v, today, end, goalExtras, provision)
  const goals1 = project(...v, today, end, [...extra, ...goalExtras], provision)
  const perspectives = { lancado: sim.months, realista: zipLows(monthLows(goals0), monthLows(goals1)) }

  const reasons: AdviceReason[] = []
  const when = (d: DayBalance) => `em ${dm(d.date)}`

  // 1 e 2. contas lançadas e margem de segurança
  const worst = sim.worst
  const cashRule = 'Contas lançadas e a margem de segurança vêm primeiro: usar qualquer uma delas não é recomendado.'
  if (worst.withCents < 0) reasons.push({ topic: 'fluxo', tone: 'bad', rule: cashRule, text: `Faltariam ${brl0(-worst.withCents)} em ${monthName(worst.month)} para o que já está lançado.` })
  else if (worst.withCents < margin) reasons.push({ topic: 'fluxo', tone: 'bad', rule: cashRule, text: `Usaria ${brl0(margin - worst.withCents)} da margem de segurança em ${monthName(worst.month)} (o saldo cairia para ${brl0(worst.withCents)}).` })
  else reasons.push({ topic: 'fluxo', tone: 'ok', rule: cashRule, text: `Contas lançadas e margem de pé: o menor saldo fica em ${brl0(worst.withCents)} em ${monthName(worst.month)}.` })

  // 3. dia a dia
  let daily: PurchaseAdvice['daily'] = null
  if (provision) {
    const known = monthCashFlow(...v, ymOf(today), today)
    const spent = known.avulsas.filter((t) => t.tipo === TIPO.Gasto).reduce((a, t) => a + t.valorCentavos, 0) +
      known.payable.filter((c) => !c.recorrente).reduce((a, c) => a + c.valorCentavos, 0)
    daily = { monthlyCents: provision.monthlyAverageCents, remainingMonthCents: Math.max(0, provision.monthlyAverageCents - spent) }
    const rule = 'Contando o dia a dia, faltar dinheiro não é recomendado; usar parte da margem é apertado.'
    const low = daily1.lowest
    const before = daily0.lowest.cents < 0 ? ' Mesmo sem a compra já faltaria.' : ''
    if (low.cents < 0) reasons.push({ topic: 'dia_a_dia', tone: 'bad', rule, text: `Com o dia a dia (≈ ${brl0(provision.monthlyAverageCents)} por mês), faltariam ${brl0(-low.cents)} ${when(low)}.${before}` })
    else if (low.cents < margin) reasons.push({ topic: 'dia_a_dia', tone: 'warn', rule, text: `Com o dia a dia (≈ ${brl0(provision.monthlyAverageCents)} por mês), o saldo encostaria na margem: ${brl0(low.cents)} ${when(low)}.` })
    else reasons.push({ topic: 'dia_a_dia', tone: 'ok', rule, text: `Com o dia a dia (≈ ${brl0(provision.monthlyAverageCents)} por mês), o menor saldo fica em ${brl0(low.cents)} ${when(low)}.` })
  }

  // 4. metas: a parte da compra que sai do dinheiro das metas (o que o dia a dia já não explicava).
  let goalCut: GoalCut | null = null
  if (goalsPending > 0) {
    const rule = metasNaCompra === 'proteger'
      ? 'Suas metas vêm antes de compras: tirar delas não é recomendado.'
      : 'Você marcou que as metas podem esperar: tirar delas é apertado.'
    const short = (p: Projection) => Math.max(0, margin - p.lowest.cents)
    const cut = Math.max(0, (short(goals1) - short(goals0)) - (short(daily1) - short(daily0)))
    if (cut > 0) {
      // O período em que o saldo com as metas fica mais baixo; dentro dele, sai primeiro da meta de prioridade mais baixa.
      const hit = [...goalPeriods].reverse().find((p) => maxDate(p.period.from, today) <= goals1.lowest.date) ?? goalPeriods[0]
      const rank = new Map(s.objetivos.map((o) => [o.id, o.prioridade]))
      let left = Math.min(cut, hit.goalsPendingCents)
      const goals: GoalCut['goals'] = []
      for (const g of [...hit.goals].filter((x) => x.pendingCents > 0).sort((a, b) => (rank.get(b.id) ?? 0) - (rank.get(a.id) ?? 0) || b.id - a.id)) {
        if (left <= 0) break
        const take = Math.min(left, g.pendingCents)
        goals.push({ nome: g.nome, cents: take, monthlyCents: g.monthlyCents })
        left -= take
      }
      const where = hit.period.kind === 'ciclo' ? `no ciclo de ${hit.period.label}` : `em ${monthName(ymOf(hit.period.from))}`
      const taken = goals.reduce((a, g) => a + g.cents, 0)
      goalCut = { cents: taken, where, goals }
      const who = goals.length ? ` Sairia de ${goals.map((g) => `${g.nome} (${brl0(g.cents)})`).join(' e ')}.` : ''
      reasons.push({ topic: 'metas', tone: metasNaCompra === 'proteger' ? 'bad' : 'warn', rule, text: `Tiraria ${brl0(taken)} do que as metas pedem ${where}.${who}` })
    } else if (short(goals0) > 0) {
      reasons.push({ topic: 'metas', tone: 'warn', rule, text: `Mesmo sem a compra, os aportes das metas (${brl0(goalsPending)} até ${dm(end)}) já não cabem inteiros.` })
    } else reasons.push({ topic: 'metas', tone: 'ok', rule, text: `Os aportes das metas continuam cabendo (${brl0(goalsPending)} até ${dm(end)}).` })
  }

  // 5. limite da categoria, no mês da compra: o que já foi lançado + a compra (cartão conta pela data da compra).
  let category: PurchaseAdvice['category'] = null
  const cat = input.categoria?.trim()
  if (cat) {
    const month = ymOf(sim.input.data)
    // Mês futuro ainda sem limites: valem os deste mês.
    const limits = (limitsOf(s, month).size > 0 || month <= ymOf(today)) ? limitsOf(s, month) : limitsOf(s, ymOf(today))
    const limit = limits.get(cat)
    if (limit != null) {
      const entries = monthEntries(s.transacoes, month).filter((t) => t.data <= today)
      const spentOf = (c: string) => entries.filter((t) => t.categoria === c).reduce((a, t) => a + t.valorCentavos, 0)
      const spentCat = spentOf(cat)
      const after = spentCat + input.valorCentavos
      // A sobra dos outros limites do mês: o que dá para compensar sem passar do total.
      let otherRoom = 0
      for (const [c, l] of limits) if (c !== cat) otherRoom += Math.max(0, l - spentOf(c))
      category = { categoria: cat, limitCents: limit, spentCents: spentCat, afterCents: after, otherRoomCents: otherRoom }
      const left = Math.max(0, limit - spentCat)
      const rule = 'Passar do limite é apertado quando dá para compensar na sobra dos outros limites do mês; se passa também do total deles, não é recomendado.'
      if (after > limit) {
        const over = after - limit
        const fits = over <= otherRoom
        reasons.push({
          topic: 'categoria', tone: fits ? 'warn' : 'bad', rule,
          text: fits
            ? `${cat} passaria ${brl0(over)} do limite de ${brl0(limit)}; dá para compensar com a sobra de ${brl0(otherRoom)} nos outros limites.`
            : `${cat} passaria ${brl0(over)} do limite de ${brl0(limit)}${otherRoom > 0 ? `, mais que a sobra de ${brl0(otherRoom)} nos outros limites` : ''} (restavam ${brl0(left)}).`,
        })
      } else reasons.push({ topic: 'categoria', tone: 'ok', rule, text: `Cabe no limite de ${cat}: restavam ${brl0(left)} e sobram ${brl0(limit - after)}.` })
    }
  }

  const rank: Record<ReasonTone, number> = { bad: 0, warn: 1, ok: 2 }
  reasons.sort((a, b) => rank[a.tone] - rank[b.tone])
  const level: AdviceLevel = reasons.some((r) => r.tone === 'bad') ? 'Não recomendado' : reasons.some((r) => r.tone === 'warn') ? 'Apertado' : 'Confortável'
  const bads = reasons.filter((r) => r.tone === 'bad').length
  const warns = reasons.filter((r) => r.tone === 'warn').length
  const sentence = level === 'Confortável'
    ? 'Cabe com folga.'
    : level === 'Apertado'
      ? `Cabe, mas aperta: ${warns === 1 ? 'um ponto pede atenção' : `${warns} pontos pedem atenção`}.`
      : `Melhor não agora: ${bads === 1 ? 'um ponto não fecha' : `${bads} pontos não fecham`}.`
  return {
    sim, level, sentence, reasons, daily, goalsPendingCents: goalsPending, goalCut, category,
    lows: { cashCents: cash1.lowest.cents, dailyCents: daily1.lowest.cents, goalsCents: goals1.lowest.cents },
    perspectives, metasNaCompra,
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
