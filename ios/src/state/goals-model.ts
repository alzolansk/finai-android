/**
 * O modelo de Planejar › Metas (Fase 8): quanto cabe guardar, o que as metas pedem, o conflito, o
 * selo e o ritmo de cada meta, a reserva em meses, as dívidas com o fim previsto, os parcelados e a
 * sugestão de antecipar. Só chama o motor compartilhado (`@domain/goals`, `goalsStatus` é o mesmo
 * selo da resposta do Intelligence); sem React (testável).
 */
import type { FreeToSpend } from '@domain/cashflow'
import type { ISODate } from '@domain/civil'
import {
  allCardInstallments, debtSummary, essentialCost, goalItems, goalsStatus, installmentsOverview, isActiveDebt, isOpenReserve,
  prepaySuggestion, reserveMonths,
  type CardInstallment, type Contribution, type DebtSummary, type EssentialCost, type GoalConflict, type GoalItems, type GoalRhythm, type GoalSeal,
  type InstallmentsOverview, type PrepaySuggestion,
} from '@domain/goals'
import type { Divida, Objetivo, Snapshot } from '@domain/types'

export interface GoalCard {
  goal: Objetivo
  seal: GoalSeal
  tone: 'good' | 'warn' | 'info'
  /** O que a meta pede por mês (zero para a concluída e para a reserva sem aporte planejado). */
  askCents: number
  rhythm: GoalRhythm | null
  progress: number
  items: GoalItems
  contributions: Contribution[]
  /** Reserva: quantos meses do custo essencial ela cobre. */
  reserveMonths: number | null
}

export interface GoalsModel {
  /** Capacidade de poupança antes dos gastos variáveis. */
  fitsCents: number
  /** A média do dia a dia (não descontada da capacidade). */
  dailyCents: number | null
  asksCents: number
  /** O conflito, se a pessoa não escolheu "Manter". */
  conflict: GoalConflict | null
  active: GoalCard[]
  done: GoalCard[]
  essential: EssentialCost | null
  debts: DebtSummary
  paidDebts: Divida[]
  installments: CardInstallment[]
  overview: InstallmentsOverview
  prepay: PrepaySuggestion | null
}

/** As metas em aberto pela prioridade (a de cima é a última a ceder). */
export const byPriority = (a: GoalCard, b: GoalCard) => a.goal.prioridade - b.goal.prioridade || a.goal.id - b.goal.id

export function computeGoals(s: Snapshot, today: ISODate, free: FreeToSpend | null): GoalsModel {
  const status = goalsStatus(s, today, free)
  const essential = essentialCost(s, today)
  const all: GoalCard[] = status.goals.map((g) => ({
    ...g, items: goalItems(g.goal),
    reserveMonths: isOpenReserve(g.goal) ? reserveMonths(g.goal.valorGuardadoCentavos, essential) : null,
  }))
  const active = all.filter((g) => g.goal.concluidoEm == null && g.seal !== 'Concluída').sort(byPriority)
  return {
    fitsCents: status.fitsCents,
    dailyCents: status.dailyCents,
    asksCents: status.asksCents,
    conflict: status.conflict,
    active,
    done: all.filter((g) => !active.includes(g)),
    essential,
    debts: debtSummary(s.dividas.filter(isActiveDebt), today),
    paidDebts: s.dividas.filter((d) => !isActiveDebt(d)),
    installments: allCardInstallments(s),
    overview: installmentsOverview(s, today),
    prepay: prepaySuggestion(s, today),
  }
}

/** As metas do Início: as três primeiras em aberto, com o mesmo selo de Planejar. */
export function homeGoals(s: Snapshot, today: ISODate, free: FreeToSpend | null): GoalCard[] {
  return computeGoals(s, today, free).active.slice(0, 3)
}
