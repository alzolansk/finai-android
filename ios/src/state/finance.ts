/**
 * Números das telas, calculados pelo motor compartilhado (`web/src/domain`). Nenhuma regra mora
 * aqui: pega o snapshot do estado (SQLite, relido a cada gravação) e chama o domínio.
 */
import { useEffect, useMemo, useState } from 'react'
import { AppState } from 'react-native'

import { freeToSpend, monthMovements, project, type FreeToSpend, type Movement } from '@domain/cashflow'
import { addDays, todayLocal, ymAtDay, ymOf, type ISODate } from '@domain/civil'
import { byCategory, consumption } from '@domain/queries'
import type { Snapshot } from '@domain/types'
import { cardInvoices, engine, wallet, walletBalances, type CardInvoice, type WalletBalances } from '@domain/wallet'

import { useApp } from './app'

export interface Finance {
  today: ISODate
  snapshot: Snapshot
  free: FreeToSpend | null
  /** Saldo de cada conta; o que entra no livre e a reserva à parte. */
  balances: WalletBalances
  /** Faturas de cada cartão (pagas, fechada, aberta, futuras). */
  cards: { nome: string; invoices: CardInvoice[] }[]
  /** Próximos 7 dias, a partir de hoje. */
  week: Movement[]
  /** O mês corrente inteiro, na ordem das datas. */
  month: Movement[]
  spending: { categoria: string; cents: number; n: number }[]
  spendingTotal: number
}

export function computeFinance(snapshot: Snapshot, today: ISODate): Finance {
  const { transacoes, meta } = snapshot
  // O motor do livre vê as contas fora dele (vale-refeição, investimento) só pelo que entra e sai delas.
  const [contas, visible, dividas] = engine(snapshot)
  const free = freeToSpend(contas, visible, dividas, today, meta.margemCentavos)
  const weekEnd = addDays(today, 7)
  const week = project(contas, visible, dividas, today, weekEnd).movements.filter((m) => m.date >= today && m.date <= weekEnd)
  const month = monthMovements(contas, visible, dividas, today, 1)
  const spent = consumption(transacoes, ymAtDay(ymOf(today), 1), today)
  const spending = byCategory(spent)
  return {
    today, snapshot, free, week, month, spending,
    spendingTotal: spending.reduce((sum, c) => sum + c.cents, 0),
    balances: walletBalances(snapshot, today),
    cards: wallet(snapshot).cartoes.map((c) => ({ nome: c.nome, invoices: cardInvoices(snapshot, c.nome, today) })),
  }
}

/** Hoje, atualizado quando o app volta ao primeiro plano (o dia pode ter virado). */
export function useToday(): ISODate {
  const [today, setToday] = useState(() => todayLocal())
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') setToday(todayLocal()) })
    return () => sub.remove()
  }, [])
  return today
}

export function useFinance(): Finance {
  const today = useToday()
  const snapshot = useApp((s) => s.snapshot)
  return useMemo(() => computeFinance(snapshot, today), [snapshot, today])
}
