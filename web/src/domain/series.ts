/**
 * Lançamento recorrente: porta de `domain/RecurringSeries.kt` e `TransactionEntry.kt` do Android.
 * A série é um registro só; cada mês é uma projeção (`occurrenceFor`), nunca uma cópia gravada.
 */
import { type ISODate, type YM, dayOf, isValidDate, isValidYm, lengthOfMonth, ymAdd, ymAtDay, ymLength, ymOf } from './civil'
import { TIPO, type Transacao } from './types'
import { nthBusinessDay } from './workdays'

export interface OccurrenceOverride {
  mes: YM
  data?: ISODate | null
  valorCentavos?: number | null
  descricao?: string | null
  categoria?: string | null
  contaOrigem?: string | null
  pulada?: boolean
}

function isEmpty(o: OccurrenceOverride): boolean {
  return !o.pulada && o.data == null && o.valorCentavos == null && o.descricao == null && o.categoria == null && o.contaOrigem == null
}

/** Como `URLEncoder.encode(s, "UTF-8")`: espaço vira "+". */
function enc(s: string): string {
  return encodeURIComponent(s).replace(/%20/g, '+').replace(/[!'()~]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())
}
function dec(s: string): string {
  try {
    return decodeURIComponent(s.replace(/\+/g, ' '))
  } catch {
    return s
  }
}

function distinctByMonth(list: OccurrenceOverride[]): OccurrenceOverride[] {
  const seen = new Set<string>()
  return [...list].sort((a, b) => (a.mes < b.mes ? -1 : a.mes > b.mes ? 1 : 0)).filter((o) => (seen.has(o.mes) ? false : (seen.add(o.mes), true)))
}

export function encodeOverrides(list: OccurrenceOverride[]): string {
  return distinctByMonth(list.filter((o) => !isEmpty(o)))
    .map((o) => {
      const p = [o.mes]
      if (o.data) p.push(`d=${o.data}`)
      if (o.valorCentavos != null) p.push(`v=${o.valorCentavos}`)
      if (o.descricao != null) p.push('s=' + enc(o.descricao))
      if (o.categoria != null) p.push('c=' + enc(o.categoria))
      if (o.contaOrigem != null) p.push('o=' + enc(o.contaOrigem))
      if (o.pulada) p.push('x=1')
      return p.join(';')
    })
    .join('\n')
}

const cache = new Map<string, OccurrenceOverride[]>()

export function decodeOverrides(text: string): OccurrenceOverride[] {
  if (!text || !text.trim()) return []
  const hit = cache.get(text)
  if (hit) return hit
  const parsed: OccurrenceOverride[] = []
  for (const line of text.split(/\r?\n/)) {
    const fields = line.trim().split(';')
    const mes = fields[0]
    if (!isValidYm(mes)) continue
    const o: OccurrenceOverride = { mes }
    for (const part of fields.slice(1)) {
      const eq = part.indexOf('=')
      const key = eq < 0 ? part : part.slice(0, eq)
      const value = eq < 0 ? '' : part.slice(eq + 1)
      // Data fora do mês de referência não vale: a ocorrência não muda de mês.
      if (key === 'd') o.data = isValidDate(value) && ymOf(value) === mes ? value : null
      else if (key === 'v') o.valorCentavos = /^\d+$/.test(value) && Number(value) > 0 ? Number(value) : null
      else if (key === 's') o.descricao = dec(value)
      else if (key === 'c') o.categoria = dec(value)
      else if (key === 'o') o.contaOrigem = dec(value)
      else if (key === 'x') o.pulada = value === '1'
    }
    if (!isEmpty(o)) parsed.push(o)
  }
  const out = distinctByMonth(parsed)
  if (cache.size > 256) cache.clear()
  cache.set(text, out)
  return out
}

export const overridesOf = (t: Transacao) => decodeOverrides(t.excecoes)
export const startMonth = (t: Transacao): YM => ymOf(t.data)
export const seriesEnd = (t: Transacao): YM | null => (isValidYm(t.recorrenteAte) ? t.recorrenteAte : null)

/** Dia-base: o gravado ou o da data inicial; começar no último dia do mês quer dizer "todo fim de mês". */
export function recurrenceDay(t: Transacao): number {
  if (t.diaRecorrencia != null) return Math.min(31, Math.max(1, t.diaRecorrencia))
  return dayOf(t.data) === lengthOfMonth(t.data) ? 31 : dayOf(t.data)
}

/** Lançamento que a Agenda e as projeções repetem todo mês. Item de fatura nunca se repete. */
export const isRecurringSeries = (t: Transacao) => t.recorrente && t.faturaId == null

export function isActiveIn(t: Transacao, month: YM): boolean {
  if (!isRecurringSeries(t) || month < startMonth(t)) return false
  const end = seriesEnd(t)
  return end == null || month <= end
}

export function regularDate(t: Transacao, month: YM): ISODate {
  // Renda no N-ésimo dia útil: todo mês pela regra, inclusive o primeiro (iOS/web, Fase 10).
  if (t.diaUtil) return nthBusinessDay(month, t.diaUtil)
  return month === startMonth(t) ? t.data : ymAtDay(month, Math.min(recurrenceDay(t), ymLength(month)))
}

/** A ocorrência do mês já com a exceção aplicada, com o mesmo id da série. Nula fora da série. */
export function occurrenceFor(t: Transacao, month: YM): Transacao | null {
  if (!isActiveIn(t, month)) return null
  const o = overridesOf(t).find((x) => x.mes === month)
  if (o?.pulada) return null
  if (!o) return month === startMonth(t) && !t.diaUtil ? t : { ...t, data: regularDate(t, month) }
  return {
    ...t,
    data: o.data ?? regularDate(t, month),
    valorCentavos: o.valorCentavos ?? t.valorCentavos,
    descricao: o.descricao ?? t.descricao,
    categoria: o.categoria ?? t.categoria,
    contaOrigem: o.contaOrigem ?? t.contaOrigem,
  }
}

/** Lançamentos do mês: recorrente pela ocorrência, avulso pela data. */
export function transactionsInMonth(list: Transacao[], month: YM): Transacao[] {
  const out: Transacao[] = []
  for (const t of list) {
    if (isRecurringSeries(t)) {
      const o = occurrenceFor(t, month)
      if (o) out.push(o)
    } else if (ymOf(t.data) === month) out.push(t)
  }
  return out
}

export const isGoalContribution = (t: Transacao) => t.tipo === TIPO.Transferencia && t.objetivoId != null

/** Efeito no dinheiro livre: +1 entra, −1 sai, 0 não mexe (transferência entre contas). */
export function freeCashSign(t: Transacao): number {
  if (t.tipo === TIPO.Receita || t.tipo === TIPO.Ajuste) return 1
  if (t.tipo === TIPO.Transferencia) return t.objetivoId != null ? -1 : 0
  return -1
}

/** Ocorrência mensal de uma série iniciada em `start` (regra do fim de mês). */
export function monthlyOccurrence(start: ISODate, month: YM): ISODate {
  if (dayOf(start) === lengthOfMonth(start)) return ymAtDay(month, ymLength(month))
  return ymAtDay(month, Math.min(dayOf(start), ymLength(month)))
}

// ── edição ──────────────────────────────────────────────────────────────

export type EditScope = 'so_esta' | 'esta_e_proximas'

export interface EntryChange {
  data: ISODate
  valorCentavos: number
  descricao: string
  categoria: string
  contaOrigem: string
}

export interface SeriesEdit {
  update: Transacao | null
  insert?: Transacao | null
  delete: Transacao[]
}

export const seriesRoot = (t: Transacao) => t.serieId ?? t.id

export function laterSegments(series: Transacao, month: YM, all: Transacao[]): Transacao[] {
  return all.filter((t) => t.id !== series.id && isRecurringSeries(t) && seriesRoot(t) === seriesRoot(series) && startMonth(t) > month)
}

function validate(series: Transacao, month: YM, change: EntryChange) {
  if (!isActiveIn(series, month)) throw new Error('Esse mês não faz parte da recorrência.')
  if (!(change.valorCentavos > 0)) throw new Error('O valor precisa ser maior que zero.')
  if (ymOf(change.data) !== month) throw new Error('A data precisa ficar no mesmo mês.')
}

export function editSingle(entry: Transacao, change: EntryChange): Transacao {
  if (!(change.valorCentavos > 0) && entry.valorCentavos > 0) throw new Error('O valor precisa ser maior que zero.')
  return {
    ...entry, data: change.data, valorCentavos: change.valorCentavos,
    descricao: change.descricao.trim() || entry.descricao, categoria: change.categoria, contaOrigem: change.contaOrigem,
  }
}

/** "Só esta": grava (ou troca) a exceção do mês; só o que difere da série entra nela. */
export function editOnly(series: Transacao, month: YM, change: EntryChange): Transacao {
  validate(series, month, change)
  const descricao = change.descricao.trim() || series.descricao
  const o: OccurrenceOverride = {
    mes: month,
    data: change.data !== regularDate(series, month) ? change.data : null,
    valorCentavos: change.valorCentavos !== series.valorCentavos ? change.valorCentavos : null,
    descricao: descricao !== series.descricao ? descricao : null,
    categoria: change.categoria !== series.categoria ? change.categoria : null,
    contaOrigem: change.contaOrigem !== series.contaOrigem ? change.contaOrigem : null,
  }
  return { ...series, excecoes: encodeOverrides([...overridesOf(series).filter((x) => x.mes !== month), o]) }
}

/** "Esta e as próximas": segmenta a série sem tocar nos meses anteriores. */
export function editFrom(series: Transacao, month: YM, change: EntryChange, later: Transacao[] = []): SeriesEdit {
  validate(series, month, change)
  const shown = occurrenceFor(series, month)!.data
  const regular = regularDate(series, month)
  const dateChanged = change.data !== shown
  const day = dateChanged ? dayOf(change.data) : recurrenceDay(series)
  const start = dateChanged ? change.data : regular
  const keptDate: OccurrenceOverride | null = !dateChanged && shown !== regular ? { mes: month, data: shown } : null
  const descricao = change.descricao.trim() || series.descricao
  const values = (t: Transacao): Transacao => ({
    ...t, valorCentavos: change.valorCentavos, descricao, categoria: change.categoria, contaOrigem: change.contaOrigem,
  })
  const followers = later.filter((t) => startMonth(t) > month)
  const last = [...followers, series].reduce((a, b) => (startMonth(b) > startMonth(a) ? b : a))
  const end = last.recorrenteAte
  const kept = [
    ...overridesOf(series).filter((x) => x.mes > month),
    ...followers.flatMap((f) => overridesOf(f)),
    ...(keptDate ? [keptDate] : []),
  ]
  if (month === startMonth(series)) {
    const rest = [...overridesOf(series).filter((x) => x.mes < month), ...kept]
    return {
      update: {
        ...values(series), data: start, diaRecorrencia: dateChanged ? day : series.diaRecorrencia,
        diaUtil: dateChanged ? null : series.diaUtil ?? null,
        recorrenteAte: end, excecoes: encodeOverrides(rest),
      },
      delete: followers,
    }
  }
  const before: Transacao = {
    ...series, recorrenteAte: ymAdd(month, -1), excecoes: encodeOverrides(overridesOf(series).filter((x) => x.mes < month)),
  }
  const after: Transacao = {
    ...values(series), id: 0, data: start, recorrenteAte: end, diaRecorrencia: day,
    // Data escolhida à mão vira dia fixo; sem mudar a data, a regra do dia útil continua.
    diaUtil: dateChanged ? null : series.diaUtil ?? null,
    excecoes: encodeOverrides(kept), serieId: seriesRoot(series),
  }
  return { update: before, insert: after, delete: followers }
}

export function deleteOnly(series: Transacao, month: YM): Transacao {
  if (!isActiveIn(series, month)) throw new Error('Esse mês não faz parte da recorrência.')
  return { ...series, excecoes: encodeOverrides([...overridesOf(series).filter((x) => x.mes !== month), { mes: month, pulada: true }]) }
}

export function deleteFrom(series: Transacao, month: YM, later: Transacao[] = []): SeriesEdit {
  if (!isActiveIn(series, month)) throw new Error('Esse mês não faz parte da recorrência.')
  const followers = later.filter((t) => startMonth(t) > month)
  if (month === startMonth(series)) return { update: null, delete: [...followers, series] }
  return {
    update: { ...series, recorrenteAte: ymAdd(month, -1), excecoes: encodeOverrides(overridesOf(series).filter((x) => x.mes < month)) },
    delete: followers,
  }
}
