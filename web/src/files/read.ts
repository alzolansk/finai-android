/**
 * Abre os bytes do arquivo neste navegador: nada é enviado a servidor. Decide o formato pelo
 * conteúdo (não só pela extensão), com progresso e cancelamento para PDF e OCR.
 */
import type { ISODate } from '../domain/civil'
import {
  parseInvoiceMetadata, parseSpreadsheet, parseStatementText, readCsv, readXlsx, type ColumnMapping, type InvoiceMetadata, type ParseResult,
} from '../domain/importer/parse'

export const SUPPORTED = 'CSV ou TXT, XLSX, PDF com texto, PDF digitalizado ou foto (PNG/JPG, por OCR local) e o JSON de backup do FinAI'

export class FileError extends Error {}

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
    }

export interface Progress { etapa: string; fracao: number | null }

const startsWith = (b: Uint8Array, sig: number[]) => sig.every((v, i) => b[i] === v)

function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    // Exportações de banco antigas vêm em Windows-1252.
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

function aborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new FileError('Leitura cancelada.')
}

export async function readFinancialFile(
  file: { name: string; bytes: Uint8Array }, reference: ISODate, onProgress: (p: Progress) => void = () => undefined, signal?: AbortSignal,
): Promise<ReadResult> {
  const { name, bytes } = file
  const ext = name.toLowerCase().split('.').pop() ?? ''
  if (bytes.length === 0) throw new FileError('O arquivo está vazio. Exporte a fatura de novo no site ou app do banco.')
  aborted(signal)

  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46])) return readPdf(bytes, reference, onProgress, signal)
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47]) || startsWith(bytes, [0xff, 0xd8, 0xff])) {
    const lines = await ocr([new Blob([bytes as BlobPart])], onProgress, signal)
    return textResult(lines, reference, 'Foto', true)
  }
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])) {
    if (ext !== 'xlsx') throw new FileError(`O arquivo "${name}" é um pacote compactado que não reconheço. Planilhas precisam estar em .xlsx; formatos aceitos: ${SUPPORTED}.`)
    return sheetResult(readXlsx(bytes), reference, 'XLSX')
  }
  if (startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0])) {
    throw new FileError('Este arquivo está no formato antigo do Excel (.xls) ou é um .xlsx protegido por senha. Abra no Excel e salve como .xlsx sem senha, ou exporte como CSV.')
  }
  const text = decodeText(bytes)
  const trimmed = text.replace(/^﻿/, '').trimStart()
  if (trimmed.startsWith('{')) {
    if (/"format"\s*:\s*"finai-backup"/.test(trimmed.slice(0, 400))) return { kind: 'backup', text }
    throw new FileError('É um arquivo JSON, mas não é um backup do FinAI. O backup é o arquivo gerado em Configurações › Privacidade e dados no celular.')
  }
  if (/[\x00-\x08]/.test(text.slice(0, 2000))) throw new FileError(`Não reconheço o formato de "${name}". Formatos aceitos: ${SUPPORTED}.`)
  if (!trimmed) throw new FileError('O arquivo está vazio. Exporte a fatura de novo no site ou app do banco.')
  return sheetResult(readCsv(text), reference, ext === 'txt' ? 'TXT' : 'CSV', text)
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
  return { kind: 'fatura', format, usedOcr: false, parse, metadata, rows, note }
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
    note: usedOcr ? 'Leitura por OCR: confira valores e datas linha a linha antes de confirmar.' : null,
  }
}

async function readPdf(bytes: Uint8Array, reference: ISODate, onProgress: (p: Progress) => void, signal?: AbortSignal): Promise<ReadResult> {
  onProgress({ etapa: 'Abrindo o PDF', fracao: null })
  const pdfjs = await import('pdfjs-dist')
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const task = pdfjs.getDocument({ data: bytes.slice() })
  let doc: Awaited<typeof task.promise>
  try {
    doc = await task.promise
  } catch (e) {
    if ((e as Error).name === 'PasswordException') {
      throw new FileError('Este PDF é protegido por senha. Abra-o com a senha, use Imprimir › Salvar como PDF para gerar uma cópia sem proteção e traga a cópia.')
    }
    throw new FileError('O PDF não abriu: o arquivo pode estar corrompido. Baixe de novo no site do banco.')
  }
  try {
    const lines: string[] = []
    let chars = 0
    for (let n = 1; n <= doc.numPages; n++) {
      aborted(signal)
      onProgress({ etapa: `Lendo o texto da página ${n} de ${doc.numPages}`, fracao: (n - 1) / doc.numPages })
      const page = await doc.getPage(n)
      const content = await page.getTextContent()
      // Junta os trechos pela altura na página: cada linha da fatura vira uma linha de texto.
      const rows = new Map<number, { x: number; s: string }[]>()
      for (const item of content.items as { str?: string; transform?: number[] }[]) {
        if (!item.str || !item.transform) continue
        const y = Math.round(item.transform[5] / 3)
        const row = rows.get(y) ?? []
        row.push({ x: item.transform[4], s: item.str })
        rows.set(y, row)
      }
      for (const y of [...rows.keys()].sort((a, b) => b - a)) {
        const line = rows.get(y)!.sort((a, b) => a.x - b.x).map((r) => r.s).join(' ').replace(/\s+/g, ' ').trim()
        if (line) {
          lines.push(line)
          chars += line.length
        }
      }
    }
    if (chars >= 40 * doc.numPages) return textResult(lines, reference, 'PDF', false)

    // Sem camada de texto: é um PDF digitalizado. Cada página vira imagem e passa pelo OCR local.
    const images: Blob[] = []
    for (let n = 1; n <= Math.min(doc.numPages, 12); n++) {
      aborted(signal)
      onProgress({ etapa: `Preparando a página ${n} para OCR`, fracao: null })
      const page = await doc.getPage(n)
      const viewport = page.getViewport({ scale: 2 })
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      await page.render({ canvas, viewport } as never).promise
      images.push(await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new FileError('Não consegui preparar a página para OCR.'))), 'image/png')))
    }
    return textResult(await ocr(images, onProgress, signal), reference, 'PDF digitalizado', true)
  } finally {
    void task.destroy()
  }
}

async function ocr(images: Blob[], onProgress: (p: Progress) => void, signal?: AbortSignal): Promise<string[]> {
  onProgress({ etapa: 'Carregando o OCR local', fracao: null })
  const { createWorker } = await import('tesseract.js')
  let page = 0
  const base = new URL('ocr/', document.baseURI).href
  let worker: Awaited<ReturnType<typeof createWorker>>
  try {
    worker = await createWorker('por', 1, {
      workerPath: base + 'worker.min.js', corePath: base, langPath: base, gzip: true, workerBlobURL: false,
      logger: (m: { status: string; progress: number }) => {
        if (m.status === 'recognizing text') onProgress({ etapa: `OCR da página ${page + 1} de ${images.length}`, fracao: (page + m.progress) / images.length })
      },
    })
  } catch {
    throw new FileError('O OCR local não carregou. Rode "npm run ocr" na pasta web e recarregue a página, ou exporte a fatura em CSV/PDF com texto.')
  }
  const cancel = () => void worker.terminate()
  signal?.addEventListener('abort', cancel)
  try {
    const lines: string[] = []
    for (page = 0; page < images.length; page++) {
      aborted(signal)
      const { data } = await worker.recognize(images[page])
      lines.push(...data.text.split(/\r?\n/))
    }
    return lines
  } catch (e) {
    if (signal?.aborted) throw new FileError('Leitura cancelada.')
    throw e
  } finally {
    signal?.removeEventListener('abort', cancel)
    await worker.terminate().catch(() => undefined)
  }
}
