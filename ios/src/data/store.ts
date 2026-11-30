/**
 * Armazenamento do iOS: SQLite transacional, um arquivo por espaço (base pessoal e demonstração
 * nunca se misturam). Mesmo contrato do `web/src/data/store.ts`: cada ação grava os registros
 * que mudou e o próprio recibo na mesma transação, ou nada. As regras de gravar e de desfazer
 * são as do `web/src/data/draft.ts` (`runAction`, `planUndo`); aqui só se lê e se grava.
 */
import { clone, isEmptySnapshot, planUndo, runAction, STORES, type ActionSpec, type Committed } from '@data/draft'
import { emptyMeta, emptySnapshot, type Acao, type Change, type Meta, type Snapshot, type StoreName } from '@domain/types'

import { migrate } from './schema'
import type { SqlConn, SqlDb } from './sql'

export type Space = 'pessoal' | 'demo'

export function dbFileName(space: Space): string {
  return `finai-${space}.db`
}

async function readAll(conn: SqlConn): Promise<Snapshot> {
  const [metaRow] = await conn.all<{ json: string }>("SELECT json FROM meta WHERE k = 'meta'")
  const meta: Meta = metaRow ? JSON.parse(metaRow.json) : emptyMeta(Date.now())
  const s = emptySnapshot(meta.criadoEm)
  for (const name of STORES) {
    const rows = await conn.all<{ json: string }>(`SELECT json FROM ${name} ORDER BY id`)
    ;(s as unknown as Record<string, unknown[]>)[name] = rows.map((r) => JSON.parse(r.json))
  }
  const acoes = await conn.all<{ json: string }>('SELECT json FROM acoes ORDER BY seq, criado_em')
  s.acoes = acoes.map((r) => JSON.parse(r.json) as Acao)
  s.meta = meta
  return s
}

async function putRow(conn: SqlConn, store: StoreName, row: { id: number | string; rev: number }) {
  await conn.run(`INSERT OR REPLACE INTO ${store} (id, rev, json) VALUES (?, ?, ?)`, [row.id, row.rev, JSON.stringify(row)])
}

async function writeChanges(conn: SqlConn, changes: Change[]) {
  for (const c of changes) {
    if (c.after === null) await conn.run(`DELETE FROM ${c.store} WHERE id = ?`, [c.key])
    else await putRow(conn, c.store, c.after as { id: number | string; rev: number })
  }
}

async function putAcao(conn: SqlConn, a: Acao) {
  await conn.run('INSERT OR REPLACE INTO acoes (id, seq, criado_em, json) VALUES (?, ?, ?, ?)', [a.id, a.seq, a.criadoEm, JSON.stringify(a)])
}

async function putMeta(conn: SqlConn, meta: Meta) {
  await conn.run("INSERT OR REPLACE INTO meta (k, json) VALUES ('meta', ?)", [JSON.stringify(meta)])
}

export class SqliteStore {
  snapshot: Snapshot = emptySnapshot(0)
  /** Fila: uma gravação por vez, na ordem pedida (o duplo toque espera o primeiro terminar). */
  private queue: Promise<unknown> = Promise.resolve()

  private constructor(readonly db: SqlDb, readonly space: Space) {}

  /** Abre, migra (nunca destrutivo) e lê o snapshot inteiro. */
  static async open(db: SqlDb, space: Space): Promise<SqliteStore> {
    await migrate(db)
    const store = new SqliteStore(db, space)
    await store.reload()
    return store
  }

  close(): Promise<void> {
    return this.db.close()
  }

  get isEmpty(): boolean {
    return isEmptySnapshot(this.snapshot)
  }

  private serial<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.then(task, task)
    this.queue = next.catch(() => undefined)
    return next
  }

  async reload(): Promise<Snapshot> {
    this.snapshot = await readAll(this.db)
    return this.snapshot
  }

  /**
   * Grava uma ação. O estado é relido dentro da transação, a função de domínio roda sobre ele e,
   * se ela lançar erro, nada é gravado. Depois o snapshot é relido do disco: o que a tela mostra é
   * o que ficou gravado.
   */
  commit<R>(spec: ActionSpec<R>, now: number = Date.now()): Promise<Committed<R>> {
    return this.serial(async () => {
      let out: Committed<R> | null = null
      await this.db.transaction(async (tx) => {
        const [existing] = await tx.all<{ json: string }>('SELECT json FROM acoes WHERE id = ?', [spec.id])
        if (existing) {
          out = { applied: false, acao: JSON.parse(existing.json), result: null }
          return
        }
        const fresh = await readAll(tx)
        const { changes, acao, result } = runAction(fresh, spec, now)
        await writeChanges(tx, changes)
        await putAcao(tx, acao)
        await putMeta(tx, fresh.meta)
        out = { applied: true, acao, result }
      })
      await this.reload()
      return out!
    })
  }

  /** Desfaz uma ação inteira ou nada (regras em `planUndo`). */
  undo(acaoId: string, now: number = Date.now()): Promise<Acao> {
    return this.serial(async () => {
      let done: Acao | null = null
      await this.db.transaction(async (tx) => {
        const fresh = await readAll(tx)
        const plan = planUndo(fresh, acaoId, now)
        if (!plan) {
          done = fresh.acoes.find((a) => a.id === acaoId)!
          return
        }
        await writeChanges(tx, plan.changes)
        await putAcao(tx, plan.acao)
        await putMeta(tx, fresh.meta)
        done = plan.acao
      })
      await this.reload()
      return done!
    })
  }

  /** Troca o conteúdo inteiro do espaço (restaurar backup, carregar a demonstração). */
  replaceAll(next: Snapshot): Promise<void> {
    return this.serial(async () => {
      const copy = clone(next)
      await this.db.transaction(async (tx) => {
        for (const name of [...STORES, 'acoes', 'meta', 'kv']) await tx.exec(`DELETE FROM ${name}`)
        for (const name of STORES) {
          for (const row of copy[name] as unknown as { id: number | string; rev: number }[]) await putRow(tx, name, row)
        }
        for (const a of copy.acoes) await putAcao(tx, a)
        await putMeta(tx, copy.meta)
      })
      await this.reload()
    })
  }

  /** Ajuste que não é dado financeiro (margem, lista de contas): grava só o meta. */
  updateMeta(patch: Partial<Meta>): Promise<void> {
    return this.serial(async () => {
      await this.db.transaction(async (tx) => {
        const [row] = await tx.all<{ json: string }>("SELECT json FROM meta WHERE k = 'meta'")
        const meta = { ...(row ? (JSON.parse(row.json) as Meta) : this.snapshot.meta), ...patch }
        await putMeta(tx, meta)
      })
      await this.reload()
    })
  }

  async kvGet<T>(key: string): Promise<T | undefined> {
    const [row] = await this.db.all<{ json: string }>('SELECT json FROM kv WHERE k = ?', [key])
    return row ? (JSON.parse(row.json) as T) : undefined
  }

  async kvSet(key: string, value: unknown): Promise<void> {
    await this.db.run('INSERT OR REPLACE INTO kv (k, json) VALUES (?, ?)', [key, JSON.stringify(value)])
  }
}
