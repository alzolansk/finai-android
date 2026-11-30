/**
 * Esquema do SQLite e as migrações. Uma tabela por entidade do snapshot
 * (`web/src/domain/types.ts`): o id e a versão (`rev`) em colunas, o registro inteiro em JSON.
 * Assim um campo novo no tipo (que o motor compartilhado já sabe ler) não exige migração; uma
 * coluna própria só entra quando uma consulta precisar dela.
 *
 * Regra do projeto: migração nunca destrutiva. Cada passo novo entra no fim de `MIGRATIONS`, só
 * cria ou acrescenta, e o número da versão é a posição dele. Banco gravado por uma versão mais
 * nova do app não é aberto (poderia ter dado que esta não sabe guardar).
 */
import type { StoreName } from '@domain/types'
import type { SqlConn } from './sql'

/** Tabelas com chave de texto; as outras usam o id numérico do Room. */
export const TEXT_KEY: ReadonlySet<StoreName> = new Set<StoreName>(['orcamentos', 'regras', 'importacoes'])

export class IncompatibleDataError extends Error {}

const table = (name: StoreName) => `CREATE TABLE IF NOT EXISTS ${name} (id ${TEXT_KEY.has(name) ? 'TEXT' : 'INTEGER'} PRIMARY KEY NOT NULL, rev INTEGER NOT NULL, json TEXT NOT NULL)`

/** As tabelas da versão 1, fixas (antes vinham de `STORES`, que cresce: um passo publicado não muda). */
const V1_STORES: StoreName[] = ['transacoes', 'contas', 'faturas', 'objetivos', 'dividas', 'orcamentos', 'assinaturas', 'memoria', 'regras', 'acompanhamentos', 'importacoes']

const v1 = [
  ...V1_STORES.map(table),
  /** O recibo de cada ação (antes e depois de cada registro), para desfazer. */
  'CREATE TABLE IF NOT EXISTS acoes (id TEXT PRIMARY KEY NOT NULL, seq INTEGER NOT NULL, criado_em INTEGER NOT NULL, json TEXT NOT NULL)',
  /** `meta`: o `Meta` do snapshot (sequência, margem, contas, origem do backup). */
  'CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY NOT NULL, json TEXT NOT NULL)',
  /** Estado do app fora do backup (conversa do assistente, referências do livre). */
  'CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY NOT NULL, json TEXT NOT NULL)',
]

/** Fase 4: contas com tipo e cartões com fechamento e vencimento (`web/src/domain/wallet.ts`). */
const v2 = [table('contasBancarias'), table('cartoes')]

/** Passos em ordem. O índice + 1 é a versão. Nunca apague nem reescreva um passo já publicado. */
export const MIGRATIONS: readonly (readonly string[])[] = [v1, v2]

/** Toda tabela do snapshot tem de ser criada por algum passo (conferido no teste). */
export const MIGRATED_STORES: readonly StoreName[] = [...V1_STORES, 'contasBancarias', 'cartoes']

export const SCHEMA_VERSION = MIGRATIONS.length

export async function migrate(db: SqlConn & { transaction: (t: (tx: SqlConn) => Promise<void>) => Promise<void> }): Promise<number> {
  const [row] = await db.all<{ user_version: number }>('PRAGMA user_version')
  const current = row?.user_version ?? 0
  if (current > SCHEMA_VERSION) {
    throw new IncompatibleDataError('Os dados deste iPhone foram gravados por uma versão mais nova do FinAI. Instale a versão mais nova do app para abrir.')
  }
  for (let v = current; v < SCHEMA_VERSION; v++) {
    await db.transaction(async (tx) => {
      for (const sql of MIGRATIONS[v]) await tx.exec(sql)
      await tx.exec(`PRAGMA user_version = ${v + 1}`)
    })
  }
  return current
}
