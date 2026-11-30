import type { Movement } from '@domain/cashflow'
import { dayOf, dm, fullDate, weekday, type ISODate } from '@domain/civil'

import type { RowState } from '@/components/base'
import { categoryStyle } from '@/theme/categories'

const WEEKDAYS = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB']

function rowState(m: Movement): RowState {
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
  const category = m.cents > 0 ? 'Receita' : m.source?.kind === 'lancamento' ? m.source.t.categoria : 'Moradia'
  return { title, subtitle: `${dm(m.date)} · ${m.status}`, cents: m.cents, category: categoryStyle(category), state: rowState(m) }
}

export function dateMark(date: ISODate) {
  return { day: String(dayOf(date)), weekday: WEEKDAYS[weekday(date)] }
}

export function longToday(date: ISODate): string {
  const text = fullDate(date).replace(/ de \d{4}$/, '')
  return text.charAt(0).toUpperCase() + text.slice(1)
}
