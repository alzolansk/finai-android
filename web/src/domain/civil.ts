/**
 * Datas civis (sem hora, sem fuso): vencimentos, recorrências e a data de um lançamento.
 * Formato ISO "YYYY-MM-DD", que ordena como texto. Timestamps (eventos) ficam em milissegundos
 * e só viram data civil por conversão explícita (ver backup.ts).
 */
export type ISODate = string
/** Mês civil "YYYY-MM". */
export type YM = string

const DAY_MS = 86_400_000

function pad(n: number, w = 2): string {
  return String(n).padStart(w, '0')
}

export function iso(y: number, m: number, d: number): ISODate {
  return `${pad(y, 4)}-${pad(m)}-${pad(d)}`
}

export function parts(date: ISODate): { y: number; m: number; d: number } {
  return { y: Number(date.slice(0, 4)), m: Number(date.slice(5, 7)), d: Number(date.slice(8, 10)) }
}

export function isValidDate(date: unknown): date is ISODate {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false
  const { y, m, d } = parts(date)
  return m >= 1 && m <= 12 && d >= 1 && d <= monthLength(y, m)
}

export function monthLength(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

export function toEpochDay(date: ISODate): number {
  const { y, m, d } = parts(date)
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS)
}

export function fromEpochDay(n: number): ISODate {
  const dt = new Date(n * DAY_MS)
  return iso(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate())
}

export function addDays(date: ISODate, n: number): ISODate {
  return fromEpochDay(toEpochDay(date) + n)
}

/** Dias de `a` até `b` (b − a). */
export function daysBetween(a: ISODate, b: ISODate): number {
  return toEpochDay(b) - toEpochDay(a)
}

/** Como `LocalDate.plusMonths`: o dia que não existe no mês de destino cai no último dia dele. */
export function addMonths(date: ISODate, n: number): ISODate {
  const { d } = parts(date)
  const ym = ymAdd(ymOf(date), n)
  return ymAtDay(ym, Math.min(d, ymLength(ym)))
}

export function ymOf(date: ISODate): YM {
  return date.slice(0, 7)
}

export function isValidYm(ym: unknown): ym is YM {
  return typeof ym === 'string' && /^\d{4}-\d{2}$/.test(ym) && Number(ym.slice(5, 7)) >= 1 && Number(ym.slice(5, 7)) <= 12
}

export function ymIndex(ym: YM): number {
  return Number(ym.slice(0, 4)) * 12 + (Number(ym.slice(5, 7)) - 1)
}

export function ymFromIndex(i: number): YM {
  return `${pad(Math.floor(i / 12), 4)}-${pad((i % 12) + 1)}`
}

export function ymAdd(ym: YM, n: number): YM {
  return ymFromIndex(ymIndex(ym) + n)
}

/** Meses de `a` até `b` (b − a). */
export function ymDiff(a: YM, b: YM): number {
  return ymIndex(b) - ymIndex(a)
}

export function ymLength(ym: YM): number {
  return monthLength(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)))
}

export function ymAtDay(ym: YM, d: number): ISODate {
  return `${ym}-${pad(d)}`
}

export function ymEnd(ym: YM): ISODate {
  return ymAtDay(ym, ymLength(ym))
}

export function dayOf(date: ISODate): number {
  return Number(date.slice(8, 10))
}

export function lengthOfMonth(date: ISODate): number {
  return ymLength(ymOf(date))
}

export function minDate(a: ISODate, b: ISODate): ISODate {
  return a <= b ? a : b
}

export function maxDate(a: ISODate, b: ISODate): ISODate {
  return a >= b ? a : b
}

/** Dia da semana, 0 = domingo. */
export function weekday(date: ISODate): number {
  const { y, m, d } = parts(date)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

/** A data civil de agora no fuso do navegador. */
export function todayLocal(now: Date = new Date()): ISODate {
  return iso(now.getFullYear(), now.getMonth() + 1, now.getDate())
}

// ── textos ──────────────────────────────────────────────────────────────

export const MONTHS_PT = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
]
export const MONTHS_ABBR = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const WEEKDAYS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado']

/** "12/03" */
export function dm(date: ISODate): string {
  return `${date.slice(8, 10)}/${date.slice(5, 7)}`
}

/** "12/03/2026" */
export function dmy(date: ISODate): string {
  return `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`
}

/** "12 de março" */
export function dayMonthLong(date: ISODate): string {
  const { m, d } = parts(date)
  return `${d} de ${MONTHS_PT[m - 1]}`
}

/** "quinta-feira, 12 de março de 2026" */
export function fullDate(date: ISODate): string {
  return `${WEEKDAYS[weekday(date)]}, ${dayMonthLong(date)} de ${date.slice(0, 4)}`
}

/** "Março de 2026" */
export function ymLong(ym: YM): string {
  const name = MONTHS_PT[Number(ym.slice(5, 7)) - 1]
  return `${name[0].toUpperCase()}${name.slice(1)} de ${ym.slice(0, 4)}`
}

/** "mar/2026" */
export function ymShort(ym: YM): string {
  return `${MONTHS_ABBR[Number(ym.slice(5, 7)) - 1]}/${ym.slice(0, 4)}`
}
