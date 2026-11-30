/**
 * Campos de formulário. O texto digitado fica como está (nunca reescrito a cada tecla: a lição
 * do Android de 08/11, em que reformatar o valor reiniciava o teclado); o número é lido na hora
 * de salvar (`parseMoney`).
 */
import { StyleSheet, TextInput, View, type KeyboardTypeOptions } from 'react-native'

import { Txt } from '@/components/base'
import { useColors } from '@/theme/theme'
import { font, radius } from '@/theme/type'

export function Field({ label, value, onChangeText, placeholder, hint, keyboardType, maxLength }: {
  label: string; value: string; onChangeText: (v: string) => void; placeholder?: string; hint?: string
  keyboardType?: KeyboardTypeOptions; maxLength?: number
}) {
  const c = useColors()
  return (
    <View style={{ gap: 6 }}>
      <Txt t="smallStrong" color="textSecondary">{label}</Txt>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={c.textDisabled}
        keyboardType={keyboardType}
        maxLength={maxLength}
        autoCorrect={false}
        style={[styles.input, { backgroundColor: c.surfaceMuted, color: c.textPrimary }]}
      />
      {hint ? <Txt t="small" color="textMuted">{hint}</Txt> : null}
    </View>
  )
}

/** Mensagem de erro ou aviso dentro de um painel. */
export function Notice({ text, tone = 'bad' }: { text: string; tone?: 'bad' | 'warn' | 'info' }) {
  const c = useColors()
  const bg = { bad: c.roseSoftBg, warn: c.amberSoftBg, info: c.surfaceMuted }[tone]
  const fg = ({ bad: 'roseDark', warn: 'amberDark', info: 'textSecondary' } as const)[tone]
  return (
    <View accessibilityRole={tone === 'bad' ? 'alert' : undefined} style={[styles.notice, { backgroundColor: bg }]}>
      <Txt t="support" color={fg}>{text}</Txt>
    </View>
  )
}

const styles = StyleSheet.create({
  input: { minHeight: 48, borderRadius: radius.md, paddingHorizontal: 14, fontFamily: font(500), fontSize: 16 },
  notice: { borderRadius: radius.md, padding: 12 },
})
