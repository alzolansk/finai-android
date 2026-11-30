import { View } from 'react-native'

import { ymLong, ymOf } from '@domain/civil'
import { count } from '@domain/money'

import { Badge, Panel, ProgressTrack, SectionHeader, Txt } from '@/components/base'
import { TabScreen } from '@/components/chrome'
import { money } from '@/format'
import { useFinance } from '@/state/finance'
import { useColors } from '@/theme/theme'

/** Gastos do mês por categoria, com os limites (Fase 6 completa: período, busca, visão do ano). */
export default function Gastos() {
  const f = useFinance()
  const c = useColors()
  const limits = new Map(f.snapshot.orcamentos.filter((o) => o.mesReferencia === ymOf(f.today)).map((o) => [o.categoria, o.limiteMensalCentavos]))
  return (
    <TabScreen title="Gastos" subtitle={ymLong(ymOf(f.today))}>
      <Panel>
        <Txt t="label" color="textMuted">GASTO NO MÊS ATÉ HOJE</Txt>
        <Txt t="display" style={{ marginTop: 8 }}>{money(f.spendingTotal)}</Txt>
      </Panel>
      <View>
        <SectionHeader title="Por categoria" />
        <Panel style={{ gap: 14 }}>
          {f.spending.map((cat) => {
            const limit = limits.get(cat.categoria)
            const over = limit != null && cat.cents > limit
            return (
              <View key={cat.categoria} style={{ gap: 2 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Txt t="body" style={{ flex: 1 }}>{cat.categoria}</Txt>
                  {over ? <Badge label="Passou do limite" tone="bad" /> : null}
                  <Txt t="bodyStrong">{money(cat.cents)}</Txt>
                </View>
                <ProgressTrack progress={cat.cents / Math.max(1, limit ?? f.spendingTotal)} color={over ? c.rose : undefined} />
                <Txt t="small" color="textMuted">
                  {count(cat.n, 'lançamento', 'lançamentos')}{limit != null ? ` · limite ${money(limit)}` : ''}
                </Txt>
              </View>
            )
          })}
        </Panel>
      </View>
    </TabScreen>
  )
}
