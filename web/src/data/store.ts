/**
 * Armazenamento: IndexedDB transacional, um banco por espaço (base pessoal e demonstração nunca
 * se misturam; a prévia de importação vive só na memória). Cada ação grava os registros que
 * mudou e o próprio recibo na mesma transação: ou tudo entra, ou nada. O recibo guarda o antes
 * e o depois de cada registro, e é ele que o Desfazer usa.
 */
import { type IDBPDatabase, openDB } from 'idb'
import { emptyMeta, emptySnapshot, type Acao, type Meta, type Snapshot } from '../domain/types'
import { STORES, clone, isEmptySnapshot, planUndo, runAction, type ActionSpec, type Committed } from './draft'

export { ConflictError, Draft, newId, type ActionSpec, type Committed } from './draft'

export type Space = 'pessoal' | 'demo'

/** Versão do esquema dos dados. Cada número novo ganha um passo em `migrate`. */
export const DB_VERSION = 2
const ALL = [...STORES, 'acoes', 'meta', 'kv'] as const

const V1_STORES = ['transacoes', 'contas', 'faturas', 'objetivos', 'dividas', 'orcamentos', 'assinaturas', 'memoria', 'regras', 'acompanhamentos', 'importacoes']

export class IncompatibleDataError extends Error {}

function migrate(db: IDBPDatabase, oldVersion: number) {
  if (oldVersion < 1) {
    // A lista da versão 1 fica fixa: tabela nova entra num passo próprio.
    for (const name of V1_STORES) db.createObjectStore(name, { keyPath: 'id' })
    db.createObjectStore('acoes', { keyPath: 'id' })
    db.createObjectStore('meta')
    /** Conversa atual do agente e referências do livre: estado desta web, fora do backup. */
    db.createObjectStore('kv')
  }
  if (oldVersion < 2) {
    // Fase 4 do iOS: contas com tipo e cartões com fechamento e vencimento.
    db.createObjectStore('contasBancarias', { keyPath: 'id' })
    db.createObjectStore('cartoes', { keyPath: 'id' })
  }
  // Passos futuros entram aqui, sempre sem apagar dados.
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
    return isEmptySnapshot(this.snapshot)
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
      const { changes, acao, result } = runAction(fresh, spec, now)
      for (const c of changes) {
        if (c.after === null) tx.objectStore(c.store).delete(c.key as IDBValidKey)
        else tx.objectStore(c.store).put(c.after)
      }
      tx.objectStore('acoes').put(acao)
      tx.objectStore('meta').put(fresh.meta, 'meta')
      await tx.done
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
      const plan = planUndo(fresh, acaoId, now)
      if (!plan) {
        await tx.done
        return fresh.acoes.find((a) => a.id === acaoId)!
      }
      for (const c of plan.changes) {
        if (c.after === null) tx.objectStore(c.store).delete(c.key as IDBValidKey)
        else tx.objectStore(c.store).put(c.after)
      }
      tx.objectStore('acoes').put(plan.acao)
      tx.objectStore('meta').put(fresh.meta, 'meta')
      await tx.done
      this.snapshot = fresh
      this.emit(true)
      return plan.acao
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
