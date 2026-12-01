/**
 * O lançamento como dados: os campos do "+" e o que vira gravação. A mesma conta serve ao
 * formulário e ao "Escrever ou ditar", então a prévia da frase e o formulário ajustado gravam
 * igual. Nenhuma regra de dinheiro mora aqui: a gravação são os comandos compartilhados.
 */
import { parseEntryPhrase } from '@agent/interpret'
import { addBill, addCardPurchase, addEntry, editEntry } from '@data/commands'
import type { Draft } from '@data/draft'
import { ymAdd, ymOf, type ISODate, type YM } from '@domain/civil'
import { fold } from '@domain/queries'
import type { EditScope } from '@domain/series'
import { suggestCategory } from '@domain/transactions'
import { CATEGORIAS, TIPO, type Snapshot, type Transacao } from '@domain/types'

export const KINDS = ['Saída', 'Entrada', 'Transferência'] as const
export type Kind = (typeof KINDS)[number]
export const REPEAT = ['Uma vez', 'Todo mês', 'Por alguns meses'] as const
export type Repeat = (typeof REPEAT)[number]
export const MAX_PARCELS = 24
export const INCOME_CATEGORY = 'Renda'
/** Categoria da frase que não disse nem lembra nenhuma (a pessoa troca em Ajustar). */
export const FALLBACK_CATEGORY = 'Outros'

export interface EntryFields {
  kind: Kind
  cents: number
  descricao: string
  categoria: string
  pagoCom: string
  destino: string
  parcelas: number
  data: ISODate | null
  repeat: Repeat
  months: number
  /** "Vou pagar" / "Vou receber": vira conta a pagar ou a receber. */
  later: boolean
}

export interface EntryAccounts { contas: string[]; cartoes: string[] }

export interface EditTarget { stored: Transacao; month: YM | null; scope: EditScope | null }

export const isCardEntry = (f: EntryFields, a: EntryAccounts) => f.kind === 'Saída' && a.cartoes.includes(f.pagoCom)
export const canRepeatEntry = (f: EntryFields, a: EntryAccounts, editing: boolean) => !editing && f.kind !== 'Transferência' && !isCardEntry(f, a)

/** O nome gravado: a descrição, ou o tipo, ou a categoria. */
export function entryName(f: EntryFields): string {
  return f.descricao.trim() || (f.kind === 'Entrada' ? 'Entrada' : f.kind === 'Transferência' ? 'Transferência' : f.categoria)
}

/** A gravação dos campos, ou null enquanto falta valor, data ou destino. */
export function entryRun(f: EntryFields, a: EntryAccounts, edit: EditTarget | null = null): ((d: Draft) => unknown) | null {
  const data = f.data
  if (f.cents <= 0 || !data) return null
  if (f.kind === 'Transferência' && (!f.destino || f.destino === f.pagoCom)) return null
  const name = entryName(f)
  if (edit) {
    const { stored } = edit
    const change = { data, valorCentavos: f.cents, descricao: name, categoria: f.kind === 'Saída' ? f.categoria : stored.categoria, contaOrigem: f.pagoCom }
    return (d: Draft) => editEntry(d, { id: stored.id, rev: stored.rev, month: edit.month ?? undefined, scope: edit.scope, change })
  }
  if (isCardEntry(f, a)) {
    return (d: Draft) => addCardPurchase(d, { data, descricao: name, valorCentavos: f.cents, categoria: f.categoria, cartao: f.pagoCom, parcelas: f.parcelas })
  }
  const canRepeat = canRepeatEntry(f, a, false)
  if (f.later && canRepeat) {
    return (d: Draft) => addBill(d, { nome: name, valorCentavos: f.cents, vencimento: data, tipo: f.kind === 'Entrada' ? 'a_receber' : 'a_pagar', recorrente: f.repeat === 'Todo mês' })
  }
  const recorrente = canRepeat && f.repeat !== 'Uma vez'
  const recorrenteAte = recorrente && f.repeat === 'Por alguns meses' ? ymAdd(ymOf(data), f.months - 1) : null
  const tipo = f.kind === 'Entrada' ? TIPO.Receita : f.kind === 'Transferência' ? TIPO.Transferencia : TIPO.Gasto
  return (d: Draft) => addEntry(d, {
    tipo, data, descricao: name, valorCentavos: f.cents,
    categoria: f.kind === 'Entrada' ? INCOME_CATEGORY : f.kind === 'Transferência' ? 'Transferência' : f.categoria,
    conta: f.pagoCom, contaDestino: f.kind === 'Transferência' ? f.destino : null, recorrente, recorrenteAte,
  })
}

/** O verbo do botão de salvar. */
export function saveVerb(f: EntryFields, a: EntryAccounts, editing: boolean): string {
  if (editing) return 'Salvar alteração'
  if (f.later && canRepeatEntry(f, a, false)) return f.kind === 'Entrada' ? 'Salvar a receber' : 'Salvar conta a pagar'
  if (isCardEntry(f, a) && f.parcelas > 1) return `Salvar compra em ${f.parcelas}x`
  return `Salvar ${f.kind.toLowerCase()}`
}

/** As categorias de gasto, as usadas mais recentemente primeiro (como no Android). */
export function categoriesByRecentUse(s: Snapshot): string[] {
  const last = new Map<string, string>()
  for (const t of s.transacoes) {
    if (t.tipo !== TIPO.Gasto || !CATEGORIAS.includes(t.categoria)) continue
    if ((last.get(t.categoria) ?? '') < t.data) last.set(t.categoria, t.data)
  }
  return [...CATEGORIAS].sort((x, y) => {
    const dx = last.get(x) ?? '', dy = last.get(y) ?? ''
    return dx === dy ? CATEGORIAS.indexOf(x) - CATEGORIAS.indexOf(y) : dx < dy ? 1 : -1
  })
}

export interface PhraseResult {
  fields: EntryFields
  /** O que a frase não disse e o lançamento precisa ("o valor"). */
  missing: string[]
  /** De onde veio a categoria, para o texto da prévia. */
  categoriaFonte: 'dita' | 'aprendida' | 'nome' | 'padrao'
}

/**
 * "35,90 de farmácia hoje no pix" → campos, partindo dos campos de agora (conta padrão, data).
 * Só preenche: nada é gravado. "todo mês" repete; data futura fora do cartão vira conta a pagar
 * (ou a receber); numa transferência, a segunda conta dita é o destino.
 */
export function fieldsFromPhrase(s: Snapshot, phrase: string, base: EntryFields, a: EntryAccounts, today: ISODate): PhraseResult {
  const p = parseEntryPhrase(phrase, { categorias: CATEGORIAS, contas: a.contas, cartoes: a.cartoes, metas: [] }, today)
  const kind: Kind = p.tipo === 'Receita' ? 'Entrada' : p.tipo === 'Transferencia' ? 'Transferência' : 'Saída'
  const f: EntryFields = { ...base, kind, parcelas: 1, later: false, repeat: 'Uma vez' }
  if (p.valorCentavos != null && p.valorCentavos > 0) f.cents = p.valorCentavos
  if (p.descricao) f.descricao = p.descricao
  let categoriaFonte: PhraseResult['categoriaFonte'] = 'padrao'
  if (kind === 'Saída') {
    f.categoria = FALLBACK_CATEGORY
    const learned = p.descricao ? suggestCategory(s, p.descricao) : null
    if (p.categoria && CATEGORIAS.includes(p.categoria)) { f.categoria = p.categoria; categoriaFonte = 'dita' }
    else if (learned) { f.categoria = learned.categoria; categoriaFonte = learned.fonte === 'aprendida' ? 'aprendida' : 'nome' }
  }
  const mentioned = accountsInOrder(phrase, a.contas)
  if (kind === 'Saída' && p.noCartao && a.cartoes.length) {
    f.pagoCom = p.cartao ?? (a.cartoes.includes(base.pagoCom) ? base.pagoCom : a.cartoes[0])
    f.parcelas = Math.min(MAX_PARCELS, Math.max(1, p.parcelas))
  } else if (kind === 'Transferência') {
    if (mentioned[0]) f.pagoCom = mentioned[0]
    else if (a.cartoes.includes(f.pagoCom)) f.pagoCom = a.contas[0] ?? f.pagoCom
    f.destino = mentioned.find((n) => n !== f.pagoCom) ?? a.contas.find((n) => n !== f.pagoCom) ?? ''
  } else if (p.conta) f.pagoCom = p.conta
  else if (a.cartoes.includes(f.pagoCom)) f.pagoCom = a.contas[0] ?? f.pagoCom
  if (p.data) f.data = p.data
  const folded = fold(phrase)
  if (canRepeatEntry(f, a, false)) {
    if (/\b(todo|todos os|cada) mes(es)?\b|\bmensal(mente)?\b/.test(folded)) f.repeat = 'Todo mês'
    f.later = (!!f.data && f.data > today) || /\b(vou pagar|a pagar|vou receber|a receber|vence|vencimento)\b/.test(folded)
  }
  const missing = [f.cents <= 0 ? 'o valor' : null, kind === 'Transferência' && !f.destino ? 'a conta de destino' : null].filter((x): x is string => !!x)
  return { fields: f, missing, categoriaFonte }
}

/** As contas citadas na frase, na ordem em que aparecem ("do Nubank para o Inter"). */
function accountsInOrder(phrase: string, contas: string[]): string[] {
  const f = fold(phrase)
  return contas
    .map((n) => ({ n, at: fold(n).trim().length >= 2 ? f.search(new RegExp(`(^|[^a-z0-9])${fold(n).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`)) : -1 }))
    .filter((x) => x.at >= 0)
    .sort((x, y) => x.at - y.at)
    .map((x) => x.n)
}
