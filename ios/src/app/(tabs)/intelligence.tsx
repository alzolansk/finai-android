import { router } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'

import { Badge, Button, HeroAmount, IconButton, icons, Panel, SectionHeader, Txt } from '@/components/base'
import { TabScreen } from '@/components/chrome'
import { GlassInput } from '@/components/glass-input'

const PROMPTS = ['Quanto posso gastar até o salário?', 'O que vence esta semana?'] as const

export default function Intelligence() {
  const [question, setQuestion] = useState<(typeof PROMPTS)[number] | null>(PROMPTS[0])
  return (
    <TabScreen title="Intelligence"
      actions={<IconButton label="Nova conversa" icon={icons.plus} onPress={() => setQuestion(null)} />}>
      <View style={{ gap: 8 }}>
        <Txt t="support" color="textSecondary">Calcula no aparelho, explica em português</Txt>
        <Badge label="Conversa de exemplo" tone="accent" />
      </View>

      {question ? (
        <View style={{ gap: 12 }}>
          <Panel style={{ alignSelf: 'flex-end', maxWidth: '90%' }}>
            <Txt>{question}</Txt>
          </Panel>
          <Panel style={{ gap: 8 }}>
            <Txt t="label" color="iris">FINAI INTELLIGENCE</Txt>
            {question === PROMPTS[0] ? (
              <>
                <Txt t="titleSmall">Livre para gastar até o salário</Txt>
                <HeroAmount cents={166053} />
                <Button label="Simular compra" onPress={() => router.push('/simular')} />
              </>
            ) : (
              <>
                <Txt t="titleSmall">Próximos compromissos</Txt>
                <Txt t="support" color="textSecondary">Conta de luz e fatura do cartão vencem esta semana.</Txt>
                <Button label="Abrir Fluxo" onPress={() => router.navigate('/planejar')} />
              </>
            )}
          </Panel>
        </View>
      ) : null}
      <View style={{ gap: 8 }}>
        <SectionHeader title="Sugestões" />
        {PROMPTS.map((prompt) => <Button key={prompt} label={prompt} onPress={() => setQuestion(prompt)} />)}
      </View>
      <GlassInput icon={icons.sparkles} accessibilityLabel="Mensagem para o FinAI Intelligence"
        placeholder="Conversa disponível na Fase 9" editable={false} accessibilityState={{ disabled: true }} />
    </TabScreen>
  )
}
