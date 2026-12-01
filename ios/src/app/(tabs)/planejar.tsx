import { router, useLocalSearchParams } from 'expo-router'
import { useMemo, useState } from 'react'
import { View } from 'react-native'

import { dmy, ymAdd, ymAtDay, ymLong, ymOf, type ISODate, type YM } from '@domain/civil'
import { brl, count } from '@domain/money'
import { flowCalendar, flowProjection, incomeCommitment } from '@domain/plan'

import { Divider, EmptyState, IconButton, icons, MoneyRow, Panel, ProgressTrack, SectionHeader, Txt } from '@/components/base'
import { TabScreen } from '@/components/chrome'
import { Choices } from '@/components/controls'
import { CommitmentPanel, DayDetail, MonthCalendar, StepProjection } from '@/components/plan'
import { dateMark, movementRow } from '@/format'
import { useFinance, type Finance } from '@/state/finance'
import { categoryStyle } from '@/theme/categories'
import { useColors } from '@/theme/theme'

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
  const { snapshot: s, today } = finance
  const [month, setMonth] = useState<YM>(ymOf(today))
  const [selected, setSelected] = useState<ISODate>(today)
  const projection = useMemo(() => flowProjection(s, today), [s, today])
  const cal = useMemo(() => flowCalendar(s, today, month), [s, today, month])
  const commitment = useMemo(() => incomeCommitment(s, month, today), [s, month, today])
  const day = cal.days.find((d) => d.date === selected) ?? cal.days[0]
  const tightest = projection.tightest.date
  const changeMonth = (by: -1 | 1 | 0) => {
    const next = by === 0 ? ymOf(today) : ymAdd(month, by)
    setMonth(next)
    setSelected(next === ymOf(today) ? today : ymAtDay(next, 1))
  }
  return (
    <>
      <MonthCalendar cal={cal} today={today} selected={day.date} tightest={ymOf(tightest) === month ? tightest : null}
        onSelect={setSelected} onMonth={changeMonth} />
      <DayDetail day={day} today={today} />
      <StepProjection p={projection} />
      <CommitmentPanel c={commitment} />
      <View>
        <SectionHeader title="Movimentos do mês" />
        <Txt t="small" color="textSecondary" style={{ marginBottom: 8 }}>{ymLong(month)}</Txt>
        {cal.days.some((d) => d.movements.length) ? (
          <Panel style={{ paddingVertical: 2 }}>
            {cal.days.flatMap((d) => d.movements).map((move, index) => (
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
