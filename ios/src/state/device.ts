/**
 * Preferências deste iPhone (Fase 10), fora do banco e do backup: o nome da saudação, o bloqueio,
 * as notificações e o backup automático. O nome fica só no aparelho e nunca entra em prompt de IA
 * (o agente não lê daqui).
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import { create } from 'zustand'

import { DEFAULT_NOTIFY_PREFS, type NotifyPrefs } from '@domain/notify'

import { cleanName } from './device-name'

const KEYS = {
  nome: 'finai:nome',
  bloqueio: 'finai:bloqueio',
  notificacoes: 'finai:notificacoes',
  backup: 'finai:backup-automatico',
  aoVivo: 'finai:atividade-ao-vivo',
} as const

/** Os tipos de aviso; "ocultarValores" sai do bloqueio e do "abrir com valores ocultos". */
export type NotifyChoices = Omit<NotifyPrefs, 'ocultarValores'> & { ligadas: boolean }

export const DEFAULT_CHOICES: NotifyChoices = {
  ligadas: false,
  vencimento: DEFAULT_NOTIFY_PREFS.vencimento,
  fatura: DEFAULT_NOTIFY_PREFS.fatura,
  foraDoPadrao: DEFAULT_NOTIFY_PREFS.foraDoPadrao,
  resumo: DEFAULT_NOTIFY_PREFS.resumo,
}

interface DeviceState {
  loaded: boolean
  nome: string
  bloqueio: boolean
  notificacoes: NotifyChoices
  backupAuto: boolean
  /** Fase 13: "Até o salário" e a fatura do dia na tela bloqueada e na Dynamic Island. */
  aoVivo: boolean
  /** O app está atrás da tela de bloqueio (ligado ao abrir, de novo depois de 60 s fora). */
  locked: boolean
  setLocked: (locked: boolean) => void
  load: () => Promise<void>
  setNome: (nome: string) => void
  setBloqueio: (on: boolean) => void
  setNotificacoes: (patch: Partial<NotifyChoices>) => void
  setBackupAuto: (on: boolean) => void
  setAoVivo: (on: boolean) => void
}

const save = (key: string, value: string) => void AsyncStorage.setItem(key, value).catch(() => undefined)

export { cleanName, firstName } from './device-name'

export const useDevice = create<DeviceState>((set, get) => ({
  loaded: false,
  nome: '',
  bloqueio: false,
  notificacoes: DEFAULT_CHOICES,
  // Ligado por padrão: a cópia diária é o que salva os dados se a renovação de 7 dias falhar.
  backupAuto: true,
  aoVivo: true,
  locked: false,
  setLocked: (locked) => set({ locked }),

  load: async () => {
    try {
      const entries = new Map(await AsyncStorage.multiGet(Object.values(KEYS)))
      let notificacoes = DEFAULT_CHOICES
      try {
        const raw = entries.get(KEYS.notificacoes)
        if (raw) notificacoes = { ...DEFAULT_CHOICES, ...(JSON.parse(raw) as Partial<NotifyChoices>) }
      } catch { /* preferência ilegível volta ao padrão */ }
      const bloqueio = entries.get(KEYS.bloqueio) === 'true'
      set({
        nome: entries.get(KEYS.nome) ?? '',
        bloqueio,
        locked: bloqueio,
        backupAuto: entries.get(KEYS.backup) !== 'false',
        aoVivo: entries.get(KEYS.aoVivo) !== 'false',
        notificacoes,
      })
    } catch { /* sem armazenamento: padrões */ }
    set({ loaded: true })
  },

  setNome: (nome) => {
    const clean = cleanName(nome)
    set({ nome: clean })
    save(KEYS.nome, clean)
  },
  setBloqueio: (on) => {
    set({ bloqueio: on })
    save(KEYS.bloqueio, String(on))
  },
  setNotificacoes: (patch) => {
    const next = { ...get().notificacoes, ...patch }
    set({ notificacoes: next })
    save(KEYS.notificacoes, JSON.stringify(next))
  },
  setBackupAuto: (on) => {
    set({ backupAuto: on })
    save(KEYS.backup, String(on))
  },
  setAoVivo: (on) => {
    set({ aoVivo: on })
    save(KEYS.aoVivo, String(on))
  },
}))
