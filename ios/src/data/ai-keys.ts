/**
 * As chaves de IA do iPhone: uma por provedor, no Keychain (`expo-secure-store`), digitadas pela
 * pessoa. Nunca entram no backup, no SQLite nem em log. Provedor com chave entra no roteador, na
 * ordem fixa do Android; cada um com o modelo gratuito fixado (`PROVIDERS` do agente).
 *
 * No navegador (só a prévia do Expo, sem Keychain) a chave fica no armazenamento da página.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'

import { httpProvider, PROVIDER_ORDER, routedProvider, type ChatProvider } from '@agent/provider'
import { todayLocal } from '@domain/civil'

import { appleProvider } from '@/data/apple-ai'

export type CloudProvider = (typeof PROVIDER_ORDER)[number]
export type AiKeys = Partial<Record<CloudProvider, string>>

const keyName = (id: CloudProvider) => `finai.ia.chave.${id}`
const EXHAUSTED_KEY = 'finai:ia:esgotado'
const web = Platform.OS === 'web'

async function read(name: string): Promise<string | null> {
  if (web) return AsyncStorage.getItem(name).catch(() => null)
  return SecureStore.getItemAsync(name).catch(() => null)
}

async function write(name: string, value: string | null): Promise<void> {
  if (web) {
    await (value == null ? AsyncStorage.removeItem(name) : AsyncStorage.setItem(name, value))
    return
  }
  if (value == null) await SecureStore.deleteItemAsync(name)
  // Só com o aparelho desbloqueado e sem ir para outro iPhone pelo backup.
  else await SecureStore.setItemAsync(name, value, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY })
}

let cache: AiKeys | null = null
const listeners = new Set<() => void>()

export async function loadKeys(): Promise<AiKeys> {
  if (cache) return cache
  const out: AiKeys = {}
  for (const id of PROVIDER_ORDER) {
    const v = await read(keyName(id))
    if (v?.trim()) out[id] = v.trim()
  }
  cache = out
  return out
}

export async function saveKey(id: CloudProvider, key: string | null): Promise<void> {
  const value = key?.trim() || null
  await write(keyName(id), value)
  const next = { ...(await loadKeys()) }
  if (value) next[id] = value
  else delete next[id]
  cache = next
  // Chave nova: o provedor volta a valer hoje, mesmo se a anterior tinha esgotado a cota.
  exhausted.delete(id)
  void persistExhausted()
  for (const fn of listeners) fn()
}

export function onKeysChange(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** Mostra só o começo e o fim da chave ("AIza…9f3c"), para reconhecer qual está salva. */
export const maskKey = (key: string) => (key.length <= 8 ? '••••' : `${key.slice(0, 4)}…${key.slice(-4)}`)

// ── cota esgotada hoje (como o `ProviderUsageStore` do Android) ─────────

const exhausted = new Map<string, string>()
let exhaustedLoaded = false

async function loadExhausted() {
  if (exhaustedLoaded) return
  exhaustedLoaded = true
  const raw = await AsyncStorage.getItem(EXHAUSTED_KEY).catch(() => null)
  try {
    for (const [id, day] of Object.entries(raw ? (JSON.parse(raw) as Record<string, string>) : {})) exhausted.set(id, day)
  } catch { /* lista estragada: recomeça */ }
}

async function persistExhausted() {
  await AsyncStorage.setItem(EXHAUSTED_KEY, JSON.stringify(Object.fromEntries(exhausted))).catch(() => undefined)
}

/** O roteador com o modelo do aparelho e os provedores que têm chave, ou nulo (o agente usa a interpretação local). */
export async function chatProvider(): Promise<ChatProvider | null> {
  const keys = await loadKeys()
  await loadExhausted()
  const cloud = PROVIDER_ORDER.flatMap((id) => {
    const p = keys[id] ? httpProvider({ provedor: id, chave: keys[id]!, baseUrl: '', modelo: '' }) : null
    return p ? [{ id: id as string, provider: p }] : []
  })
  // Fase 12: o modelo da Apple no aparelho vem primeiro; a nuvem fica para quando ele falha.
  const apple = await appleProvider()
  const entries = apple ? [{ id: 'apple', provider: apple }, ...cloud] : cloud
  return routedProvider(entries, {
    isExhausted: (id) => exhausted.get(id) === todayLocal(),
    markExhausted: (id) => {
      exhausted.set(id, todayLocal())
      void persistExhausted()
    },
  })
}

/** "Testar": uma chamada só deste provedor, sem roteador e sem nenhum dado seu no pedido. */
export async function testKey(id: CloudProvider, key: string): Promise<string> {
  const p = httpProvider({ provedor: id, chave: key.trim(), baseUrl: '', modelo: '' })
  if (!p) return 'Digite a chave primeiro.'
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 50_000)
  try {
    await p.complete([{ role: 'system', content: 'Responda apenas: ok' }, { role: 'user', content: 'ok?' }], controller.signal)
    return 'A chave funciona.'
  } catch (e) {
    return (e as Error).message
  } finally {
    clearTimeout(timer)
  }
}
