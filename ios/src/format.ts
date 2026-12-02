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

/** "2,5 meses", "1 mês", "menos de um mês". */
export function monthsText(n: number): string {
  if (n < 1) return 'menos de um mês'
  if (n === 1) return '1 mês'
  return `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} meses`
}

/** "mai/27" a partir de "2027-05". */
export function monthYear(ym: string): string {
  const [y, m] = ym.split('-')
  return `${['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][Number(m) - 1]}/${y.slice(2)}`
}

export { speakMoney } from '@/speak'
