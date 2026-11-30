/** O `SqlDb` do app, sobre o `expo-sqlite`. Um arquivo por espaço, no diretório do app. */
import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite'
import { Platform } from 'react-native'

import type { SqlConn, SqlDb, SqlValue } from './sql'
import { dbFileName, type Space } from './store'

function conn(db: Pick<SQLiteDatabase, 'execAsync' | 'runAsync' | 'getAllAsync'>): SqlConn {
  return {
    exec: (sql) => db.execAsync(sql),
    run: async (sql, params: SqlValue[] = []) => {
      await db.runAsync(sql, params)
    },
    all: <T,>(sql: string, params: SqlValue[] = []) => db.getAllAsync<T>(sql, params),
  }
}

export async function openSpaceDb(space: Space): Promise<SqlDb> {
  const db = await openDatabaseAsync(dbFileName(space))
  // WAL: leitura não espera gravação; o arquivo continua um só para o backup do iPhone.
  if (Platform.OS !== 'web') await db.execAsync('PRAGMA journal_mode = WAL')
  const base = conn(db)
  return {
    ...base,
    // No iPhone a transação exclusiva garante que nada de fora entra no meio. O navegador
    // (só para conferir telas) não tem a exclusiva; lá a fila do SqliteStore já serializa.
    transaction: (task) =>
      Platform.OS === 'web'
        ? db.withTransactionAsync(() => task(base))
        : db.withExclusiveTransactionAsync((txn) => task(conn(txn))),
    close: () => db.closeAsync(),
  }
}
