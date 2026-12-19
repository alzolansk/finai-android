/**
 * Saldo contínuo, projeção e "livre": porta das regras do Android
 * (`domain/MonthCashFlow.kt`, `CashFlowTimeline.monthMovements`, `DebtSchedule.kt`,
 * `balance/AccountBalance.kt`, `balance/FreeToSpend.kt`, `balance/NextIncome.kt`,
 * `projection/CashFlowProjection.kt`). Os testes em tests/golden comparam o resultado
 * com cenários gerados pela implementação Kotlin, até o centavo.
 */
import {
  type ISODate, type YM, addDays, addMonths, dayOf, daysBetween, isValidDate, isValidYm, lengthOfMonth, maxDate, minDate,
  ymAdd, ymAtDay, ymDiff, ymLength, ymOf,
} from './civil'
import {
  freeCashSign, isGoalContribution, isRecurringSeries, monthlyOccurrence, occurrenceFor, startMonth, transactionsInMonth,
} from './series'
import { DEFAULT_MARGIN_CENTS, TIPO, type Conta, type Divida, type Transacao } from './types'

// ── dívidas ─────────────────────────────────────────────────────────────

export interface DebtInstallment {
  divida: Divida
  numero: number | null
  total: number | null
  vencimento: ISODate | null
  valorCentavos: number
  isNext: boolean
  atrasada: boolean
}

export function debtAdjustments(divida: Divida): Map<YM, ISODate> {
  const map = new Map<YM, ISODate>()
  if (!divida.ajustesVencimento?.trim()) return map
  for (const part of divida.ajustesVencimento.split(',')) {
    const eq = part.indexOf('=')
    const month = (eq < 0 ? part : part.slice(0, eq)).trim()
    const date = eq < 0 ? '' : part.slice(eq + 1).trim()
    if (isValidYm(month) && isValidDate(date) && ymOf(date) === month) map.set(month, date)
  }
  return map
}

const dueDateIn = (month: YM, day: number) => ymAtDay(month, Math.min(day, ymLength(month)))

export function debtDueFor(divida: Divida, anchor: ISODate, month: YM): ISODate {
  return divida.diaVencimento != null ? dueDateIn(month, divida.diaVencimento) : monthlyOccurrence(anchor, month)
}

export function installmentInMonth(divida: Divida, month: YM, today: ISODate): DebtInstallment | null {
  if (divida.parcelasRestantes <= 0 || divida.valorParcelaCentavos <= 0) return null
  const anchor = divida.proximoVencimento
  const anchorMonth = anchor ? ymOf(anchor) : ymOf(today)
  const offset = ymDiff(anchorMonth, month)
  if (offset < 0 || offset >= divida.parcelasRestantes) return null
  const vencimento = debtAdjustments(divida).get(month) ?? (anchor ? debtDueFor(divida, anchor, month) : null)
  const total = divida.parcelasTotais >= divida.parcelasRestantes && divida.parcelasTotais > 0 ? divida.parcelasTotais : null
  const isLast = offset === divida.parcelasRestantes - 1
  let valor = divida.valorParcelaCentavos
  if (isLast && divida.valorAbertoCentavos > 0) {
    const projected = divida.valorParcelaCentavos * offset
    valor = Math.min(divida.valorParcelaCentavos, Math.max(1, divida.valorAbertoCentavos - projected))
  }
  return {
    divida, numero: total != null ? total - divida.parcelasRestantes + offset + 1 : null, total, vencimento,
    valorCentavos: valor, isNext: offset === 0, atrasada: vencimento != null && vencimento < today,
  }
}

export function installmentsInMonth(dividas: Divida[], month: YM, today: ISODate): DebtInstallment[] {
  const list = dividas.map((d) => installmentInMonth(d, month, today)).filter((x): x is DebtInstallment => x != null)
  // compareBy(nullsLast()) { vencimento }
  return list
    .map((x, i) => ({ x, i }))
    .sort((a, b) => {
      const va = a.x.vencimento, vb = b.x.vencimento
      if (va === vb) return a.i - b.i
      if (va == null) return 1
      if (vb == null) return -1
      return va < vb ? -1 : 1
    })
    .map((w) => w.x)
}

export function debtAfterPayment(divida: Divida, today: ISODate): Divida {
  if (divida.parcelasRestantes <= 0) return divida
  const anchor = divida.proximoVencimento
  const next = anchor
    ? debtDueFor(divida, anchor, ymAdd(ymOf(anchor), 1))
    : dueDateIn(ymAdd(ymOf(today), 1), divida.diaVencimento ?? dayOf(today))
  const restantes = divida.parcelasRestantes - 1
  const contractDay = (d: ISODate) => (dayOf(d) === lengthOfMonth(d) ? 31 : dayOf(d))
  return {
    ...divida, parcelasRestantes: restantes,
    valorAbertoCentavos: Math.max(0, divida.valorAbertoCentavos - divida.valorParcelaCentavos),
    proximoVencimento: restantes > 0 ? next : null,
    diaVencimento: divida.diaVencimento ?? (anchor ? contractDay(anchor) : dayOf(today)),
  }
}

// ── o mês ───────────────────────────────────────────────────────────────

export interface MonthCashFlow {
  payable: Conta[]
  receivable: Conta[]
  recorrentes: Transacao[]
  avulsas: Transacao[]
  debtsDue: DebtInstallment[]
  competenceIncomeCents: number | null
}

/** Receita por competência (salário dividido cujo saldo cai no mês seguinte). */
function competenceIncome(transacoes: Transacao[], competence: YM): number {
  const offsets = [...new Set(transacoes.map((t) => t.competenciaDeslocamento))]
  let sum = 0
  for (const offset of offsets) {
    const subset = transacoes.filter((t) => t.competenciaDeslocamento === offset && t.faturaId == null && t.tipo === TIPO.Receita)
    for (const t of transactionsInMonth(subset, ymAdd(competence, -offset))) sum += t.valorCentavos
  }
  return sum
}

export function monthCashFlow(contas: Conta[], transacoes: Transacao[], dividas: Divida[], month: YM, today: ISODate): MonthCashFlow {
  const contasDoMes = contas.filter((c) => ymOf(c.vencimento) === month)
    .map((c, i) => ({ c, i })).sort((a, b) => (a.c.vencimento < b.c.vencimento ? -1 : a.c.vencimento > b.c.vencimento ? 1 : a.i - b.i)).map((w) => w.c)
  const inMonth = transactionsInMonth(transacoes.filter((t) => t.faturaId == null), month)
    .map((t, i) => ({ t, i })).sort((a, b) => (a.t.data > b.t.data ? -1 : a.t.data < b.t.data ? 1 : a.i - b.i)).map((w) => w.t)
  return {
    payable: contasDoMes.filter((c) => c.tipo === 'a_pagar'),
    receivable: contasDoMes.filter((c) => c.tipo === 'a_receber'),
    recorrentes: inMonth.filter((t) => t.recorrente),
    avulsas: inMonth.filter((t) => !t.recorrente),
    debtsDue: installmentsInMonth(dividas, month, today),
    competenceIncomeCents: transacoes.some((t) => t.competenciaDeslocamento !== 0) ? competenceIncome(transacoes, month) : null,
  }
}

/** Totais da Agenda › Mês. */
export function monthTotals(flow: MonthCashFlow) {
  const lanc = [...flow.recorrentes, ...flow.avulsas]
  const sum = (l: { valorCentavos: number }[]) => l.reduce((a, x) => a + x.valorCentavos, 0)
  const gastos = sum(lanc.filter((t) => t.tipo === TIPO.Gasto))
  const receitas = sum(lanc.filter((t) => t.tipo === TIPO.Receita))
  const aportes = sum(lanc.filter(isGoalContribution))
  const toPay = sum(flow.payable) + gastos + sum(flow.debtsDue)
  const entra = sum(flow.receivable) + (flow.competenceIncomeCents ?? receitas)
  const sai = toPay + aportes
  return { entraCents: entra, saiCents: sai, saldoCents: sum(flow.receivable) + receitas - toPay - aportes }
}

// ── movimentos ──────────────────────────────────────────────────────────

export type MovementStatus = 'Realizado' | 'Pago' | 'Recebido' | 'Previsto' | 'Vence hoje' | 'Atrasado' | 'Estimado'

export type Source =
  | { kind: 'lancamento'; t: Transacao }
  | { kind: 'conta'; c: Conta }
  | { kind: 'parcela'; p: DebtInstallment }
  | null

export interface Movement {
  date: ISODate
  descricao: string
  cents: number
  status: MovementStatus
  balanceAfterCents: number | null
  source: Source
  /** Data original quando o movimento conta em outro dia (pago adiantado, atrasado que cai hoje). */
  movedFrom: ISODate | null
}

/** Dia em que o dinheiro da conta saiu (ou entrou). Nulo para conta em aberto. */
export function paidOn(conta: Conta, today: ISODate): ISODate | null {
  if (conta.status !== 'pago') return null
  return conta.pagoDia ? minDate(conta.pagoDia, today) : minDate(conta.vencimento, today)
}

function statusOf(date: ISODate, source: Source, today: ISODate): MovementStatus {
  if (source?.kind === 'lancamento') {
    if (source.t.id < 0) return 'Estimado'
    return date > today ? 'Previsto' : 'Realizado'
  }
  if (source?.kind === 'conta') {
    const c = source.c
    if (c.status === 'pago') return c.tipo === 'a_receber' ? 'Recebido' : 'Pago'
    if (c.vencimento < today) return 'Atrasado'
    return c.vencimento === today ? 'Vence hoje' : 'Previsto'
  }
  if (source?.kind === 'parcela') {
    const due = source.p.vencimento
    if (due != null && due < today) return 'Atrasado'
    return due === today ? 'Vence hoje' : 'Previsto'
  }
  return date > today ? 'Previsto' : 'Realizado'
}

function sortMovements<T extends { date: ISODate; cents: number }>(list: T[]): T[] {
  return list.map((m, i) => ({ m, i }))
    .sort((a, b) => (a.m.date < b.m.date ? -1 : a.m.date > b.m.date ? 1 : b.m.cents - a.m.cents || a.i - b.i))
    .map((w) => w.m)
}

/**
 * O que entra e sai, mês a mês e em ordem, pelas regras do mês. Fatura pelo vencimento (os itens
 * ficam de fora: já estão no valor dela), transferência entre contas é neutra, aporte sai.
 * Com `paidOnPaymentDay`, conta paga entra no dia do pagamento (é o que o saldo em conta usa).
 */
export function monthMovements(
  contas: Conta[], transacoes: Transacao[], dividas: Divida[], today: ISODate, months: number,
  from: YM = ymOf(today), paidOnPaymentDay = false,
): Movement[] {
  const entries: Movement[] = []
  const contaEntry = (conta: Conta, date: ISODate): Movement => {
    const sign = conta.tipo === 'a_receber' ? 1 : -1
    const source: Source = { kind: 'conta', c: conta }
    return {
      date, descricao: conta.nome, cents: sign * conta.valorCentavos, status: statusOf(date, source, today),
      balanceAfterCents: null, source, movedFrom: conta.vencimento !== date ? conta.vencimento : null,
    }
  }
  for (let i = 0; i < months; i++) {
    const m = ymAdd(from, i)
    const flow = monthCashFlow(contas, transacoes, dividas, m, today)
    for (const conta of [...flow.payable, ...flow.receivable]) {
      if (paidOnPaymentDay && conta.status === 'pago') continue
      entries.push(contaEntry(conta, conta.vencimento))
    }
    if (paidOnPaymentDay) {
      for (const conta of contas) {
        const paid = paidOn(conta, today)
        if (paid && ymOf(paid) === m) entries.push(contaEntry(conta, paid))
      }
    }
    for (const t of [...flow.recorrentes, ...flow.avulsas]) {
      const sign = freeCashSign(t)
      if (sign === 0) continue
      const source: Source = { kind: 'lancamento', t }
      entries.push({
        date: t.data, descricao: t.descricao, cents: sign * t.valorCentavos, status: statusOf(t.data, source, today),
        balanceAfterCents: null, source, movedFrom: null,
      })
    }
    for (const p of flow.debtsDue) {
      const date = p.vencimento ?? maxDate(ymAtDay(m, 1), today)
      const source: Source = { kind: 'parcela', p }
      entries.push({
        date, descricao: p.divida.nome, cents: -p.valorCentavos, status: statusOf(date, source, today),
        balanceAfterCents: null, source, movedFrom: null,
      })
    }
  }
  return sortMovements(entries)
}

// ── saldo em conta ──────────────────────────────────────────────────────

export const MAX_LOOKBACK_MONTHS = 24

export function startMonthFor(transacoes: Transacao[], contas: Conta[], today: ISODate): YM {
  const current = ymOf(today)
  const all: YM[] = []
  const consider = (ym: YM) => {
    if (ym <= current) all.push(ym)
  }
  for (const t of transacoes) consider(ymOf(t.data))
  for (const c of contas) {
    consider(ymOf(c.vencimento))
    const p = paidOn(c, today)
    if (p) consider(ymOf(p))
  }
  if (!all.length) return current
  const oldest = all.reduce((a, b) => (b < a ? b : a))
  const floor = ymAdd(current, -MAX_LOOKBACK_MONTHS)
  return oldest > floor ? oldest : floor
}

/** Já efetivado: lançamento com data até hoje, ou conta paga. Parcela em aberto nunca. */
export function settled(m: Movement, today: ISODate): boolean {
  if (m.source?.kind === 'conta') return m.source.c.status === 'pago'
  if (m.source?.kind === 'parcela') return false
  return m.date <= today
}

export function settledMovements(contas: Conta[], transacoes: Transacao[], dividas: Divida[], today: ISODate): { start: YM; list: Movement[] } {
  const start = startMonthFor(transacoes, contas, today)
  const months = ymDiff(start, ymOf(today)) + 1
  return { start, list: monthMovements(contas, transacoes, dividas, today, months, start, true).filter((m) => settled(m, today)) }
}

/** Saldo em conta no fim de hoje: a soma de tudo o que já foi efetivado, sem zerar no salário. */
export function accountBalanceToday(contas: Conta[], transacoes: Transacao[], dividas: Divida[], today: ISODate): number {
  return settledMovements(contas, transacoes, dividas, today).list.reduce((a, m) => a + m.cents, 0)
}

export interface AccountSplit {
  main: string
  shares: { account: string; cents: number }[]
}

/**
 * O saldo de hoje repartido por conta. O que não diz a conta (conta a pagar sem `pagoCom`, fatura,
 * parcela) fica na conta principal: a da renda principal, senão a primeira da lista.
 */
export function balanceByAccount(contas: Conta[], transacoes: Transacao[], dividas: Divida[], today: ISODate, accounts: string[]): AccountSplit {
  const key = (name: string | null | undefined) => (name ?? '').trim().toLowerCase()
  const known: string[] = []
  for (const a of accounts) if (a.trim() && !known.some((k) => key(k) === key(a))) known.push(a)
  const principal = transacoes.filter((t) => t.rendaPrincipal).reduce<Transacao | null>((a, b) => (a == null || b.data > a.data ? b : a), null)
  const main = (principal && known.find((k) => key(k) === key(principal.contaOrigem))) ?? known[0]
  if (main == null) return { main: '', shares: [] }
  const totals = new Map<string, number>(known.map((k) => [key(k), 0]))
  const add = (account: string | null | undefined, cents: number) => {
    const k = totals.has(key(account)) ? key(account) : key(main)
    totals.set(k, (totals.get(k) ?? 0) + cents)
  }
  const { start, list } = settledMovements(contas, transacoes, dividas, today)
  // Conta paga no iOS/web sabe de onde saiu (`pagoCom`); a do Android não, e cai na principal.
  for (const m of list) add(m.source?.kind === 'lancamento' ? m.source.t.contaOrigem : m.source?.kind === 'conta' ? m.source.c.pagoCom : null, m.cents)
  for (const t of transacoes) {
    if (t.tipo === TIPO.Transferencia && t.objetivoId == null && !t.recorrente && t.contaDestino?.trim() && t.data <= today && ymOf(t.data) >= start) {
      add(t.contaOrigem, -t.valorCentavos)
      add(t.contaDestino, t.valorCentavos)
    }
  }
  return { main, shares: known.map((k) => ({ account: k, cents: totals.get(key(k)) ?? 0 })) }
}

// ── projeção ────────────────────────────────────────────────────────────

export interface DayBalance { date: ISODate; cents: number }
export interface ExtraMovement { date: ISODate; cents: number; label: string }
export interface VariableProvision { monthlyAverageCents: number; sampleMonths: number }

const PROVISION_MIN_SAMPLE = 2
const PROVISION_LOOKBACK = 3

function variableOf(flow: MonthCashFlow): number {
  return flow.avulsas.filter((t) => t.tipo === TIPO.Gasto).reduce((a, t) => a + t.valorCentavos, 0) +
    flow.payable.filter((c) => !c.recorrente).reduce((a, c) => a + c.valorCentavos, 0)
}

/** Estimativa do gasto variável ainda não lançado: média dos últimos meses fechados. Sempre à parte do livre. */
export function variableProvision(contas: Conta[], transacoes: Transacao[], dividas: Divida[], today: ISODate): VariableProvision | null {
  const current = ymOf(today)
  const past: number[] = []
  for (let i = 1; i <= PROVISION_LOOKBACK; i++) {
    const v = variableOf(monthCashFlow(contas, transacoes, dividas, ymAdd(current, -i), today))
    if (v > 0) past.push(v)
  }
  if (past.length < PROVISION_MIN_SAMPLE) return null
  const median = [...past].sort((a, b) => a - b)[Math.floor(past.length / 2)]
  const trimmed = past.map((v) => (v > median * 2 ? median : v))
  return { monthlyAverageCents: Math.trunc(trimmed.reduce((a, b) => a + b, 0) / trimmed.length), sampleMonths: past.length }
}

function provisionByDay(p: VariableProvision, contas: Conta[], transacoes: Transacao[], dividas: Divida[], today: ISODate, end: ISODate): Map<ISODate, number> {
  const out = new Map<ISODate, number>()
  let month = ymOf(today)
  while (ymAtDay(month, 1) <= end) {
    const known = variableOf(monthCashFlow(contas, transacoes, dividas, month, today))
    const missing = Math.max(0, p.monthlyAverageCents - known)
    const first = month === ymOf(today) ? addDays(today, 1) : ymAtDay(month, 1)
    const days: ISODate[] = []
    for (let d = first; ymOf(d) === month; d = addDays(d, 1)) days.push(d)
    if (missing > 0 && days.length > 0) {
      const perDay = Math.trunc(missing / days.length)
      days.forEach((d, i) => {
        if (d <= end) out.set(d, perDay + (i === days.length - 1 ? missing - perDay * days.length : 0))
      })
    }
    month = ymAdd(month, 1)
  }
  return out
}

export interface Projection {
  today: ISODate
  accountCents: number
  end: ISODate
  series: DayBalance[]
  movements: Movement[]
  lowest: DayBalance
  truncated: boolean
  provision: VariableProvision | null
}

const MAX_PROJECTION_MONTHS = 24

/**
 * O fluxo de caixa dia a dia, de hoje até `end`: a única projeção. Conta a pagar vencida sai
 * hoje, entrada atrasada não conta, conta paga entra no dia do pagamento. Cenários somam
 * `extra` em memória; nada é gravado.
 */
export function project(
  contas: Conta[], transacoes: Transacao[], dividas: Divida[], today: ISODate, end: ISODate,
  extra: ExtraMovement[] = [], provision: VariableProvision | null = null,
): Projection {
  const limit = addMonths(today, MAX_PROJECTION_MONTHS)
  const windowEnd = maxDate(minDate(end, limit), today)
  const start = startMonthFor(transacoes, contas, today)
  const months = ymDiff(start, ymOf(windowEnd)) + 1
  const all = monthMovements(contas, transacoes, dividas, today, months, start, true)
  let account = 0
  const planned: Movement[] = []
  for (const m of all) {
    if (settled(m, today)) {
      account += m.cents
      continue
    }
    if (m.date > windowEnd) continue
    if (m.date < today) {
      if (m.cents < 0) planned.push({ ...m, date: today, movedFrom: m.date })
      continue
    }
    if (m.date === today && m.cents > 0 && m.source?.kind === 'conta') continue
    planned.push(m)
  }
  const hypothetical: Movement[] = extra.filter((e) => e.cents !== 0 && e.date <= windowEnd).map((e) => ({
    date: maxDate(e.date, today), descricao: e.label, cents: e.cents, status: 'Previsto', balanceAfterCents: null, source: null, movedFrom: null,
  }))
  const ahead = sortMovements([...planned, ...hypothetical])
  let running = account
  const movements = ahead.map((m) => {
    running += m.cents
    return { ...m, balanceAfterCents: running }
  })
  const byDay = new Map<ISODate, number>()
  for (const m of movements) byDay.set(m.date, (byDay.get(m.date) ?? 0) + m.cents)
  const reserve = provision ? provisionByDay(provision, contas, transacoes, dividas, today, windowEnd) : new Map<ISODate, number>()
  let level = account
  const series: DayBalance[] = []
  for (let d = today; d <= windowEnd; d = addDays(d, 1)) {
    level += (byDay.get(d) ?? 0) - (reserve.get(d) ?? 0)
    series.push({ date: d, cents: level })
  }
  let lowest = series[0]
  for (const s of series) if (s.cents < lowest.cents) lowest = s
  return { today, accountCents: account, end: windowEnd, series, movements, lowest, truncated: end > limit, provision }
}

export function balanceOn(p: Projection, date: ISODate): number {
  let cents = p.accountCents
  for (const s of p.series) {
    if (s.date > date) break
    cents = s.cents
  }
  return cents
}

/** Menor saldo de cada mês da projeção. */
export function monthLows(p: Projection): { month: YM; low: DayBalance }[] {
  const map = new Map<YM, DayBalance>()
  for (const s of p.series) {
    const m = ymOf(s.date)
    const cur = map.get(m)
    if (!cur || s.cents < cur.cents) map.set(m, s)
  }
  return [...map.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([month, low]) => ({ month, low }))
}

export interface PaymentWindow {
  amountCents: number
  marginCents: number
  firstViable: ISODate | null
  firstWithMargin: ISODate | null
  lowestAfter: DayBalance | null
  horizonEnd: ISODate
  truncated: boolean
}

/** "Quando posso pagar X?": o primeiro dia em que tirar o valor não deixa nenhum dia seguinte negativo (ou abaixo da margem). */
export function paymentWindow(p: Projection, amountCents: number, marginCents: number, notBefore: ISODate = p.today): PaymentWindow {
  const s = p.series
  const suffix = new Array<number>(s.length)
  for (let i = s.length - 1; i >= 0; i--) suffix[i] = i === s.length - 1 ? s[i].cents : Math.min(s[i].cents, suffix[i + 1])
  const first = (floor: number) => s.findIndex((d, i) => d.date >= notBefore && suffix[i] - amountCents >= floor)
  const viable = first(0)
  const safe = first(marginCents)
  const pick = safe >= 0 ? safe : viable
  let lowestAfter: DayBalance | null = null
  if (pick >= 0) {
    let low = s[pick]
    for (let i = pick; i < s.length; i++) if (s[i].cents < low.cents) low = s[i]
    lowestAfter = { date: low.date, cents: low.cents - amountCents }
  }
  return {
    amountCents, marginCents, firstViable: viable >= 0 ? s[viable].date : null, firstWithMargin: safe >= 0 ? s[safe].date : null,
    lowestAfter, horizonEnd: p.end, truncated: p.truncated,
  }
}

// ── próxima renda ───────────────────────────────────────────────────────

export interface NextIncome {
  date: ISODate
  cents: number
  description: string
  /** "adiantamento" | "saldo" | null */
  part: string | null
  estimated: boolean
}

export const incomeNoun = (n: NextIncome) => (n.part === 'adiantamento' ? 'adiantamento' : 'salário')

function normalize(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}+/gu, '')
}

export function isSalary(t: Transacao): boolean {
  if (t.tipo !== TIPO.Receita || t.extra || t.faturaId != null || t.valorCentavos <= 0) return false
  const d = normalize(t.descricao)
  return (d.includes('salario') || d.includes('holerite')) && !/decimo|ferias|(^|\D)13(\D|$)/.test(d)
}

export function isMainIncome(t: Transacao): boolean {
  return t.tipo === TIPO.Receita && !t.extra && t.faturaId == null && t.valorCentavos > 0 && (t.rendaPrincipal || isSalary(t))
}

export function salariesOf(transacoes: Transacao[]): Transacao[] {
  const marked = transacoes.filter((t) => t.rendaPrincipal && isMainIncome(t))
  if (marked.length) return marked
  const byName = transacoes.filter(isSalary)
  if (byName.length) return byName
  const rec = transacoes.filter((t) => t.recorrente && t.tipo === TIPO.Receita && t.faturaId == null && !t.extra && t.valorCentavos > 0)
  if (!rec.length) return []
  // maxWith(compareBy { recorrenteAte == null }.thenBy { valor }.thenByDescending { data })
  const cmp = (a: Transacao, b: Transacao) =>
    Number(a.recorrenteAte == null) - Number(b.recorrenteAte == null) || a.valorCentavos - b.valorCentavos || (a.data > b.data ? -1 : a.data < b.data ? 1 : 0)
  return [rec.reduce((a, b) => (cmp(b, a) > 0 ? b : a))]
}

/** Estimativa do `PayCycle`: último salário + 1 mês, quando nenhuma renda futura está lançada. */
function payCycleFallback(transacoes: Transacao[], today: ISODate): NextIncome | null {
  const cur = ymOf(today)
  const paydays: { date: ISODate; t: Transacao }[] = []
  for (const t of salariesOf(transacoes)) {
    if (!isRecurringSeries(t)) {
      paydays.push({ date: t.data, t })
      continue
    }
    const months = [...new Set([ymAdd(cur, -1), cur, ymAdd(cur, 1), startMonth(t)])]
    for (const m of months) {
      const o = occurrenceFor(t, m)
      if (o) paydays.push({ date: o.data, t: o })
    }
  }
  let last: { date: ISODate; t: Transacao } | null = null
  let next: { date: ISODate; t: Transacao } | null = null
  for (const p of paydays) {
    if (p.date <= today) {
      if (!last || p.date > last.date) last = p
    } else if (!next || p.date < next.date) next = p
  }
  if (!last && !next) return null
  const proximo = next?.date ?? addMonths(last!.date, 1)
  const salario = (last ?? next)!.t
  return { date: proximo, cents: salario.valorCentavos, description: salario.descricao || salario.categoria, part: null, estimated: next == null }
}

/** A primeira renda recorrente depois de hoje (adiantamento, saldo ou salário integral). */
export function findNextIncome(transacoes: Transacao[], today: ISODate): NextIncome | null {
  const current = ymOf(today)
  const candidates: Transacao[] = []
  for (const t of transacoes) {
    if (t.tipo !== TIPO.Receita || t.extra || t.faturaId != null || t.valorCentavos <= 0) continue
    if (isRecurringSeries(t)) {
      for (let i = 0; i <= 2; i++) {
        const o = occurrenceFor(t, ymAdd(current, i))
        if (o) candidates.push(o)
      }
    } else if (t.rendaPrincipal || isSalary(t)) candidates.push(t)
  }
  let next: Transacao | null = null
  for (const c of candidates) {
    if (c.data <= today) continue
    if (!next || c.data < next.data || (c.data === next.data && c.valorCentavos > next.valorCentavos)) next = c
  }
  if (next) {
    const part = next.rendaParte === 'adiantamento' || next.rendaParte === 'saldo' ? next.rendaParte : null
    return { date: next.data, cents: next.valorCentavos, description: next.descricao || next.categoria, part, estimated: false }
  }
  return payCycleFallback(transacoes, today)
}

// ── o livre ─────────────────────────────────────────────────────────────

export interface Shortfall { date: ISODate; cents: number; causa: string | null }

export interface FreeToSpend {
  today: ISODate
  accountCents: number
  nextIncome: NextIncome
  /** Último dia coberto: a véspera da próxima renda. */
  windowEnd: ISODate
  days: number
  marginCents: number
  lowest: DayBalance
  series: DayBalance[]
  movements: Movement[]
  shortfall: Shortfall | null
  /** Menor saldo previsto menos a margem, com piso em zero. Zero com falta. */
  freeCents: number
  perDayCents: number
  insideMargin: boolean
}

const FREE_MAX_DAYS = 62

export function buildFree(
  contas: Conta[], transacoes: Transacao[], dividas: Divida[], today: ISODate, nextIncome: NextIncome,
  marginCents: number = DEFAULT_MARGIN_CENTS, extra: ExtraMovement[] = [],
): FreeToSpend {
  const windowEnd = maxDate(minDate(addDays(nextIncome.date, -1), addDays(today, FREE_MAX_DAYS)), today)
  const p = project(contas, transacoes, dividas, today, windowEnd, extra)
  const lowest = p.lowest
  let shortfall: Shortfall | null = null
  if (lowest.cents < 0) {
    const firstBelow = p.movements.find((m) => (m.balanceAfterCents ?? 0) < 0 && m.cents < 0)
    shortfall = { date: firstBelow?.date ?? lowest.date, cents: -lowest.cents, causa: firstBelow?.descricao || null }
  }
  const margin = Math.max(0, marginCents)
  const days = Math.max(1, daysBetween(today, nextIncome.date))
  const freeCents = shortfall ? 0 : Math.max(0, lowest.cents - margin)
  return {
    today, accountCents: p.accountCents, nextIncome, windowEnd, days, marginCents: margin, lowest, series: p.series,
    movements: p.movements, shortfall, freeCents, perDayCents: Math.trunc(freeCents / days),
    insideMargin: shortfall == null && lowest.cents < margin,
  }
}

/** O livre achando a próxima renda sozinho; nulo sem nenhuma renda. */
export function freeToSpend(contas: Conta[], transacoes: Transacao[], dividas: Divida[], today: ISODate, marginCents: number = DEFAULT_MARGIN_CENTS, extra: ExtraMovement[] = []): FreeToSpend | null {
  const next = findNextIncome(transacoes, today)
  return next ? buildFree(contas, transacoes, dividas, today, next, marginCents, extra) : null
}
