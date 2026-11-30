/**
 * O pedaço do SQLite que o armazenamento usa. O app passa o `expo-sqlite` (`sqlite.ts`); os
 * testes passam o `node:sqlite` do Node (`__tests__/node-sqlite.ts`). Assim a mesma camada de
 * gravação, migração e desfazer é testada no Node, sem iPhone.
 */
export type SqlValue = string | number | null

export interface SqlConn {
  exec(sql: string): Promise<void>
  run(sql: string, params?: SqlValue[]): Promise<void>
  all<T>(sql: string, params?: SqlValue[]): Promise<T[]>
}

export interface SqlDb extends SqlConn {
  /** Tudo dentro de `task` entra junto ou nada entra (erro desfaz a transação). */
  transaction(task: (tx: SqlConn) => Promise<void>): Promise<void>
  close(): Promise<void>
}
