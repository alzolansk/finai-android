import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { View, useWindowDimensions } from 'react-native'

import { dmy, ymLong, ymOf } from '@domain/civil'
import { brl, count } from '@domain/money'

import { Divider, EmptyState, IconButton, icons, MoneyRow, Panel, ProgressTrack, SectionHeader, Txt } from '@/components/base'
import { PreviewChart } from '@/components/chart'
import { TabScreen } from '@/components/chrome'
import { Choices } from '@/components/controls'
import { MotionPressable } from '@/components/motion'
import { dateMark, movementRow } from '@/format'
import { useApp } from '@/state/app'
import { useFinance, type Finance } from '@/state/finance'
import { categoryStyle } from '@/theme/categories'
import { useColors } from '@/theme/theme'
import { radius } from '@/theme/type'

const SECTIONS = ['Fluxo', 'Orçamento', 'Metas'] as const
type Section = (typeof SECTIONS)[number]

export default function Planejar() {
  const { secao } = useLocalSearchParams<{ secao?: Section }>()
  const requested = SECTIONS.find((name) => name === secao) ?? 'Fluxo'
  return <Planning key={requested} initial={requested} />
}

function Planning({ initial }: { initial: Section }) {
  const [section, setSection] = useState(initial)
  const f = useFinance()
  return (
    <TabScreen title="Planejar" actions={<IconButton label="Simular uma compra" icon={icons.calculator} onPress={() => router.push('/simular')} />}>
      <Choices label="Seção do planejamento" options={SECTIONS} selected={section} onChange={setSection} segmented />
      {section === 'Fluxo' ? <Flow finance={f} /> : section === 'Orçamento' ? <Budget finance={f} /> : <Goals finance={f} />}
    </TabScreen>
  )
}

function Flow({ finance }: { finance: Finance }) {
  const demo = useApp((state) => state.space === 'demo')
  return (
    <>
      {demo ? <FlowPreview /> : null}
      <View>
        <SectionHeader title="Movimentos do mês" />
        <Txt t="small" color="textSecondary" style={{ marginBottom: 8 }}>{ymLong(ymOf(finance.today))}</Txt>
        {finance.month.length ? (
          <Panel style={{ paddingVertical: 2 }}>
            {finance.month.map((move, index) => (
              <View key={`${move.date}-${move.descricao}-${index}`}>
                {index > 0 ? <Divider /> : null}
                <MoneyRow {...movementRow(move)} dateMark={dateMark(move.date)} />
              </View>
            ))}
          </Panel>
        ) : <EmptyState text="Nenhum movimento neste mês" />}
      </View>
    </>
  )
}

const EXAMPLE_DAYS = [1, 2, 3, 4, 10, 15, 18, 28]

function FlowPreview() {
  const c = useColors()
  const { fontScale } = useWindowDimensions()
  const [selected, setSelected] = useState(3)
  return (
    <>
      <Panel style={{ gap: 10 }}>
        <Txt t="titleSmall">Dezembro</Txt>
        <Txt t="small" color="textSecondary">Calendário de exemplo</Txt>
        {fontScale < 1.45 ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => (
              <MotionPressable key={day} accessibilityRole="button" accessibilityLabel={`${day} de dezembro`}
                accessibilityState={{ selected: day === selected }} feedback="selection" onPress={() => setSelected(day)}
                style={{ width: '14.28%', minHeight: 44, alignItems: 'center', justifyContent: 'center', gap: 3,
                  borderRadius: radius.sm, backgroundColor: day === selected ? c.irisSoft : 'transparent' }}>
                <Txt t="smallStrong" color={day === selected ? 'iris' : 'textPrimary'}>{day}</Txt>
                <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: EXAMPLE_DAYS.includes(day) ? c.iris : 'transparent' }} />
              </MotionPressable>
            ))}
          </View>
        ) : null}
        <Txt t="support" color="textSecondary">{selected} de dezembro</Txt>
        {selected === 3 ? <MoneyRow title="Fatura Cartão Lume" subtitle="Conta a pagar" cents={-148632} /> :
          <Txt t="small" color="textSecondary">{EXAMPLE_DAYS.includes(selected) ? 'Movimento previsto' : 'Nenhum movimento previsto'}</Txt>}
      </Panel>
      <Panel style={{ gap: 10 }}>
        <Txt t="titleSmall">Projeção do saldo</Txt>
        <Txt t="small" color="textSecondary">Gráfico de exemplo</Txt>
        <PreviewChart projection />
      </Panel>
    </>
  )
}

function Budget({ finance }: { finance: Finance }) {
  const c = useColors()
  const limits = new Map(finance.snapshot.orcamentos.filter((o) => o.mesReferencia === ymOf(finance.today))
    .map((o) => [o.categoria, o.limiteMensalCentavos]))
  return (
    <>
      <Panel style={{ gap: 4 }}>
        <Txt t="label" color="textSecondary">GASTO NO MÊS ATÉ HOJE</Txt>
        <Txt t="display" financial>{brl(finance.spendingTotal)}</Txt>
      </Panel>
      {finance.spending.length ? (
        <Panel style={{ gap: 12 }}>
          {finance.spending.map((category) => {
            const limit = limits.get(category.categoria)
            const over = limit != null && category.cents > limit
            return (
              <View key={category.categoria}>
                <MoneyRow title={category.categoria} cents={-category.cents} category={categoryStyle(category.categoria)}
                  subtitle={count(category.n, 'lançamento', 'lançamentos')} />
                <ProgressTrack progress={category.cents / Math.max(1, limit ?? finance.spendingTotal)}
                  color={over ? c.error : categoryStyle(category.categoria).color} />
                {limit != null ? <Txt t="small" color={over ? 'error' : 'textSecondary'} financial>
                  {over ? 'Passou do limite de ' : 'Limite de '}{brl(limit)}
                </Txt> : null}
              </View>
            )
          })}
        </Panel>
      ) : <EmptyState text="Nenhum gasto neste mês" />}
    </>
  )
}

function Goals({ finance }: { finance: Finance }) {
  const { objetivos, dividas } = finance.snapshot
  return (
    <>
      <View style={{ gap: 8 }}>
        <SectionHeader title="Objetivos" />
        {objetivos.length === 0 ? <EmptyState text="Nenhum objetivo cadastrado" /> : objetivos.map((goal) => (
          <Panel key={goal.id}>
            <Txt t="titleSmall">{goal.nome}</Txt>
            <ProgressTrack progress={goal.valorGuardadoCentavos / Math.max(1, goal.valorAlvoCentavos)} />
            <Txt t="small" financial>{brl(goal.valorGuardadoCentavos)} de {brl(goal.valorAlvoCentavos)}</Txt>
            <Txt t="small" color="textSecondary">Até {dmy(goal.prazo)}</Txt>
          </Panel>
        ))}
      </View>
      <View style={{ gap: 8 }}>
        <SectionHeader title="Compromissos" />
        {dividas.length === 0 ? <EmptyState text="Nenhuma dívida ou parcelamento" /> : dividas.map((debt) => (
          <Panel key={debt.id}>
            <Txt t="titleSmall">{debt.nome}</Txt>
            <ProgressTrack progress={1 - debt.parcelasRestantes / Math.max(1, debt.parcelasTotais)} />
            <Txt t="small" color="textSecondary">Faltam {count(debt.parcelasRestantes, 'parcela', 'parcelas')}</Txt>
            <Txt t="small" financial>{brl(debt.valorParcelaCentavos)} por parcela</Txt>
          </Panel>
        ))}
      </View>
    </>
  )
}
