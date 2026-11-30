import { StyleSheet, View } from 'react-native'

import { Txt } from '@/components/base'
import { MotionPressable } from '@/components/motion'
import { useColors } from '@/theme/theme'
import { radius, space } from '@/theme/type'

export function Choices<T extends string>({ label, options, selected, onChange, segmented = false }: {
  label: string; options: readonly T[]; selected: T; onChange: (value: T) => void; segmented?: boolean
}) {
  const c = useColors()
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[
      styles.group, segmented && { backgroundColor: c.surfaceMuted, borderRadius: radius.md, padding: 4, gap: 4 },
    ]}>
      {options.map((option) => {
        const active = option === selected
        return (
          <MotionPressable key={option} accessibilityRole="radio" aria-checked={active}
            feedback="selection" onPress={() => onChange(option)}
            style={[styles.chip, segmented && { flexGrow: 1 }, {
              backgroundColor: active ? (segmented ? c.surface : c.irisSoft) : segmented ? 'transparent' : c.surfaceMuted,
            }]}>
            <Txt t="button" color={active ? 'iris' : 'textSecondary'}>{option}</Txt>
          </MotionPressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  group: { flexDirection: 'row', flexWrap: 'wrap', gap: space.chip },
  chip: { minHeight: 44, paddingHorizontal: 12, paddingVertical: 6, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
})
