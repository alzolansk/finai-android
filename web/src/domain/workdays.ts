/**
 * Dias úteis bancários do Brasil (Fase 10 do iOS): a renda que cai no "5º dia útil". Regra nova,
 * sem porta do Android (lá a renda só tem dia fixo), por isso não entra nos cenários golden.
 *
 * Dia útil = segunda a sexta que não é feriado nacional nem dia sem expediente bancário. Os
 * bancos fecham nos feriados nacionais fixos, na Sexta-feira Santa, na segunda e na terça de
 * Carnaval e em Corpus Christi (calendário da Febraban): é nesses dias que o salário não cai,
 * então contam como não úteis. Feriado estadual e municipal fica de fora (o app não sabe a cidade).
 *
 * Sábado não conta. A conta da Instrução Normativa do trabalho conta o sábado, mas o dinheiro
 * só entra em dia de banco, e o `planning-ios.md` (seção 4.3) fixa: o 5º dia útil de
 * dezembro de 2026 é segunda, 7/12.
 */
import { type ISODate, type YM, addDays, fromEpochDay, iso, toEpochDay, weekday, ymAtDay, ymLength } from './civil'

/** Feriados nacionais de data fixa (mês, dia), com o ano em que passaram a valer. */
const FIXED: { m: number; d: number; desde: number; nome: string }[] = [
  { m: 1, d: 1, desde: 0, nome: 'Confraternização Universal' },
  { m: 4, d: 21, desde: 0, nome: 'Tiradentes' },
  { m: 5, d: 1, desde: 0, nome: 'Dia do Trabalho' },
  { m: 9, d: 7, desde: 0, nome: 'Independência' },
  { m: 10, d: 12, desde: 0, nome: 'Nossa Senhora Aparecida' },
  { m: 11, d: 2, desde: 0, nome: 'Finados' },
  { m: 11, d: 15, desde: 0, nome: 'Proclamação da República' },
  // Lei 14.759/2023: feriado nacional a partir de 2024.
  { m: 11, d: 20, desde: 2024, nome: 'Consciência Negra' },
  { m: 12, d: 25, desde: 0, nome: 'Natal' },
]

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher, calendário gregoriano). */
export function easter(year: number): ISODate {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return iso(year, month, day)
}

export interface Holiday { date: ISODate; nome: string }

const cache = new Map<number, Holiday[]>()

/** Os dias sem expediente bancário nacional do ano, em ordem. */
export function bankHolidays(year: number): Holiday[] {
  const hit = cache.get(year)
  if (hit) return hit
  const e = easter(year)
  const list: Holiday[] = [
    ...FIXED.filter((h) => year >= h.desde).map((h) => ({ date: iso(year, h.m, h.d), nome: h.nome })),
    { date: addDays(e, -48), nome: 'Carnaval' },
    { date: addDays(e, -47), nome: 'Carnaval' },
    { date: addDays(e, -2), nome: 'Sexta-feira Santa' },
    { date: addDays(e, 60), nome: 'Corpus Christi' },
  ].sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0))
  cache.set(year, list)
  return list
}

export function holidayOn(date: ISODate): Holiday | null {
  return bankHolidays(Number(date.slice(0, 4))).find((h) => h.date === date) ?? null
}

export function isBusinessDay(date: ISODate): boolean {
  const w = weekday(date)
  return w !== 0 && w !== 6 && holidayOn(date) == null
}

/** O maior "Nº dia útil" que a tela oferece. Todo mês tem pelo menos 18 dias úteis. */
export const MAX_BUSINESS_DAY = 10

/**
 * O N-ésimo dia útil do mês (1 = o primeiro). N fora de 1…MAX vira o limite mais próximo.
 * Num mês com menos dias úteis que N (não acontece até 10), cai no último dia útil.
 */
export function nthBusinessDay(month: YM, n: number): ISODate {
  const want = Math.min(MAX_BUSINESS_DAY, Math.max(1, Math.trunc(n) || 1))
  const first = toEpochDay(ymAtDay(month, 1))
  const last = first + ymLength(month) - 1
  let found = 0
  let lastUseful: ISODate | null = null
  for (let day = first; day <= last; day++) {
    const date = fromEpochDay(day)
    if (!isBusinessDay(date)) continue
    lastUseful = date
    if (++found === want) return date
  }
  return lastUseful ?? ymAtDay(month, 1)
}

/** "5º dia útil". */
export const businessDayLabel = (n: number) => `${n}º dia útil`
