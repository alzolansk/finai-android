import { router } from 'expo-router'
import { useState } from 'react'
import { SectionList, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { dmy } from '@domain/civil'
import { TIPO } from '@domain/types'

import { Divider, EmptyState, IconButton, icons, MoneyRow, Txt } from '@/components/base'
import { Choices } from '@/components/controls'
import { GlassInput } from '@/components/glass-input'
import { NAV_BAR_HEIGHT, NAV_BOTTOM_GAP } from '@/components/navigation'
import { transactionRow } from '@/components/transactions'
import { useApp } from '@/state/app'
import { useColors } from '@/theme/theme'
import { radius, space } from '@/theme/type'

const FILTERS = ['Tudo', 'Saídas', 'Entradas', 'Transferências'] as const
const KINDS = { Saídas: TIPO.Gasto, Entradas: TIPO.Receita, Transferências: TIPO.Transferencia }

export default function Transacoes() {
  const c = useColors()
  const insets = useSafeAreaInsets()
  const entries = useApp((state) => state.snapshot.transacoes)
  const [query, setQuery] = useState('')
  const [type, setType] = useState<(typeof FILTERS)[number]>('Tudo')
  const search = query.trim().toLocaleLowerCase('pt-BR')
  const visible = entries.filter((item) => (type === 'Tudo' || item.tipo === KINDS[type])
    && (!search || [item.descricao, item.categoria, item.contaOrigem].some((name) => name.toLocaleLowerCase('pt-BR').includes(search))))
    .sort((a, b) => b.data.localeCompare(a.data) || b.id - a.id)
  const dates = new Map<string, typeof visible>()
  for (const item of visible) {
    const day = dates.get(item.data)
    if (day) day.push(item)
    else dates.set(item.data, [item])
  }
  const sections = Array.from(dates, ([title, data]) => ({ title, data }))

  return (
    <SectionList sections={sections} keyExtractor={(item) => String(item.id)} stickySectionHeadersEnabled={false}
      keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{
        width: '100%', maxWidth: 620, alignSelf: 'center', paddingHorizontal: space.screen,
        paddingTop: insets.top + 8, paddingBottom: insets.bottom + NAV_BAR_HEIGHT + NAV_BOTTOM_GAP + 18,
      }}
      ListHeaderComponent={
        <View style={{ gap: 8, marginBottom: 6 }}>
          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <Txt t="headline" accessibilityRole="header" style={{ flexGrow: 1, flexShrink: 1 }}>Transações</Txt>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <IconButton label="Importar" icon={icons.import} onPress={() => router.push('/importar')} />
              <IconButton label="Filtros" icon={icons.filters} onPress={() => router.push('/filtros')} />
            </View>
          </View>
          <GlassInput icon={icons.search} accessibilityLabel="Buscar transações" placeholder="Buscar transações"
            autoCorrect={false} returnKeyType="search" value={query} onChangeText={setQuery} />
          <Choices label="Tipo de transação" options={FILTERS} selected={type} onChange={setType} />
        </View>
      }
      ListEmptyComponent={entries.length === 0 ? (
        <EmptyState text="Nenhum lançamento" action="Novo lançamento" onAction={() => router.push('/lancar')} />
      ) : (
        <EmptyState text="Nenhuma transação encontrada" action="Limpar busca" onAction={() => { setQuery(''); setType('Tudo') }} />
      )}
      renderSectionHeader={({ section }) => (
        <Txt t="smallStrong" color="textSecondary" accessibilityRole="header" style={{ marginTop: 11, marginBottom: 4 }}>
          {dmy(section.title)}
        </Txt>
      )}
      renderItem={({ item, index, section }) => (
        <View style={{
          backgroundColor: c.surface, paddingHorizontal: space.panel,
          borderTopLeftRadius: index === 0 ? radius.panel : 0, borderTopRightRadius: index === 0 ? radius.panel : 0,
          borderBottomLeftRadius: index === section.data.length - 1 ? radius.panel : 0,
          borderBottomRightRadius: index === section.data.length - 1 ? radius.panel : 0,
        }}>
          {index > 0 ? <Divider /> : null}
          <MoneyRow {...transactionRow(item)}
            onPress={() => router.push({ pathname: '/lancamento', params: { id: String(item.id) } })} />
        </View>
      )} />
  )
}
