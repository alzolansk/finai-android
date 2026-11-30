import { StyleSheet, View } from 'react-native'

import { amountKeyRows, type AmountKey } from '@/components/amount-entry'
import { Icon, icons, Txt } from '@/components/base'
import { MotionPressable } from '@/components/motion'
import { useColors, useTheme } from '@/theme/theme'
import { radius, space } from '@/theme/type'

export function AmountKeys({ onKey }: { onKey: (key: AmountKey) => void }) {
  const c = useColors()
  const { valuesHidden } = useTheme()
  return (
    <View accessibilityLabel="Teclado de valor, centavos primeiro"
      accessibilityElementsHidden={valuesHidden} importantForAccessibility={valuesHidden ? 'no-hide-descendants' : undefined}
      style={{ gap: space.chip }}>
      {amountKeyRows.map((row) => (
        <View key={row[0]} style={styles.row}>
          {row.map((key) => (
            <MotionPressable key={key} accessibilityRole="button" accessibilityLabel={key === 'erase' ? 'Apagar dígito' : key}
              feedback="key" disabled={valuesHidden} onPress={() => onKey(key)}
              style={[styles.key, { backgroundColor: c.surfaceMuted, opacity: valuesHidden ? 0.45 : 1 }]}>
              {key === 'erase' ? <Icon name={icons.erase} size={23} color={c.textPrimary} /> : <Txt t="subtitle">{key}</Txt>}
            </MotionPressable>
          ))}
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.chip },
  key: { flex: 1, minHeight: 48, padding: 7, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
})
