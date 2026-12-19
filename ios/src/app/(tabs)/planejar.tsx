import { router, useLocalSearchParams } from 'expo-router'
import { useMemo, useState } from 'react'
import { View } from 'react-native'

import { dm, dmy, isValidDate, ymAdd, ymAtDay, ymOf, type ISODate, type YM } from '@domain/civil'
import { calendarMonths, periodFocus, periodSummaries, salaryCycles, type Period } from '@domain/cycles'
import { brl, count } from '@domain/money'
import { overdueCommitments } from '@domain/home'
import { flowCalendar, flowProjection, incomeCommitment } from '@domain/plan'
import { categorySpent, WATCH_ACTIVE, WATCH_CATEGORY } from '@domain/watches'
import { setWatchState } from '@data/commands'

import { Divider, EmptyState, IconButton, icons, Panel, SectionHeader, TextAction, Txt } from '@/components/base'
import { TabScreen } from '@/components/chrome'
import { Choices } from '@/components/controls'
import {
  BudgetHeader, BudgetRow, CapacityPanel, ConflictCard, DebtPanel, GoalPanel, InstallmentRow, PrepayCard, Rows, SubscriptionRow,
} from '@/components/goals'
import { GoalSplitPanel } from '@/components/goal-split'
import { WeekRow } from '@/components/home'
import { CommitmentPanel, DayDetail, MonthCalendar, StepProjection } from '@/components/plan'
import { MoneyToday, PeriodGroups, PeriodNavigator, PeriodTotals } from '@/components/period'
import { Notice } from '@/components/form'
import { useWrite } from '@/components/wallet'
import { monthYear } from '@/format'
import { useApp } from '@/state/app'
import { useFinance, type Finance } from '@/state/finance'
import { keepConflict, moveDeadline, moveGoalUp, reopenGoal, repeatPreviousLimits, toggleItem, useBudget, useGoals } from '@/state/goals'

const SECTIONS = ['Fluxo', 'Orçamento', 'Metas'] as const
type Section = (typeof SECTIONS)[number]

export default function Planejar() {
  const { secao, dia } = useLocalSearchParams<{ secao?: Section; dia?: string }>()
  const requested = SECTIONS.find((name) => name === secao) ?? 'Fluxo'
  // Um dia pedido (a fonte "Ver 12/03" do Intelligence) abre o Fluxo naquele dia.
  const day = isValidDate(dia) ? dia : null
  return <Planning key={`${requested}:${day ?? ''}`} initial={requested} day={day} />
}

function Planning({ initial, day }: { initial: Section; day: ISODate | null }) {
  const [section, setSection] = useState(initial)
  const f = useFinance()
  return (
    <TabScreen title="Planejar" actions={<IconButton label="Simular uma compra" icon={icons.calculator} onPress={() => router.push('/simular')} />}>
      <Choices label="Seção do planejamento" options={SECTIONS} selected={section} onChange={setSection} segmented />
      {section === 'Fluxo' ? <Flow finance={f} day={day} /> : section === 'Orçamento' ? <Budget /> : <Goals />}
    </TabScreen>
  )
}

const VIEWS = ['Por ciclo salarial', 'Mensal'] as const
type View_ = (typeof VIEWS)[number]

/**
 * O Fluxo: primeiro o consolidado do período (ciclo salarial ou mês), com o dinheiro de hoje
 * separado, os compromissos em aberto e os lançamentos por dia; o calendário, a projeção e o
 * comprometimento vêm depois, como ferramentas de apoio.
 */
function Flow({ finance, day: asked }: { finance: Finance; day: ISODate | null }) {
  const { snapshot: s, today, free } = finance
  const cycles = useMemo(() => salaryCycles(s, today, 3, 6), [s, today])
  const months = useMemo(() => calendarMonths(today, 3, 6), [today])
  const [view, setView] = useState<View_>(cycles.length ? VIEWS[0] : VIEWS[1])
  const periods = view === VIEWS[0] ? cycles : months
  const pick = (list: Period[], date: ISODate) => {
    const i = list.findIndex((p) => p.from <= date && date <= p.to)
    return i >= 0 ? i : Math.max(0, list.findIndex((p) => p.status === 'atual'))
  }
  const [index, setIndex] = useState(() => pick(cycles.length ? cycles : months, asked ?? today))
  const at = Math.min(index, Math.max(0, periods.length - 1))
  const summaries = useMemo(() => periodSummaries(s, today, periods), [s, today, periods])
  const sum = summaries[at] ?? null
  const current = summaries.find((x) => x.period.status === 'atual') ?? null

  const [month, setMonth] = useState<YM>(ymOf(asked ?? today))
  const [selected, setSelected] = useState<ISODate>(asked ?? today)
  const projection = useMemo(() => flowProjection(s, today), [s, today])
  const cal = useMemo(() => flowCalendar(s, today, month), [s, today, month])
  const commitment = useMemo(() => incomeCommitment(s, month, today), [s, month, today])
  const overdue = useMemo(() => overdueCommitments(s, today), [s, today])
  const saved = useMemo(() => s.objetivos.filter((o) => o.concluidoEm == null).reduce((a, o) => a + o.valorGuardadoCentavos, 0), [s])
  const day = cal.days.find((d) => d.date === selected) ?? cal.days[0]
  const tightest = projection.tightest.date

  const focus = (p: Period) => {
    const date = periodFocus(p, today)
    setMonth(ymOf(date))
    setSelected(date)
  }
  const choose = (next: View_) => {
    const list = next === VIEWS[0] ? cycles : months
    const i = pick(list, sum ? periodFocus(sum.period, today) : today)
    setView(next)
    setIndex(i)
    if (list[i]) focus(list[i])
  }
  const move = (by: -1 | 1 | 0) => {
    const i = by === 0 ? pick(periods, today) : Math.max(0, Math.min(periods.length - 1, at + by))
    setIndex(i)
    if (periods[i]) focus(periods[i])
  }
  const changeMonth = (by: -1 | 1 | 0) => {
    const next = by === 0 ? ymOf(today) : ymAdd(month, by)
    setMonth(next)
    setSelected(next === ymOf(today) ? today : ymAtDay(next, 1))
  }
  const pending = sum ? sum.pending.filter((m) => m.status !== 'Atrasado') : []
  return (
    <>
      <Choices label="Perspectiva do planejamento" options={VIEWS} selected={view} onChange={choose} />
      {view === VIEWS[0] && !cycles.length ? (
        <EmptyState text="Sem renda principal cadastrada" detail="Os ciclos vão de um recebimento da renda principal até a véspera do próximo. Cadastre a renda para ver o planejamento por ciclo."
          action="Cadastrar minha renda" onAction={() => router.push('/renda')} />
      ) : sum ? (
        <>
          <PeriodNavigator sum={sum} canBack={at > 0} canForward={at < periods.length - 1} onMove={move} />
          {sum.period.status === 'atual' ? <MoneyToday sum={sum} accountCents={free?.accountCents ?? projection.startCents} savedCents={saved} homeFreeCents={free ? free.freeCents : null} /> : null}
          <PeriodTotals sum={sum} />
          {sum.period.status !== 'atual' && current ? (
            <Txt t="small" color="textMuted" financial>
              Hoje: livre depois das metas {brl(current.availableCents ?? 0)} até {dm(current.period.to)}.
            </Txt>
          ) : null}
        </>
      ) : null}

      {overdue.length ? (
        <View>
          <SectionHeader title={overdue.length === 1 ? 'Em atraso' : `Em atraso (${overdue.length})`} />
          <Panel style={{ paddingVertical: 2 }}>
            {overdue.map((move, index) => (
              <View key={`atraso-${move.date}-${move.descricao}-${index}`}>
                {index > 0 ? <Divider /> : null}
                <WeekRow move={move} snapshot={s} />
              </View>
            ))}
          </Panel>
        </View>
      ) : null}
      {sum && pending.length ? (
        <View>
          <SectionHeader title={`A pagar no ${sum.period.kind === 'ciclo' ? 'ciclo' : 'mês'}`} />
          <Panel style={{ paddingVertical: 2 }}>
            {pending.slice(0, 5).map((move, index) => (
              <View key={`pend-${move.date}-${move.descricao}-${index}`}>
                {index > 0 ? <Divider /> : null}
                <WeekRow move={move} snapshot={s} />
              </View>
            ))}
          </Panel>
          {pending.length > 5 ? <Txt t="small" color="textMuted" style={{ marginTop: 6 }}>Mais {pending.length - 5} nos lançamentos abaixo.</Txt> : null}
        </View>
      ) : null}
      {sum ? (
        <View>
          <SectionHeader title="Lançamentos por dia" />
          <PeriodGroups key={`${sum.period.from}:${view}`} sum={sum} today={today} />
        </View>
      ) : null}

      <View style={{ gap: 10 }}>
        <SectionHeader title="Calendário" />
        <MonthCalendar cal={cal} today={today} selected={day.date} tightest={ymOf(tightest) === month ? tightest : null}
          onSelect={setSelected} onMonth={changeMonth} />
        <DayDetail day={day} today={today} />
      </View>
      <StepProjection p={projection} />
      <CommitmentPanel c={commitment} />
    </>
  )
}

function Budget() {
  const { budget: b, lines, totals, today } = useBudget()
  return (
    <>
      <BudgetHeader b={b} onRepeat={() => void repeatPreviousLimits(today)} />
      <View>
        <SectionHeader title="Por categoria" action="Novo limite" onAction={() => router.push('/limite')} />
        {b.categories.length ? <Rows>{b.categories.map((cat) => <BudgetRow key={cat.categoria} cat={cat} />)}</Rows>
          : <EmptyState text="Nenhum gasto neste mês" detail="Os gastos lançados aparecem aqui por categoria, com o limite de cada uma." />}
      </View>
      <CategoryWatches today={today} />
      <View>
        <SectionHeader title="Assinaturas" action="Nova" onAction={() => router.push('/assinatura')} />
        {lines.length ? (
          <>
            <Txt t="small" color="textSecondary" style={{ marginBottom: 8 }} financial>
              {count(totals.ativas, 'ativa', 'ativas')}: {brl(totals.mensalCents)} por mês, {brl(totals.anualCents)} por ano
              {totals.semUso ? ` · ${totals.semUso} sem uso há mais de 45 dias` : ''}.
            </Txt>
            <Rows>{lines.map((line) => <SubscriptionRow key={line.assinatura.id} line={line} />)}</Rows>
            <Txt t="small" color="textMuted" style={{ marginTop: 6 }}>“Sem uso” aparece quando você marca “Usei hoje” e o tempo passa.</Txt>
          </>
        ) : <EmptyState text="Nenhuma assinatura cadastrada" detail="Cadastre as que você paga para ver o custo no ano." action="Cadastrar" onAction={() => router.push('/assinatura')} />}
      </View>
    </>
  )
}

/** Os avisos de categoria pedidos no Intelligence ("Avisar aos 80%"), com o que já saiu no mês. */
function CategoryWatches({ today }: { today: ISODate }) {
  const s = useApp((st) => st.snapshot)
  const { busy, error, write } = useWrite()
  const list = s.acompanhamentos.filter((a) => a.tipo === WATCH_CATEGORY && a.estado === WATCH_ACTIVE)
  if (!list.length) return null
  return (
    <View>
      <SectionHeader title="Avisos de categoria" />
      <Rows>
        {list.map((a) => {
          const spent = categorySpent(s, a.alvo, today)
          return (
            <View key={a.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Txt t="bodyStrong">{a.alvo}</Txt>
                <Txt t="small" color={spent > a.valorCentavos ? 'warning' : 'textSecondary'} financial>
                  Avisa acima de {brl(a.valorCentavos)} no mês · {brl(spent)} até hoje
                </Txt>
              </View>
              <TextAction label="Desligar" onPress={() => {
                if (!busy) void write({ tipo: 'desligar_aviso', resumo: `Aviso de ${a.alvo} desligado`, run: (d) => setWatchState(d, a.id, 'cancelado') }, () => undefined)
              }} />
            </View>
          )
        })}
      </Rows>
      {error ? <Notice text={error} /> : null}
    </View>
  )
}

function Goals() {
  const g = useGoals()
  const loser = g.conflict ? g.active.find((x) => x.goal.id === g.conflict!.goalId)?.goal : null
  return (
    <>
      <CapacityPanel fits={g.fitsCents} asks={g.asksCents} dailyCents={g.dailyCents} onIncome={() => router.push('/lancar')} />
      <GoalSplitPanel />
      {g.conflict ? (
        <ConflictCard conflict={g.conflict} onMove={() => loser && void moveDeadline(loser, g.conflict!)} onKeep={() => void keepConflict(g.conflict!, g.today)} />
      ) : null}
      <View style={{ gap: 10 }}>
        <SectionHeader title="Metas" action="Nova meta" onAction={() => router.push('/meta')} />
        {g.active.length === 0 ? (
          <EmptyState text="Nenhuma meta ainda" detail="Crie uma viagem, uma compra ou uma reserva e o app diz quanto guardar por mês." action="Criar meta" onAction={() => router.push('/meta')} />
        ) : g.active.map((card, i) => (
          <View key={card.goal.id} style={{ gap: 4 }}>
            <GoalPanel card={card} today={g.today} onToggleItem={(itemId, feito) => void toggleItem(card.goal, itemId, feito)} />
            {g.active.length > 1 ? (
              <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 12 }}>
                {i > 0 ? <TextAction label="Subir prioridade" onPress={() => void moveGoalUp(card.goal, -1)} /> : null}
              </View>
            ) : null}
          </View>
        ))}
        {g.essential ? (
          <Txt t="small" color="textMuted" financial>
            Custo essencial: {brl(g.essential.monthlyCents)} por mês, sem lazer e compras.
          </Txt>
        ) : null}
      </View>
      {g.done.length ? (
        <View style={{ gap: 10 }}>
          <SectionHeader title="Concluídas" />
          <Rows>{g.done.map((card) => (
            <View key={card.goal.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Txt t="titleSmall">{card.goal.nome}</Txt>
                <Txt t="small" color="textMuted" financial>{brl(card.goal.valorGuardadoCentavos)} guardados</Txt>
              </View>
              <TextAction label="Reabrir" onPress={() => void reopenGoal(card.goal)} />
            </View>
          ))}</Rows>
        </View>
      ) : null}

      <View style={{ gap: 10 }}>
        <SectionHeader title="Dívidas e parcelados" action="Nova dívida" onAction={() => router.push('/divida')} />
        {g.overview.openCents > 0 ? (
          <Panel style={{ gap: 4 }}>
            <Txt t="label" color="textSecondary">AINDA FALTA PAGAR EM PARCELAS</Txt>
            <Txt t="display" financial>{brl(g.overview.openCents)}</Txt>
            <Txt t="small" color="textSecondary" financial>
              {brl(g.overview.monthCents)} neste mês{g.overview.freeFrom ? ` · livre de parcelas em ${monthYear(g.overview.freeFrom)}` : ''}
            </Txt>
            {g.debts.ordered.length ? (
              <Txt t="small" color={g.debts.hasUnpayableDebt ? 'warning' : 'textMuted'}>
                {g.debts.hasUnpayableDebt ? 'Alguma dívida não acaba do jeito que está: veja abaixo.'
                  : g.debts.debtFreeDate ? `Sem dívidas em ${dmy(g.debts.debtFreeDate)}, se as parcelas seguirem como estão.` : ''}
              </Txt>
            ) : null}
          </Panel>
        ) : null}
        {g.prepay ? <PrepayCard s={g.prepay} /> : null}
        {g.debts.ordered.length ? (
          <>
            <Txt t="small" color="textSecondary">Da mais cara para a mais barata</Txt>
            {g.debts.ordered.map((plan) => <DebtPanel key={plan.divida.id} plan={plan} today={g.today} />)}
          </>
        ) : null}
        {g.installments.length ? (
          <>
            <Txt t="smallStrong" color="textSecondary">Parcelado no cartão</Txt>
            <Rows>{g.installments.map((p) => <InstallmentRow key={p.compraId} p={p} />)}</Rows>
          </>
        ) : null}
        {!g.debts.ordered.length && !g.installments.length ? (
          <EmptyState text="Nada parcelado" detail="Nenhum empréstimo nem compra parcelada no cartão em aberto." action="Cadastrar dívida" onAction={() => router.push('/divida')} />
        ) : null}
        {g.paidDebts.length ? (
          <Txt t="small" color="textMuted">Quitadas: {g.paidDebts.map((d) => d.nome).join(', ')}.</Txt>
        ) : null}
      </View>
    </>
  )
}
