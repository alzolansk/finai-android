/**
 * Números das telas, calculados pelo motor compartilhado (`web/src/domain`). Nenhuma regra mora
 * aqui: só escolhe o snapshot (fixo, na Fundação) e chama o domínio. Na Fase 2 o snapshot passa
 * a vir do SQLite por um store (Zustand) e este hook continua com a mesma forma.
 */
import { useMemo, useState } from 'react'

import {
  balanceByAccount, freeToSpend, monthMovements, project, type FreeToSpend, type Movement, type AccountSplit,
} from '@domain/cashflow'
import { addDays, todayLocal, ymAtDay, ymOf, type ISODate } from '@domain/civil'
import { byCategory, consumption } from '@domain/queries'
import type { Snapshot } from '@domain/types'

import { demoSnapshot } from '@/fixtures/demo'

export interface Finance {
  today: ISODate
  snapshot: Snapshot
  free: FreeToSpend | null
  accounts: AccountSplit
  /** Próximos 7 dias, a partir de hoje. */
  week: Movement[]
  /** O mês corrente inteiro, na ordem das datas. */
  month: Movement[]
  spending: { categoria: string; cents: number; n: number }[]
  spendingTotal: number
}

export function computeFinance(snapshot: Snapshot, today: ISODate): Finance {
  const { contas, transacoes, dividas, meta } = snapshot
  const free = freeToSpend(contas, transacoes, dividas, today, meta.margemCentavos)
  const weekEnd = addDays(today, 7)
  const week = project(contas, transacoes, dividas, today, weekEnd).movements.filter((m) => m.date >= today && m.date <= weekEnd)
  const month = monthMovements(contas, transacoes, dividas, today, 1)
  const spent = consumption(transacoes, ymAtDay(ymOf(today), 1), today)
  const spending = byCategory(spent)
  return {
    today, snapshot, free, week, month, spending,
    spendingTotal: spending.reduce((sum, c) => sum + c.cents, 0),
    accounts: balanceByAccount(contas, transacoes, dividas, today, meta.contasBancarias),
  }
}

/** Um snapshot fixo por dia, o mesmo para todas as telas (as abas mostram os mesmos números). */
let cached: { today: ISODate; finance: Finance } | null = null

function demoFinance(today: ISODate): Finance {
  if (cached?.today !== today) cached = { today, finance: computeFinance(demoSnapshot(today, Date.now()), today) }
  return cached.finance
}

export function useFinance(): Finance {
  const [today] = useState(() => todayLocal())
  return useMemo(() => demoFinance(today), [today])
}
