/**
 * Perfil (Fase 10): nome, dinheiro (contas e cartões, renda, margem − / +, categorias e
 * orçamentos), Intelligence, segurança (Face ID e valores ocultos), notificações, aparência e
 * os dados (backup, backup automático, CSV, histórico). O nome fica só neste iPhone.
 */
import Constants from 'expo-constants'
import { router } from 'expo-router'
import { useEffect, useState } from 'react'
import { StyleSheet, Switch, TextInput, View } from 'react-native'

import { currentIncome, incomeSummary } from '@domain/income'
import { brl, brlSpoken } from '@domain/money'

import { Divider, Icon, icons, Panel, SectionHeader, symbol, Txt, type IconName } from '@/components/base'
import { InnerScreen } from '@/components/chrome'
import { DataSettings } from '@/components/data-settings'
import { Notice } from '@/components/form'
import { MotionPressable } from '@/components/motion'
import { loadKeys, onKeysChange } from '@/data/ai-keys'
import { authSupport, unlock } from '@/data/auth'
import { listCopies } from '@/data/auto-backup'
import { useApp } from '@/state/app'
import { useDevice } from '@/state/device'
import { useToday } from '@/state/finance'
import { useTheme, type ThemePref } from '@/theme/theme'
import { maxFontSizeMultiplier, radius, type } from '@/theme/type'

const THEMES: { pref: ThemePref; label: string }[] = [
  { pref: 'system', label: 'Igual ao iPhone' },
  { pref: 'light', label: 'Claro' },
  { pref: 'dark', label: 'Escuro' },
]

const MARGIN_STEP = 5_000
const MARGIN_MAX = 1_000_000

const extra = {
  income: symbol('arrow.down.circle', 'south'),
  shield: symbol('shield', 'shield'),
  tag: symbol('tag', 'sell'),
  bell: symbol('bell', 'notifications'),
  lock: symbol('faceid', 'lock'),
  archive: symbol('archivebox', 'inventory_2'),
  minus: symbol('minus', 'remove'),
}

function LinkRow({ icon, label, value, onPress, hint }: { icon: IconName; label: string; value?: string; onPress: () => void; hint?: string }) {
  const { colors } = useTheme()
  return (
    <MotionPressable accessibilityRole="button" accessibilityLabel={value ? `${label}, ${value}` : label} accessibilityHint={hint}
      onPress={onPress} style={styles.row}>
      <Icon name={icon} color={colors.iris} />
      <Txt style={{ flex: 1 }}>{label}</Txt>
      {value ? <Txt t="support" color="textSecondary" numberOfLines={1} style={{ flexShrink: 1, maxWidth: '55%', textAlign: 'right' }}>{value}</Txt> : null}
      <Icon name={icons.chevron} color={colors.textSecondary} size={14} />
    </MotionPressable>
  )
}

function SwitchRow({ label, detail, value, onChange }: { label: string; detail?: string; value: boolean; onChange: (v: boolean) => void }) {
  const { colors } = useTheme()
  return (
    <View style={styles.row}>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt>{label}</Txt>
        {detail ? <Txt t="small" color="textMuted">{detail}</Txt> : null}
      </View>
      <Switch accessibilityLabel={label} accessibilityHint={detail} value={value} onValueChange={onChange}
        trackColor={{ true: colors.iris, false: colors.borderSubtle }} ios_backgroundColor={colors.borderSubtle} />
    </View>
  )
}

function Stepper({ label, onPress, icon, disabled }: { label: string; onPress: () => void; icon: IconName; disabled?: boolean }) {
  const { colors } = useTheme()
  return (
    <MotionPressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled}
      onPress={onPress} style={[styles.step, { backgroundColor: colors.surfaceMuted, opacity: disabled ? 0.45 : 1 }]}>
      <Icon name={icon} size={18} color={colors.iris} />
    </MotionPressable>
  )
}

export default function Perfil() {
  const { colors, pref, setPref, hideOnOpen, setHideOnOpen, valuesHidden } = useTheme()
  const snapshot = useApp((state) => state.snapshot)
  const space = useApp((state) => state.space)
  const today = useToday()
  const margin = snapshot.meta.margemCentavos
  const memories = snapshot.memoria.length
  const device = useDevice()
  const [nome, setNome] = useState(device.nome)
  const [providers, setProviders] = useState(0)
  const [lockNote, setLockNote] = useState<string | null>(null)
  const [lockLabel, setLockLabel] = useState('Face ID')
  const income = currentIncome(snapshot.transacoes, today)
  const copies = listCopies()
  const limits = snapshot.orcamentos.filter((o) => o.mesReferencia === today.slice(0, 7)).length

  useEffect(() => {
    const read = () => void loadKeys().then((k) => setProviders(Object.keys(k).length))
    read()
    void authSupport().then((s) => setLockLabel(s.label))
    return onKeysChange(read)
  }, [])

  const setMargin = (cents: number) => void useApp.getState().updateMeta({ margemCentavos: Math.min(MARGIN_MAX, Math.max(0, cents)) })

  const toggleLock = async (on: boolean) => {
    setLockNote(null)
    if (!on) return device.setBloqueio(false)
    // Só liga depois de um desbloqueio que funcionou: assim ninguém fica preso fora do app.
    const r = await unlock('Ligar o bloqueio do FinAI')
    if (r === 'ok') device.setBloqueio(true)
    else if (r === 'sem-senha') setLockNote('Este iPhone não tem código nem Face ID. Defina um código em Ajustes › Face ID e Código para ligar o bloqueio.')
    else setLockNote('O bloqueio não foi ligado: o desbloqueio foi cancelado.')
  }

  const n = device.notificacoes
  const kinds = [n.vencimento, n.fatura, n.foraDoPadrao, n.resumo].filter(Boolean).length

  return (
    <InnerScreen title="Perfil">
      <Panel style={styles.who}>
        <View style={[styles.avatar, { backgroundColor: colors.irisSoft }]} accessible={false}>
          <Txt t="title" color="iris">{(device.nome.trim()[0] ?? '·').toUpperCase()}</Txt>
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Txt t="smallStrong" color="textSecondary">Seu nome</Txt>
          <TextInput value={nome} onChangeText={setNome} onEndEditing={() => device.setNome(nome)} onBlur={() => device.setNome(nome)}
            placeholder="Como quer ser chamado" placeholderTextColor={colors.textDisabled} maxLength={40} returnKeyType="done"
            accessibilityLabel="Seu nome" accessibilityHint="Aparece na saudação do Início. Fica só neste iPhone e nunca vai para a IA."
            autoCorrect={false} autoCapitalize="words" textContentType="givenName" maxFontSizeMultiplier={maxFontSizeMultiplier}
            style={[type.body, styles.input, { backgroundColor: colors.surfaceMuted, color: colors.textPrimary }]} />
          <Txt t="small" color="textMuted">Fica só neste iPhone e nunca vai para a IA.</Txt>
        </View>
      </Panel>

      <View>
        <SectionHeader title="Dinheiro" />
        <Panel style={{ paddingVertical: 4 }}>
          <LinkRow icon={icons.wallet} label="Contas e cartões" onPress={() => router.push('/carteira')} />
          <Divider />
          <LinkRow icon={extra.income} label="Renda"
            value={income ? (valuesHidden ? incomeSummary(income) : `${brl(income.totalCents)} · ${incomeSummary(income)}`) : 'Cadastrar'}
            onPress={() => router.push('/renda')} />
          <Divider />
          <LinkRow icon={extra.tag} label="Categorias e orçamentos" value={limits ? `${limits} com limite` : undefined} onPress={() => router.push('/categorias')} />
          <Divider />
          <View style={styles.row} accessibilityRole="adjustable" accessibilityLabel="Margem de segurança"
            accessibilityValue={{ text: valuesHidden ? 'valor oculto' : brlSpoken(margin) }}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
            onAccessibilityAction={(e) => setMargin(margin + (e.nativeEvent.actionName === 'increment' ? MARGIN_STEP : -MARGIN_STEP))}>
            <Icon name={extra.shield} color={colors.iris} />
            <View style={{ flex: 1, gap: 2 }}>
              <Txt>Margem de segurança</Txt>
              <Txt t="small" color="textMuted">Fica fora do livre.</Txt>
            </View>
            <Stepper label="Diminuir a margem em 50 reais" icon={extra.minus} disabled={margin <= 0} onPress={() => setMargin(margin - MARGIN_STEP)} />
            <Txt t="bodyStrong" financial style={{ minWidth: 76, textAlign: 'center' }}>{brl(margin).replace(',00', '')}</Txt>
            <Stepper label="Aumentar a margem em 50 reais" icon={icons.plus} disabled={margin >= MARGIN_MAX} onPress={() => setMargin(margin + MARGIN_STEP)} />
          </View>
        </Panel>
      </View>

      <View>
        <SectionHeader title="Intelligence" />
        <Panel style={{ paddingVertical: 4 }}>
          <LinkRow icon={icons.key} label="Provedores de IA" value={providers === 0 ? 'Só no iPhone' : `${providers} com chave`} onPress={() => router.push('/ia')} />
          <Divider />
          <LinkRow icon={icons.memory} label="Sei sobre você" value={String(memories)} onPress={() => router.push('/memoria')} />
        </Panel>
      </View>

      <View>
        <SectionHeader title="Segurança" />
        <Panel style={{ paddingVertical: 4 }}>
          <SwitchRow label={`Bloquear com ${lockLabel}`} detail="Pede ao abrir e depois de 1 minuto fora do app. As notificações deixam de mostrar valores."
            value={device.bloqueio} onChange={(v) => void toggleLock(v)} />
          <Divider />
          <SwitchRow label="Abrir com valores ocultos" detail="O olho do Início mostra os valores quando você quiser." value={hideOnOpen} onChange={setHideOnOpen} />
        </Panel>
        {lockNote ? <View style={{ marginTop: 8 }}><Notice tone="warn" text={lockNote} /></View> : null}
      </View>

      <View>
        <SectionHeader title="Avisos" />
        <Panel style={{ paddingVertical: 4 }}>
          <LinkRow icon={extra.bell} label="Notificações" value={n.ligadas ? `Ligadas · ${kinds} de 4` : 'Desligadas'} onPress={() => router.push('/notificacoes')} />
          <Divider />
          <LinkRow icon={extra.archive} label="Backup automático"
            value={!device.backupAuto ? 'Desligado' : space === 'demo' ? 'Só na base pessoal' : copies[0] ? `Última: ${copies[0].date.slice(8, 10)}/${copies[0].date.slice(5, 7)}` : 'Ligado'}
            onPress={() => router.push('/backups')} />
        </Panel>
      </View>

      <View>
        <SectionHeader title="No iPhone" />
        <Panel style={{ paddingVertical: 4 }}>
          <LinkRow icon={icons.import} label="Importar fatura ou extrato" onPress={() => router.push('/importar')} />
          <Divider />
          <LinkRow icon={icons.widget} label="Widgets, Siri e relógio" onPress={() => router.push('/ecossistema')} />
        </Panel>
      </View>

      <View>
        <SectionHeader title="Aparência" />
        <Panel style={{ paddingVertical: 4 }}>
          {THEMES.map(({ pref: option, label }, index) => (
            <View key={option}>
              {index > 0 ? <Divider /> : null}
              <MotionPressable accessibilityRole="radio" aria-checked={pref === option}
                onPress={() => setPref(option)} feedback="selection" style={styles.row}>
                <Txt style={{ flex: 1 }}>{label}</Txt>
                {pref === option ? <Icon name={icons.check} size={18} color={colors.iris} /> : null}
              </MotionPressable>
            </View>
          ))}
        </Panel>
      </View>

      <DataSettings />
      <Txt t="small" color="textSecondary">FinAI para iPhone · versão {Constants.expoConfig?.version ?? '—'}</Txt>
    </InnerScreen>
  )
}

const styles = StyleSheet.create({
  row: { minHeight: 48, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 10 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  input: { minHeight: 44, borderRadius: radius.sm, paddingHorizontal: 12, paddingVertical: 8 },
  step: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
})
