import { importInvoice } from '../data/commands'
import { newId } from '../data/store'
import { BackupError, decodeBackup, type DecodedBackup } from '../domain/backup'
import { type ISODate, isValidDate } from '../domain/civil'
import { analyzeImport, contentKey, netSelected, suggestDueDate, type ImportItem } from '../domain/importer/analyze'
import type { ColumnMapping, InvoiceMetadata, ParseResult } from '../domain/importer/parse'
import { brl, count } from '../domain/money'
import { cardsOf, fold, nextInvoiceDue } from '../domain/queries'
import type { Snapshot } from '../domain/types'
import { FileError, readFinancialFile, reparseWithMapping, SUPPORTED } from '../files/read'
import type { AppCtx } from './context'

export interface QueueItem {
  id: string
  nome: string
  formato: string
  estado: 'lendo' | 'revisar' | 'mapear' | 'erro' | 'confirmado' | 'backup'
  etapa: string
  fracao: number | null
  erro: string | null
  abort: AbortController | null
  rows: string[][] | null
  mapping: Partial<ColumnMapping>
  parse: ParseResult | null
  metadata: InvoiceMetadata | null
  usedOcr: boolean
  note: string | null
}

export interface Review {
  fileId: string
  arquivo: string
  formato: string
  usedOcr: boolean
  itens: ImportItem[]
  totalLines: number
  ignoredLines: number
  cartao: string
  vencimento: string
  fechamento: string
  vencimentoDoDocumento: boolean
  conteudoChave: string
  note: string | null
  usarPrevista: boolean
}

export interface ImportResult { arquivo: string; linhas: number; liquido: number; cartao: string; vencimento: ISODate; faturaId: number; acaoId: string; ignoradas: number; itemIds: number[] }

/** Estado da tela Arquivos. Fica fora do componente para a revisão sobreviver à navegação (ir à Agenda e voltar à fatura). */
export class FilesState {
  queue: QueueItem[] = []
  review: Review | null = null
  result: ImportResult | null = null
  backup: DecodedBackup | null = null
  backupError: string | null = null
  version = 0
  private listeners = new Set<() => void>()
  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }
  getVersion = () => this.version
  emit() {
    this.version++
    for (const fn of this.listeners) fn()
  }
  reset() {
    for (const q of this.queue) q.abort?.abort()
    this.queue = []
    this.review = null
    this.result = null
    this.backup = null
    this.backupError = null
    this.emit()
  }
  private patch(id: string, p: Partial<QueueItem>) {
    this.queue = this.queue.map((q) => (q.id === id ? { ...q, ...p } : q))
    this.emit()
  }

  async add(file: { name: string; bytes: () => Promise<Uint8Array> }, s: Snapshot, today: ISODate) {
    const id = newId()
    const abort = new AbortController()
    this.queue = [...this.queue, { id, nome: file.name, formato: '', estado: 'lendo', etapa: 'Abrindo o arquivo neste navegador', fracao: null, erro: null, abort, rows: null, mapping: {}, parse: null, metadata: null, usedOcr: false, note: null }]
    this.emit()
    try {
      const read = await readFinancialFile({ name: file.name, bytes: await file.bytes() }, today, (p) => this.patch(id, { etapa: p.etapa, fracao: p.fracao }), abort.signal)
      if (read.kind === 'backup') {
        this.backupError = null
        this.backup = decodeBackup(read.text, file.name, Date.now())
        this.patch(id, { estado: 'backup', formato: 'Backup FinAI', etapa: 'Backup lido: confira a prévia abaixo', fracao: 1, abort: null })
        return
      }
      const base = { formato: read.format, rows: read.rows, parse: read.parse, metadata: read.metadata, usedOcr: read.usedOcr, note: read.note, abort: null, fracao: 1 }
      if (!read.parse.entries.length) {
        this.patch(id, { ...base, estado: 'mapear', etapa: 'Colunas não reconhecidas' })
        return
      }
      this.patch(id, { ...base, estado: 'revisar', etapa: `${count(read.parse.entries.length, 'linha lida', 'linhas lidas')}${read.parse.ignoredLines ? `, ${read.parse.ignoredLines} ignorada(s)` : ''}` })
      if (!this.review) this.startReview(id, s, today)
    } catch (e) {
      const message = e instanceof FileError || e instanceof BackupError ? e.message : `Não foi possível ler este arquivo. Formatos aceitos: ${SUPPORTED}.`
      if (e instanceof BackupError) this.backupError = message
      this.patch(id, { estado: 'erro', erro: message, etapa: 'Não lido', abort: null, fracao: null })
    }
  }

  cancel(id: string) {
    this.queue.find((q) => q.id === id)?.abort?.abort()
  }

  remove(id: string) {
    this.cancel(id)
    this.queue = this.queue.filter((q) => q.id !== id)
    if (this.review?.fileId === id) this.review = null
    this.emit()
  }

  applyMapping(id: string, s: Snapshot, today: ISODate) {
    const q = this.queue.find((x) => x.id === id)
    if (!q?.rows || q.mapping.date == null || q.mapping.description == null || q.mapping.amount == null) return
    const parse = reparseWithMapping(q.rows, q.mapping as ColumnMapping, today)
    if (!parse.entries.length) {
      this.patch(id, { erro: 'Com essas colunas não achei nenhuma linha com data e valor. Confira a escolha.' })
      return
    }
    this.patch(id, { parse, estado: 'revisar', erro: null, etapa: `${count(parse.entries.length, 'linha lida', 'linhas lidas')} com as colunas indicadas` })
    this.startReview(id, s, today)
  }

  setMapping(id: string, field: keyof ColumnMapping, column: number) {
    const q = this.queue.find((x) => x.id === id)
    if (!q) return
    const mapping: Partial<ColumnMapping> = { ...q.mapping }
    for (const k of ['date', 'description', 'amount'] as const) if (mapping[k] === column) delete mapping[k]
    mapping[field] = column
    this.patch(id, { mapping })
  }

  startReview(id: string, s: Snapshot, today: ISODate) {
    const q = this.queue.find((x) => x.id === id)
    if (!q?.parse) return
    const cards = cardsOf(s)
    const fromDoc = q.metadata?.reference ?? ''
    const cartao = cards.find((c) => fold(c) === fold(fromDoc)) ?? (fromDoc || (cards.length === 1 ? cards[0] : ''))
    const itens = analyzeImport(q.parse, s.transacoes, s.regras, cartao || null)
    const key = contentKey(q.parse.entries)
    const anterior = s.importacoes.find((i) => i.conteudoChave === key)
    const lastPurchase = itens.map((i) => i.entry.date).filter((d): d is ISODate => !!d).sort().pop() ?? today
    const vencimento = q.metadata?.dueDate ?? anterior?.vencimento ?? (cartao ? nextInvoiceDue(s, cartao, lastPurchase) : null) ?? suggestDueDate(itens, today)
    const notes = [q.note, anterior ? `Este mesmo conteúdo já foi importado em ${new Date(anterior.criadoEm).toLocaleDateString('pt-BR')} (${anterior.arquivo}, ${anterior.formato}). As linhas que já entraram vêm desmarcadas.` : null].filter(Boolean)
    this.review = {
      fileId: id, arquivo: q.nome, formato: q.formato, usedOcr: q.usedOcr, itens, totalLines: q.parse.totalLines, ignoredLines: q.parse.ignoredLines,
      cartao: anterior && !cartao ? anterior.cartao : cartao, vencimento, fechamento: q.metadata?.closingDate ?? '', vencimentoDoDocumento: !!q.metadata?.dueDate,
      conteudoChave: key, note: notes.length ? notes.join(' ') : null, usarPrevista: true,
    }
    this.result = null
    this.emit()
  }

  setReview(patch: Partial<Review>) {
    if (!this.review) return
    this.review = { ...this.review, ...patch }
    this.emit()
  }

  setItem(id: string, patch: Partial<ImportItem>) {
    if (!this.review) return
    this.review = { ...this.review, itens: this.review.itens.map((i) => (i.id === id ? { ...i, ...patch } : i)) }
    this.emit()
  }

  async confirm(app: AppCtx, contaPrevistaId: number | null) {
    const r = this.review
    if (!r) return
    const acaoId = newId()
    const importacaoId = newId()
    const selected = r.itens.filter((i) => i.selected)
    try {
      const done = await app.store.commit({
        id: acaoId, tipo: 'importar_fatura', origem: 'importacao', resumo: `Importação de ${r.arquivo}: ${count(selected.length, 'linha', 'linhas')}, ${brl(netSelected(r.itens))}`,
        run: (d) => importInvoice(d, {
          importacaoId, acaoId, arquivo: r.arquivo, formato: r.formato, conteudoChave: r.conteudoChave, cartao: r.cartao, vencimento: r.vencimento,
          fechamento: isValidDate(r.fechamento) ? r.fechamento : null, itens: r.itens, contaPrevistaId,
        }),
      })
      const saved = done.result!.saved
      this.result = {
        arquivo: r.arquivo, linhas: selected.length, liquido: netSelected(r.itens), cartao: saved.fatura.referencia, vencimento: saved.fatura.vencimento,
        faturaId: saved.fatura.id, acaoId, ignoradas: r.itens.length - selected.length, itemIds: saved.itens.map((t) => t.id),
      }
      this.queue = this.queue.map((q) => (q.id === r.fileId ? { ...q, estado: 'confirmado', etapa: 'Importação confirmada' } : q))
      this.review = null
      app.setFatura(saved.fatura.id)
      this.emit()
    } catch (e) {
      app.toast({ text: (e as Error).message, erro: true })
    }
  }
}

