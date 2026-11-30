import Constants from 'expo-constants'
import { router } from 'expo-router'
import { StyleSheet, Switch, View } from 'react-native'

import { brl } from '@domain/money'

import { Divider, Icon, icons, Panel, SectionHeader, Txt } from '@/components/base'
import { TabScreen } from '@/components/chrome'
import { DataSettings } from '@/components/data-settings'
import { MotionPressable } from '@/components/motion'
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
  return (
    <TabScreen title="Perfil">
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
    </TabScreen>
  )
}

const styles = StyleSheet.create({
  row: { minHeight: 44, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 10 },
})
