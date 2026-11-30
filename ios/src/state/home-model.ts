/**
 * O modelo do Início: os números e os cartões, pelo motor compartilhado (`@domain/home`), sem
 * React nem armazenamento (testável no Node). As ações e o hook ficam em `home.ts`.
 */
import type { FreeToSpend, Movement } from '@domain/cashflow'
import { type ISODate } from '@domain/civil'
import {
  avisosOf, dismissedIds, homeBalances, homeCoach, homeWeek, inboxItems, monthClosing, monthLimits, visibleInbox,
  type HomeBalances, type InboxItem,
} from '@domain/home'
import { goalRhythm } from '@domain/queries'
import type { Objetivo, Snapshot } from '@domain/types'
import type { CardInvoice } from '@domain/wallet'

export interface HomeCard { nome: string; invoice: CardInvoice }
export interface HomeGoal { goal: Objetivo; progress: number; rhythm: ReturnType<typeof goalRhythm> }

export interface Home {
  balances: HomeBalances | null
  week: Movement[]
  cards: HomeCard[]
  goals: HomeGoal[]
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
  })
  const inbox = visibleInbox(items, avisos, today)
  // A fatura que interessa no Início: a fechada a pagar, senão a aberta (com compra ou não).
  const homeCards = cards.flatMap(({ nome, invoices }) => {
    const invoice = invoices.find((i) => i.status === 'fechada') ?? invoices.find((i) => i.status === 'aberta')
    return invoice ? [{ nome, invoice }] : []
  })
  const goals = s.objetivos.filter((g) => g.concluidoEm == null).slice(0, 3).map((goal) => ({
    goal, progress: goal.valorGuardadoCentavos / Math.max(1, goal.valorAlvoCentavos), rhythm: goalRhythm(s, goal, today),
  }))
  return {
    balances: free ? homeBalances(s, free) : null,
    week: homeWeek(s, today),
    cards: homeCards,
    goals,
    inbox,
    toConfirm: inbox.filter((i) => i.group === 'act').length,
    hasDismissed: avisos.some((a) => a.estado === 'dispensado' && !a.id.startsWith('coach:')),
  }
}
