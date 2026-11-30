import { router } from 'expo-router'
import { useState } from 'react'

import { applyAmountKey } from '@/components/amount-entry'
import { AmountKeys } from '@/components/amount-keys'
import { Button, HeroAmount, Panel, Txt } from '@/components/base'
import { Choices } from '@/components/controls'
import { Sheet } from '@/components/sheet'

const METHODS = ['Cartão Lume', 'Cartão Atlas', 'À vista (PIX)'] as const
const TERMS = ['1x', '2x', '3x', '6x', '10x', '12x'] as const

export default function Simular() {
  const [cents, setCents] = useState(200000)
  const [method, setMethod] = useState<(typeof METHODS)[number]>('Cartão Lume')
  const [terms, setTerms] = useState<(typeof TERMS)[number]>('10x')
  return (
    <Sheet title="Simular compra" size="large">
      <Panel style={{ alignItems: 'center', gap: 4 }}>
        <Txt t="label" color="textSecondary">VALOR DA COMPRA</Txt>
        <HeroAmount cents={cents} />
      </Panel>
      <AmountKeys onKey={(key) => setCents((value) => applyAmountKey(value, key))} />
      <Panel style={{ gap: 12 }}>
        <Txt t="titleSmall">Pagamento</Txt>
        <Choices label="Pagamento" options={METHODS} selected={method} onChange={setMethod} />
        {method !== 'À vista (PIX)' ? (
          <Choices label="Parcelas" options={TERMS} selected={terms} onChange={setTerms} />
        ) : null}
        <Txt t="small" color="textSecondary">Prévia do simulador. O cálculo do impacto chega na Fase 7.</Txt>
      </Panel>
      <Button label="Abrir novo lançamento" onPress={() => router.replace('/lancar')} />
    </Sheet>
  )
}
