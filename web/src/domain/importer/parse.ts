/**
 * Leitura de fatura: porta de `domain/importer/` do Android (formatos brasileiros, planilha,
 * texto de PDF/OCR). Kotlin puro lá, TypeScript puro aqui: nada depende do navegador.
 */
import { unzipSync, strFromU8 } from 'fflate'
import { type ISODate, addDays, iso, monthLength, parts } from '../civil'

export interface Installment { current: number; total: number }

export interface ParsedEntry {
  date: ISODate | null
  description: string
  /** Positivo = compra; negativo = estorno/crédito. */
  amountCents: number
  installment: Installment | null
  rawText: string
  categoryHint: string | null
}

export interface ParseResult {
  entries: ParsedEntry[]
  totalLines: number
  ignoredLines: number
}

export interface InvoiceMetadata {
  reference: string | null
  closingDate: ISODate | null
  dueDate: ISODate | null
}

export function foldAccents(text: string): string {
  return text.replace(/[áàâãä]/g, 'a').replace(/[éèêë]/g, 'e').replace(/[íìîï]/g, 'i').replace(/[óòôõö]/g, 'o').replace(/[úùûü]/g, 'u').replace(/ç/g, 'c')
}

// ── formatos ────────────────────────────────────────────────────────────

const MONTHS: Record<string, number> = { jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12 }
const ISO_DATE = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/
const NUMERIC_DATE = /\b(\d{1,2})[/.\-](\d{1,2})(?:[/.\-](\d{2,4}))?\b/
const NAMED_DATE = /\b(\d{1,2})\s*(?:\.|\s|de\s+)\s*([A-Za-zÀ-ÿ]{3,9})\.?(?:\s*(?:de\s+)?(\d{2,4}))?\b/i
const AMOUNT_SRC = String.raw`(?<![\d.,])(-)?\s*(R\$|US\$|USD|EUR)?\s*(-)?\s*(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)(-|\s?CR\b|\s?C\b|\s?D\b)?(?![\d.,])`
const INSTALLMENT_EXPLICIT = /\bPARC(?:ELA)?\.?\s*(\d{1,2})\s*(?:\/|de|-)\s*(\d{1,2})\b/i
const INSTALLMENT_PLAIN = /\(?\b(\d{1,2})\s*(?:\/|\s+de\s+)\s*(\d{1,2})\b\)?/gi

function buildDate(y: number, m: number, d: number): ISODate | null {
  if (m < 1 || m > 12 || d < 1 || y < 1 || d > monthLength(y, m)) return null
  return iso(y, m, d)
}
const normalizeYear = (y: number) => (y >= 1000 ? y : y >= 70 ? 1900 + y : 2000 + y)

/** Sem ano no documento: o ano de referência, ou o anterior se cairia mais de 45 dias no futuro. */
function inferYear(day: number, month: number, reference: ISODate): ISODate | null {
  const y = parts(reference).y
  const same = buildDate(y, month, day)
  if (!same) return null
  return same > addDays(reference, 45) ? buildDate(y - 1, month, day) : same
}

export function findDate(text: string, reference: ISODate): { date: ISODate; start: number; end: number } | null {
  let m = ISO_DATE.exec(text)
  if (m) {
    const date = buildDate(Number(m[1]), Number(m[2]), Number(m[3]))
    if (date) return { date, start: m.index, end: m.index + m[0].length - 1 }
  }
  m = NUMERIC_DATE.exec(text)
  if (m) {
    const day = Number(m[1]), month = Number(m[2])
    const date = m[3] ? buildDate(normalizeYear(Number(m[3])), month, day) : inferYear(day, month, reference)
    if (date) return { date, start: m.index, end: m.index + m[0].length - 1 }
  }
  m = NAMED_DATE.exec(text)
  if (m) {
    const month = MONTHS[foldAccents(m[2].toLowerCase()).slice(0, 3)]
    if (month) {
      const day = Number(m[1])
      const date = m[3] ? buildDate(normalizeYear(Number(m[3])), month, day) : inferYear(day, month, reference)
      if (date) return { date, start: m.index, end: m.index + m[0].length - 1 }
    }
  }
  return null
}

function toCents(digits: string): number | null {
  let normalized = digits
  if (digits.includes(',')) normalized = digits.replace(/\./g, '').replace(',', '.')
  else if (digits.includes('.')) {
    const last = digits.slice(digits.lastIndexOf('.') + 1)
    if (last.length === 3) normalized = digits.replace(/\./g, '')
  }
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null
  const [int, dec = ''] = normalized.split('.')
  return Number(int) * 100 + Number(dec.padEnd(2, '0'))
}

const isCreditSuffix = (s: string | undefined) => {
  const t = (s ?? '').trim().toUpperCase()
  return t === '-' || t === 'CR' || t === 'C'
}

/** Uma célula que é só um valor: "189,90", "89,90-", "(10,00)", "R$ 1.234,56", "12.5". */
export function parseAmountCents(token: string): number | null {
  const trimmed = token.trim()
  if (!trimmed) return null
  const parenthesized = trimmed.startsWith('(') && trimmed.endsWith(')')
  const core = trimmed.replace(/^\(/, '').replace(/\)$/, '').trim()
  const m = new RegExp(AMOUNT_SRC, 'i').exec(core)
  if (!m || m.index !== 0 || m[0].length !== core.length) return null
  const cents = toCents(m[4])
  if (cents == null) return null
  const negative = parenthesized || m[1] === '-' || m[3] === '-' || isCreditSuffix(m[5])
  return negative ? -cents : cents
}

export function findAmounts(text: string): { cents: number; start: number; end: number }[] {
  const out: { cents: number; start: number; end: number }[] = []
  const re = new RegExp(AMOUNT_SRC, 'gi')
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    if (m[0].length === 0) {
      re.lastIndex++
      continue
    }
    const digits = m[4]
    const monetary = digits.includes(',') || digits.includes('.') || !!m[2]
    if (!monetary) continue
    const cents = toCents(digits)
    if (!cents) continue
    const start = m.index, end = m.index + m[0].length - 1
    const negative = m[1] === '-' || m[3] === '-' || isCreditSuffix(m[5]) || (text[start - 1] === '(' && text[end + 1] === ')')
    out.push({ cents: negative ? -cents : cents, start, end })
  }
  return out
}

const plausible = (current: number, total: number) => total >= 2 && total <= 72 && current >= 1 && current <= total

export function findInstallment(text: string): Installment | null {
  const e = INSTALLMENT_EXPLICIT.exec(text)
  if (e && plausible(Number(e[1]), Number(e[2]))) return { current: Number(e[1]), total: Number(e[2]) }
  for (const m of text.matchAll(INSTALLMENT_PLAIN)) {
    if (plausible(Number(m[1]), Number(m[2]))) return { current: Number(m[1]), total: Number(m[2]) }
  }
  return null
}

function trimPunct(text: string): string {
  return text.replace(/\s+/g, ' ').replace(/^[\s\-:|.,]+|[\s\-:|.,]+$/g, '')
}

export function stripInstallmentText(description: string, installment: Installment | null): string {
  let text = description
  if (installment) {
    text = text
      .replace(new RegExp(String.raw`\(?\b0?${installment.current}\s*(?:/|\s+de\s+)\s*0?${installment.total}\b\)?`, 'gi'), '')
      .replace(/\bPARC(?:ELA)?\.?\s*/gi, '')
  }
  return trimPunct(text)
}

const REFUND_WORDS = ['estorno', 'estornado', 'devolucao', 'reembolso', 'credito recebido', 'pagamento recebido', 'pgto recebido', 'pagamento efetuado', 'cashback']
export const isRefundWord = (description: string) => {
  const n = foldAccents(description.toLowerCase())
  return REFUND_WORDS.some((w) => n.includes(w))
}
const isInvoicePayment = (description: string) => description.trim().toLowerCase() === 'pagamento recebido'

// ── leitores de planilha ────────────────────────────────────────────────

export function readCsv(text: string): string[][] {
  const content = text.replace(/^﻿/, '')
  if (!content.trim()) return []
  const sample = content.split('\n').slice(0, 10).join('\n')
  let delimiter = ';'
  let best = 0
  for (const c of [';', ',', '\t', '|']) {
    const n = sample.split(c).length - 1
    if (n > best) {
      best = n
      delimiter = c
    }
  }
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let inQuotes = false
  const endCell = () => {
    row.push(cell.trim())
    cell = ''
  }
  const endRow = () => {
    endCell()
    if (row.some((c) => c.trim())) rows.push(row)
    row = []
  }
  for (let i = 0; i < content.length; i++) {
    const c = content[i]
    if (inQuotes && c === '"' && content[i + 1] === '"') {
      cell += '"'
      i++
    } else if (c === '"') inQuotes = !inQuotes
    else if (!inQuotes && c === delimiter) endCell()
    else if (!inQuotes && c === '\n') endRow()
    else if (!inQuotes && c === '\r') continue
    else cell += c
  }
  endRow()
  return rows
}

const unescapeXml = (t: string) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')

/** .xlsx é um ZIP de XML: lê a primeira planilha, com textos compartilhados e em linha. */
export function readXlsx(bytes: Uint8Array): string[][] {
  let files: Record<string, Uint8Array>
  try {
    files = unzipSync(bytes, { filter: (f) => f.name.endsWith('.xml') })
  } catch {
    throw new Error('O arquivo .xlsx não abriu. Se ele tem senha, salve uma cópia sem proteção ou exporte como CSV.')
  }
  const sheets = Object.keys(files)
    .map((name) => ({ name, m: /^xl\/worksheets\/sheet(\d+)\.xml$/.exec(name) }))
    .filter((x) => x.m).sort((a, b) => Number(a.m![1]) - Number(b.m![1]))
  if (!sheets.length) return []
  const sharedXml = files['xl/sharedStrings.xml']
  const shared: string[] = sharedXml
    ? [...strFromU8(sharedXml).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((si) => [...si[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => unescapeXml(t[1])).join(''))
    : []
  const xml = strFromU8(files[sheets[0].name])
  const rows: string[][] = []
  for (const r of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells = new Map<number, string>()
    for (const c of r[1].matchAll(/<c([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1], body = c[2] ?? ''
      const ref = /r="([A-Z]+)\d+"/.exec(attrs)
      const column = ref ? [...ref[1]].reduce((acc, ch) => acc * 26 + (ch.charCodeAt(0) - 64), 0) - 1 : cells.size
      const type = /t="([^"]+)"/.exec(attrs)?.[1]
      const v = /<v[^>]*>([\s\S]*?)<\/v>/.exec(body)?.[1]
      let value = ''
      if (type === 's') value = v != null && /^\d+$/.test(v) ? shared[Number(v)] ?? '' : ''
      else if (type === 'inlineStr') value = [...body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => unescapeXml(t[1])).join('')
      else value = v != null ? unescapeXml(v) : ''
      cells.set(column, value)
    }
    const width = cells.size ? Math.max(...cells.keys()) + 1 : 0
    const row = Array.from({ length: width }, (_, i) => cells.get(i) ?? '')
    if (row.some((c) => c.trim())) rows.push(row)
  }
  return rows
}

// ── planilha → lançamentos ──────────────────────────────────────────────

const DATE_HEADERS = ['data', 'date', 'dia', 'data da compra', 'data compra', 'competencia']
const DESCRIPTION_HEADERS = ['descricao', 'historico', 'estabelecimento', 'lancamento', 'title', 'description', 'memo', 'detalhe', 'titulo', 'nome']
const AMOUNT_HEADERS = ['valor', 'amount', 'montante', 'quantia', 'total', 'valor (r$)', 'valor r$']
const DEBIT_HEADERS = ['debito', 'saida', 'gasto', 'despesa']
const CREDIT_HEADERS = ['credito', 'entrada', 'receita', 'pagamento']
const INSTALLMENT_HEADERS = ['parcela', 'parcelas', 'parcelamento']
const CATEGORY_HEADERS = ['categoria', 'category', 'classificacao']

const normCell = (t: string) => foldAccents(t.toLowerCase().trim()).replace(/\s+/g, ' ')
const matches = (cell: string, options: string[]) => options.some((o) => cell === o || cell.startsWith(o))

export function isHeaderRow(row: string[]): boolean {
  const cells = row.map(normCell)
  return cells.some((c) => matches(c, DATE_HEADERS)) && cells.some((c) => matches(c, [...AMOUNT_HEADERS, ...DEBIT_HEADERS, ...CREDIT_HEADERS]))
}

/** Mapeamento escolhido pelo usuário quando o cabeçalho não é reconhecido. */
export interface ColumnMapping { date: number; description: number; amount: number }

interface Columns { date: number; description: number; amount: number | null; debit: number | null; credit: number | null; installment: number | null; category: number | null }

const EXCEL_EPOCH = '1899-12-30'

function readDateCell(cell: string | undefined, reference: ISODate): ISODate | null {
  const t = (cell ?? '').trim()
  if (!t) return null
  const found = findDate(t, reference)
  if (found) return found.date
  if (!/^\d+(\.\d+)?$/.test(t)) return null
  const serial = Math.trunc(Number(t))
  return serial >= 20_000 && serial <= 80_000 ? addDays(EXCEL_EPOCH, serial) : null
}

const readAmountCell = (cell: string | undefined) => ((cell ?? '').trim() ? parseAmountCents((cell ?? '').trim()) : null)

export function parseSpreadsheet(rows: string[][], reference: ISODate, mapping?: ColumnMapping): ParseResult {
  if (!rows.length) return { entries: [], totalLines: 0, ignoredLines: 0 }
  const found = rows.findIndex(isHeaderRow)
  const headerIndex = found >= 0 && found <= 14 ? found : null
  let columns: Columns | null = null
  if (mapping) columns = { date: mapping.date, description: mapping.description, amount: mapping.amount, debit: null, credit: null, installment: null, category: null }
  else if (headerIndex != null) {
    const cells = rows[headerIndex].map(normCell)
    const find = (options: string[]) => {
      const i = cells.findIndex((c) => matches(c, options))
      return i >= 0 ? i : null
    }
    columns = {
      date: find(DATE_HEADERS) ?? 0, description: find(DESCRIPTION_HEADERS) ?? 1, amount: find(AMOUNT_HEADERS),
      debit: find(DEBIT_HEADERS), credit: find(CREDIT_HEADERS), installment: find(INSTALLMENT_HEADERS), category: find(CATEGORY_HEADERS),
    }
  }
  const body = rows.slice((headerIndex ?? (mapping && rows.length > 1 && readDateCell(rows[0][mapping.date], reference) == null ? 0 : -1)) + 1)
  const raw = body.map((row) => (columns ? mappedEntry(row, columns, reference) : inferEntry(row, reference)))
  const parsed = raw.filter((e): e is ParsedEntry => e != null && !isInvoicePayment(e.description))
  const header = headerIndex != null ? new Set(rows[headerIndex].map(normCell)) : null
  const nubank = !!header && header.size === 3 && header.has('date') && header.has('title') && header.has('amount')
  const flip = !nubank && parsed.filter((e) => e.amountCents < 0).length > parsed.filter((e) => e.amountCents > 0).length
  const entries = parsed.map((e) => {
    const cents = flip ? -e.amountCents : e.amountCents
    return { ...e, amountCents: isRefundWord(e.description) ? -Math.abs(cents) : cents }
  })
  return { entries, totalLines: body.length, ignoredLines: raw.length - parsed.length }
}

function mappedEntry(row: string[], c: Columns, reference: ISODate): ParsedEntry | null {
  const date = readDateCell(row[c.date], reference)
  if (!date) return null
  let description = (row[c.description] ?? '').trim()
  if (!description) {
    description = row.filter((cell, i) => i !== c.date && cell.trim() && readAmountCell(cell) == null).reduce((a, b) => (b.length > a.length ? b : a), '')
  }
  if (!description.trim()) return null
  let cents: number | null
  if (c.debit != null && c.credit != null) {
    const debit = readAmountCell(row[c.debit]), credit = readAmountCell(row[c.credit])
    if (debit) cents = Math.abs(debit)
    else if (credit) cents = -Math.abs(credit)
    else return null
  } else cents = c.amount != null ? readAmountCell(row[c.amount]) : null
  if (cents == null) return null
  const installment = (c.installment != null ? findInstallment(row[c.installment] ?? '') : null) ?? findInstallment(description)
  const category = c.category != null ? (row[c.category] ?? '').trim() || null : null
  return { date, description: stripInstallmentText(description, installment), amountCents: cents, installment, rawText: row.join(' | '), categoryHint: category }
}

function inferEntry(row: string[], reference: ISODate): ParsedEntry | null {
  const dateIndex = row.findIndex((c) => readDateCell(c, reference) != null)
  if (dateIndex < 0) return null
  const date = readDateCell(row[dateIndex], reference)!
  let amountIndex = -1
  for (let i = row.length - 1; i >= 0; i--) {
    if (i !== dateIndex && readAmountCell(row[i]) != null) {
      amountIndex = i
      break
    }
  }
  if (amountIndex < 0) return null
  const cents = readAmountCell(row[amountIndex])!
  const description = row.filter((cell, i) => i !== dateIndex && i !== amountIndex && cell.trim()).reduce((a, b) => (b.length > a.length ? b : a), '').trim()
  if (!description) return null
  const installment = findInstallment(description)
  return { date, description: stripInstallmentText(description, installment), amountCents: cents, installment, rawText: row.join(' | '), categoryHint: null }
}

// ── texto (PDF, OCR) → lançamentos ──────────────────────────────────────

const NOISE_PREFIXES = [
  'total', 'subtotal', 'saldo anterior', 'saldo em', 'saldo disponivel', 'limite', 'vencimento', 'data de vencimento',
  'pagamento minimo', 'valor minimo', 'fatura anterior', 'resumo', 'demonstrativo', 'pagina', 'linha digitavel',
  'codigo de barras', 'central de atendimento', 'ouvidoria', 'sac', 'cnpj', 'lancamentos', 'data descricao',
  'proximas faturas', 'extrato', 'titular', 'cartao final',
]
const NOISE_CONTAINS = ['www.', 'http', '@', 'ouvidoria']

function isNoise(line: string): boolean {
  const n = foldAccents(line.toLowerCase())
  return NOISE_CONTAINS.some((w) => n.includes(w)) || NOISE_PREFIXES.some((p) => n.startsWith(p))
}

export function parseStatementText(rawLines: string[], reference: ISODate): ParseResult {
  const lines = rawLines.map((l) => l.replace(/ /g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean)
  const blocks: { text: string; lineCount: number }[] = []
  let current: string | null = null
  let currentLines = 0
  const flush = () => {
    if (current != null) blocks.push({ text: current.trim(), lineCount: currentLines })
    current = null
    currentLines = 0
  }
  for (const line of lines) {
    if (isNoise(line)) {
      flush()
      continue
    }
    const head = findDate(line.slice(0, 14), reference)
    if (head && head.start <= 2) {
      flush()
      current = line
      currentLines = 1
    } else if (current != null) {
      current += ' ' + line
      currentLines++
    }
  }
  flush()
  const entries: ParsedEntry[] = []
  let ignored = 0
  for (const block of blocks) {
    const e = blockToEntry(block.text, reference)
    if (e) entries.push(e)
    else ignored += block.lineCount
  }
  return { entries, totalLines: lines.length, ignoredLines: ignored }
}

function blockToEntry(text: string, reference: ISODate): ParsedEntry | null {
  const date = findDate(text, reference)
  if (!date) return null
  const amounts = findAmounts(text).filter((a) => !(a.start <= date.end && date.start <= a.end))
  if (!amounts.length) return null
  const marked = amounts.filter((a) => /R\$/i.test(text.slice(a.start, a.end + 1)))
  const chosen = marked.length ? marked[marked.length - 1] : amounts[amounts.length - 1]
  let description = ''
  for (let i = 0; i < text.length; i++) {
    if ((i >= date.start && i <= date.end) || (i >= chosen.start && i <= chosen.end)) continue
    description += text[i]
  }
  description = trimPunct(description)
  if (!description || isInvoicePayment(description)) return null
  const installment = findInstallment(description)
  const cents = isRefundWord(description) ? -Math.abs(chosen.cents) : chosen.cents
  return { date: date.date, description: stripInstallmentText(description, installment), amountCents: cents, installment, rawText: text, categoryHint: null }
}

const DUE = /(?:data de )?vencimento\s*[:\-]?\s*(\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?)/i
const CLOSING = /fechamento\s*[:\-]?\s*(\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?)/i
const CARD = /(?:cart[aã]o|banco)\s*[:\-]?\s*([^\r\n|]{3,60})/i

/** Cartão, fechamento e vencimento impressos no documento, quando existem. */
export function parseInvoiceMetadata(lines: string[], reference: ISODate): InvoiceMetadata {
  const text = lines.join('\n')
  const dateOf = (m: RegExpExecArray | null) => (m ? findDate(m[1], reference)?.date ?? null : null)
  return { reference: CARD.exec(text)?.[1]?.trim() || null, closingDate: dateOf(CLOSING.exec(text)), dueDate: dateOf(DUE.exec(text)) }
}
