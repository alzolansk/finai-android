import { View } from 'react-native'

import { ymLong, ymOf } from '@domain/civil'

import { Divider, EmptyState, MoneyRow, Panel, SectionHeader, Txt } from '@/components/base'
import { TabScreen } from '@/components/chrome'
import { money, movementRow } from '@/format'
import { useFinance } from '@/state/finance'

/** Agenda (Fase 4 completa: mês, entre recebimentos, dia, pagar/reabrir, Posso comprar?). */
export default function Agenda() {
  const f = useFinance()
  const entra = f.month.filter((m) => m.cents > 0).reduce((s, m) => s + m.cents, 0)
  const sai = f.month.filter((m) => m.cents < 0).reduce((s, m) => s - m.cents, 0)
  return (
    <TabScreen title="Agenda" subtitle={ymLong(ymOf(f.today))}>
      <Panel style={{ flexDirection: 'row', gap: 16 }}>
        <View style={{ flex: 1 }}>
          <Txt t="label" color="textMuted">ENTRA NO MÊS</Txt>
          <Txt t="subtitle" color="emeraldDark">{money(entra)}</Txt>
        </View>
        <View style={{ flex: 1 }}>
          <Txt t="label" color="textMuted">SAI NO MÊS</Txt>
          <Txt t="subtitle">{money(sai)}</Txt>
        </View>
      </Panel>
      <View>
        <SectionHeader title="Movimentos do mês" />
        {f.month.length === 0
          ? <EmptyState text="Nada neste mês." />
          : (
            <Panel style={{ paddingVertical: 4 }}>
              {f.month.map((m, i) => (
                <View key={`${m.date}-${m.descricao}-${i}`}>
                  {i > 0 ? <Divider /> : null}
                  <MoneyRow {...movementRow(m)} />
                </View>
              ))}
            </Panel>
          )}
      </View>
    </TabScreen>
  )
}
