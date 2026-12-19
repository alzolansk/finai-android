/**
 * Planejar por período (regra nova do iOS e do web): o mês-calendário ou o ciclo salarial, que vai
 * de um recebimento da renda principal até a véspera do próximo, mesmo atravessando meses (um
 * salário de 30/12 paga o ciclo de 30/12 a 14/01, e a conta de 12/01 é desse ciclo).
 *
 * Os ciclos saem das ocorrências das receitas principais cadastradas (`incomeFamily`, as duas
 * partes de um salário dividido, as entradas únicas marcadas como renda), com as exceções e as
 * mudanças de data de cada mês. Nenhuma data ou valor fixo: tudo vem dos registros.
 *
 * Cada período tem o saldo inicial (o fim do dia anterior: não é receita), as receitas, as contas,
 * os aportes, o saldo projetado no fim e, para o período de hoje e os futuros, o que já está
 * provisionado para compromissos, o que as metas pedem e o que sobra de verdade. Os números
 * passam pelo mesmo motor do calendário (`settledMovements` + `project`): a soma de um período
 * bate com o saldo do calendário no último dia dele. A estimativa do dia a dia não entra aqui
 * (só no "Posso comprar?").
 */
import { type DayBalance, type Movement, isMainIncome, project, settledMovements } from './cashflow'
import { type ISODate, type YM, addDays, addMonths, dm, maxDate, minDate, ymAdd, ymAtDay, ymDiff, ymEnd, ymLength, ymLong, ymOf } from './civil'
import { goalAsks } from './goals'
import { incomeFamily } from './income'
import { fold } from './queries'
import { isGoalContribution, isRecurringSeries, occurrenceFor } from './series'
import { DEBT_PAYMENT_ORIGIN, TIPO, type Snapshot, type Transacao } from './types'
import { spendable } from './wallet'

// ── o que é cada movimento ──────────────────────────────────────────────

/** "Saldo inicial" do cadastro: abre o saldo, não é renda. */
export const isOpeningBalance = (t: Transacao) => t.tipo === TIPO.Receita && !t.rendaPrincipal && fold(t.descricao).trim() === 'saldo inicial'

export type LineKind = 'renda' | 'receita' | 'ajuste' | 'conta' | 'fatura' | 'parcela' | 'fixo' | 'gasto' | 'aporte'

export const LINE_LABEL: Record<LineKind, string> = {
  renda: 'Renda principal', receita: 'Receita', ajuste: 'Ajuste de saldo', conta: 'Conta', fatura: 'Fatura',
  parcela: 'Parcela de dívida', fixo: 'Gasto fixo', gasto: 'Gasto', aporte: 'Aporte',
}

/** Contas, faturas, parcelas e gastos fixos: o que o período tem de pagar. */
export const isBill = (k: LineKind) => k === 'conta' || k === 'fatura' || k === 'parcela' || k === 'fixo'

function kindOf(m: Movement, invoices: Set<number>, mainIds: Set<number>): LineKind {
  const src = m.source
  if (src?.kind === 'conta') return src.c.tipo === 'a_receber' ? 'receita' : invoices.has(src.c.id) ? 'fatura' : 'conta'
  if (src?.kind === 'parcela') return 'parcela'
  if (src?.kind === 'lancamento') {
    const t = src.t
    if (isGoalContribution(t)) return 'aporte'
    if (t.tipo === TIPO.Ajuste || isOpeningBalance(t)) return 'ajuste'
    if (t.tipo === TIPO.Receita) return mainIds.has(t.id) || isMainIncome(t) ? 'renda' : 'receita'
    if (t.origem === DEBT_PAYMENT_ORIGIN) return 'parcela'
    return t.recorrente ? 'fixo' : 'gasto'
  }
  return m.cents < 0 ? 'gasto' : 'receita'
}

// ── as datas da renda principal ─────────────────────────────────────────

export interface PayEvent {
  date: ISODate
  cents: number
  descricao: string
  /** Sem renda lançada nessa data: um mês depois da última (só para fechar o ciclo). */
  estimated: boolean
}

/** As linhas que fazem a renda principal: as séries da família do salário e as entradas únicas marcadas. */
function mainIncomeRows(transacoes: Transacao[]): Transacao[] {
  const family = incomeFamily(transacoes)
  const single = transacoes.filter((t) => !isRecurringSeries(t) && isMainIncome(t) && !isOpeningBalance(t))
  return [...family, ...single]
}

/** Recebimentos da renda principal em [from, to], em ordem; no mesmo dia, somados. */
export function payEvents(s: Snapshot, from: ISODate, to: ISODate): PayEvent[] {
  const byDate = new Map<ISODate, PayEvent>()
  for (const t of mainIncomeRows(spendable(s).transacoes)) {
    const list: Transacao[] = []
    if (isRecurringSeries(t)) {
      for (let m = ymOf(from); m <= ymOf(to); m = ymAdd(m, 1)) {
        const o = occurrenceFor(t, m)
        if (o) list.push(o)
      }
    } else list.push(t)
    for (const o of list) {
      if (o.data < from || o.data > to || o.valorCentavos <= 0) continue
      const cur = byDate.get(o.data)
      byDate.set(o.data, cur
        ? { ...cur, cents: cur.cents + o.valorCentavos, descricao: cur.descricao === o.descricao ? cur.descricao : `${cur.descricao} e ${o.descricao}` }
        : { date: o.data, cents: o.valorCentavos, descricao: o.descricao || o.categoria, estimated: false })
    }
  }
  return [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1))
}

// ── os períodos ─────────────────────────────────────────────────────────

export type PeriodKind = 'ciclo' | 'mes'
export type PeriodStatus = 'passado' | 'atual' | 'futuro'

export interface Period {
  kind: PeriodKind
  from: ISODate
  to: ISODate
  status: PeriodStatus
  /** O recebimento que abre o ciclo; nulo no mês e no trecho antes da primeira renda. */
  income: PayEvent | null
  /** O fim do ciclo foi estimado (nenhuma renda lançada depois desta). */
  openEnd: boolean
  /** O começo do ciclo foi estimado (um mês depois da última renda lançada). */
  estimatedStart: boolean
  label: string
}

const statusOf = (from: ISODate, to: ISODate, today: ISODate): PeriodStatus => (to < today ? 'passado' : from > today ? 'futuro' : 'atual')

export function periodLabel(p: Pick<Period, 'kind' | 'from' | 'to'>): string {
  return p.kind === 'mes' ? ymLong(ymOf(p.from)) : `${dm(p.from)} a ${dm(p.to)}`
}

/** Meses-calendário de `back` meses atrás até `ahead` meses à frente. */
export function calendarMonths(today: ISODate, back = 2, ahead = 3): Period[] {
  const cur = ymOf(today)
  const out: Period[] = []
  for (let i = -back; i <= ahead; i++) {
    const m = ymAdd(cur, i)
    const from = ymAtDay(m, 1), to = ymEnd(m)
    out.push({ kind: 'mes', from, to, status: statusOf(from, to, today), income: null, openEnd: false, estimatedStart: false, label: ymLong(m) })
  }
  return out
}

/**
 * Os ciclos salariais em volta de hoje: `back` ciclos antes do atual e `ahead` depois. Vazio sem
 * renda principal. Antes da primeira renda, o trecho de hoje até a véspera dela é o ciclo atual;
 * depois da última renda lançada, os próximos fecham um mês depois (estimados).
 */
export function salaryCycles(s: Snapshot, today: ISODate, back = 2, ahead = 3): Period[] {
  const from = addMonths(today, -(back + 2))
  const to = addMonths(today, ahead + 3)
  const events = payEvents(s, from, to)
  if (!events.length) return []
  // Sem renda lançada até o fim da janela: repete um mês depois da última, só como fronteira.
  while (events[events.length - 1].date <= to) {
    const last = events[events.length - 1]
    events.push({ date: addMonths(last.date, 1), cents: 0, descricao: last.descricao, estimated: true })
  }
  const periods: Period[] = []
  for (let i = 0; i < events.length - 1; i++) {
    const a = events[i], b = events[i + 1]
    const end = addDays(b.date, -1)
    const p: Period = { kind: 'ciclo', from: a.date, to: end, status: statusOf(a.date, end, today), income: a.estimated ? null : a, openEnd: b.estimated, estimatedStart: a.estimated, label: '' }
    periods.push({ ...p, label: periodLabel(p) })
  }
  if (events[0].date > today) {
    const end = addDays(events[0].date, -1)
    periods.unshift({ kind: 'ciclo', from: today, to: end, status: 'atual', income: null, openEnd: false, estimatedStart: false, label: periodLabel({ kind: 'ciclo', from: today, to: end }) })
  }
  const current = periods.findIndex((p) => p.status === 'atual')
  const at = current < 0 ? 0 : current
  return periods.slice(Math.max(0, at - back), at + ahead + 1)
}

/** Os períodos de hoje até cobrir `end`: ciclos quando há renda principal, senão meses. */
export function periodsUntil(s: Snapshot, today: ISODate, end: ISODate): Period[] {
  const months = Math.max(1, ymDiff(ymOf(today), ymOf(end)) + 1)
  const cycles = salaryCycles(s, today, 0, months + 1)
  const list = cycles.length ? cycles : calendarMonths(today, 0, months)
  return list.filter((p) => p.status !== 'passado' && p.from <= end)
}

// ── o resumo de um período ──────────────────────────────────────────────

export interface PeriodLine {
  m: Movement
  kind: LineKind
  /** Já aconteceu (lançamento até hoje, conta paga). */
  done: boolean
}

export interface DayGroup {
  date: ISODate
  lines: PeriodLine[]
  inCents: number
  outCents: number
  /** Saldo no fim do dia (o mesmo do calendário). */
  balanceCents: number
}

export interface GoalShare {
  id: number
  nome: string
  /** O que a meta pede neste período, proporcional aos dias dele. */
  askCents: number
  /** Aportes lançados no período (feitos ou agendados). */
  registeredCents: number
  /** O que falta separar: pedido − lançado, nunca negativo. Zero em período passado. */
  pendingCents: number
}

export interface PeriodSummary {
  period: Period
  marginCents: number
  /** Saldo no fim do dia anterior ao período. O "Saldo inicial" do cadastro fica aqui, não nas receitas. */
  openingCents: number
  incomeCents: number
  incomeDoneCents: number
  /** Ajustes de conciliação e saldo inicial lançados dentro do período (com sinal). */
  adjustCents: number
  /** Contas, faturas, parcelas e gastos fixos. */
  billsCents: number
  billsDoneCents: number
  /** Gastos avulsos lançados (o dia a dia que já aconteceu ou tem data marcada). */
  spentCents: number
  /** Aportes lançados (feitos e agendados). */
  goalsRegisteredCents: number
  /** O que as metas pedem no período e ainda não foi lançado. Não entra no saldo projetado. */
  goalsPendingCents: number
  goals: GoalShare[]
  /** Saldo no último dia: inicial + tudo o que entra e sai no período. Sem estimativa e sem o pendente das metas. */
  closingCents: number
  /** Período atual e futuros: o menor saldo de hoje (ou do início) até o fim. */
  lowest: DayBalance | null
  /** Saídas ainda por acontecer no período, menos aportes: o que do saldo já tem destino. */
  provisionedCents: number
  /** Entradas ainda por acontecer no período. */
  incomePendingCents: number
  /** Aportes agendados que ainda vão sair. */
  goalsScheduledPendingCents: number
  /**
   * O que dá para gastar sem furar a margem nem tirar das metas: o menor saldo − margem − o que as
   * metas ainda pedem. No futuro, limitado ao que o próprio período acrescenta (a sobra de antes já
   * conta no período em que está). Nulo no passado.
   */
  availableCents: number | null
  /** Compromissos ainda em aberto no período (atrasados primeiro). */
  pending: Movement[]
  groups: DayGroup[]
}

function prorate(monthlyCents: number, from: ISODate, to: ISODate, cap: YM | null): number {
  let sum = 0
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const m = ymOf(d)
    if (cap != null && m >= cap) break
    sum += monthlyCents / ymLength(m)
  }
  return Math.round(sum)
}

interface LedgerItem { m: Movement; done: boolean }

/**
 * Os resumos de vários períodos com uma leitura só do motor: o efetivado (`settledMovements`, até
 * hoje) e o previsto (`project`, de hoje em diante, com o atrasado caindo hoje), como no calendário.
 */
export function periodSummaries(s: Snapshot, today: ISODate, periods: Period[]): PeriodSummary[] {
  if (!periods.length) return []
  const v = spendable(s)
  const end = periods.reduce((a, p) => maxDate(a, p.to), today)
  const ledger: LedgerItem[] = [
    ...settledMovements(v.contas, v.transacoes, v.dividas, today).list.map((m) => ({ m, done: true })),
    ...project(v.contas, v.transacoes, v.dividas, today, end).movements.map((m) => ({ m, done: false })),
  ]
  const invoices = new Set(s.faturas.map((f) => f.contaId))
  const mainIds = new Set(mainIncomeRows(v.transacoes).map((t) => t.id))
  const asks = goalAsks(s.objetivos, today)
  const cur = ymOf(today)
  const margin = s.meta.margemCentavos
  const balanceAt = (date: ISODate) => ledger.reduce((a, x) => (x.m.date <= date ? a + x.m.cents : a), 0)

  return periods.map((period) => {
    const { from, to, status } = period
    const inside = ledger.filter((x) => x.m.date >= from && x.m.date <= to)
      .map((x) => ({ ...x, kind: kindOf(x.m, invoices, mainIds) }))
      .sort((a, b) => (a.m.date < b.m.date ? -1 : a.m.date > b.m.date ? 1 : Number(b.done) - Number(a.done) || b.m.cents - a.m.cents))
    const opening = balanceAt(addDays(from, -1))
    const sum = (pick: (x: (typeof inside)[number]) => boolean) => inside.filter(pick).reduce((a, x) => a + x.m.cents, 0)
    const out = (pick: (x: (typeof inside)[number]) => boolean) => 0 - sum(pick) || 0
    const isIncome = (k: LineKind) => k === 'renda' || k === 'receita'

    const income = sum((x) => isIncome(x.kind))
    const bills = out((x) => isBill(x.kind))
    const goalsRegistered = out((x) => x.kind === 'aporte')
    const goals: GoalShare[] = asks.map((a) => {
      const cap = a.deadline ? ymAdd(cur, Math.max(1, ymDiff(cur, a.deadline))) : null
      const askCents = status === 'passado' ? 0 : prorate(a.monthlyCents, from, to, cap)
      const registeredCents = out((x) => x.kind === 'aporte' && x.m.source?.kind === 'lancamento' && x.m.source.t.objetivoId === a.id)
      return { id: a.id, nome: a.nome, askCents, registeredCents, pendingCents: status === 'passado' ? 0 : Math.max(0, askCents - registeredCents) }
    }).filter((g) => g.askCents > 0 || g.registeredCents > 0)
    const goalsPending = goals.reduce((a, g) => a + g.pendingCents, 0)
    const closing = opening + inside.reduce((a, x) => a + x.m.cents, 0)

    let lowest: DayBalance | null = null
    if (status !== 'passado') {
      const start = maxDate(from, today)
      let level = balanceAt(start)
      lowest = { date: start, cents: level }
      const byDay = new Map<ISODate, number>()
      for (const x of inside) if (x.m.date > start) byDay.set(x.m.date, (byDay.get(x.m.date) ?? 0) + x.m.cents)
      for (let d = addDays(start, 1); d <= to; d = addDays(d, 1)) {
        level += byDay.get(d) ?? 0
        if (level < lowest.cents) lowest = { date: d, cents: level }
      }
    }
    const ahead = inside.filter((x) => !x.done)
    const provisioned = 0 - ahead.filter((x) => x.m.cents < 0 && x.kind !== 'aporte' && x.kind !== 'ajuste').reduce((a, x) => a + x.m.cents, 0) || 0
    let available: number | null = null
    if (lowest) {
      const room = status === 'atual' ? lowest.cents - margin : Math.min(lowest.cents - margin, closing - opening)
      available = Math.max(0, room - goalsPending)
    }

    const groups: DayGroup[] = []
    let running = opening
    for (const x of inside) {
      let g = groups[groups.length - 1]
      if (!g || g.date !== x.m.date) {
        g = { date: x.m.date, lines: [], inCents: 0, outCents: 0, balanceCents: running }
        groups.push(g)
      }
      g.lines.push({ m: x.m, kind: x.kind, done: x.done })
      if (x.m.cents > 0) g.inCents += x.m.cents
      else g.outCents -= x.m.cents
      running += x.m.cents
      g.balanceCents = running
    }

    return {
      period, marginCents: margin, openingCents: opening,
      incomeCents: income, incomeDoneCents: sum((x) => x.done && isIncome(x.kind)),
      adjustCents: sum((x) => x.kind === 'ajuste'),
      billsCents: bills, billsDoneCents: out((x) => x.done && isBill(x.kind)),
      spentCents: out((x) => x.kind === 'gasto'),
      goalsRegisteredCents: goalsRegistered, goalsPendingCents: goalsPending, goals,
      closingCents: closing, lowest,
      provisionedCents: provisioned,
      incomePendingCents: ahead.filter((x) => x.m.cents > 0).reduce((a, x) => a + x.m.cents, 0),
      goalsScheduledPendingCents: 0 - ahead.filter((x) => x.kind === 'aporte').reduce((a, x) => a + x.m.cents, 0) || 0,
      availableCents: available,
      pending: ahead.filter((x) => x.m.cents < 0 && isBill(x.kind)).map((x) => x.m)
        .sort((a, b) => Number(b.status === 'Atrasado') - Number(a.status === 'Atrasado') || (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)),
      groups,
    }
  })
}

export const periodSummary = (s: Snapshot, today: ISODate, period: Period) => periodSummaries(s, today, [period])[0]

/** O dia em que o resumo cai dentro do período (para abrir o calendário no mês certo). */
export const periodFocus = (p: Period, today: ISODate) => (p.status === 'atual' ? today : minDate(maxDate(p.from, today), p.to))
