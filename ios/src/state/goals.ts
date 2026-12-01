/**
 * Planejar › Orçamento e Metas no app: os hooks com os números e as ações tocadas direto na tela
 * (marcar item, mudar prazo, "Manter", repetir limites). Toda gravação passa pelos comandos
 * compartilhados e pelo aviso com Desfazer; o "Manter" vai com os avisos, no formato do Android.
 */
import { useMemo } from 'react'

import { completeGoal, moveGoal, repeatLimits, saveGoal, toggleGoalItem } from '@data/commands'
import { budgetMonth, limitSuggestions, subscriptionLines, subscriptionTotals } from '@domain/budget'
import { ymAdd, ymEnd, ymOf, type ISODate } from '@domain/civil'
import { conflictId, type GoalConflict } from '@domain/goals'
import { avisosOf, withAvisos, type Aviso } from '@domain/home'
import type { Objetivo } from '@domain/types'

import { monthYear } from '@/format'

import { useApp } from './app'
import { useFinance } from './finance'
import { computeGoals, type GoalsModel } from './goals-model'

export function useGoals(): GoalsModel & { today: ISODate } {
  const f = useFinance()
  return useMemo(() => ({ ...computeGoals(f.snapshot, f.today, f.free), today: f.today }), [f])
}

export function useBudget() {
  const { snapshot: s, today } = useFinance()
  return useMemo(() => {
    const lines = subscriptionLines(s, today)
    return { budget: budgetMonth(s, today), suggestions: limitSuggestions(s, today), lines, totals: subscriptionTotals(lines), today }
  }, [s, today])
}

const commit = useApp.getState

export async function toggleItem(goal: Objetivo, itemId: string, feito: boolean) {
  const item = goal.itens?.find((i) => i.id === itemId)
  await commit().commit({
    tipo: 'item_meta', resumo: `${item?.nome ?? 'Item'} ${feito ? 'feito' : 'reaberto'} em ${goal.nome}`,
    run: (d) => toggleGoalItem(d, goal.id, itemId, feito, goal.rev),
  })
}

/** "Mudar para…": o prazo novo é o fim do mês em que todas as metas cabem. */
export async function moveDeadline(goal: Objetivo, conflict: GoalConflict) {
  if (!conflict.newDeadline) return
  await commit().commit({
    tipo: 'editar_meta', resumo: `Prazo de ${goal.nome} para ${monthYear(conflict.newDeadline)}`,
    run: (d) => saveGoal(d, { id: goal.id, rev: goal.rev, nome: goal.nome, valorAlvoCentavos: goal.valorAlvoCentavos, prazo: ymEnd(conflict.newDeadline!) }),
  })
}

/** "Manter": o aviso do conflito não volta para esta meta (a mesma chave do Android). */
export async function keepConflict(conflict: GoalConflict, today: ISODate) {
  const { snapshot, updateMeta } = commit()
  const id = conflictId(conflict.goalId)
  const next: Aviso = { id, tipo: 'meta:conflito', estado: 'dispensado', valorRef: conflict.asksCents, vistoEm: today, resolvidoEm: null, dispensadoEm: today, adiadoAte: null }
  await updateMeta({ preservado: withAvisos(snapshot, [...avisosOf(snapshot).filter((a) => a.id !== id), next]) })
}

export async function reopenGoal(goal: Objetivo) {
  await commit().commit({ tipo: 'reabrir_meta', resumo: `${goal.nome} reaberta`, run: (d) => completeGoal(d, goal.id, false, goal.rev) })
}

export async function moveGoalUp(goal: Objetivo, by: -1 | 1) {
  await commit().commit({ tipo: 'ordem_meta', resumo: `Prioridade de ${goal.nome}`, run: (d) => moveGoal(d, goal.id, by) })
}

export async function repeatPreviousLimits(today: ISODate) {
  const month = ymOf(today)
  await commit().commit({ tipo: 'repetir_limites', resumo: 'Limites do mês passado repetidos', run: (d) => repeatLimits(d, ymAdd(month, -1), month) })
}
