/**
 * Onde o FinAI Web guarda o provedor escolhido e a chave: um banco separado deste navegador,
 * fora de qualquer exportação. O agente compartilhado (`agent/provider.ts`) não sabe disso; o
 * iPhone guarda a chave no Keychain.
 */
import { openDB } from 'idb'
import { NO_PROVIDER, type ProviderConfig } from '../agent/provider'

const configDb = () => openDB('finai-web:config', 1, { upgrade: (db) => db.createObjectStore('kv') })

export async function loadProviderConfig(): Promise<ProviderConfig> {
  try {
    const db = await configDb()
    const v = (await db.get('kv', 'provedor')) as ProviderConfig | undefined
    db.close()
    return v ?? NO_PROVIDER
  } catch {
    return NO_PROVIDER
  }
}

export async function saveProviderConfig(config: ProviderConfig): Promise<void> {
  const db = await configDb()
  await db.put('kv', config, 'provedor')
  db.close()
}
