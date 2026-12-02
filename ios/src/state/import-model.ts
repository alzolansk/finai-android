/**
 * Fase 11: a revisão de uma importação, em funções puras (testadas no Jest). Fatura de cartão ou
 * extrato de conta, linhas marcadas, categorias e o que vai ser gravado. As regras (duplicata,
 * classificação, impressão digital) são do motor compartilhado; a gravação é por comando.
 */
import { importInvoice, importStatement } from '@data/commands'
import type { Draft } from '@data/draft'
import { type ISODate, isValidDate } from '@domain/civil'
import { analyzeImport, analyzeStatement, contentKey, netSelected, suggestDueDate, type ImportItem } from '@domain/importer/analyze'
import { findDate, type ColumnMapping, type ParseResult } from '@domain/importer/parse'
import { reparseWithMapping, type Destino, type ReadResult } from '@domain/importer/read'
import { brl, count } from '@domain/money'
import { cardsOf, fold, nextInvoiceDue } from '@domain/queries'
import type { Importacao, Snapshot } from '@domain/types'
import { wallet } from '@domain/wallet'

export type FileRead = Extract<ReadResult, { kind: 'fatura' }>

export interface ImportReview {
  arquivo: string
  formato: string
  usedOcr: boolean
  parse: ParseResult
  destino: Destino
  itens: ImportItem[]
  cartao: string
  conta: string
  /** dd/mm/aaaa como a pessoa digita; lido na hora de gravar. */
  vencimento: string
  fechamento: ISODate | null
  vencimentoDoDocumento: boolean
  conteudoChave: string
  note: string | null
  origem: string | null
  anterior: Importacao | null
}

export const dmyText = (d: ISODate | null | undefined) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '')

/** O texto do vencimento como data; `null` se não for uma data válida. */
export function readDue(text: string, today: ISODate): ISODate | null {
  const t = text.trim()
  if (isValidDate(t)) return t as ISODate
  const found = findDate(t, today)
  return found && found.start === 0 ? found.date : null
}

function guessAccount(s: Snapshot, origem: string | null): string {
  const contas = wallet(s).contas.filter((c) => c.tipo === 'corrente' || c.tipo === 'dinheiro').map((c) => c.nome)
  const hint = origem ? fold(origem.split(' final ')[0]) : ''
  const byName = hint ? contas.find((c) => fold(c).includes(hint) || hint.includes(fold(c))) : undefined
  return byName ?? s.meta.contasBancarias[0] ?? contas[0] ?? ''
}

function guessCard(s: Snapshot, fromDoc: string | null): string {
  const cards = cardsOf(s)
  const doc = fromDoc ? fold(fromDoc) : ''
  const exact = doc ? cards.find((c) => fold(c) === doc || fold(c).includes(doc) || doc.includes(fold(c))) : undefined
  return exact ?? (cards.length === 1 ? cards[0] : fromDoc ?? '')
}

function analyze(parse: ParseResult, destino: Destino, s: Snapshot, cartao: string): ImportItem[] {
  return destino === 'extrato' ? analyzeStatement(parse, s.transacoes, s.regras) : analyzeImport(parse, s.transacoes, s.regras, cartao || null)
}

export function startReview(read: FileRead, arquivo: string, s: Snapshot, today: ISODate): ImportReview {
  const cartao = guessCard(s, read.metadata.reference)
  const key = contentKey(read.parse.entries)
  const anterior = s.importacoes.find((i) => i.conteudoChave === key) ?? null
  const itens = analyze(read.parse, read.destino, s, cartao)
  const lastPurchase = itens.map((i) => i.entry.date).filter((d): d is ISODate => !!d).sort().pop() ?? today
  const due = read.metadata.dueDate ?? (anterior?.destino !== 'extrato' ? anterior?.vencimento : null) ?? (cartao ? nextInvoiceDue(s, cartao, lastPurchase) : null) ?? suggestDueDate(itens, today)
  const notes = [
    read.note,
    anterior ? `Este mesmo conteúdo já entrou em ${new Date(anterior.criadoEm).toLocaleDateString('pt-BR')} (${anterior.arquivo}). As linhas que já estão no app vêm desmarcadas.` : null,
  ].filter(Boolean)
  return {
    arquivo, formato: read.format, usedOcr: read.usedOcr, parse: read.parse, destino: read.destino, itens,
    cartao: anterior && !cartao && anterior.destino !== 'extrato' ? anterior.cartao : cartao,
    conta: anterior?.destino === 'extrato' ? anterior.cartao : guessAccount(s, read.origem),
    vencimento: dmyText(due), fechamento: read.metadata.closingDate, vencimentoDoDocumento: !!read.metadata.dueDate,
    conteudoChave: key, note: notes.length ? notes.join(' ') : null, origem: read.origem, anterior,
  }
}

/** Trocar entre fatura e extrato refaz a análise (sinais, categorias e duplicatas mudam). */
export function switchDestino(r: ImportReview, destino: Destino, s: Snapshot): ImportReview {
  if (destino === r.destino) return r
  return { ...r, destino, itens: analyze(r.parse, destino, s, r.cartao) }
}

/** O cartão mudou: as duplicatas dependem dele. Mantém o que a pessoa já marcou e as categorias. */
export function changeCard(r: ImportReview, cartao: string, s: Snapshot): ImportReview {
  const fresh = analyze(r.parse, r.destino, s, cartao)
  return { ...r, cartao, itens: fresh.map((f, i) => ({ ...f, selected: r.itens[i]?.selected ?? f.selected, categoria: r.itens[i]?.categoria ?? f.categoria, categorySource: r.itens[i]?.categorySource ?? f.categorySource, remember: r.itens[i]?.remember ?? false })) }
}

export function remap(rows: string[][], mapping: ColumnMapping, today: ISODate): ParseResult {
  return reparseWithMapping(rows, mapping, today)
}

export interface ReviewSummary {
  /** Linhas que não estão no app. */
  novos: number
  /** Linhas que já entraram (reimportação ou lançamento igual). */
  jaEstavam: number
  parecidos: number
  marcadas: number
  liquido: number
  /** "3 novos, 15 já estavam no app" */
  frase: string
}

export function summarize(r: ImportReview): ReviewSummary {
  const jaEstavam = r.itens.filter((i) => i.alreadyImported || i.duplicate === 'provavel').length
  const parecidos = r.itens.filter((i) => !i.alreadyImported && i.duplicate === 'possivel').length
  const novos = r.itens.length - jaEstavam
  const marcadas = r.itens.filter((i) => i.selected).length
  const parts = [count(novos, 'novo', 'novos')]
  if (jaEstavam) parts.push(`${jaEstavam} já ${jaEstavam === 1 ? 'estava' : 'estavam'} no app`)
  if (parecidos) parts.push(`${count(parecidos, 'parecido', 'parecidos')} com o que você já lançou`)
  return { novos, jaEstavam, parecidos, marcadas, liquido: netSelected(r.itens), frase: parts.join(', ') }
}

export function toggleItem(r: ImportReview, id: string): ImportReview {
  return { ...r, itens: r.itens.map((i) => (i.id === id && i.entry.date ? { ...i, selected: !i.selected } : i)) }
}

export function setCategory(r: ImportReview, id: string, categoria: string, remember: boolean): ImportReview {
  return { ...r, itens: r.itens.map((i) => (i.id === id ? { ...i, categoria, categorySource: 'usuario', remember } : i)) }
}

/** O que falta para poder gravar, ou `null`. */
export function blocker(r: ImportReview, today: ISODate): string | null {
  if (!r.itens.some((i) => i.selected)) return 'Marque pelo menos uma linha.'
  if (r.destino === 'fatura') {
    if (!r.cartao.trim()) return 'Diga de qual cartão é a fatura.'
    if (!readDue(r.vencimento, today)) return 'Informe o vencimento da fatura (dd/mm/aaaa).'
  } else if (!r.conta.trim()) return 'Diga de qual conta é o extrato.'
  return null
}

export function resumoAcao(r: ImportReview): string {
  const n = r.itens.filter((i) => i.selected).length
  const alvo = r.destino === 'fatura' ? `fatura ${r.cartao.trim()}` : `extrato ${r.conta.trim()}`
  return `Importação de ${r.arquivo} (${alvo}): ${count(n, 'linha', 'linhas')}, ${brl(r.destino === 'fatura' ? netSelected(r.itens) : -netSelected(r.itens))}`
}

/** O comando que grava a revisão; usado pela prévia do livre e pelo salvar. */
export function importCommand(r: ImportReview, ids: { importacaoId: string; acaoId: string }, today: ISODate) {
  return (d: Draft) => {
    if (r.destino === 'extrato') {
      return importStatement(d, { ...ids, arquivo: r.arquivo, formato: r.formato, conteudoChave: r.conteudoChave, conta: r.conta, itens: r.itens })
    }
    const due = readDue(r.vencimento, today)
    if (!due) throw new Error('Informe o vencimento da fatura (dd/mm/aaaa).')
    return importInvoice(d, {
      ...ids, arquivo: r.arquivo, formato: r.formato, conteudoChave: r.conteudoChave, cartao: r.cartao, vencimento: due,
      fechamento: r.fechamento, itens: r.itens, contaPrevistaId: null,
    })
  }
}
