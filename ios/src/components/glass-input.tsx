import { StyleSheet, TextInput, type TextInputProps } from 'react-native'

import { Icon, type IconName } from '@/components/base'
import { GlassSurface } from '@/components/glass'
import { useColors } from '@/theme/theme'
import { maxFontSizeMultiplier, radius, type } from '@/theme/type'

export function GlassInput({ icon, ...props }: TextInputProps & { icon: IconName }) {
  const c = useColors()
  return (
    <GlassSurface corner={radius.pill} style={styles.shell}>
      <Icon name={icon} color={c.textSecondary} size={20} />
      <TextInput placeholderTextColor={c.textSecondary} maxFontSizeMultiplier={maxFontSizeMultiplier}
        {...props} style={[type.support, styles.input, { color: c.textPrimary }]} />
    </GlassSurface>
  )
}

const styles = StyleSheet.create({
  shell: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14 },
  input: { flex: 1, minHeight: 48, paddingVertical: 8 },
})
