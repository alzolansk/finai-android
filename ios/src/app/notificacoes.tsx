/**
 * Perfil › Notificações (Fase 10): ligar (pede a permissão do iOS), escolher os tipos, ver o que
 * está agendado e mandar um teste. As regras anti-ruído do design estão no motor
 * (`@domain/notify`) e aparecem escritas aqui, para a pessoa saber o que esperar.
 */
import { useEffect, useMemo, useState } from 'react'
import { Linking, Platform, StyleSheet, Switch, View } from 'react-native'

import { dayMonthLong, weekday } from '@domain/civil'
import { planNotifications, timeLabel } from '@domain/notify'

import { Button, Divider, Panel, SectionHeader, Txt } from '@/components/base'
import { Notice } from '@/components/form'
import { Sheet } from '@/components/sheet'
import { permission, sendTest, type Permission } from '@/data/notifications'
import { useApp } from '@/state/app'
import { useDevice, type NotifyChoices } from '@/state/device'
import { useFinance } from '@/state/finance'
import { useTheme } from '@/theme/theme'

const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

const KINDS: { key: keyof Omit<NotifyChoices, 'ligadas'>; label: string; detail: string }[] = [
  { key: 'vencimento', label: 'Contas a vencer', detail: 'Na véspera às 19h e no dia às 9h. Contas do mesmo dia chegam juntas.' },
  { key: 'fatura', label: 'Fatura fechada', detail: 'No dia seguinte ao fechamento, com o total e o vencimento.' },
  { key: 'foraDoPadrao', label: 'Gasto fora do padrão', detail: 'Limite perto do fim, falta prevista e novidade no seu gasto.' },
  { key: 'resumo', label: 'Resumo de domingo', detail: 'Às 18h: os compromissos da semana que vem e o livre.' },
]

export default function Notificacoes() {
  const { colors, hideOnOpen } = useTheme()
  const { snapshot, today } = useFinance()
  const space = useApp((s) => s.space)
  const device = useDevice()
  const choices = device.notificacoes
  const [perm, setPerm] = useState<Permission>('undetermined')
  const [msg, setMsg] = useState<{ text: string; tone: 'info' | 'warn' } | null>(null)
  const hide = device.bloqueio || hideOnOpen

  useEffect(() => { void permission(false).then(setPerm) }, [])

  const upcoming = useMemo(() => {
    if (!choices.ligadas) return []
    const now = new Date()
    return planNotifications(snapshot, {
      today, nowMinutes: now.getHours() * 60 + now.getMinutes(),
      prefs: { vencimento: choices.vencimento, fatura: choices.fatura, foraDoPadrao: choices.foraDoPadrao, resumo: choices.resumo, ocultarValores: hide },
    }).slice(0, 6)
  }, [choices, snapshot, today, hide])

  const turnOn = async (on: boolean) => {
    setMsg(null)
    if (!on) return device.setNotificacoes({ ligadas: false })
    const p = await permission(true)
    setPerm(p)
    if (p === 'granted') device.setNotificacoes({ ligadas: true })
    else if (p === 'unsupported') {
      device.setNotificacoes({ ligadas: true })
      setMsg({ tone: 'info', text: 'Neste navegador as notificações não chegam; no iPhone elas são agendadas quando o app abre ou sai.' })
    } else setMsg({ tone: 'warn', text: 'O iPhone não deixou. Ative em Ajustes › Notificações › FinAI (no Expo Go, em Ajustes › Notificações › Expo Go).' })
  }

  const test = async () => {
    setMsg(null)
    const ok = await sendTest(snapshot, hide)
    setMsg(ok ? { tone: 'info', text: 'Teste agendado: chega em 5 segundos. Pode sair do app para ver na tela bloqueada.' }
      : { tone: 'warn', text: 'Sem permissão para notificar. Ative em Ajustes › Notificações.' })
  }

  return (
    <Sheet title="Notificações" size="large">
      <Panel style={{ paddingVertical: 4 }}>
        <View style={styles.row}>
          <View style={{ flex: 1, gap: 2 }}>
            <Txt t="bodyStrong">Avisar neste iPhone</Txt>
            <Txt t="small" color="textMuted">Notificações locais: nada sai do aparelho.</Txt>
          </View>
          <Switch accessibilityLabel="Avisar neste iPhone" value={choices.ligadas} onValueChange={(v) => void turnOn(v)}
            trackColor={{ true: colors.iris, false: colors.borderSubtle }} ios_backgroundColor={colors.borderSubtle} />
        </View>
        {KINDS.map((k) => (
          <View key={k.key}>
            <Divider />
            <View style={[styles.row, { opacity: choices.ligadas ? 1 : 0.5 }]}>
              <View style={{ flex: 1, gap: 2 }}>
                <Txt>{k.label}</Txt>
                <Txt t="small" color="textMuted">{k.detail}</Txt>
              </View>
              <Switch accessibilityLabel={k.label} accessibilityHint={k.detail} disabled={!choices.ligadas} value={choices[k.key]}
                onValueChange={(v) => device.setNotificacoes({ [k.key]: v })}
                trackColor={{ true: colors.iris, false: colors.borderSubtle }} ios_backgroundColor={colors.borderSubtle} />
            </View>
          </View>
        ))}
      </Panel>

      <Panel style={{ gap: 6 }}>
        <Txt t="smallStrong" color="textSecondary">Para não virar ruído</Txt>
        <Txt t="small" color="textSecondary">• Só das 9h às 21h.</Txt>
        <Txt t="small" color="textSecondary">• No máximo 2 por dia, fora os vencimentos.</Txt>
        <Txt t="small" color="textSecondary">• Um aviso por assunto por dia, sempre com o efeito no livre.</Txt>
        <Txt t="small" color="textSecondary">• {hide ? 'Com o bloqueio ou os valores ocultos ligados, sem valores na tela bloqueada.' : 'Com o bloqueio ou os valores ocultos ligados, os valores somem da notificação.'}</Txt>
        {space === 'demo' ? <Txt t="small" color="warning">Na demonstração nada é agendado; volte à base pessoal.</Txt> : null}
      </Panel>

      {perm === 'denied' ? (
        <>
          <Notice tone="warn" text="As notificações do FinAI estão desligadas nos Ajustes do iPhone." />
          {Platform.OS === 'ios' ? <Button label="Abrir Ajustes" onPress={() => void Linking.openSettings()} /> : null}
        </>
      ) : null}
      {msg ? <Notice tone={msg.tone} text={msg.text} /> : null}

      {choices.ligadas ? (
        <View>
          <SectionHeader title="Próximas" />
          <Panel style={{ paddingVertical: 2 }}>
            {upcoming.length === 0 ? <Txt t="support" color="textMuted" style={{ paddingVertical: 12 }}>Nada para avisar nos próximos 7 dias.</Txt> : null}
            {upcoming.map((n, i) => (
              <View key={n.id}>
                {i > 0 ? <Divider /> : null}
                <View style={{ paddingVertical: 10, gap: 2 }}>
                  <Txt t="small" color="textSecondary">{WEEKDAYS[weekday(n.date)]}, {dayMonthLong(n.date)} às {timeLabel(n.minutes)} · {n.subtitle}</Txt>
                  <Txt t="bodyStrong">{n.title}</Txt>
                  {n.body ? <Txt t="small" color="textSecondary" financial>{n.body}</Txt> : null}
                </View>
              </View>
            ))}
          </Panel>
        </View>
      ) : null}

      <Button label="Mandar um teste" onPress={() => void test()} />
    </Sheet>
  )
}

const styles = StyleSheet.create({
  row: { minHeight: 52, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 10 },
})
