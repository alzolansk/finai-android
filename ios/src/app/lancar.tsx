import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { Button, Panel, Txt } from '@/components/base'
import { InnerScreen } from '@/components/chrome'
import { useColors } from '@/theme/theme'
import { radius } from '@/theme/type'

const KINDS = ['Gasto', 'Receita', 'Transferência', 'Cartão'] as const

/** Lançar (+), em folha por cima da tela. O formulário inteiro do Android chega na Fase 5. */
export default function Lancar() {
  const c = useColors()
  const [kind, setKind] = useState<(typeof KINDS)[number]>('Gasto')
  return (
    <InnerScreen title="Lançar" modal>
      <View style={styles.kinds} accessibilityRole="radiogroup">
        {KINDS.map((k) => {
          const on = k === kind
          return (
            <Pressable key={k} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => setKind(k)}
              style={[styles.kind, { backgroundColor: on ? c.inkStrong : c.surfaceMuted }]}>
              <Txt t="button" color={on ? 'onInkStrong' : 'textPrimary'}>{k}</Txt>
            </Pressable>
          )
        })}
      </View>
      <Panel style={{ alignItems: 'center', paddingVertical: 28 }}>
        <Txt t="label" color="textMuted">VALOR</Txt>
        <Txt t="display" color="textDisabled" style={{ marginTop: 8 }}>R$ 0,00</Txt>
      </Panel>
      <Txt t="small" color="textMuted">Exemplo da Fundação: nada é gravado. O formulário completo (conta, categoria, data, parcelas, recorrência) entra na Fase 5.</Txt>
      <Button label="Salvar" primary disabled />
    </InnerScreen>
  )
}

const styles = StyleSheet.create({
  kinds: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  kind: { minHeight: 40, borderRadius: radius.pill, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
})
