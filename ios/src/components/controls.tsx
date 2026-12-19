import { ScrollView, StyleSheet, View } from 'react-native'

import { Txt } from '@/components/base'
import { MotionPressable } from '@/components/motion'
import { useColors } from '@/theme/theme'
import { radius, space } from '@/theme/type'

export function Choices<T extends string>({ label, options, selected, onChange, segmented = false, scroll = false }: {
  label: string; options: readonly T[]; selected: T; onChange: (value: T) => void; segmented?: boolean
  /** Uma linha só, rolando de lado, em vez de quebrar em duas (o período das Transações). */
  scroll?: boolean
}) {
  const c = useColors()
  const group = (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[
      styles.group, scroll && { flexWrap: 'nowrap' }, segmented && { backgroundColor: c.surfaceMuted, borderRadius: radius.md, padding: 3, gap: 3 },
    ]}>
      {options.map((option) => {
        const active = option === selected
        return (
          <MotionPressable key={option} accessibilityRole="radio" aria-checked={active}
            feedback="selection" hitSlop={4} onPress={() => onChange(option)}
            style={[styles.chip, segmented ? { flexGrow: 1 } : { borderRadius: radius.pill }, {
              backgroundColor: active ? (segmented ? c.surface : c.irisSoft) : segmented ? 'transparent' : c.surfaceMuted,
            }]}>
            <Txt t="button" color={active ? 'iris' : 'textSecondary'}>{option}</Txt>
          </MotionPressable>
        )
      })}
    </View>
  )
  if (!scroll) return group
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space.screen }}
      contentContainerStyle={{ paddingHorizontal: space.screen }}>
      {group}
    </ScrollView>
  )
}

/** Várias escolhas ao mesmo tempo (categorias do vale-refeição). */
export function MultiChoices({ label, options, selected, onChange }: {
  label: string; options: readonly string[]; selected: readonly string[]; onChange: (value: string[]) => void
}) {
  const c = useColors()
  return (
    <View accessibilityLabel={label} style={styles.group}>
      {options.map((option) => {
        const active = selected.includes(option)
        return (
          <MotionPressable key={option} accessibilityRole="checkbox" aria-checked={active} feedback="selection"
            onPress={() => onChange(active ? selected.filter((x) => x !== option) : [...selected, option])}
            style={[styles.chip, { backgroundColor: active ? c.irisSoft : c.surfaceMuted }]}>
            <Txt t="button" color={active ? 'iris' : 'textSecondary'}>{option}</Txt>
          </MotionPressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  group: { flexDirection: 'row', flexWrap: 'wrap', gap: space.chip },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  step: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  chip: { minHeight: 36, paddingHorizontal: 12, paddingVertical: 5, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
})

/**
 * − valor + (dia do mês, dia útil, porcentagem). Para o VoiceOver é um controle ajustável: deslizar
 * para cima ou para baixo muda o valor e lê o texto do `format`.
 */
export function NumberStepper({ label, value, min, max, step = 1, format = String, onChange }: {
  label: string; value: number; min: number; max: number; step?: number; format?: (n: number) => string; onChange: (n: number) => void
}) {
  const c = useColors()
  const set = (n: number) => onChange(Math.min(max, Math.max(min, n)))
  const button = (delta: number, text: string) => (
    <MotionPressable accessibilityRole="button" accessibilityLabel={`${delta < 0 ? 'Diminuir' : 'Aumentar'} ${label.toLowerCase()}`}
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      disabled={delta < 0 ? value <= min : value >= max} onPress={() => set(value + delta)}
      style={[styles.step, { backgroundColor: c.surfaceMuted, opacity: (delta < 0 ? value <= min : value >= max) ? 0.4 : 1 }]}>
      <Txt t="titleSmall" color="iris">{text}</Txt>
    </MotionPressable>
  )
  return (
    <View accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ text: format(value) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => set(value + (e.nativeEvent.actionName === 'increment' ? step : -step))}
      style={styles.stepper}>
      {button(-step, '−')}
      <Txt t="bodyStrong" style={{ minWidth: 92, textAlign: 'center' }}>{format(value)}</Txt>
      {button(step, '+')}
    </View>
  )
}
