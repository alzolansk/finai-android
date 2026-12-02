/**
 * Notificações locais (`expo-notifications`, sem push remoto). O plano vem do motor
 * (`@domain/notify`: o que avisar, quando e com que texto); aqui só se pede a permissão, se agenda
 * no iOS e se abre a tela certa no toque.
 *
 * Sem rotina garantida em segundo plano, o app troca o agendamento inteiro toda vez que abre ou
 * sai. O que já passou da hora conta como entregue (um aviso por evento por dia).
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import * as Notifications from 'expo-notifications'
import { router, type Href } from 'expo-router'
import { useEffect } from 'react'
import { Platform } from 'react-native'

import { addDays, todayLocal, type ISODate } from '@domain/civil'
import { planNotifications, sampleNotification, type NotifyPrefs, type PlannedNotification } from '@domain/notify'
import type { Snapshot } from '@domain/types'

const PLAN_KEY = 'finai:notificacoes-plano'
const SENT_KEY = 'finai:notificacoes-entregues'
const TEST_PREFIX = 'finai-teste-'

export type Permission = 'granted' | 'denied' | 'undetermined' | 'unsupported'

const native = Platform.OS === 'ios' || Platform.OS === 'android'

if (native) {
  // O teste do Perfil aparece com o app aberto; os avisos agendados chegam com ele fechado.
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  })
}

export async function permission(ask = false): Promise<Permission> {
  if (!native) return 'unsupported'
  try {
    const current = await Notifications.getPermissionsAsync()
    if (current.granted || !ask) return current.granted ? 'granted' : current.canAskAgain ? 'undetermined' : 'denied'
    const asked = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } })
    return asked.granted ? 'granted' : 'denied'
  } catch {
    return 'unsupported'
  }
}

interface Stored { event: string; date: ISODate; at: number }

function minutesNow(now: Date) {
  return now.getHours() * 60 + now.getMinutes()
}

function whenOf(n: PlannedNotification): Date {
  const [y, m, d] = n.date.split('-').map(Number)
  return new Date(y, m - 1, d, Math.floor(n.minutes / 60), n.minutes % 60)
}

async function readJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

/**
 * Troca o agendamento pelo plano de agora. `prefs` nulo (desligadas, demonstração ou sem
 * permissão) só cancela. Devolve o plano agendado.
 */
export async function reschedule(s: Snapshot | null, prefs: NotifyPrefs | null, now = new Date()): Promise<PlannedNotification[]> {
  if (!native) return []
  try {
    // O que estava agendado e já passou da hora foi entregue: o mesmo evento não volta no mesmo dia.
    const previous = await readJson<Stored[]>(PLAN_KEY, [])
    const sent = await readJson<Record<string, ISODate>>(SENT_KEY, {})
    for (const p of previous) if (p.at <= now.getTime()) sent[p.event] = p.date
    const today = todayLocal(now)
    const oldest = addDays(today, -14)
    for (const [k, d] of Object.entries(sent)) if (d < oldest) delete sent[k]
    await AsyncStorage.setItem(SENT_KEY, JSON.stringify(sent))

    // Só o plano é trocado: o teste do Perfil continua agendado. Cancelar tudo matava o teste
    // quando a pessoa saía do app para esperar por ele (sair refaz o plano).
    const scheduled = await Notifications.getAllScheduledNotificationsAsync()
    for (const r of scheduled) {
      if (!r.identifier.startsWith(TEST_PREFIX)) await Notifications.cancelScheduledNotificationAsync(r.identifier)
    }
    if (!s || !prefs || (await permission(false)) !== 'granted') {
      await AsyncStorage.setItem(PLAN_KEY, '[]')
      return []
    }
    const plan = planNotifications(s, { today, nowMinutes: minutesNow(now), prefs, sent })
    const stored: Stored[] = []
    for (const n of plan) {
      const at = whenOf(n)
      if (at.getTime() <= now.getTime()) continue
      await Notifications.scheduleNotificationAsync({
        identifier: n.id,
        content: { title: n.title, subtitle: n.subtitle, body: n.body, data: { url: n.route }, sound: false },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at },
      })
      stored.push({ event: n.event, date: n.date, at: at.getTime() })
    }
    await AsyncStorage.setItem(PLAN_KEY, JSON.stringify(stored))
    return plan
  } catch {
    // Notificação é conveniência: um erro do sistema não pode atrapalhar o app.
    return []
  }
}

/** "Mandar um teste": chega em 5 s, com o app aberto ou fechado. */
export async function sendTest(s: Snapshot, hide: boolean): Promise<boolean> {
  if ((await permission(true)) !== 'granted') return false
  const text = sampleNotification(s, todayLocal(), hide)
  await Notifications.scheduleNotificationAsync({
    identifier: `${TEST_PREFIX}${Date.now()}`,
    content: { ...text, data: { url: '/perfil' } },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 5 },
  })
  return true
}

function open(response: Notifications.NotificationResponse | null) {
  const url = response?.notification.request.content.data?.url
  if (typeof url === 'string' && url.startsWith('/')) router.push(url as Href)
}

/** O toque na notificação abre a tela dela (com o app fechado ou aberto). */
export function useNotificationRouting(ready: boolean) {
  useEffect(() => {
    if (!native || !ready) return
    void Notifications.getLastNotificationResponseAsync().then((r) => {
      if (r) {
        open(r)
        void Notifications.clearLastNotificationResponseAsync().catch(() => undefined)
      }
    }).catch(() => undefined)
    const sub = Notifications.addNotificationResponseReceivedListener(open)
    return () => sub.remove()
  }, [ready])
}
