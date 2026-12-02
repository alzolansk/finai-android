/**
 * Abre os bytes do arquivo neste navegador: nada é enviado a servidor. O formato e a leitura são
 * do motor compartilhado (`domain/importer/read.ts`); aqui ficam só o pdf.js e o Tesseract.
 */
import type { ISODate } from '../domain/civil'
import { FileError, linesFromRuns, readFinancialBytes, type Extractors, type Progress, type ReadResult } from '../domain/importer/read'

export { FileError, reparseWithMapping } from '../domain/importer/read'
export type { Progress, ReadResult } from '../domain/importer/read'

export const SUPPORTED = 'CSV ou TXT, XLSX, OFX, PDF com texto, PDF digitalizado ou foto (PNG/JPG, por OCR local) e o JSON de backup do FinAI'

function aborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new FileError('Leitura cancelada.')
}

const WEB: Extractors = {
  pdf: (bytes, onProgress, signal) => readPdf(bytes, onProgress, signal),
  image: (bytes, onProgress, signal) => ocr([new Blob([bytes as BlobPart])], onProgress, signal),
}

export function readFinancialFile(
  file: { name: string; bytes: Uint8Array }, reference: ISODate, onProgress: (p: Progress) => void = () => undefined, signal?: AbortSignal,
): Promise<ReadResult> {
  return readFinancialBytes(file, reference, WEB, SUPPORTED, onProgress, signal)
}

async function readPdf(bytes: Uint8Array, onProgress: (p: Progress) => void, signal?: AbortSignal): Promise<{ lines: string[]; ocr: boolean }> {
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
      const runs = (content.items as { str?: string; transform?: number[] }[])
        .filter((item) => item.str && item.transform)
        .map((item) => ({ x: item.transform![4], y: item.transform![5], s: item.str! }))
      for (const line of linesFromRuns(runs)) {
        lines.push(line)
        chars += line.length
      }
    }
    if (chars >= 40 * doc.numPages) return { lines, ocr: false }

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
    return { lines: await ocr(images, onProgress, signal), ocr: true }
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
