import { router } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { brl } from '@domain/money'

import { Divider, Icon, IconButton, icons, Panel, TextAction, Txt } from '@/components/base'
import { TabScreen } from '@/components/chrome'
import { MotionPressable } from '@/components/motion'
import { useColors } from '@/theme/theme'
import { radius } from '@/theme/type'

const examples = [
  { question: 'Quanto posso gastar até o salário?', icon: icons.wallet },
  { question: 'O que vence esta semana?', icon: icons.plan },
] as const

export default function Intelligence() {
  const c = useColors()
  const [selected, setSelected] = useState<number | null>(null)
  return (
    <TabScreen title="Intelligence"
      actions={selected !== null ? <IconButton label="Voltar às perguntas de exemplo" icon={icons.close} onPress={() => setSelected(null)} /> : undefined}>
      {selected === null ? (
        <View style={{ gap: 8 }}>
          <Txt t="support" color="textSecondary">Escolha uma pergunta para ver uma resposta de exemplo.</Txt>
          <Panel style={{ paddingVertical: 2 }}>
            {examples.map(({ question, icon }, index) => (
              <View key={question}>
                {index > 0 ? <Divider /> : null}
                <MotionPressable accessibilityRole="button" onPress={() => setSelected(index)} style={styles.action}>
                  <Icon name={icon} color={c.iris} size={20} />
                  <Txt t="support" style={{ flex: 1 }}>{question}</Txt>
                  <Icon name={icons.chevron} color={c.textMuted} size={13} />
                </MotionPressable>
              </View>
            ))}
          </Panel>
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          <View style={[styles.message, { backgroundColor: c.irisSoft }]}>
            <Txt t="support">{examples[selected].question}</Txt>
          </View>
          <Panel style={{ gap: 5 }}>
            <View style={styles.source}>
              <Icon name={icons.sparkles} size={17} color={c.iris} />
              <Txt t="smallStrong" color="iris">Resposta de exemplo</Txt>
            </View>
            {selected === 0 ? (
              <>
                <Txt t="titleSmall">Livre para gastar até o salário</Txt>
                <Txt t="display" financial>{brl(166053)}</Txt>
                <View style={{ alignItems: 'flex-start' }}>
                  <TextAction label="Simular compra" onPress={() => router.push('/simular')} />
                </View>
              </>
            ) : (
              <>
                <Txt t="titleSmall">Próximos compromissos</Txt>
                <Txt t="support" color="textSecondary">Conta de luz e fatura do cartão vencem esta semana.</Txt>
                <View style={{ alignItems: 'flex-start' }}>
                  <TextAction label="Abrir Fluxo" onPress={() => router.navigate('/planejar')} />
                </View>
              </>
            )}
          </Panel>
        </View>
      )}
    </TabScreen>
  )
}

const styles = StyleSheet.create({
  action: { minHeight: 49, paddingVertical: 7, flexDirection: 'row', alignItems: 'center', gap: 10 },
  message: { alignSelf: 'flex-end', maxWidth: '86%', borderRadius: radius.lg, paddingHorizontal: 12, paddingVertical: 9 },
  source: { flexDirection: 'row', alignItems: 'center', gap: 6 },
})
