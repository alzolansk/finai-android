import Constants from 'expo-constants'
import { router } from 'expo-router'
import { useEffect, useState } from 'react'
import { StyleSheet, Switch, View } from 'react-native'

import { brl } from '@domain/money'

import { Divider, Icon, icons, Panel, SectionHeader, Txt } from '@/components/base'
import { InnerScreen } from '@/components/chrome'
import { DataSettings } from '@/components/data-settings'
import { MotionPressable } from '@/components/motion'
import { loadKeys, onKeysChange } from '@/data/ai-keys'
import { useApp } from '@/state/app'
import { useTheme, type ThemePref } from '@/theme/theme'

const THEMES: { pref: ThemePref; label: string }[] = [
  { pref: 'system', label: 'Igual ao iPhone' },
  { pref: 'light', label: 'Claro' },
  { pref: 'dark', label: 'Escuro' },
]

export default function Perfil() {
  const { colors, pref, setPref, hideOnOpen, setHideOnOpen } = useTheme()
  const margin = useApp((state) => state.snapshot.meta.margemCentavos)
  const memories = useApp((state) => state.snapshot.memoria.length)
  const [providers, setProviders] = useState(0)
  useEffect(() => {
    const read = () => void loadKeys().then((k) => setProviders(Object.keys(k).length))
    read()
    return onKeysChange(read)
  }, [])
  return (
    <InnerScreen title="Perfil">
      <View>
        <SectionHeader title="Dinheiro" />
        <Panel style={{ paddingVertical: 4 }}>
          <MotionPressable accessibilityRole="button" onPress={() => router.push('/carteira')} style={styles.row}>
            <Icon name={icons.wallet} color={colors.iris} />
            <Txt style={{ flex: 1 }}>Contas e cartões</Txt>
            <Icon name={icons.chevron} color={colors.textSecondary} size={14} />
          </MotionPressable>
          <Divider />
          <View style={styles.row}>
            <Txt style={{ flex: 1 }}>Margem de segurança</Txt>
            <Txt t="support" color="textSecondary" financial style={{ flexShrink: 1 }}>{brl(margin)}</Txt>
          </View>
        </Panel>
      </View>

      <View>
        <SectionHeader title="Intelligence" />
        <Panel style={{ paddingVertical: 4 }}>
          <MotionPressable accessibilityRole="button" onPress={() => router.push('/ia')} style={styles.row}>
            <Icon name={icons.key} color={colors.iris} />
            <Txt style={{ flex: 1 }}>Provedores de IA</Txt>
            <Txt t="support" color="textSecondary">{providers === 0 ? 'Só no iPhone' : `${providers} com chave`}</Txt>
            <Icon name={icons.chevron} color={colors.textSecondary} size={14} />
          </MotionPressable>
          <Divider />
          <MotionPressable accessibilityRole="button" onPress={() => router.push('/memoria')} style={styles.row}>
            <Icon name={icons.memory} color={colors.iris} />
            <Txt style={{ flex: 1 }}>Sei sobre você</Txt>
            <Txt t="support" color="textSecondary">{memories}</Txt>
            <Icon name={icons.chevron} color={colors.textSecondary} size={14} />
          </MotionPressable>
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

      <View>
        <SectionHeader title="Privacidade" />
        <Panel style={{ paddingVertical: 6 }}>
          <View style={styles.row}>
            <Txt style={{ flex: 1 }}>Abrir com valores ocultos</Txt>
            <Switch accessibilityLabel="Abrir com valores ocultos" value={hideOnOpen} onValueChange={setHideOnOpen}
              trackColor={{ true: colors.iris, false: colors.borderSubtle }} ios_backgroundColor={colors.borderSubtle} />
          </View>
        </Panel>
      </View>

      <DataSettings />
      <Txt t="small" color="textSecondary">FinAI para iPhone · versão {Constants.expoConfig?.version ?? '—'}</Txt>
    </InnerScreen>
  )
}

const styles = StyleSheet.create({
  row: { minHeight: 44, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 10 },
})
