import Constants from 'expo-constants'
import { Pressable, StyleSheet, View } from 'react-native'

import { Divider, Icon, icons, Panel, SectionHeader, Txt } from '@/components/base'
import { InnerScreen } from '@/components/chrome'
import { DataSettings } from '@/components/data-settings'
import { useColors, useTheme, type ThemePref } from '@/theme/theme'

const OPTIONS: { pref: ThemePref; label: string; hint: string }[] = [
  { pref: 'system', label: 'Igual ao iPhone', hint: 'Segue o modo claro ou escuro do sistema' },
  { pref: 'light', label: 'Claro', hint: 'Sempre claro' },
  { pref: 'dark', label: 'Escuro', hint: 'Sempre escuro' },
]

/** Configurações: o único lugar com a escolha de tema (regra do projeto) e os seus dados. */
export default function Configuracoes() {
  const { pref, setPref } = useTheme()
  const c = useColors()
  return (
    <InnerScreen title="Configurações">
      <View>
        <SectionHeader title="Aparência" />
        <Panel style={{ paddingVertical: 4 }}>
          {OPTIONS.map((o, i) => (
            <View key={o.pref}>
              {i > 0 ? <Divider /> : null}
              <Pressable accessibilityRole="radio" accessibilityState={{ checked: pref === o.pref }} onPress={() => setPref(o.pref)}
                style={({ pressed }) => [styles.option, { opacity: pressed ? 0.6 : 1 }]}>
                <View style={{ flex: 1 }}>
                  <Txt t="body">{o.label}</Txt>
                  <Txt t="small" color="textMuted">{o.hint}</Txt>
                </View>
                {pref === o.pref ? <Icon name={icons.check} size={18} color={c.emeraldDark} /> : null}
              </Pressable>
            </View>
          ))}
        </Panel>
      </View>
      <DataSettings />
      <View>
        <SectionHeader title="Sobre" />
        <Panel>
          <Txt t="body">FinAI para iPhone · versão {Constants.expoConfig?.version ?? '—'}</Txt>
          <Txt t="small" color="textMuted" style={{ marginTop: 4 }}>Seus dados ficam neste iPhone (SQLite). Nenhum dado financeiro sai sem você exportar.</Txt>
        </Panel>
      </View>
    </InnerScreen>
  )
}

const styles = StyleSheet.create({
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 8 },
})
