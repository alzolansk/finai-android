/**
 * Decide o formato do arquivo pelo conteúdo (não só pela extensão) e o transforma em linhas.
 * Compartilhado entre o web e o iOS: o que depende da plataforma (texto de PDF e OCR) chega por
 * `Extractors`. No web é o pdf.js e o Tesseract; no iPhone, o PDFKit e o Vision da Apple
 * (módulo Swift próprio). Nada aqui usa rede.
 */
import type { ISODate } from '../civil'
import { isOfx, parseOfx } from './ofx'
import {
  parseInvoiceMetadata, parseSpreadsheet, parseStatementText, readCsv, readXlsx, type ColumnMapping, type InvoiceMetadata, type ParseResult,
} from './parse'

export class FileError extends Error {}

export type Destino = 'fatura' | 'extrato'

export type ReadResult =
  | { kind: 'backup'; text: string }
  | {
      kind: 'fatura'
      format: string
      usedOcr: boolean
      parse: ParseResult
      metadata: InvoiceMetadata
      /** Planilha crua, para o usuário mapear as colunas quando o cabeçalho não é reconhecido. */
      rows: string[][] | null
      note: string | null
      /** Fatura de cartão ou extrato de conta. Só o OFX diz; nos outros formatos a pessoa escolhe. */
      destino: Destino
      /** Pista do banco e do final da conta ou cartão (OFX), para sugerir o destino. */
      origem: string | null
    }

export interface Progress { etapa: string; fracao: number | null }

export interface Extractors {
  /** Linhas de texto de um PDF; `ocr` quando foi preciso ler as páginas como imagem. */
  pdf(bytes: Uint8Array, onProgress: (p: Progress) => void, signal?: AbortSignal): Promise<{ lines: string[]; ocr: boolean }>
  /** Linhas reconhecidas numa foto (PNG/JPG/HEIC). */
  image(bytes: Uint8Array, onProgress: (p: Progress) => void, signal?: AbortSignal): Promise<string[]>
}

const startsWith = (b: Uint8Array, sig: number[]) => sig.every((v, i) => b[i] === v)

const CP1252: Record<number, number> = {
  0x80: 0x20ac, 0x82: 0x201a, 0x83: 0x0192, 0x84: 0x201e, 0x85: 0x2026, 0x86: 0x2020, 0x87: 0x2021, 0x88: 0x02c6, 0x89: 0x2030, 0x8a: 0x0160,
  0x8b: 0x2039, 0x8c: 0x0152, 0x8e: 0x017d, 0x91: 0x2018, 0x92: 0x2019, 0x93: 0x201c, 0x94: 0x201d, 0x95: 0x2022, 0x96: 0x2013, 0x97: 0x2014,
  0x98: 0x02dc, 0x99: 0x2122, 0x9a: 0x0161, 0x9b: 0x203a, 0x9c: 0x0153, 0x9e: 0x017e, 0x9f: 0x0178,
}

/** UTF-8 estrito; `null` se houver sequência inválida. Sem `TextDecoder`, que o Hermes não garante. */
function utf8(bytes: Uint8Array): string | null {
  let out = ''
  let chunk: number[] = []
  const flush = () => {
    out += String.fromCodePoint(...chunk)
    chunk = []
  }
  for (let i = 0; i < bytes.length;) {
    const b = bytes[i]
    let cp: number, n: number
    if (b < 0x80) { cp = b; n = 1 } else if (b >= 0xc2 && b < 0xe0) { cp = b & 0x1f; n = 2 } else if (b >= 0xe0 && b < 0xf0) { cp = b & 0x0f; n = 3 } else if (b >= 0xf0 && b < 0xf5) { cp = b & 0x07; n = 4 } else return null
    if (i + n > bytes.length) return null
    for (let k = 1; k < n; k++) {
      const c = bytes[i + k]
      if ((c & 0xc0) !== 0x80) return null
      cp = (cp << 6) | (c & 0x3f)
    }
    if ((n === 3 && cp < 0x800) || (n === 4 && (cp < 0x10000 || cp > 0x10ffff)) || (cp >= 0xd800 && cp <= 0xdfff)) return null
    chunk.push(cp)
    if (chunk.length >= 4096) flush()
    i += n
  }
  flush()
  return out
}

/** UTF-8; se não for, Windows-1252 (exportações de banco antigas e OFX com `CHARSET:1252`). */
export function decodeText(bytes: Uint8Array): string {
  const u = utf8(bytes)
  if (u != null) return u
  let out = ''
  for (const b of bytes) out += String.fromCharCode(CP1252[b] ?? b)
  return out
}

function aborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new FileError('Leitura cancelada.')
}

export async function readFinancialBytes(
  file: { name: string; bytes: Uint8Array }, reference: ISODate, extractors: Extractors, supported: string,
  onProgress: (p: Progress) => void = () => undefined, signal?: AbortSignal,
): Promise<ReadResult> {
  const { name, bytes } = file
  const ext = name.toLowerCase().split('.').pop() ?? ''
  if (bytes.length === 0) throw new FileError('O arquivo está vazio. Exporte a fatura de novo no site ou app do banco.')
  aborted(signal)

  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46])) {
    const { lines, ocr } = await extractors.pdf(bytes, onProgress, signal)
    return textResult(lines, reference, ocr ? 'PDF digitalizado' : 'PDF', ocr)
  }
  const heic = bytes.length > 12 && String.fromCharCode(...bytes.slice(4, 8)) === 'ftyp' && /^(heic|heix|mif1|heif)/.test(String.fromCharCode(...bytes.slice(8, 12)))
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47]) || startsWith(bytes, [0xff, 0xd8, 0xff]) || heic) {
    return textResult(await extractors.image(bytes, onProgress, signal), reference, 'Foto', true)
  }
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])) {
    if (ext !== 'xlsx') throw new FileError(`O arquivo "${name}" é um pacote compactado que não reconheço. Planilhas precisam estar em .xlsx; formatos aceitos: ${supported}.`)
    try {
      return sheetResult(readXlsx(bytes), reference, 'XLSX')
    } catch (e) {
      throw new FileError((e as Error).message)
    }
  }
  if (startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0])) {
    throw new FileError('Este arquivo está no formato antigo do Excel (.xls) ou é um .xlsx protegido por senha. Abra no Excel e salve como .xlsx sem senha, ou exporte como CSV.')
  }
  const text = decodeText(bytes)
  const trimmed = text.replace(/^﻿/, '').trimStart()
  if (isOfx(trimmed)) return ofxResult(trimmed)
  if (trimmed.startsWith('{')) {
    if (/"format"\s*:\s*"finai-backup"/.test(trimmed.slice(0, 400))) return { kind: 'backup', text }
    throw new FileError('É um arquivo JSON, mas não é um backup do FinAI. O backup é o arquivo gerado em Configurações › Privacidade e dados no celular.')
  }
  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x08]/.test(text.slice(0, 2000))) throw new FileError(`Não reconheço o formato de "${name}". Formatos aceitos: ${supported}.`)
  if (!trimmed) throw new FileError('O arquivo está vazio. Exporte a fatura de novo no site ou app do banco.')
  return sheetResult(readCsv(text), reference, ext === 'txt' ? 'TXT' : 'CSV', text)
}

function ofxResult(text: string): ReadResult {
  const st = parseOfx(text)
  if (!st.parse.entries.length) throw new FileError('Li o OFX, mas ele não tem movimentos no período. Exporte de novo escolhendo as datas no app do banco.')
  const origem = [st.banco, st.final ? `final ${st.final}` : null].filter(Boolean).join(' ') || null
  return {
    kind: 'fatura', format: 'OFX', usedOcr: false, parse: st.parse, metadata: st.metadata, rows: null, note: null,
    destino: st.tipo === 'cartao' ? 'fatura' : 'extrato', origem,
  }
}

function sheetResult(rows: string[][], reference: ISODate, format: string, rawText?: string): ReadResult {
  if (!rows.length) throw new FileError('A planilha não tem nenhuma linha preenchida.')
  let parse = parseSpreadsheet(rows, reference)
  let note: string | null = null
  if (!parse.entries.length && rawText) {
    // Texto solto (extrato copiado e colado), sem colunas.
    const asText = parseStatementText(rawText.split(/\r?\n/), reference)
    if (asText.entries.length) parse = asText
  }
  if (!parse.entries.length) note = 'Não reconheci as colunas deste arquivo. Indique abaixo quais são a data, a descrição e o valor.'
  const metadata = parseInvoiceMetadata(rows.slice(0, 15).map((r) => r.join(' ')), reference)
  return { kind: 'fatura', format, usedOcr: false, parse, metadata, rows, note, destino: 'fatura', origem: null }
}

/** Refaz a leitura de uma planilha com as colunas indicadas pelo usuário. */
export function reparseWithMapping(rows: string[][], mapping: ColumnMapping, reference: ISODate): ParseResult {
  return parseSpreadsheet(rows, reference, mapping)
}

function textResult(lines: string[], reference: ISODate, format: string, usedOcr: boolean): ReadResult {
  const parse = parseStatementText(lines, reference)
  if (!parse.entries.length) {
    throw new FileError(usedOcr
      ? 'O OCR leu a imagem, mas não achou linhas com data e valor. Tente uma foto mais nítida e reta, ou exporte a fatura em CSV/PDF pelo app do banco.'
      : 'Li o texto do PDF, mas não achei linhas com data e valor. Se for outro tipo de documento, exporte a fatura em CSV pelo site do banco.')
  }
  return {
    kind: 'fatura', format, usedOcr, parse, metadata: parseInvoiceMetadata(lines, reference), rows: null,
    note: usedOcr ? 'Leitura por OCR: confira valores e datas linha a linha antes de confirmar.' : null, destino: 'fatura', origem: null,
  }
}

/** Junta os trechos de texto de uma página pela altura: cada linha da fatura vira uma linha. */
export function linesFromRuns(runs: { x: number; y: number; s: string }[], yTolerance = 3): string[] {
  const rows = new Map<number, { x: number; s: string }[]>()
  for (const r of runs) {
    const y = Math.round(r.y / yTolerance)
    const row = rows.get(y) ?? []
    row.push({ x: r.x, s: r.s })
    rows.set(y, row)
  }
  const out: string[] = []
  for (const y of [...rows.keys()].sort((a, b) => b - a)) {
    const line = rows.get(y)!.sort((a, b) => a.x - b.x).map((r) => r.s).join(' ').replace(/\s+/g, ' ').trim()
    if (line) out.push(line)
  }
  return out
}
