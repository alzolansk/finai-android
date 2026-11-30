/**
 * Consultas derivadas dos registros de origem: nada aqui é guardado. Telas e agente leem os
 * mesmos números por estas funções.
 */
import { type ISODate, type YM, addDays, ymAdd, ymAtDay, ymDiff, ymEnd, ymOf } from './civil'
import {
  type FreeToSpend, type Movement, accountBalanceToday, balanceByAccount, freeToSpend, monthCashFlow, monthMovements, monthTotals,
  project, settled, startMonthFor, variableProvision,
} from './cashflow'
import { isGoalContribution, transactionsInMonth } from './series'
import { ADJUSTMENT_LABEL, DEBT_PAYMENT_CATEGORY, TIPO, type Conta, type Fatura, type Objetivo, type Snapshot, type Transacao } from './types'

const SYSTEM_CATEGORIES = [DEBT_PAYMENT_CATEGORY, ADJUSTMENT_LABEL]

/** Consumo: só `tipo = Gasto`, fora das categorias de sistema. Cartão conta pela data da compra. */
export const isConsumption = (t: Transacao) => t.tipo === TIPO.Gasto && !SYSTEM_CATEGORIES.includes(t.categoria)

export function fold(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}+/gu, '')
}

/** Gastos (consumo) com data em [from, to], recorrentes pela ocorrência de cada mês. */
export function consumption(transacoes: Transacao[], from: ISODate, to: ISODate): Transacao[] {
  const out: Transacao[] = []
  const n = ymDiff(ymOf(from), ymOf(to))
  for (let i = 0; i <= n; i++) {
    for (const t of transactionsInMonth(transacoes, ymAdd(ymOf(from), i))) {
      if (isConsumption(t) && t.data >= from && t.data <= to) out.push(t)
    }
  }
  return out.sort((a, b) => (a.data > b.data ? -1 : a.data < b.data ? 1 : b.id - a.id))
}

export function byCategory(list: Transacao[]): { categoria: string; cents: number; n: number }[] {
  const map = new Map<string, { cents: number; n: number }>()
  for (const t of list) {
    const cur = map.get(t.categoria) ?? { cents: 0, n: 0 }
    map.set(t.categoria, { cents: cur.cents + t.valorCentavos, n: cur.n + 1 })
  }
  return [...map.entries()].map(([categoria, v]) => ({ categoria, ...v })).sort((a, b) => b.cents - a.cents)
}

export function matchCategory(name: string, categories: string[]): string | null {
  const q = fold(name).trim()
  if (!q) return null
  return categories.find((c) => fold(c) === q) ?? categories.find((c) => fold(c).startsWith(q) || q.startsWith(fold(c))) ?? null
}

// ── faturas ─────────────────────────────────────────────────────────────

export interface InvoiceView {
  fatura: Fatura
  conta: Conta | null
  itens: Transacao[]
  totalCents: number
  categorias: { categoria: string; cents: number; n: number }[]
}

export function invoiceView(s: Snapshot, faturaId: number): InvoiceView | null {
  const fatura = s.faturas.find((f) => f.id === faturaId)
  if (!fatura) return null
  const itens = s.transacoes.filter((t) => t.faturaId === faturaId).sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : a.id - b.id))
  return {
    fatura, conta: s.contas.find((c) => c.id === fatura.contaId) ?? null, itens,
    totalCents: itens.reduce((a, t) => a + t.valorCentavos, 0), categorias: byCategory(itens),
  }
}

export const invoiceOfConta = (s: Snapshot, contaId: number) => s.faturas.find((f) => f.contaId === contaId) ?? null

export function cardsOf(s: Snapshot): string[] {
  const seen = new Map<string, string>()
  for (const f of [...s.faturas].sort((a, b) => (a.vencimento > b.vencimento ? -1 : 1))) {
    const k = f.referencia.trim().toLowerCase()
    if (k && !seen.has(k)) seen.set(k, f.referencia.trim())
  }
  return [...seen.values()]
}

export function accountsOf(s: Snapshot): string[] {
  return s.meta.contasBancarias.length ? s.meta.contasBancarias : ['Conta principal']
}

/** A próxima fatura em aberto de um cartão: a que vence primeiro a partir de `from`. */
export function nextInvoiceDue(s: Snapshot, card: string, from: ISODate): ISODate | null {
  const k = card.trim().toLowerCase()
  const open = s.faturas
    .filter((f) => f.referencia.trim().toLowerCase() === k && f.vencimento >= from && s.contas.find((c) => c.id === f.contaId)?.status !== 'pago')
    .map((f) => f.vencimento).sort()
  if (open.length) return open[0]
  // Sem fatura aberta: o mesmo dia de vencimento da última, no próximo mês possível.
  const last = s.faturas.filter((f) => f.referencia.trim().toLowerCase() === k).map((f) => f.vencimento).sort().pop()
  if (!last) return null
  const day = Number(last.slice(8, 10))
  for (let i = 0; i < 3; i++) {
    const m = ymAdd(ymOf(from), i)
    const d = ymAtDay(m, Math.min(day, Number(ymEnd(m).slice(8, 10))))
    if (d >= from) return d
  }
  return null
}

// ── estado de hoje ──────────────────────────────────────────────────────

export interface Overview {
  today: ISODate
  accountCents: number
  free: FreeToSpend | null
  accounts: { account: string; cents: number }[]
  mainAccount: string
}

export function overview(s: Snapshot, today: ISODate): Overview {
  const accounts = accountsOf(s)
  const split = balanceByAccount(s.contas, s.transacoes, s.dividas, today, accounts)
  return {
    today, accountCents: accountBalanceToday(s.contas, s.transacoes, s.dividas, today),
    free: freeToSpend(s.contas, s.transacoes, s.dividas, today, s.meta.margemCentavos),
    accounts: split.shares, mainAccount: split.main,
  }
}

/** Identidade estável de um movimento da Agenda (para abrir o registro e para comparar estados). */
export function movementKey(m: Movement): string {
  if (m.source?.kind === 'lancamento') return `t:${m.source.t.id}:${ymOf(m.source.t.data)}`
  if (m.source?.kind === 'conta') return `c:${m.source.c.id}`
  if (m.source?.kind === 'parcela') return `p:${m.source.p.divida.id}:${m.source.p.vencimento ? ymOf(m.source.p.vencimento) : ymOf(m.date)}`
  return `x:${m.date}:${m.descricao}`
}

export function movementKind(s: Snapshot, m: Movement): string {
  if (m.source?.kind === 'conta') {
    if (s.faturas.some((f) => f.contaId === (m.source as { c: Conta }).c.id)) return 'Fatura'
    return m.source.c.tipo === 'a_receber' ? 'A receber' : 'Conta'
  }
  if (m.source?.kind === 'parcela') return 'Parcela de dívida'
  if (m.source?.kind === 'lancamento') {
    const t = m.source.t
    if (isGoalContribution(t)) return 'Aporte'
    if (t.tipo === TIPO.Ajuste) return 'Ajuste de conciliação'
    if (t.tipo === TIPO.Receita) return t.rendaPrincipal ? 'Renda' : 'Receita'
    return t.recorrente ? 'Gasto fixo' : 'Gasto'
  }
  return 'Simulação'
}

export interface AgendaDay {
  date: ISODate
  movements: Movement[]
  balanceCents: number | null
  /** Venceu neste dia e continua em aberto: o valor conta no saldo previsto de hoje, não aqui. */
  emAberto: Movement[]
}

/**
 * A Agenda de [from, to]: o que aconteceu (pela data efetiva) e o que está previsto, com o
 * saldo ao fim de cada dia. Antes do primeiro registro não há saldo a mostrar.
 */
export function agenda(s: Snapshot, today: ISODate, from: ISODate, to: ISODate, extra: { date: ISODate; cents: number; label: string }[] = []): Map<ISODate, AgendaDay> {
  const days = new Map<ISODate, AgendaDay>()
  for (let d = from; d <= to; d = addDays(d, 1)) days.set(d, { date: d, movements: [], balanceCents: null, emAberto: [] })
  const start = startMonthFor(s.transacoes, s.contas, today)
  const months = ymDiff(start, ymOf(today)) + 1
  const past = monthMovements(s.contas, s.transacoes, s.dividas, today, months, start, true).filter((m) => settled(m, today))
  // Saldo histórico: acumulado do efetivado até cada dia.
  const deltas = new Map<ISODate, number>()
  for (const m of past) {
    deltas.set(m.date, (deltas.get(m.date) ?? 0) + m.cents)
    days.get(m.date)?.movements.push(m)
  }
  const first = past.length ? past[0].date : today
  let running = 0
  for (const [date, cents] of [...deltas.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    if (date >= from) break
    running += cents
  }
  for (let d = from; d <= to && d < today; d = addDays(d, 1)) {
    running += deltas.get(d) ?? 0
    if (d >= first) days.get(d)!.balanceCents = running
  }
  const p = project(s.contas, s.transacoes, s.dividas, today, to >= today ? to : today, extra)
  for (const m of p.movements) if (m.movedFrom && m.movedFrom < today) days.get(m.movedFrom)?.emAberto.push(m)
  if (to >= today) {
    for (const m of p.movements) days.get(m.date)?.movements.push(m)
    for (const b of p.series) {
      const day = days.get(b.date)
      if (day) day.balanceCents = b.cents
    }
  }
  return days
}

/** Os próximos compromissos (saídas previstas) em ordem. */
export function upcoming(s: Snapshot, today: ISODate, days: number, limit: number): Movement[] {
  return project(s.contas, s.transacoes, s.dividas, today, addDays(today, days)).movements.filter((m) => m.cents < 0).slice(0, limit)
}

// ── o que mudou ─────────────────────────────────────────────────────────

export interface FreeReference {
  date: ISODate
  nextIncomeDate: ISODate
  marginCents: number
  freeCents: number
  lowestCents: number
  lowestDate: ISODate
  accountCents: number
  items: { key: string; date: ISODate; descricao: string; cents: number }[]
}

export function freeReference(free: FreeToSpend): FreeReference {
  return {
    date: free.today, nextIncomeDate: free.nextIncome.date, marginCents: free.marginCents, freeCents: free.freeCents,
    lowestCents: free.lowest.cents, lowestDate: free.lowest.date, accountCents: free.accountCents,
    items: free.movements.map((m) => ({ key: movementKey(m), date: m.date, descricao: m.descricao, cents: m.cents })),
  }
}

export interface ChangeLine { key: string; date: ISODate; nome: string; nota: string; efeitoCents: number }

export interface ChangeExplanation {
  comparable: boolean
  motivo: string | null
  de: ISODate
  livreAntes: number
  livreAgora: number
  deltaLivre: number
  linhas: ChangeLine[]
  /** O que sobra da diferença depois das linhas: o dia mais apertado mudou de posição. */
  residuoCents: number
}

/**
 * Compara dois estados equivalentes do mesmo ciclo (mesma próxima renda, mesma margem) e explica
 * a diferença do menor saldo previsto linha a linha. Pagar uma obrigação pelo valor já previsto
 * tem efeito zero: sai da previsão e entra no saldo pelo mesmo valor.
 */
export function explainChange(ref: FreeReference, s: Snapshot, free: FreeToSpend): ChangeExplanation {
  const base = { de: ref.date, livreAntes: ref.freeCents, livreAgora: free.freeCents, deltaLivre: free.freeCents - ref.freeCents }
  if (ref.nextIncomeDate !== free.nextIncome.date) {
    return { ...base, comparable: false, motivo: 'A próxima renda mudou desde essa referência: é outro ciclo, e a comparação precisa de uma referência nova.', linhas: [], residuoCents: 0 }
  }
  const today = free.today
  const lowNow = free.lowest.date
  // Contribuição de cada item para o saldo do dia mais apertado de agora.
  const before = new Map(ref.items.map((i) => [i.key, i]))
  const now = new Map(free.movements.map((m) => [movementKey(m), m]))
  const start = startMonthFor(s.transacoes, s.contas, today)
  const settledNow = monthMovements(s.contas, s.transacoes, s.dividas, today, ymDiff(start, ymOf(today)) + 1, start, true).filter((m) => settled(m, today))
  const linhas: ChangeLine[] = []
  const seen = new Set<string>()
  for (const m of settledNow) {
    const key = movementKey(m)
    const old = before.get(key)
    if (old) {
      // Estava previsto e foi efetivado.
      seen.add(key)
      const was = old.date <= lowNow ? old.cents : 0
      const efeito = m.cents - was
      linhas.push({ key, date: m.date, nome: m.descricao, nota: efeito === 0 ? 'Efetivado pelo valor previsto: não muda o livre' : was === 0 ? 'Efetivado antes do previsto' : 'Efetivado por valor diferente do previsto', efeitoCents: efeito })
    } else if (m.date > ref.date) {
      seen.add(key)
      linhas.push({ key, date: m.date, nome: m.descricao, nota: 'Novo desde a referência', efeitoCents: m.cents })
    }
  }
  for (const [key, m] of now) {
    if (seen.has(key)) continue
    const old = before.get(key)
    const contrib = m.date <= lowNow ? m.cents : 0
    if (!old) {
      if (contrib !== 0) linhas.push({ key, date: m.date, nome: m.descricao, nota: 'Entrou na previsão', efeitoCents: contrib })
      continue
    }
    const was = old.date <= lowNow ? old.cents : 0
    if (contrib !== was) linhas.push({ key, date: m.date, nome: m.descricao, nota: old.cents !== m.cents ? 'Valor previsto mudou' : 'Data prevista mudou', efeitoCents: contrib - was })
  }
  for (const [key, old] of before) {
    if (seen.has(key) || now.has(key)) continue
    const was = old.date <= lowNow ? old.cents : 0
    if (was !== 0) linhas.push({ key, date: old.date, nome: old.descricao, nota: 'Saiu da previsão', efeitoCents: -was })
  }
  // Saldo que a referência previa para o dia mais apertado de agora.
  const refAtLow = ref.accountCents + ref.items.filter((i) => i.date <= lowNow).reduce((a, i) => a + i.cents, 0)
  const explained = linhas.reduce((a, l) => a + l.efeitoCents, 0)
  const visible = linhas.filter((l) => l.efeitoCents !== 0 || l.nota.startsWith('Efetivado pelo valor')).sort((a, b) => Math.abs(b.efeitoCents) - Math.abs(a.efeitoCents))
  return {
    ...base, comparable: true, motivo: null, linhas: visible,
    // As linhas explicam (menor saldo de agora − o que a referência previa para esse mesmo dia);
    // o resto é o dia mais apertado ter mudado de posição.
    residuoCents: refAtLow - ref.lowestCents + (free.lowest.cents - refAtLow - explained),
  }
}

// ── capacidade de guardar ───────────────────────────────────────────────

export interface SavingsCapacity {
  /** Cabe guardar agora sem passar da margem antes da próxima renda: é o livre. */
  agoraCents: number
  /** Média da sobra dos próximos meses (entradas − contas, parcelas e a estimativa do dia a dia). */
  porMesCents: number
  meses: { month: YM; cents: number }[]
  estimativaMensalCents: number | null
}

export function savingsCapacity(s: Snapshot, today: ISODate, free: FreeToSpend | null): SavingsCapacity {
  const current = ymOf(today)
  const provision = variableProvision(s.contas, s.transacoes, s.dividas, today)
  const average = provision?.monthlyAverageCents ?? 0
  const meses: { month: YM; cents: number }[] = []
  for (let i = 1; i <= 6; i++) {
    const m = ymAdd(current, i)
    const flow = monthCashFlow(s.contas, s.transacoes, s.dividas, m, today)
    const totals = monthTotals(flow)
    const aportes = [...flow.recorrentes, ...flow.avulsas].filter(isGoalContribution).reduce((a, t) => a + t.valorCentavos, 0)
    const known = flow.avulsas.filter((t) => t.tipo === TIPO.Gasto).reduce((a, t) => a + t.valorCentavos, 0) + flow.payable.filter((c) => !c.recorrente).reduce((a, c) => a + c.valorCentavos, 0)
    meses.push({ month: m, cents: totals.entraCents - totals.saiCents + aportes - Math.max(0, average - known) })
  }
  const porMes = Math.max(0, Math.trunc(meses.reduce((a, m) => a + m.cents, 0) / meses.length))
  return { agoraCents: free?.freeCents ?? 0, porMesCents: porMes, meses, estimativaMensalCents: provision?.monthlyAverageCents ?? null }
}

/** O que a meta pede por mês para chegar no prazo. */
export function goalAsk(o: Objetivo, today: ISODate): number {
  const missing = Math.max(0, o.valorAlvoCentavos - o.valorGuardadoCentavos)
  if (missing <= 0) return 0
  const months = Math.max(1, ymDiff(ymOf(today), ymOf(o.prazo)))
  return Math.ceil(missing / months)
}

/** Selo de ritmo de uma meta, pelos aportes dos últimos três meses (`GoalRhythm` do Android). */
export function goalRhythm(s: Snapshot, o: Objetivo, today: ISODate): { selo: string; tom: 'em' | 'wa' | 'mu'; mensalCents: number; ultimo: ISODate | null } {
  if (o.concluidoEm != null || (o.valorAlvoCentavos > 0 && o.valorGuardadoCentavos >= o.valorAlvoCentavos)) return { selo: 'Concluída', tom: 'em', mensalCents: 0, ultimo: null }
  const done = s.transacoes.filter((t) => t.objetivoId === o.id && isGoalContribution(t) && t.data <= today)
  const last = done.map((t) => t.data).sort().pop() ?? null
  if (!last || Number(new Date(today).getTime() - new Date(last).getTime()) / 86_400_000 > 60) return { selo: 'Sem aporte recente', tom: 'wa', mensalCents: 0, ultimo: last }
  const since = ymAtDay(ymAdd(ymOf(today), -3), Math.min(Number(today.slice(8, 10)), Number(ymEnd(ymAdd(ymOf(today), -3)).slice(8, 10))))
  const firstMonth = ymOf(done.map((t) => t.data).sort()[0])
  const months = Math.min(3, Math.max(1, ymDiff(firstMonth, ymOf(today)) + 1))
  const monthly = Math.trunc(done.filter((t) => t.data > since).reduce((a, t) => a + t.valorCentavos, 0) / months)
  const ask = goalAsk(o, today)
  const enough = ask <= 0 || monthly * 100 >= ask * 90
  return { selo: enough ? 'Em dia' : 'Abaixo do ritmo', tom: enough ? 'em' : 'wa', mensalCents: monthly, ultimo: last }
}
