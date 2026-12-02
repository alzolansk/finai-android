/**
 * O modelo do Início: os números e os cartões, pelo motor compartilhado (`@domain/home`), sem
 * React nem armazenamento (testável no Node). As ações e o hook ficam em `home.ts`.
 */
import type { FreeToSpend, Movement } from '@domain/cashflow'
import { type ISODate } from '@domain/civil'
import {
  avisosOf, dismissedIds, homeBalances, homeCoach, homeWeek, inboxItems, monthClosing, monthLimits, overdueCommitments, visibleInbox,
  type HomeBalances, type InboxItem,
} from '@domain/home'
import type { Snapshot } from '@domain/types'
import type { CardInvoice } from '@domain/wallet'
import { metWatches } from '@domain/watches'

import { homeGoals, type GoalCard } from './goals-model'

export interface HomeCard { nome: string; invoice: CardInvoice }

export interface Home {
  balances: HomeBalances | null
  week: Movement[]
  /** Contas, faturas e parcelas que venceram e continuam em aberto, para pagar dali. */
  overdue: Movement[]
  cards: HomeCard[]
  goals: GoalCard[]
  inbox: InboxItem[]
  /** Quantos avisos pedem ação (o selo do "Para você saber"). */
  toConfirm: number
  /** Há aviso dispensado que dá para mostrar de novo. */
  hasDismissed: boolean
}

export function computeHome(s: Snapshot, today: ISODate, free: FreeToSpend | null, cards: { nome: string; invoices: CardInvoice[] }[]): Home {
  const avisos = avisosOf(s)
  const items = inboxItems(s, today, {
    free, limits: monthLimits(s, today), coach: homeCoach(s.transacoes, today, dismissedIds(avisos)), closing: monthClosing(s, today),
    watches: metWatches(s, today),
  })
  const inbox = visibleInbox(items, avisos, today)
  // A fatura que interessa no Início: a fechada a pagar, senão a aberta (com compra ou não).
  const homeCards = cards.flatMap(({ nome, invoices }) => {
    const invoice = invoices.find((i) => i.status === 'fechada') ?? invoices.find((i) => i.status === 'aberta')
    return invoice ? [{ nome, invoice }] : []
  })
  const goals = homeGoals(s, today, free)
  return {
    balances: free ? homeBalances(s, free) : null,
    week: homeWeek(s, today),
    overdue: overdueCommitments(s, today),
    cards: homeCards,
    goals,
    inbox,
    toConfirm: inbox.filter((i) => i.group === 'act').length,
    hasDismissed: avisos.some((a) => a.estado === 'dispensado' && !a.id.startsWith('coach:')),
  }
}
