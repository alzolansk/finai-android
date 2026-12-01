/**
 * Estado do app (Zustand): o espaço aberto, o snapshot em memória (relido do SQLite depois de
 * cada gravação) e a última ação, para o "Desfazer". As telas leem daqui e gravam só por
 * `commit` com os comandos compartilhados (`@data/commands`). Nenhuma regra mora aqui.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import { create } from 'zustand'

import { ConflictError, newId, type ActionSpec, type Committed } from '@data/draft'
import { demoSnapshot } from '@data/demo'
import { todayLocal } from '@domain/civil'
import { emptySnapshot, type Acao, type Meta, type Snapshot } from '@domain/types'

import { IncompatibleDataError } from '@/data/schema'
import { openSpaceDb } from '@/data/sqlite'
import { SqliteStore, type Space } from '@/data/store'

const SPACE_KEY = 'finai:espaco'

export type Status = 'loading' | 'welcome' | 'ready' | 'error'

export type NewAction<R> = Omit<ActionSpec<R>, 'id' | 'origem'> & { id?: string; origem?: ActionSpec<R>['origem'] }

interface AppState {
  status: Status
  error: string | null
  space: Space
  snapshot: Snapshot
  /** Muda a cada gravação: as telas recalculam os números. */
  version: number
  /** A última ação gravada nesta sessão, para o aviso com "Desfazer". */
  lastAction: Acao | null
  boot: () => Promise<void>
  /** Abre um espaço. A demonstração é preenchida na primeira vez. */
  openSpace: (space: Space) => Promise<void>
  commit: <R>(spec: NewAction<R>) => Promise<Committed<R>>
  undo: (acaoId: string) => Promise<Acao>
  /** Aplica um backup na base pessoal (substitui tudo) e abre ela. */
  restorePersonal: (snapshot: Snapshot) => Promise<void>
  updateMeta: (patch: Partial<Meta>) => Promise<void>
  dismissLast: () => void
  /** Preferências do espaço aberto que não são registro financeiro (lista de desejos). Fora do backup. */
  kvGet: <T>(key: string) => Promise<T | undefined>
  kvSet: (key: string, value: unknown) => Promise<void>
}

let current: SqliteStore | null = null

function need(): SqliteStore {
  if (!current) throw new Error('Os dados ainda não abriram.')
  return current
}

async function openStore(space: Space): Promise<SqliteStore> {
  if (current?.space === space) return current
  const previous = current
  current = null
  await previous?.close().catch(() => undefined)
  current = await SqliteStore.open(await openSpaceDb(space), space)
  return current
}

function message(e: unknown): string {
  if (e instanceof IncompatibleDataError || e instanceof ConflictError) return e.message
  return e instanceof Error ? e.message : String(e)
}

export const useApp = create<AppState>((set, get) => {
  const publish = (store: SqliteStore, patch: Partial<AppState> = {}) =>
    set((st) => ({
      space: store.space,
      snapshot: store.snapshot,
      version: st.version + 1,
      status: store.space === 'pessoal' && store.isEmpty ? 'welcome' : 'ready',
      error: null,
      ...patch,
    }))

  return {
    status: 'loading',
    error: null,
    space: 'pessoal',
    snapshot: emptySnapshot(0),
    version: 0,
    lastAction: null,

    boot: async () => {
      try {
        const saved = await AsyncStorage.getItem(SPACE_KEY).catch(() => null)
        await get().openSpace(saved === 'demo' ? 'demo' : 'pessoal')
      } catch (e) {
        set({ status: 'error', error: message(e) })
      }
    },

    openSpace: async (space) => {
      const store = await openStore(space)
      if (space === 'demo' && store.isEmpty) await store.replaceAll(demoSnapshot(todayLocal(), Date.now()))
      await AsyncStorage.setItem(SPACE_KEY, space).catch(() => undefined)
      publish(store, { lastAction: null })
    },

    commit: async (spec) => {
      const store = need()
      const done = await store.commit({ origem: 'tela', ...spec, id: spec.id ?? newId() })
      publish(store, done.applied ? { lastAction: done.acao } : {})
      return done
    },

    undo: async (acaoId) => {
      const store = need()
      const acao = await store.undo(acaoId)
      publish(store, { lastAction: null })
      return acao
    },

    restorePersonal: async (snapshot) => {
      const store = await openStore('pessoal')
      await store.replaceAll(snapshot)
      await AsyncStorage.setItem(SPACE_KEY, 'pessoal').catch(() => undefined)
      publish(store, { lastAction: null })
    },

    updateMeta: async (patch) => {
      const store = need()
      await store.updateMeta(patch)
      publish(store)
    },

    dismissLast: () => set({ lastAction: null }),

    kvGet: (key) => need().kvGet(key),
    kvSet: (key, value) => need().kvSet(key, value),
  }
})

export { message as errorMessage }
