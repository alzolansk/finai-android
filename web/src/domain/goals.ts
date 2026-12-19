/**
 * Planejar › Metas (Fase 8 do iOS): o que cada meta pede, o selo, o ritmo, os itens, a reserva
 * contínua com os meses que ela cobre, as dívidas com o fim previsto, os parcelados do cartão e a
 * sugestão de antecipar parcelas com uma renda extra.
 *
 * Portas do Android: `GoalConflictResolver` (o que as metas pedem, quem cede, o selo), `GoalRhythm`
 * (aportes dos últimos 3 meses contra o que a meta pede), `DebtCalculator.summarize` (ordem pelo
 * juro, juro do mês, progresso, "livre de dívidas em"), `DebtSchedule.lastInstallmentMonth` e
 * `scheduledDue`, `DebtPrepayment.opportunity` e `CommitmentsSchedule.freeFrom`. Novos: itens da
 * meta, meses de reserva pelo custo essencial e a escolha da renda extra para antecipar.
 * Recomendação nunca desconta do livre: nada aqui grava.
 */
import { debtAdjustments, debtDueFor, installmentsInMonth } from './cashflow'
import { type ISODate, type YM, addMonths, daysBetween, toEpochDay, ymAdd, ymAtDay, ymDiff, ymOf } from './civil'
import type { FreeToSpend } from './cashflow'
import { avisosOf, monthEntries } from './home'
import { savingsCapacity } from './queries'
import { isGoalContribution, transactionsInMonth } from './series'
import { DEBT_PAYMENT_CATEGORY, TIPO, type Divida, type ItemMeta, type Objetivo, type Snapshot, type Transacao } from './types'
import { cardInstallments, wallet, type InstallmentPlan } from './wallet'

// ── metas ───────────────────────────────────────────────────────────────

/** Reserva sem valor-alvo (cofre contínuo): só tem saldo e, se quiser, um aporte mensal planejado. */
export const isOpenReserve = (o: Objetivo) => o.valorAlvoCentavos <= 0
export const isDone = (o: Objetivo) => o.concluidoEm != null || (!isOpenReserve(o) && o.valorGuardadoCentavos >= o.valorAlvoCentavos)

export interface GoalAsk { id: number; nome: string; monthlyCents: number; prioridade: number; missingCents: number; deadline: YM | null }

/** O que cada meta em aberto pede por mês (`GoalConflictResolver.asks`). */
export function goalAsks(objetivos: Objetivo[], today: ISODate): GoalAsk[] {
  const out: GoalAsk[] = []
  for (const o of objetivos) {
    if (o.concluidoEm != null) continue
    if (isOpenReserve(o)) {
      if (o.aporteMensalCentavos > 0) out.push({ id: o.id, nome: o.nome, monthlyCents: o.aporteMensalCentavos, prioridade: o.prioridade, missingCents: 0, deadline: null })
      continue
    }
    const missing = Math.max(0, o.valorAlvoCentavos - o.valorGuardadoCentavos)
    const deadline = ymOf(o.prazo)
    const months = Math.max(1, ymDiff(ymOf(today), deadline))
    if (missing > 0) out.push({ id: o.id, nome: o.nome, monthlyCents: Math.ceil(missing / months), prioridade: o.prioridade, missingCents: missing, deadline })
  }
  return out
}

/**
 * O plano mensal de cada meta para o planejamento por período: o valor do mês fica fixo durante o
 * mês, calculado com o que faltava no começo dele (aportes deste mês em diante voltam para a conta),
 * então lançar um aporte não muda o pedido, só o que falta separar. Repete igual nos meses
 * seguintes até o prazo (`cap`, exclusivo). Reserva contínua: o aporte mensal planejado. `from`:
 * o mês e o dia em que o período de hoje começou, quando não é o mês de hoje.
 */
export interface GoalPlan { id: number; nome: string; monthlyCents: number; prioridade: number; cap: YM | null }

export function goalPlans(objetivos: Objetivo[], transacoes: Transacao[], today: ISODate, from: { month: YM; since: ISODate } | null = null): GoalPlan[] {
  // No ciclo que começou no mês passado (salário de 30/12), o plano conta a partir daquele mês.
  const cur = from?.month ?? ymOf(today)
  const start = from?.since ?? ymAtDay(cur, 1)
  const out: GoalPlan[] = []
  for (const o of objetivos) {
    if (o.concluidoEm != null) continue
    if (isOpenReserve(o)) {
      if (o.aporteMensalCentavos > 0) out.push({ id: o.id, nome: o.nome, monthlyCents: o.aporteMensalCentavos, prioridade: o.prioridade, cap: null })
      continue
    }
    const fromThisMonth = transacoes.filter((t) => isGoalContribution(t) && t.objetivoId === o.id && t.data >= start).reduce((a, t) => a + t.valorCentavos, 0)
    const base = Math.max(0, o.valorAlvoCentavos - Math.max(0, o.valorGuardadoCentavos - fromThisMonth))
    const months = Math.max(1, ymDiff(cur, ymOf(o.prazo)))
    if (base > 0) out.push({ id: o.id, nome: o.nome, monthlyCents: Math.ceil(base / months), prioridade: o.prioridade, cap: ymAdd(cur, months) })
  }
  return out
}

export interface GoalConflict {
  goalId: number
  goalName: string
  asksCents: number
  fitsCents: number
  currentDeadline: YM
  /** Primeiro prazo em que todas cabem; nulo quando nem adiando esta meta cabe. */
  newDeadline: YM | null
  newMonthlyCents: number
}

/** A chave do "Manter" (a mesma do Android, guardada com os avisos). */
export const conflictId = (goalId: number) => `meta-conflito-${goalId}`

/** Regra 5: se as metas pedem mais do que cabe guardar, a de menor prioridade cede. */
export function resolveConflict(objetivos: Objetivo[], fitsCents: number, today: ISODate): GoalConflict | null {
  const asks = goalAsks(objetivos, today)
  const total = asks.reduce((a, x) => a + x.monthlyCents, 0)
  if (total <= fitsCents) return null
  const loser = asks.filter((a) => a.deadline != null)
    .sort((a, b) => b.prioridade - a.prioridade || b.monthlyCents - a.monthlyCents)[0]
  if (!loser) return null
  const available = fitsCents - (total - loser.monthlyCents)
  const base = { goalId: loser.id, goalName: loser.nome, asksCents: total, fitsCents, currentDeadline: loser.deadline! }
  if (available <= 0) return { ...base, newDeadline: null, newMonthlyCents: 0 }
  const months = Math.max(1, Math.ceil(loser.missingCents / available))
  return { ...base, newDeadline: ymAdd(ymOf(today), months), newMonthlyCents: Math.ceil(loser.missingCents / months) }
}

export interface Contribution { id: number; date: ISODate; cents: number; conta: string }

/** Aportes de cada meta, do mais recente para o mais antigo (`ContributionRecord.byGoal`). */
export function contributionsByGoal(transacoes: Transacao[]): Map<number, Contribution[]> {
  const map = new Map<number, Contribution[]>()
  const list = transacoes.filter(isGoalContribution).sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : b.id - a.id))
  for (const t of list) map.set(t.objetivoId!, [...(map.get(t.objetivoId!) ?? []), { id: t.id, date: t.data, cents: t.valorCentavos, conta: t.contaOrigem.trim() }])
  return map
}

export type RhythmState = 'no_ritmo' | 'abaixo' | 'sem_aporte'
export interface GoalRhythm { askCents: number; recentMonthlyCents: number; last: ISODate | null; state: RhythmState }

export const RHYTHM_STALE_DAYS = 60
const RHYTHM_WINDOW_MONTHS = 3
const RHYTHM_ENOUGH_PERCENT = 90

/** Porta de `GoalRhythm.of`: guardar 90% do que a meta pede ainda conta como no ritmo. */
export function rhythmOf(askCents: number, records: Contribution[], today: ISODate): GoalRhythm {
  const done = records.filter((r) => r.date <= today)
  const last = done.reduce<ISODate | null>((m, r) => (m == null || r.date > m ? r.date : m), null)
  if (last == null || daysBetween(last, today) > RHYTHM_STALE_DAYS) return { askCents, recentMonthlyCents: 0, last, state: 'sem_aporte' }
  const since = addMonths(today, -RHYTHM_WINDOW_MONTHS)
  const first = done.reduce((m, r) => (r.date < m ? r.date : m), done[0].date)
  // Quem começou a guardar há três semanas não é julgado como se guardasse há três meses.
  const months = Math.min(RHYTHM_WINDOW_MONTHS, Math.max(1, ymDiff(ymOf(first), ymOf(today)) + 1))
  const monthly = Math.trunc(done.filter((r) => r.date > since).reduce((a, r) => a + r.cents, 0) / months)
  const enough = askCents <= 0 || monthly * 100 >= askCents * RHYTHM_ENOUGH_PERCENT
  return { askCents, recentMonthlyCents: monthly, last, state: enough ? 'no_ritmo' : 'abaixo' }
}

export type GoalSeal = 'Em dia' | 'Não cabe' | 'Contínua' | 'Concluída' | 'Sem aporte recente' | 'Abaixo do ritmo'

/** Porta de `GoalConflictResolver.seal`. Sem ritmo à mão, a meta que cabe é "Em dia". */
export function goalSeal(o: Objetivo, conflict: GoalConflict | null, today: ISODate, rhythm: GoalRhythm | null = null): GoalSeal {
  if (isOpenReserve(o)) return 'Contínua'
  if (o.concluidoEm != null || o.valorGuardadoCentavos >= o.valorAlvoCentavos) return 'Concluída'
  if (conflict?.goalId === o.id) return 'Não cabe'
  if (o.prazo < today) return 'Não cabe'
  if (rhythm?.state === 'sem_aporte') return 'Sem aporte recente'
  if (rhythm?.state === 'abaixo') return 'Abaixo do ritmo'
  return 'Em dia'
}

export const sealTone = (seal: GoalSeal): 'good' | 'warn' | 'info' =>
  seal === 'Em dia' || seal === 'Concluída' ? 'good' : seal === 'Contínua' ? 'info' : 'warn'

/** Uma meta com o selo de Planejar: o que pede por mês, o ritmo e o progresso. */
export interface GoalStatus {
  goal: Objetivo
  seal: GoalSeal
  tone: 'good' | 'warn' | 'info'
  /** O que a meta pede por mês (zero para a concluída e para a reserva sem aporte planejado). */
  askCents: number
  rhythm: GoalRhythm | null
  /** De 0 a 1; a reserva contínua fica em zero. */
  progress: number
  contributions: Contribution[]
}

export interface GoalsStatus {
  /** Capacidade de poupança antes dos gastos variáveis (`savingsCapacity`). */
  fitsCents: number
  /** A média do dia a dia, só para mostrar: não sai do `fitsCents`. */
  dailyCents: number | null
  asksCents: number
  /** O conflito, se a pessoa não escolheu "Manter". */
  conflict: GoalConflict | null
  goals: GoalStatus[]
}

/**
 * Todas as metas com o selo, como Planejar mostra: quanto cabe guardar, o conflito (sem o que a
 * pessoa mandou "Manter", como no Android) e, para cada uma, o selo pelo ritmo dos aportes. É a
 * mesma conta para a tela de Metas, o Início e a resposta do Intelligence.
 */
export function goalsStatus(s: Snapshot, today: ISODate, free: FreeToSpend | null): GoalsStatus {
  const capacity = savingsCapacity(s, today, free)
  const fits = capacity.porMesCents
  const found = resolveConflict(s.objetivos, fits, today)
  const kept = found ? avisosOf(s).some((a) => a.id === conflictId(found.goalId) && a.estado === 'dispensado') : false
  const conflict = kept ? null : found
  const asks = goalAsks(s.objetivos, today)
  const askOf = new Map(asks.map((a) => [a.id, a.monthlyCents]))
  const byGoal = contributionsByGoal(s.transacoes)
  const goals = s.objetivos.map((goal): GoalStatus => {
    const askCents = askOf.get(goal.id) ?? 0
    const contributions = byGoal.get(goal.id) ?? []
    const open = goal.concluidoEm == null && !isOpenReserve(goal) && goal.valorGuardadoCentavos < goal.valorAlvoCentavos
    const rhythm = open ? rhythmOf(askCents, contributions, today) : null
    const seal = goalSeal(goal, conflict, today, rhythm)
    return {
      goal, seal, tone: sealTone(seal), askCents, rhythm, contributions,
      progress: isOpenReserve(goal) ? 0 : Math.min(1, goal.valorGuardadoCentavos / Math.max(1, goal.valorAlvoCentavos)),
    }
  })
  return { fitsCents: fits, dailyCents: capacity.estimativaMensalCents, asksCents: asks.reduce((a, x) => a + x.monthlyCents, 0), conflict, goals }
}

// ── itens da meta ───────────────────────────────────────────────────────

export interface GoalItems { itens: ItemMeta[]; totalCents: number; feitos: number; feitoCents: number; faltaCents: number }

export function goalItems(o: Objetivo): GoalItems {
  const itens = o.itens ?? []
  const total = itens.reduce((a, i) => a + i.valorCentavos, 0)
  const feito = itens.filter((i) => i.feito).reduce((a, i) => a + i.valorCentavos, 0)
  return { itens, totalCents: total, feitos: itens.filter((i) => i.feito).length, feitoCents: feito, faltaCents: total - feito }
}

// ── reserva: custo essencial ────────────────────────────────────────────

/** Categorias que entram no custo essencial quando o gasto não se repete sozinho. */
export const ESSENTIAL_CATEGORIES = ['Moradia', 'Alimentação', 'Saúde', 'Transporte', 'Educação', 'Serviços']

export interface EssentialCost {
  monthlyCents: number
  /** Os meses usados na média (os 3 fechados com algum custo; sem eles, o mês corrente). */
  months: YM[]
}

/**
 * O que não para mesmo num mês difícil: contas fixas, gastos que se repetem, parcelas de dívida e
 * o gasto avulso em moradia, mercado, saúde, transporte, educação e serviços. Lazer e compras
 * avulsas ficam fora. Regra nova (o Android mostra a reserva em dias de gasto médio total).
 */
export function essentialCost(s: Snapshot, today: ISODate): EssentialCost | null {
  const current = ymOf(today)
  const of = (m: YM) => {
    const fixedBills = s.contas.filter((c) => c.tipo === 'a_pagar' && c.recorrente && ymOf(c.vencimento) === m).reduce((a, c) => a + c.valorCentavos, 0)
    const inMonth = transactionsInMonth(s.transacoes.filter((t) => t.faturaId == null && t.tipo === TIPO.Gasto), m)
    const fixedSeries = inMonth.filter((t) => t.recorrente && t.categoria !== DEBT_PAYMENT_CATEGORY).reduce((a, t) => a + t.valorCentavos, 0)
    const debtPaid = inMonth.filter((t) => t.categoria === DEBT_PAYMENT_CATEGORY).reduce((a, t) => a + t.valorCentavos, 0)
    const debtDue = m >= current ? installmentsInMonth(s.dividas.filter((d) => d.quitadaEm == null), m, today).reduce((a, x) => a + x.valorCentavos, 0) : 0
    const loose = monthEntries(s.transacoes, m).filter((t) => !(t.recorrente && t.faturaId == null) && ESSENTIAL_CATEGORIES.includes(t.categoria))
      .reduce((a, t) => a + t.valorCentavos, 0)
    return fixedBills + fixedSeries + debtPaid + debtDue + loose
  }
  const closed = [1, 2, 3].map((i) => ymAdd(current, -i)).map((m) => ({ m, c: of(m) })).filter((x) => x.c > 0)
  if (closed.length) return { monthlyCents: Math.trunc(closed.reduce((a, x) => a + x.c, 0) / closed.length), months: closed.map((x) => x.m) }
  const now = of(current)
  return now > 0 ? { monthlyCents: now, months: [current] } : null
}

/** Quantos meses do custo essencial a reserva cobre (uma casa decimal, para baixo). */
export function reserveMonths(savedCents: number, cost: EssentialCost | null): number | null {
  if (!cost || cost.monthlyCents <= 0) return null
  return Math.floor((savedCents * 10) / cost.monthlyCents) / 10
}

// ── dívidas ─────────────────────────────────────────────────────────────

export const isActiveDebt = (d: Divida) => d.quitadaEm == null && (d.valorAbertoCentavos > 0 || d.parcelasRestantes > 0)

/** Mês da última parcela em aberto (`DebtSchedule.lastInstallmentMonth`). */
export function lastInstallmentMonth(d: Divida, today: ISODate): YM | null {
  if (d.parcelasRestantes <= 0) return null
  const anchorMonth = d.proximoVencimento ? ymOf(d.proximoVencimento) : ymOf(today)
  return ymAdd(anchorMonth, d.parcelasRestantes - 1)
}

/** Vencimento previsto da parcela de um mês: o alterado só nela ou o da regra (`scheduledDue`). */
export function scheduledDue(d: Divida, anchor: ISODate, month: YM): ISODate {
  return debtAdjustments(d).get(month) ?? debtDueFor(d, anchor, month)
}

export interface DebtEnd {
  /** Nulo: do jeito que está (parcela não cobre o juro, ou sem parcela) a dívida não acaba. */
  date: ISODate | null
  /** `contrato`: a última parcela; `estimado`: pela fórmula de amortização. */
  kind: 'contrato' | 'estimado' | 'sem_fim'
}

/** O fim de uma dívida, pela regra do `DebtCalculator`. */
export function debtEnd(d: Divida, today: ISODate): DebtEnd {
  // Contrato de parcelas: a última parcela é o fim (o valor da parcela já embute o juro).
  if (d.parcelasTotais > 0 && d.parcelasRestantes > 0) {
    const last = lastInstallmentMonth(d, today)!
    return { date: d.proximoVencimento ? scheduledDue(d, d.proximoVencimento, last) : ymAtDay(last, 1), kind: 'contrato' }
  }
  if (d.valorAbertoCentavos <= 0) return { date: null, kind: 'contrato' }
  if (d.valorParcelaCentavos <= 0) return { date: null, kind: 'sem_fim' }
  const rate = d.taxaJurosMensalBasisPoints / 10_000
  const balance = d.valorAbertoCentavos
  const payment = d.valorParcelaCentavos
  let months: number
  if (rate <= 0) months = Math.ceil(balance / payment)
  else if (payment <= balance * rate) return { date: null, kind: 'sem_fim' }
  else months = Math.ceil(Math.log(payment / (payment - balance * rate)) / Math.log(1 + rate))
  return { date: addMonths(today, months), kind: 'estimado' }
}

export interface DebtPlan {
  divida: Divida
  rank: number
  monthlyInterestCents: number
  progress: number
  end: DebtEnd
  /** Parcelas pagas de quantas (contrato), para a frase "4 de 12 pagas". */
  pagas: number | null
}

export interface DebtSummary {
  ordered: DebtPlan[]
  totalOpenCents: number
  totalMonthlyInterestCents: number
  /** Nulo quando alguma dívida não acaba do jeito que está (ou não há dívidas). */
  debtFreeDate: ISODate | null
  hasUnpayableDebt: boolean
}

/** Porta de `DebtCalculator.summarize`: da mais cara para a mais barata. */
export function debtSummary(dividas: Divida[], today: ISODate): DebtSummary {
  const ordered = dividas.map((d, i) => ({ d, i })).sort((a, b) => b.d.taxaJurosMensalBasisPoints - a.d.taxaJurosMensalBasisPoints || a.i - b.i).map((x) => x.d)
  const plans: DebtPlan[] = ordered.map((d, index) => ({
    divida: d,
    rank: index + 1,
    monthlyInterestCents: Math.trunc((d.valorAbertoCentavos * d.taxaJurosMensalBasisPoints) / 10_000),
    progress: d.valorOriginalCentavos <= 0 ? 0 : Math.min(1, Math.max(0, 1 - d.valorAbertoCentavos / d.valorOriginalCentavos)),
    end: debtEnd(d, today),
    pagas: d.parcelasTotais > 0 ? Math.max(0, d.parcelasTotais - d.parcelasRestantes) : null,
  }))
  let unpayable = false
  const dates: ISODate[] = []
  for (const p of plans) {
    if (p.divida.valorAbertoCentavos <= 0) continue
    if (p.end.kind === 'sem_fim') unpayable = true
    else if (p.end.date) dates.push(p.end.date)
  }
  return {
    ordered: plans,
    totalOpenCents: dividas.reduce((a, d) => a + d.valorAbertoCentavos, 0),
    totalMonthlyInterestCents: plans.reduce((a, p) => a + p.monthlyInterestCents, 0),
    debtFreeDate: unpayable || !dates.length ? null : dates.reduce((m, d) => (d > m ? d : m)),
    hasUnpayableDebt: unpayable,
  }
}

// ── antecipar parcelas ──────────────────────────────────────────────────

/** Juro a partir do qual antecipar vale a pena (3% ao mês, como no Android). */
export const EXPENSIVE_BASIS_POINTS = 300

export interface Prepayment { debtId: number; nome: string; ratePercent: number; amountCents: number; savedCents: number; installmentsCut: number }

/**
 * Porta de `DebtPrepayment.opportunity`: antecipar abate as últimas parcelas pelo valor presente.
 * O ganho é a diferença entre o valor de face das parcelas eliminadas e o que foi pago por elas.
 */
export function prepayment(d: Divida, amountCents: number): Prepayment | null {
  const rate = d.taxaJurosMensalBasisPoints / 10_000
  if (d.quitadaEm != null || d.taxaJurosMensalBasisPoints < EXPENSIVE_BASIS_POINTS || amountCents <= 0) return null
  if (d.parcelasRestantes <= 1 || d.valorParcelaCentavos <= 0) return null
  let left = amountCents
  let cut = 0
  let face = 0
  let n = d.parcelasRestantes
  while (n > 1) {
    const present = d.valorParcelaCentavos / Math.pow(1 + rate, n - 1)
    if (present > left) break
    left -= present; cut++; face += d.valorParcelaCentavos; n--
  }
  if (cut === 0) return null
  const paid = amountCents - Math.trunc(left)
  return { debtId: d.id, nome: d.nome, ratePercent: d.taxaJurosMensalBasisPoints / 100, amountCents: paid, savedCents: face - paid, installmentsCut: cut }
}

export interface ExtraIncome { date: ISODate; descricao: string; cents: number }

/** Quantos dias à frente uma renda extra lançada conta para a sugestão. */
export const EXTRA_INCOME_HORIZON_DAYS = 120

/**
 * A maior renda extra prevista (13º, férias, restituição): entrada avulsa com data futura, ou
 * conta a receber, nos próximos 120 dias. A renda principal e o que se repete ficam fora. Entre
 * duas do mesmo valor, a mais próxima.
 */
export function nextExtraIncome(s: Snapshot, today: ISODate): ExtraIncome | null {
  const until = toEpochDay(today) + EXTRA_INCOME_HORIZON_DAYS
  const inRange = (d: ISODate) => d > today && toEpochDay(d) <= until
  const list: ExtraIncome[] = [
    ...s.transacoes.filter((t) => t.tipo === TIPO.Receita && !t.recorrente && !t.rendaPrincipal && t.faturaId == null && inRange(t.data))
      .map((t) => ({ date: t.data, descricao: t.descricao, cents: t.valorCentavos })),
    ...s.contas.filter((c) => c.tipo === 'a_receber' && c.status !== 'pago' && !c.recorrente && inRange(c.vencimento))
      .map((c) => ({ date: c.vencimento, descricao: c.nome, cents: c.valorCentavos })),
  ].filter((x) => x.cents > 0)
  return list.sort((a, b) => b.cents - a.cents || (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))[0] ?? null
}

export interface PrepaySuggestion { extra: ExtraIncome; prepayment: Prepayment }

/** Com a próxima renda extra, a dívida mais cara que dá para antecipar. É só recomendação. */
export function prepaySuggestion(s: Snapshot, today: ISODate): PrepaySuggestion | null {
  const extra = nextExtraIncome(s, today)
  if (!extra) return null
  const debts = s.dividas.filter(isActiveDebt).sort((a, b) => b.taxaJurosMensalBasisPoints - a.taxaJurosMensalBasisPoints)
  for (const d of debts) {
    const p = prepayment(d, extra.cents)
    if (p) return { extra, prepayment: p }
  }
  return null
}

// ── parcelados e o total comprometido ───────────────────────────────────

export interface CardInstallment extends InstallmentPlan { cartao: string }

export function allCardInstallments(s: Snapshot): CardInstallment[] {
  return wallet(s).cartoes.flatMap((c) => cardInstallments(s, c.nome).map((p) => ({ ...p, cartao: c.nome })))
    .sort((a, b) => ((a.ultimoVencimento ?? '') < (b.ultimoVencimento ?? '') ? -1 : 1))
}

export interface InstallmentsOverview {
  /** Ainda falta pagar em parcelas (empréstimos com contrato + parcelado no cartão). */
  openCents: number
  /** Parcelas deste mês. */
  monthCents: number
  /** Primeiro mês sem nenhuma parcela; nulo sem parcelas. */
  freeFrom: YM | null
}

/** Como `CommitmentsSchedule`: empréstimos e cartão até a última parcela. */
export function installmentsOverview(s: Snapshot, today: ISODate): InstallmentsOverview {
  const active = s.dividas.filter((d) => d.quitadaEm == null)
  const current = ymOf(today)
  let open = 0
  let last: YM | null = null
  for (let i = 0; i < 36; i++) {
    const m = ymAdd(current, i)
    const cents = installmentsInMonth(active, m, today).reduce((a, x) => a + x.valorCentavos, 0)
    if (cents > 0) { open += cents; last = m }
  }
  const cards = allCardInstallments(s)
  for (const p of cards) {
    open += p.restanteCents
    if (p.ultimoVencimento && (last == null || ymOf(p.ultimoVencimento) > last)) last = ymOf(p.ultimoVencimento)
  }
  const monthDebts = installmentsInMonth(active, current, today).reduce((a, x) => a + x.valorCentavos, 0)
  const monthCards = s.transacoes.filter((t) => t.faturaId != null && t.compraId != null && (t.parcelasTotal ?? 1) > 1)
    .filter((t) => ymOf(s.faturas.find((f) => f.id === t.faturaId)?.vencimento ?? '0000-00-00') === current)
    .reduce((a, t) => a + t.valorCentavos, 0)
  return { openCents: open, monthCents: monthDebts + monthCards, freeFrom: last ? ymAdd(last, 1) : null }
}
