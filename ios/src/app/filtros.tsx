/** Filtros de Transações: tipo, conta ou cartão e categoria (a busca e o período ficam na aba). */
import { useMemo } from 'react'
import { View } from 'react-native'

import { TX_PERIODS, TX_TYPES, accountChoices } from '@domain/transactions'
import { CATEGORIAS } from '@domain/types'

import { Button, Panel, Txt } from '@/components/base'
import { Choices } from '@/components/controls'
import { Sheet } from '@/components/sheet'
import { closeSheet } from '@/components/wallet'
import { useApp } from '@/state/app'
import { useTxFilter } from '@/state/transactions'

const ALL = 'Todas'

export default function Filtros() {
  const snapshot = useApp((s) => s.snapshot)
  const { filter, set, clear } = useTxFilter()
  const { contas, cartoes } = useMemo(() => accountChoices(snapshot), [snapshot])
  const usedCategories = useMemo(() => {
    const used = new Set(snapshot.transacoes.map((t) => t.categoria))
    return [ALL, ...CATEGORIAS, ...[...used].filter((c) => !CATEGORIAS.includes(c) && c !== 'Transferência').sort()]
  }, [snapshot])
  return (
    <Sheet title="Filtros" size="large">
      <Panel style={{ gap: 10 }}>
        <Group title="Tipo"><Choices label="Tipo" options={TX_TYPES} selected={filter.tipo} onChange={(tipo) => set({ tipo })} /></Group>
        <Group title="Período"><Choices label="Período" options={TX_PERIODS} selected={filter.periodo} onChange={(periodo) => set({ periodo })} /></Group>
        <Group title="Conta ou cartão">
          <Choices label="Conta ou cartão" options={[ALL, ...contas, ...cartoes]} selected={filter.conta ?? ALL}
            onChange={(conta) => set({ conta: conta === ALL ? null : conta })} />
        </Group>
        <Group title="Categoria">
          <Choices label="Categoria" options={usedCategories} selected={filter.categoria ?? ALL}
            onChange={(categoria) => set({ categoria: categoria === ALL ? null : categoria })} />
        </Group>
      </Panel>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}><Button label="Limpar" onPress={clear} /></View>
        <View style={{ flex: 1 }}><Button primary label="Ver transações" onPress={() => closeSheet()} /></View>
      </View>
    </Sheet>
  )
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return <View style={{ gap: 6 }}><Txt t="smallStrong">{title}</Txt>{children}</View>
}
