/// <reference types="jest" />
/**
 * O teste do Perfil sumia: sair do app para esperar por ele refazia o plano, e o plano cancelava
 * tudo o que estava agendado. Agora só os avisos do plano são trocados.
 */
const mockScheduled = new Map<string, unknown>()
jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  SchedulableTriggerInputTypes: { DATE: 'date', TIME_INTERVAL: 'timeInterval' },
  getPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: true })),
  getAllScheduledNotificationsAsync: jest.fn(async () => [...mockScheduled.keys()].map((identifier) => ({ identifier }))),
  cancelScheduledNotificationAsync: jest.fn(async (id: string) => { mockScheduled.delete(id) }),
  cancelAllScheduledNotificationsAsync: jest.fn(async () => mockScheduled.clear()),
  scheduleNotificationAsync: jest.fn(async (r: { identifier?: string }) => {
    const id = r.identifier ?? `auto-${mockScheduled.size}`
    mockScheduled.set(id, r)
    return id
  }),
}))
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }))
jest.mock('react-native', () => ({ Platform: { OS: 'ios' } }))
jest.mock('@react-native-async-storage/async-storage', () => {
  const m = new Map<string, string>()
  return { getItem: jest.fn(async (k: string) => m.get(k) ?? null), setItem: jest.fn(async (k: string, v: string) => { m.set(k, v) }) }
})

import { demoSnapshot } from '@data/demo'
import { DEFAULT_NOTIFY_PREFS } from '@domain/notify'

import { reschedule, sendTest } from '../notifications'

it('refazer o plano (ao sair do app) não cancela o teste; os avisos antigos do plano saem', async () => {
  const s = demoSnapshot('2026-12-02', 0)
  mockScheduled.set('aviso-velho', {})
  expect(await sendTest(s, false)).toBe(true)
  const test = [...mockScheduled.keys()].find((k) => k.startsWith('finai-teste-'))!
  await reschedule(s, { ...DEFAULT_NOTIFY_PREFS, ocultarValores: false }, new Date(2026, 11, 2, 10, 0))
  expect(mockScheduled.has(test)).toBe(true)
  expect(mockScheduled.has('aviso-velho')).toBe(false)
  await reschedule(null, null)
  expect(mockScheduled.has(test)).toBe(true)
})
