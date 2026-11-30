/// <reference types="jest" />
/// <reference types="node" />
/**
 * `SqlDb` de teste sobre o `node:sqlite` do Node 22 (o mesmo SQLite 3 do iPhone, em memória ou
 * num arquivo temporário). Pego pelo `process.getBuiltinModule` para o Jest não tentar resolver.
 */
import type { SqlConn, SqlDb, SqlValue } from '../sql'

interface NodeStatement { run: (...p: SqlValue[]) => unknown; all: (...p: SqlValue[]) => unknown[] }
interface NodeDb { exec: (sql: string) => void; prepare: (sql: string) => NodeStatement; close: () => void }

export function openNodeDb(path = ':memory:'): SqlDb {
  const { DatabaseSync } = (process as unknown as { getBuiltinModule: (n: string) => { DatabaseSync: new (p: string) => NodeDb } })
    .getBuiltinModule('node:sqlite')
  const db = new DatabaseSync(path)
  const base: SqlConn = {
    exec: async (sql) => db.exec(sql),
    run: async (sql, params = []) => {
      db.prepare(sql).run(...params)
    },
    all: async <T,>(sql: string, params: SqlValue[] = []) => db.prepare(sql).all(...params) as T[],
  }
  return {
    ...base,
    transaction: async (task) => {
      db.exec('BEGIN IMMEDIATE')
      try {
        await task(base)
        db.exec('COMMIT')
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
    },
    close: async () => db.close(),
  }
}
