/**
 * Armazenamento: IndexedDB transacional, um banco por espaço (base pessoal e demonstração nunca
 * se misturam; a prévia de importação vive só na memória). Cada ação grava os registros que
 * mudou e o próprio recibo na mesma transação: ou tudo entra, ou nada. O recibo guarda o antes
 * e o depois de cada registro, e é ele que o Desfazer usa.
 */
import { type IDBPDatabase, openDB } from 'idb'
import {
  emptyMeta, emptySnapshot, type Acao, type Change, type Meta, type Snapshot, type StoreName, type Versioned,
} from '../domain/types'

export type Space = 'pessoal' | 'demo'

/** Versão do esquema dos dados. Cada número novo ganha um passo em `migrate`. */
export const DB_VERSION = 1
const STORES: StoreName[] = ['transacoes', 'contas', 'faturas', 'objetivos', 'dividas', 'orcamentos', 'assinaturas', 'memoria', 'regras', 'acompanhamentos', 'importacoes']
const ALL = [...STORES, 'acoes', 'meta', 'kv'] as const

export class ConflictError extends Error {}
export class IncompatibleDataError extends Error {}

function migrate(db: IDBPDatabase, oldVersion: number) {
  if (oldVersion < 1) {
    for (const name of STORES) db.createObjectStore(name, { keyPath: 'id' })
    db.createObjectStore('acoes', { keyPath: 'id' })
    db.createObjectStore('meta')
    /** Conversa atual do agente e referências do livre: estado desta web, fora do backup. */
    db.createObjectStore('kv')
  }
  // if (oldVersion < 2) { ... } — passos futuros entram aqui, sempre sem apagar dados.
}

type Row = Versioned & { id: number | string }

/**
 * Cópia de trabalho de uma ação. As funções de domínio (commands.ts) leem `s` e gravam por aqui;
 * o rascunho anota o antes e o depois de cada registro e dá o id dos novos.
 */
export class Draft {
  readonly changes = new Map<string, Change>()
  constructor(public s: Snapshot, readonly now: number) {}

  private table(store: StoreName): Row[] {
    return this.s[store] as unknown as Row[]
  }

  private note(store: StoreName, key: number | string, before: unknown, after: unknown) {
    const k = `${store}:${key}`
    const prev = this.changes.get(k)
    if (prev) prev.after = after
    else this.changes.set(k, { store, key, before, after })
  }

  nextId(store: StoreName): number {
    let max = 0
    for (const r of this.table(store)) if (typeof r.id === 'number' && r.id > max) max = r.id
    return max + 1
  }

  get<T extends Row>(store: StoreName, id: number | string): T | null {
    return (this.table(store).find((r) => r.id === id) as T | undefined) ?? null
  }

  /** Grava (cria se o id é 0 ou não existe). Devolve o registro com id e versão novos. */
  put<T extends Row>(store: StoreName, row: T): T {
    const table = this.table(store)
    const id = row.id === 0 ? this.nextId(store) : row.id
    const index = table.findIndex((r) => r.id === id)
    const before = index >= 0 ? table[index] : null
    const after = { ...row, id, rev: ++this.s.meta.seq } as T
    if (index >= 0) table[index] = after
    else table.push(after)
    this.note(store, id, before, after)
    return after
  }

  remove(store: StoreName, id: number | string) {
    const table = this.table(store)
    const index = table.findIndex((r) => r.id === id)
    if (index < 0) return
    const [before] = table.splice(index, 1)
    this.note(store, id, before, null)
  }

  /** A proposta foi feita sobre a versão `rev`; se o registro mudou depois, ela não vale mais. */
  expect<T extends Row>(store: StoreName, id: number | string, rev: number | null | undefined, what: string): T {
    const row = this.get<T>(store, id)
    if (!row) throw new ConflictError(`${what} não existe mais.`)
    if (rev != null && row.rev !== rev) throw new ConflictError(`${what} mudou depois desta proposta. Peça de novo para eu olhar o valor atual.`)
    return row
  }
}

export interface ActionSpec<R> {
  /** Chave de idempotência: reenviar a mesma ação (duplo clique, "sim" repetido) não grava de novo. */
  id: string
  tipo: string
  resumo: string
  origem: Acao['origem']
  run: (draft: Draft) => R
}

export interface Committed<R> {
  /** Falso quando a ação com este id já tinha sido gravada. */
  applied: boolean
  acao: Acao
  result: R | null
}

function clone<T>(v: T): T {
  return structuredClone(v)
}

export class Store {
  private db: IDBPDatabase | null = null
  private channel: BroadcastChannel | null = null
  private listeners = new Set<() => void>()
  space: Space = 'pessoal'
  snapshot: Snapshot = emptySnapshot(0)
  /** Muda a cada gravação, daqui ou de outra aba. */
  version = 0

  static dbName(space: Space) {
    return `finai-web:${space}`
  }

  async open(space: Space): Promise<void> {
    this.close()
    this.space = space
    try {
      this.db = await openDB(Store.dbName(space), DB_VERSION, {
        upgrade: (db, oldVersion) => migrate(db, oldVersion),
        blocking: () => this.db?.close(),
      })
    } catch (e) {
      if ((e as DOMException)?.name === 'VersionError') {
        throw new IncompatibleDataError('Os dados deste navegador foram gravados por uma versão mais nova do FinAI Web. Recarregue a página para atualizar o aplicativo.')
      }
      throw e
    }
    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(Store.dbName(space))
      this.channel.onmessage = () => void this.reload()
    }
    await this.reload()
  }

  close() {
    this.channel?.close()
    this.channel = null
    this.db?.close()
    this.db = null
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  getVersion = () => this.version

  private emit(broadcast: boolean) {
    this.version++
    for (const fn of this.listeners) fn()
    if (broadcast) this.channel?.postMessage({ seq: this.snapshot.meta.seq })
  }

  private need(): IDBPDatabase {
    if (!this.db) throw new Error('O armazenamento ainda não abriu.')
    return this.db
  }

  private async read(tx: { objectStore: (n: string) => { getAll: () => Promise<unknown[]>; get: (k: string) => Promise<unknown> } }): Promise<Snapshot> {
    const lists = await Promise.all([...STORES, 'acoes'].map((n) => tx.objectStore(n).getAll()))
    const meta = ((await tx.objectStore('meta').get('meta')) as Meta | undefined) ?? emptyMeta(Date.now())
    const s = emptySnapshot(meta.criadoEm)
    STORES.forEach((name, i) => ((s as unknown as Record<string, unknown>)[name] = lists[i]))
    s.acoes = (lists[STORES.length] as Acao[]).sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0) || a.criadoEm - b.criadoEm)
    s.meta = meta
    return s
  }

  async reload(): Promise<void> {
    const tx = this.need().transaction([...ALL], 'readonly')
    this.snapshot = await this.read(tx as never)
    await tx.done
    this.emit(false)
  }

  /** Base sem nenhum registro (primeiro acesso). */
  get isEmpty(): boolean {
    const s = this.snapshot
    return STORES.every((n) => (s[n] as unknown[]).length === 0)
  }

  /**
   * Grava uma ação. O estado é relido dentro da transação (outra aba pode ter gravado), a função
   * de domínio roda sobre ele e, se ela lançar erro, nada é gravado.
   */
  async commit<R>(spec: ActionSpec<R>, now: number = Date.now()): Promise<Committed<R>> {
    const tx = this.need().transaction([...ALL], 'readwrite')
    try {
      const existing = (await tx.objectStore('acoes').get(spec.id)) as Acao | undefined
      if (existing) {
        await tx.done
        return { applied: false, acao: existing, result: null }
      }
      const fresh = await this.read(tx as never)
      const draft = new Draft(fresh, now)
      const result = spec.run(draft)
      const changes = [...draft.changes.values()].map(clone)
      const acao: Acao = { id: spec.id, tipo: spec.tipo, resumo: spec.resumo, criadoEm: now, seq: ++fresh.meta.seq, origem: spec.origem, changes, desfeitaEm: null }
      for (const c of changes) {
        if (c.after === null) tx.objectStore(c.store).delete(c.key as IDBValidKey)
        else tx.objectStore(c.store).put(c.after)
      }
      tx.objectStore('acoes').put(acao)
      tx.objectStore('meta').put(fresh.meta, 'meta')
      await tx.done
      fresh.acoes.push(acao)
      this.snapshot = fresh
      this.emit(true)
      return { applied: true, acao, result }
    } catch (e) {
      try { tx.abort() } catch { /* já encerrada */ }
      await tx.done.catch(() => undefined)
      throw e
    }
  }

  /**
   * Desfaz uma ação inteira ou nada. Se um registro foi mudado depois dela, recusa em vez de
   * sobrescrever. Exceção deliberada: o total de uma fatura é derivado dos itens, então a conta
   * da fatura é recalculada (outra compra pode ter entrado nela depois).
   */
  async undo(acaoId: string, now: number = Date.now()): Promise<Acao> {
    const tx = this.need().transaction([...ALL], 'readwrite')
    try {
      const fresh = await this.read(tx as never)
      const acao = fresh.acoes.find((a) => a.id === acaoId)
      if (!acao) throw new ConflictError('Essa ação não está mais no histórico.')
      if (acao.desfeitaEm != null) {
        await tx.done
        return acao
      }
      const invoiceContas = new Set<number | string>()
      for (const c of acao.changes) {
        const row = (c.after ?? c.before) as { id: number; contaId?: number; faturaId?: number | null }
        if (c.store === 'faturas') invoiceContas.add(row.contaId as number)
        if (c.store === 'transacoes' && row.faturaId != null) {
          const f = fresh.faturas.find((x) => x.id === row.faturaId)
          if (f) invoiceContas.add(f.contaId)
        }
      }
      for (const contaId of invoiceContas) {
        if (fresh.contas.find((c) => c.id === contaId)?.status === 'pago') {
          throw new ConflictError('Essa fatura já foi marcada como paga. Reabra o pagamento na Agenda para desfazer.')
        }
      }
      const draft = new Draft(fresh, now)
      const isInvoiceConta = (c: Change) => c.store === 'contas' && invoiceContas.has(c.key)
      // Primeiro confere tudo; só depois grava.
      for (const c of acao.changes) {
        if (isInvoiceConta(c) || c.store === 'faturas') continue
        const current = draft.get(c.store, c.key)
        const after = c.after as Versioned | null
        if ((after === null) !== (current === null) || (after && current && after.rev !== current.rev)) {
          throw new ConflictError('Um dos registros desta ação foi alterado depois dela. Desfazer agora apagaria essa alteração; corrija pelo próprio registro.')
        }
      }
      for (const c of acao.changes) {
        if (isInvoiceConta(c) || c.store === 'faturas') continue
        if (c.before === null) draft.remove(c.store, c.key)
        else draft.put(c.store, c.before as never)
      }
      // Faturas: some se a ação a criou e ela ficou vazia; senão o total volta a ser a soma dos itens.
      for (const c of acao.changes) {
        if (c.store !== 'faturas') continue
        const fatura = (c.after ?? c.before) as { id: number; contaId: number }
        const items = draft.s.transacoes.filter((t) => t.faturaId === fatura.id)
        if (c.before === null && items.length === 0) {
          draft.remove('faturas', fatura.id)
          // A conta só some junto se foi esta ação que a criou; uma previsão anterior é restaurada abaixo.
          const created = acao.changes.find((x) => x.store === 'contas' && x.key === fatura.contaId)?.before === null
          if (created) {
            draft.remove('contas', fatura.contaId)
            invoiceContas.delete(fatura.contaId)
          }
        }
      }
      for (const contaId of invoiceContas) {
        const conta = draft.s.contas.find((x) => x.id === contaId)
        const fatura = draft.s.faturas.find((f) => f.contaId === contaId)
        if (!conta) continue
        if (!fatura) {
          // A ação tinha ligado uma conta prevista à fatura: ela volta a ser a previsão de antes.
          const original = acao.changes.find((c) => c.store === 'contas' && c.key === contaId)?.before
          if (original) draft.put('contas', original as never)
          continue
        }
        const total = draft.s.transacoes.filter((t) => t.faturaId === fatura.id).reduce((a, t) => a + t.valorCentavos, 0)
        if (total !== conta.valorCentavos) draft.put('contas', { ...conta, valorCentavos: total })
      }
      const done: Acao = { ...acao, desfeitaEm: now }
      for (const c of draft.changes.values()) {
        if (c.after === null) tx.objectStore(c.store).delete(c.key as IDBValidKey)
        else tx.objectStore(c.store).put(clone(c.after))
      }
      tx.objectStore('acoes').put(done)
      tx.objectStore('meta').put(fresh.meta, 'meta')
      await tx.done
      fresh.acoes = fresh.acoes.map((a) => (a.id === acaoId ? done : a))
      this.snapshot = fresh
      this.emit(true)
      return done
    } catch (e) {
      try { tx.abort() } catch { /* já encerrada */ }
      await tx.done.catch(() => undefined)
      throw e
    }
  }

  /** Troca o conteúdo inteiro do espaço (restaurar backup, carregar a demonstração, começar do zero). */
  async replaceAll(next: Snapshot): Promise<void> {
    const tx = this.need().transaction([...ALL], 'readwrite')
    for (const name of ALL) tx.objectStore(name).clear()
    for (const name of STORES) for (const row of next[name] as unknown[]) tx.objectStore(name).put(clone(row))
    for (const a of next.acoes) tx.objectStore('acoes').put(clone(a))
    tx.objectStore('meta').put(clone(next.meta), 'meta')
    await tx.done
    await this.reload()
    this.channel?.postMessage({ seq: next.meta.seq })
  }

  /** Ajuste que não é dado financeiro (margem, lista de contas): grava só o meta. */
  async updateMeta(patch: Partial<Meta>): Promise<void> {
    const tx = this.need().transaction(['meta'], 'readwrite')
    const meta = { ...(((await tx.objectStore('meta').get('meta')) as Meta | undefined) ?? this.snapshot.meta), ...patch }
    tx.objectStore('meta').put(meta, 'meta')
    await tx.done
    this.snapshot = { ...this.snapshot, meta }
    this.emit(true)
  }

  async kvGet<T>(key: string): Promise<T | undefined> {
    return (await this.need().get('kv', key)) as T | undefined
  }

  async kvSet(key: string, value: unknown): Promise<void> {
    await this.need().put('kv', value, key)
  }

  async kvDelete(key: string): Promise<void> {
    await this.need().delete('kv', key)
  }
}

/** Existe algum dado gravado neste espaço? (para a tela de primeiro acesso) */
export async function spaceHasData(space: Space): Promise<boolean> {
  const probe = new Store()
  try {
    await probe.open(space)
    return !probe.isEmpty
  } finally {
    probe.close()
  }
}

export function newId(): string {
  return crypto.randomUUID()
}
