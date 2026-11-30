import { brl } from '@domain/money'
import { dm, fullDate, type ISODate } from '@domain/civil'
import type { Movement } from '@domain/cashflow'

import type { RowState } from '@/components/base'

/** Valor redondo sem centavos ("R$ 1.234"), como o `money()` da Hoje do Android. */
export function money(cents: number): string {
  return cents % 100 === 0 ? brl(cents).replace(/,00$/, '') : brl(cents)
}

export function rowState(m: Movement): RowState {
  switch (m.status) {
    case 'Pago': return 'paid'
    case 'Recebido': return 'received'
    case 'Atrasado': return 'late'
    case 'Realizado': return 'plain'
    default: return 'pending'
  }
}

export function movementRow(m: Movement) {
  const parcela = m.source?.kind === 'parcela' ? m.source.p : null
  const title = m.descricao + (parcela ? ` · parcela ${parcela.numero} de ${parcela.total}` : '')
  return { title, subtitle: `${dm(m.date)} · ${m.status}`, value: money(Math.abs(m.cents)), income: m.cents > 0, state: rowState(m) }
}

/** "domingo, 29 de novembro", com a primeira letra maiúscula. */
export function longToday(date: ISODate): string {
  const text = fullDate(date).replace(/ de \d{4}$/, '')
  return text.charAt(0).toUpperCase() + text.slice(1)
}
