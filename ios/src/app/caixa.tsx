import { Badge, EmptyState, Panel, Txt } from '@/components/base'
import { InnerScreen } from '@/components/chrome'

/** Caixa (Fase 8: avisos com estado, para confirmar, sugestão de conta fixa). */
export default function Caixa() {
  return (
    <InnerScreen title="Caixa" subtitle="Avisos e o que falta confirmar">
      <Panel style={{ gap: 8 }}>
        <Badge label="Aviso" tone="warn" />
        <Txt t="subtitle">Conta de luz vence em 6 dias</Txt>
        <Txt t="support" color="textSecondary">Exemplo fixo da Fundação. Os avisos de verdade chegam na Fase 8.</Txt>
      </Panel>
      <EmptyState text="Nada para confirmar." />
    </InnerScreen>
  )
}
