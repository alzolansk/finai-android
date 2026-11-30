import { useLocalSearchParams } from 'expo-router'

import { dmy } from '@domain/civil'

import { EmptyState, MoneyRow, Panel, Txt } from '@/components/base'
import { Sheet } from '@/components/sheet'
import { transactionRow } from '@/components/transactions'
import { useApp } from '@/state/app'

export default function Lancamento() {
  const { id } = useLocalSearchParams<{ id?: string }>()
  const item = useApp((state) => state.snapshot.transacoes.find((entry) => String(entry.id) === id))
  return (
    <Sheet title="Lançamento" size="medium">
      {item ? (
        <Panel>
          <MoneyRow {...transactionRow(item)} />
          <Txt t="small" color="textSecondary">{dmy(item.data)}</Txt>
        </Panel>
      ) : <EmptyState text="Lançamento indisponível" />}
    </Sheet>
  )
}
