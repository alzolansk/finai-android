/**
 * O modelo de Planejar › Metas (Fase 8): quanto cabe guardar, o que as metas pedem, o conflito, o
 * selo e o ritmo de cada meta, a reserva em meses, as dívidas com o fim previsto, os parcelados e a
 * sugestão de antecipar. Só chama o motor compartilhado (`@domain/goals`); sem React (testável).
 */
import type { FreeToSpend } from '@domain/cashflow'
import type { ISODate } from '@domain/civil'
import {
  allCardInstallments, conflictId, contributionsByGoal, debtSummary, essentialCost, goalAsks, goalItems, goalSeal, installmentsOverview,
  isActiveDebt, isOpenReserve, prepaySuggestion, reserveMonths, resolveConflict, rhythmOf, sealTone,
  type CardInstallment, type Contribution, type DebtSummary, type EssentialCost, type GoalConflict, type GoalItems, type GoalRhythm, type GoalSeal,
  type InstallmentsOverview, type PrepaySuggestion,
} from '@domain/goals'
import { avisosOf } from '@domain/home'
import { savingsCapacity } from '@domain/queries'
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
  fitsCents: number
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

function cards(s: Snapshot, today: ISODate, conflict: GoalConflict | null, essential: EssentialCost | null): GoalCard[] {
  const asks = new Map(goalAsks(s.objetivos, today).map((a) => [a.id, a.monthlyCents]))
  const byGoal = contributionsByGoal(s.transacoes)
  return s.objetivos.map((goal) => {
    const askCents = asks.get(goal.id) ?? 0
    const contributions = byGoal.get(goal.id) ?? []
    const open = goal.concluidoEm == null && !isOpenReserve(goal) && goal.valorGuardadoCentavos < goal.valorAlvoCentavos
    const rhythm = open ? rhythmOf(askCents, contributions, today) : null
    const seal = goalSeal(goal, conflict, today, rhythm)
    return {
      goal, seal, tone: sealTone(seal), askCents, rhythm, contributions,
      progress: isOpenReserve(goal) ? 0 : Math.min(1, goal.valorGuardadoCentavos / Math.max(1, goal.valorAlvoCentavos)),
      items: goalItems(goal),
      reserveMonths: isOpenReserve(goal) ? reserveMonths(goal.valorGuardadoCentavos, essential) : null,
    }
  })
}

/** As metas em aberto pela prioridade (a de cima é a última a ceder). */
export const byPriority = (a: GoalCard, b: GoalCard) => a.goal.prioridade - b.goal.prioridade || a.goal.id - b.goal.id

export function computeGoals(s: Snapshot, today: ISODate, free: FreeToSpend | null): GoalsModel {
  const fits = savingsCapacity(s, today, free).porMesCents
  const found = resolveConflict(s.objetivos, fits, today)
  const kept = found ? avisosOf(s).some((a) => a.id === conflictId(found.goalId) && a.estado === 'dispensado') : false
  // "Manter": o aviso some e o selo volta a seguir o ritmo (como no Android, que usa o conflito visível).
  const conflict = kept ? null : found
  const essential = essentialCost(s, today)
  const all = cards(s, today, conflict, essential)
  const active = all.filter((g) => g.goal.concluidoEm == null && g.seal !== 'Concluída').sort(byPriority)
  return {
    fitsCents: fits,
    asksCents: goalAsks(s.objetivos, today).reduce((a, x) => a + x.monthlyCents, 0),
    conflict,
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
