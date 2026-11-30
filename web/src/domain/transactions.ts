/**
 * Transações (Fase 6 do iOS): a lista com busca, filtros por tipo, conta, categoria e período,
 * os totais e os grupos por dia, e a categoria sugerida ao lançar. Compartilhado com o web.
 * Série recorrente aparece uma vez em cada mês do período (até hoje), com o mês da ocorrência,
 * que é o que editar e excluir "só esta" precisam.
 */
import { type ISODate, type YM, addDays, ymAdd, ymAtDay, ymDiff, ymEnd, ymOf } from './civil'
import { classify, normalizeMerchant } from './importer/analyze'
import { fold } from './queries'
import { isGoalContribution, isRecurringSeries, transactionsInMonth } from './series'
import { TIPO, type Snapshot, type Transacao } from './types'
import { wallet } from './wallet'

export const TX_TYPES = ['Tudo', 'Saídas', 'Entradas', 'Transferências'] as const
export type TxType = (typeof TX_TYPES)[number]
export const TX_PERIODS = ['Este mês', 'Mês passado', '3 meses', 'Este ano', 'Tudo'] as const
export type TxPeriod = (typeof TX_PERIODS)[number]

export interface TxFilter {
  query: string
  tipo: TxType
  /** Conta ou cartão (nome); nulo = todas. */
  conta: string | null
  categoria: string | null
  periodo: TxPeriod
}

export const EMPTY_FILTER: TxFilter = { query: '', tipo: 'Tudo', conta: null, categoria: null, periodo: 'Este mês' }

/** Quantos filtros fora a busca estão diferentes do padrão (o selo do botão Filtros). */
export function activeFilters(f: TxFilter): number {
  return (f.tipo !== 'Tudo' ? 1 : 0) + (f.conta ? 1 : 0) + (f.categoria ? 1 : 0) + (f.periodo !== EMPTY_FILTER.periodo ? 1 : 0)
}

export interface TxRow {
  /** Única na lista: id e mês (a série aparece em vários meses). */
  key: string
  /** A ocorrência (numa série, com data, valor e campos do mês). */
  t: Transacao
  /** O mês da ocorrência. */
  month: YM
  series: boolean
  imported: boolean
  card: boolean
  /** Com sinal: saída negativa, entrada positiva, transferência e ajuste como vieram. */
  cents: number
  /** Compra parcelada no cartão: as parcelas viram uma linha só (a da parcela 1), com o total. */
  compra: { ids: number[]; parcelas: number; totalCents: number } | null
}

export interface TxDay { date: ISODate; rows: TxRow[]; inCents: number; outCents: number }

export interface TxList {
  days: TxDay[]
  count: number
  inCents: number
  outCents: number
  /** Período coberto (para o subtítulo). */
  from: ISODate | null
  to: ISODate
}

export function periodRange(p: TxPeriod, today: ISODate, oldest: ISODate | null): { from: ISODate | null; to: ISODate } {
  const m = ymOf(today)
  switch (p) {
    case 'Este mês': return { from: ymAtDay(m, 1), to: ymEnd(m) }
    case 'Mês passado': return { from: ymAtDay(ymAdd(m, -1), 1), to: ymEnd(ymAdd(m, -1)) }
    case '3 meses': return { from: ymAtDay(ymAdd(m, -2), 1), to: ymEnd(m) }
    case 'Este ano': return { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` }
    default: return { from: oldest, to: ymEnd(m) }
  }
}

const kindOf = (t: Transacao): Exclude<TxType, 'Tudo'> | null =>
  t.tipo === TIPO.Gasto ? 'Saídas' : t.tipo === TIPO.Receita ? 'Entradas' : t.tipo === TIPO.Transferencia ? 'Transferências' : null

/** O valor com o sinal da lista: o que sai, negativo. Aporte é transferência para a meta. */
export function signedCents(t: Transacao): number {
  if (t.tipo === TIPO.Gasto) return -t.valorCentavos
  if (t.tipo === TIPO.Transferencia) return -t.valorCentavos
  return t.valorCentavos
}

/**
 * A lista de Transações. Lançamento avulso aparece pela data dele (mesmo futura: foi lançado);
 * série, uma vez por mês do período, só até hoje (o que vem depois é previsão, no Fluxo).
 * Item de fatura aparece pela data da compra. Totais: entradas e saídas (gasto); transferência
 * entre contas, aporte e ajuste não somam.
 */
export function listTransactions(s: Snapshot, f: TxFilter, today: ISODate): TxList {
  const dates = s.transacoes.map((t) => t.data).sort()
  const { from, to } = periodRange(f.periodo, today, dates[0] ?? null)
  const first = from ?? today
  const q = fold(f.query.trim())
  const contaKey = f.conta ? fold(f.conta.trim()) : null
  const rows: TxRow[] = []
  const add = (t: Transacao, month: YM, series: boolean) => {
    if (t.data < first || t.data > to) return
    const kind = kindOf(t)
    if (f.tipo !== 'Tudo' && kind !== f.tipo) return
    if (contaKey && fold(t.contaOrigem.trim()) !== contaKey && fold((t.contaDestino ?? '').trim()) !== contaKey) return
    if (f.categoria && t.categoria !== f.categoria) return
    if (q && ![t.descricao, t.categoria, t.contaOrigem, t.contaDestino ?? ''].some((x) => fold(x).includes(q))) return
    rows.push({
      key: `${t.id}:${month}`, t, month, series, imported: !!t.importacaoId || t.origem === 'importado',
      card: t.faturaId != null, cents: signedCents(t), compra: null,
    })
  }
  for (const t of s.transacoes) if (!isRecurringSeries(t)) add(t, ymOf(t.data), false)
  const last = ymOf(to < today ? to : today)
  const series = s.transacoes.filter(isRecurringSeries)
  for (let i = 0, n = ymDiff(ymOf(first), last); i <= n; i++) {
    const m = ymAdd(ymOf(first), i)
    for (const t of transactionsInMonth(series, m)) if (t.data <= today) add(t, m, true)
  }
  rows.sort((a, b) => (a.t.data > b.t.data ? -1 : a.t.data < b.t.data ? 1 : b.t.id - a.t.id))
  // Uma compra em 13x tem 13 itens com a data da compra: na lista, uma linha com o total.
  const grouped: TxRow[] = []
  const byCompra = new Map<string, TxRow>()
  for (const r of rows) {
    const id = r.t.compraId
    if (!id || !r.t.parcelasTotal || r.t.parcelasTotal < 2) { grouped.push(r); continue }
    const head = byCompra.get(id)
    if (!head) {
      const row: TxRow = { ...r, key: `compra:${id}`, compra: { ids: [r.t.id], parcelas: r.t.parcelasTotal, totalCents: r.t.valorCentavos } }
      byCompra.set(id, row)
      grouped.push(row)
      continue
    }
    head.compra!.ids.push(r.t.id)
    head.compra!.totalCents += r.t.valorCentavos
    head.cents -= r.t.valorCentavos
    // A linha abre a parcela de número mais baixo.
    if ((r.t.parcelaNumero ?? 0) < (head.t.parcelaNumero ?? 0)) head.t = r.t
  }
  const days: TxDay[] = []
  let inCents = 0, outCents = 0
  for (const r of grouped) {
    const value = r.compra ? r.compra.totalCents : r.t.valorCentavos
    let day = days[days.length - 1]
    if (!day || day.date !== r.t.data) days.push((day = { date: r.t.data, rows: [], inCents: 0, outCents: 0 }))
    day.rows.push(r)
    if (r.t.tipo === TIPO.Receita) { day.inCents += value; inCents += value }
    if (r.t.tipo === TIPO.Gasto) { day.outCents += value; outCents += value }
  }
  return { days, count: grouped.length, inCents, outCents, from, to }
}

/** Descrição sem o " · parcela 3/12" dos itens de uma compra parcelada. */
export const withoutParcel = (text: string) => text.replace(/\s·\sparcela\s\d+\/\d+$/, '')

/** Os itens (parcelas) de uma compra no cartão, em ordem. */
export function purchaseItems(s: Snapshot, compraId: string | null): Transacao[] {
  if (!compraId) return []
  return s.transacoes.filter((t) => t.compraId === compraId).sort((a, b) => (a.parcelaNumero ?? 0) - (b.parcelaNumero ?? 0))
}

/** Contas e cartões para o filtro e o formulário, na ordem de uso. */
export function accountChoices(s: Snapshot): { contas: string[]; cartoes: string[] } {
  const w = wallet(s)
  return { contas: w.contas.map((c) => c.nome), cartoes: w.cartoes.map((c) => c.nome) }
}

/** Uma ocorrência de lançamento: a do mês pedido numa série, ou o próprio registro. */
export function occurrence(s: Snapshot, id: number, month: YM | null): Transacao | null {
  const t = s.transacoes.find((x) => x.id === id)
  if (!t) return null
  if (!isRecurringSeries(t) || !month) return t
  return transactionsInMonth([t], month)[0] ?? null
}

/** O que o lançamento é, em palavras (para o detalhe). */
export function entryKind(t: Transacao): string {
  if (isGoalContribution(t)) return 'Aporte em meta'
  if (t.tipo === TIPO.Ajuste) return 'Ajuste de conciliação'
  if (t.faturaId != null) return t.parcelasTotal && t.parcelasTotal > 1 ? `Compra no cartão · parcela ${t.parcelaNumero} de ${t.parcelasTotal}` : 'Compra no cartão'
  if (t.tipo === TIPO.Transferencia) return 'Transferência entre contas'
  if (t.tipo === TIPO.Receita) return t.rendaPrincipal ? 'Renda principal' : t.recorrente ? 'Entrada todo mês' : 'Entrada'
  return t.recorrente ? 'Gasto todo mês' : 'Gasto'
}

/**
 * Categoria para uma descrição digitada: a regra que você ensinou primeiro ("lançamentos
 * parecidos passam a usar esta categoria"), depois a lista de estabelecimentos conhecidos.
 */
export function suggestCategory(s: Snapshot, descricao: string): { categoria: string; fonte: 'aprendida' | 'regra' } | null {
  const key = normalizeMerchant(descricao)
  if (key.length >= 3) {
    const learned = s.regras.find((r) => r.id === key)
    if (learned) return { categoria: learned.categoria, fonte: 'aprendida' }
  }
  if (!descricao.trim()) return null
  const c = classify(descricao)
  return c.source === 'regra' ? { categoria: c.categoria, fonte: 'regra' } : null
}

/** Datas rápidas do formulário. */
export function quickDates(today: ISODate): { label: string; date: ISODate }[] {
  return [{ label: 'Hoje', date: today }, { label: 'Ontem', date: addDays(today, -1) }]
}
