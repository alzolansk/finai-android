/**
 * Transações (Fase 6): busca, período, filtros (tipo, conta, categoria na folha Filtros), totais
 * do que está na tela e grupos por dia com o saldo do dia. A lista sai de `@domain/transactions`:
 * série recorrente aparece em cada mês até hoje, item de cartão pela data da compra.
 */
import { router } from 'expo-router'
import { useMemo } from 'react'
import { SectionList, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { fullDate } from '@domain/civil'
import { brl, count } from '@domain/money'
import { TX_PERIODS, activeFilters, listTransactions } from '@domain/transactions'

import { Badge, Divider, EmptyState, IconButton, icons, MoneyRow, Panel, TextAction, Txt } from '@/components/base'
import { Choices } from '@/components/controls'
import { GlassInput } from '@/components/glass-input'
import { NAV_BAR_HEIGHT, NAV_BOTTOM_GAP } from '@/components/navigation'
import { listRow } from '@/components/transactions'
import { useApp } from '@/state/app'
import { useToday } from '@/state/finance'
import { useTxFilter } from '@/state/transactions'
import { useColors } from '@/theme/theme'
import { radius, space } from '@/theme/type'

export default function Transacoes() {
  const c = useColors()
  const insets = useSafeAreaInsets()
  const today = useToday()
  const snapshot = useApp((state) => state.snapshot)
  const { filter, set, clear } = useTxFilter()
  const result = useMemo(() => listTransactions(snapshot, filter, today), [snapshot, filter, today])
  const sections = result.days.map((day) => ({ title: day.date, data: day.rows, inCents: day.inCents, outCents: day.outCents }))
  const extra = activeFilters({ ...filter, periodo: 'Este mês' })
  const chips = [filter.tipo !== 'Tudo' ? filter.tipo : null, filter.conta, filter.categoria].filter((x): x is string => !!x)

  return (
    <SectionList sections={sections} keyExtractor={(item) => item.key} stickySectionHeadersEnabled={false}
      keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{
        width: '100%', maxWidth: 620, alignSelf: 'center', paddingHorizontal: space.screen,
        paddingTop: insets.top + 8, paddingBottom: insets.bottom + NAV_BAR_HEIGHT + NAV_BOTTOM_GAP + 18,
      }}
      ListHeaderComponent={
        <View style={{ gap: 8, marginBottom: 6 }}>
          <View style={styles.title}>
            <Txt t="headline" accessibilityRole="header" style={{ flexGrow: 1, flexShrink: 1 }}>Transações</Txt>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <IconButton label="Importar" icon={icons.import} onPress={() => router.push('/importar')} />
              <IconButton label={extra ? `Filtros, ${extra} ativos` : 'Filtros'} icon={icons.filters} onPress={() => router.push('/filtros')} />
            </View>
          </View>
          <GlassInput icon={icons.search} accessibilityLabel="Buscar transações" placeholder="Buscar por nome, categoria ou conta"
            autoCorrect={false} returnKeyType="search" value={filter.query} onChangeText={(query) => set({ query })} />
          <Choices label="Período" options={TX_PERIODS} selected={filter.periodo} onChange={(periodo) => set({ periodo })} />
          {chips.length ? (
            <View style={styles.chips}>
              {chips.map((chip) => <Badge key={chip} label={chip} tone="accent" />)}
              <TextAction label="Limpar filtros" onPress={() => set({ tipo: 'Tudo', conta: null, categoria: null })} />
            </View>
          ) : null}
          <Panel style={styles.totals}>
            <Total label="Entradas" cents={result.inCents} income />
            <Total label="Saídas" cents={-result.outCents} />
            <Total label={count(result.count, 'lançamento', 'lançamentos')} cents={result.inCents - result.outCents} signed />
          </Panel>
        </View>
      }
      ListEmptyComponent={snapshot.transacoes.length === 0 ? (
        <EmptyState text="Nenhum lançamento" action="Novo lançamento" onAction={() => router.push('/lancar')} />
      ) : (
        <EmptyState text="Nenhuma transação encontrada" detail="Tente outro período ou tire um filtro." action="Limpar busca e filtros" onAction={clear} />
      )}
      renderSectionHeader={({ section }) => (
        <View style={styles.dayHeader}>
          <Txt t="smallStrong" color="textSecondary" accessibilityRole="header" style={{ flex: 1 }}>{fullDate(section.title).replace(/ de \d{4}$/, '')}</Txt>
          {section.outCents ? <Txt t="small" color="textMuted" financial>{brl(-section.outCents)}</Txt> : null}
        </View>
      )}
      renderItem={({ item, index, section }) => (
        <View style={{
          backgroundColor: c.surface, paddingHorizontal: space.panel,
          borderTopLeftRadius: index === 0 ? radius.panel : 0, borderTopRightRadius: index === 0 ? radius.panel : 0,
          borderBottomLeftRadius: index === section.data.length - 1 ? radius.panel : 0,
          borderBottomRightRadius: index === section.data.length - 1 ? radius.panel : 0,
        }}>
          {index > 0 ? <Divider /> : null}
          <MoneyRow {...listRow(item)} state={item.t.data > today ? 'pending' : 'plain'}
            onPress={() => router.push({ pathname: '/lancamento', params: { id: String(item.t.id), mes: item.month } })} />
        </View>
      )} />
  )
}

function Total({ label, cents, income = false, signed = false }: { label: string; cents: number; income?: boolean; signed?: boolean }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Txt t="label" color="textSecondary" numberOfLines={1}>{label.toUpperCase()}</Txt>
      <Txt t="smallStrong" financial color={income ? 'income' : cents < 0 && signed ? 'error' : 'textPrimary'} numberOfLines={1}
        adjustsFontSizeToFit minimumFontScale={0.7} style={{ fontSize: 14 }}>
        {signed && cents > 0 ? '+ ' : ''}{brl(cents)}
      </Txt>
    </View>
  )
}

const styles = StyleSheet.create({
  title: { flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  totals: { flexDirection: 'row', gap: 8, paddingVertical: 10 },
  dayHeader: { flexDirection: 'row', alignItems: 'center', marginTop: 11, marginBottom: 4, gap: 8 },
})
