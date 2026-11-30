import { StyleSheet, TextInput, View } from 'react-native'

import { Panel, Txt } from '@/components/base'
import { InnerScreen } from '@/components/chrome'
import { useColors } from '@/theme/theme'
import { radius, type } from '@/theme/type'

/** Assistente (Fase 9: o agente do web compartilhado, provedores gratuitos, chave no Keychain). */
export default function Assistente() {
  const c = useColors()
  return (
    <InnerScreen title="Assistente" subtitle="Consulta, lança e lembra, sempre com o seu sim" scroll={false}>
      <View style={{ flex: 1, gap: 12 }}>
        <Panel style={{ alignSelf: 'flex-start', maxWidth: '85%' }}>
          <Txt t="body">Oi! Pergunte quanto pode gastar, o que vence esta semana ou diga um gasto, como “gastei 35,90 na farmácia”.</Txt>
        </Panel>
        <View style={[styles.me, { backgroundColor: c.inkStrong }]}>
          <Txt t="body" color="onInkStrong">quanto posso gastar até o salário?</Txt>
        </View>
      </View>
      <TextInput
        placeholder="Escreva para o assistente"
        placeholderTextColor={c.textMuted}
        editable={false}
        accessibilityHint="Disponível na Fase 9"
        style={[type.body, styles.input, { backgroundColor: c.surface, borderColor: c.borderSubtle, color: c.textPrimary }]}
      />
    </InnerScreen>
  )
}

const styles = StyleSheet.create({
  me: { alignSelf: 'flex-end', maxWidth: '85%', borderRadius: radius.panel, paddingHorizontal: 16, paddingVertical: 12 },
  input: { minHeight: 48, borderRadius: radius.md, borderWidth: 1, paddingHorizontal: 14 },
})
