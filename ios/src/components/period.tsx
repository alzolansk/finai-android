/**
 * Planejar › Fluxo por período (ciclo salarial ou mês): o navegador do período, o dinheiro de
 * hoje separado em saldo atual, provisionado, metas, margem e disponível, o resumo do período e os
 * lançamentos agrupados por dia, que abrem ao tocar. Os números vêm de `@domain/cycles`; aqui só
 * se desenha.
 */
import { router } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { addDays, dm, fullDate, ymOf, type ISODate } from '@domain/civil'
import { LINE_LABEL, type DayGroup, type PeriodLine, type PeriodSummary } from '@domain/cycles'
import { brl } from '@domain/money'

import { Badge, Divider, Icon, IconButton, icons, MoneyRow, Panel, TextAction, Txt } from '@/components/base'
import { payTarget } from '@/components/home'
import { MotionPressable } from '@/components/motion'
import { dateMark, movementRow } from '@/format'
import { useColors } from '@/theme/theme'
import { radius } from '@/theme/type'

const STATUS_LABEL = { passado: 'Encerrado', atual: 'Agora', futuro: 'Previsto' } as const

/** ‹ período › com o rótulo e de onde ele vem (a renda que abre o ciclo, ou o mês). */
export function PeriodNavigator({ sum, canBack, canForward, onMove }: {
  sum: PeriodSummary; canBack: boolean; canForward: boolean; onMove: (by: -1 | 1 | 0) => void
}) {
  const p = sum.period
  const title = p.kind === 'ciclo' ? `Ciclo de ${p.label}` : p.label
  const origin = p.kind === 'mes' ? 'Mês-calendário'
    : p.income ? `${p.income.descricao}: ${brl(p.income.cents)} em ${dm(p.income.date)}`
      : p.estimatedStart ? 'Data estimada: nenhuma renda lançada nela' : 'Até a primeira renda principal'
  return (
    <View style={styles.between}>
      {canBack ? <IconButton label="Período anterior" icon={icons.back} onPress={() => onMove(-1)} /> : <View style={styles.navSpacer} />}
      <MotionPressable accessibilityRole="button" accessibilityLabel={`${title}. ${origin}. Tocar volta para o período de hoje`}
        onPress={() => onMove(0)} style={{ flex: 1, alignItems: 'center', gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Txt t="titleSmall">{title}</Txt>
          <Badge label={STATUS_LABEL[p.status]} tone={p.status === 'atual' ? 'accent' : 'neutral'} />
        </View>
        <Txt t="small" color="textSecondary" financial numberOfLines={1}>{origin}</Txt>
        {p.status !== 'atual' ? <Txt t="small" color="iris">Voltar para hoje</Txt> : null}
      </MotionPressable>
      {canForward ? <IconButton label="Próximo período" icon={icons.chevron} onPress={() => onMove(1)} /> : <View style={styles.navSpacer} />}
    </View>
  )
}

function Line({ label, cents, sign, strong, color, note }: {
  label: string; cents: number; sign?: '+' | '−'; strong?: boolean; color?: 'income' | 'warning' | 'error' | 'iris' | 'textPrimary'; note?: string
}) {
  return (
    <View style={{ gap: 1 }}>
      <View style={styles.between}>
        <Txt t={strong ? 'bodyStrong' : 'support'} color={strong ? 'textPrimary' : 'textSecondary'} style={{ flex: 1 }}>{label}</Txt>
        <Txt t={strong ? 'bodyStrong' : 'smallStrong'} financial color={color ?? 'textPrimary'}>{sign ? `${sign} ` : ''}{brl(cents)}</Txt>
      </View>
      {note ? <Txt t="small" color="textMuted" financial>{note}</Txt> : null}
    </View>
  )
}

/**
 * O dinheiro de hoje separado: saldo em conta, o que já tem destino (compromissos e metas), a
 * margem e o que sobra de verdade. O disponível parte do menor saldo previsto, que já desconta os
 * compromissos: nada sai duas vezes.
 */
export function MoneyToday({ sum, accountCents, savedCents }: { sum: PeriodSummary; accountCents: number; savedCents: number }) {
  const c = useColors()
  const end = dm(sum.period.to)
  const goals = sum.goalsPendingCents + sum.goalsScheduledPendingCents
  const low = sum.lowest
  const lowRoom = low ? low.cents - sum.marginCents - sum.goalsPendingCents : 0
  return (
    <Panel style={{ gap: 8 }}>
      <Txt t="label" color="textSecondary">SEU DINHEIRO HOJE</Txt>
      <View style={{ gap: 2 }}>
        <Txt t="support" color="textSecondary">Disponível de verdade até {end}</Txt>
        <Txt t="display" financial color={sum.availableCents ? 'textPrimary' : 'warning'}>{brl(sum.availableCents ?? 0)}</Txt>
      </View>
      <View style={[styles.box, { backgroundColor: c.surfaceMuted }]}>
        <Line label="Saldo atual em conta" cents={accountCents} />
        {sum.incomePendingCents ? <Line label={`Entradas previstas até ${end}`} cents={sum.incomePendingCents} sign="+" color="income" /> : null}
        <Line label="Provisionado para compromissos" cents={sum.provisionedCents} sign="−" />
        {sum.goalsScheduledPendingCents ? <Line label="Aportes agendados" cents={sum.goalsScheduledPendingCents} sign="−" /> : null}
        <Divider />
        <Line label={`Saldo projetado em ${end}`} cents={sum.closingCents} strong color={sum.closingCents < 0 ? 'error' : 'textPrimary'} />
      </View>
      {low ? (
        <View style={[styles.box, { backgroundColor: c.surfaceMuted }]}>
          <Line label={`Menor saldo previsto (${dm(low.date)})`} cents={low.cents} color={low.cents < 0 ? 'error' : 'textPrimary'} />
          <Line label="Margem de segurança" cents={sum.marginCents} sign="−" />
          {sum.goalsPendingCents ? <Line label="Metas: ainda a separar" cents={sum.goalsPendingCents} sign="−" /> : null}
          <Divider />
          <Line label="Disponível de verdade" cents={Math.max(0, lowRoom)} strong color={lowRoom > 0 ? 'iris' : 'warning'}
            note={lowRoom < 0 ? `Faltam ${brl(-lowRoom)} para manter a margem${sum.goalsPendingCents ? ' e as metas' : ''}.` : undefined} />
        </View>
      ) : null}
      <Txt t="small" color="textMuted" financial>
        O menor saldo já desconta os compromissos e os aportes agendados: nada sai duas vezes.
        {goals ? ` Para as metas neste período: ${brl(goals)}.` : ''}
        {savedCents > 0 ? ` Já guardado nas metas: ${brl(savedCents)}, fora do saldo em conta.` : ''}
      </Txt>
      <Txt t="small" color="textMuted">Sem a estimativa do dia a dia: ela só entra no “Posso comprar?”.</Txt>
    </Panel>
  )
}

/** O resumo do período: o que entra, o que sai e como termina. */
export function PeriodTotals({ sum }: { sum: PeriodSummary }) {
  const past = sum.period.status === 'passado'
  const noun = sum.period.kind === 'ciclo' ? 'ciclo' : 'mês'
  const paidNote = sum.billsDoneCents && sum.billsDoneCents < sum.billsCents ? `${brl(sum.billsDoneCents)} já pagos` : undefined
  const recvNote = sum.incomeDoneCents && sum.incomeDoneCents < sum.incomeCents ? `${brl(sum.incomeDoneCents)} já recebidos` : undefined
  return (
    <Panel style={{ gap: 8 }}>
      <Txt t="label" color="textSecondary">{`RESUMO DO ${noun.toUpperCase()}`}</Txt>
      <Line label="Saldo inicial" cents={sum.openingCents} note={`No fim de ${dm(addDays(sum.period.from, -1))}: não é receita.`} />
      <Line label={past ? 'Receitas' : 'Receitas previstas'} cents={sum.incomeCents} sign="+" color="income" note={recvNote} />
      <Line label="Contas a pagar" cents={sum.billsCents} sign="−" note={paidNote ?? 'Contas, faturas, parcelas e gastos fixos.'} />
      {sum.spentCents ? <Line label="Gastos lançados" cents={sum.spentCents} sign="−" /> : null}
      <Line label="Aportes para metas" cents={sum.goalsRegisteredCents} sign="−"
        note={sum.goalsPendingCents ? `Mais ${brl(sum.goalsPendingCents)} que as metas pedem e ainda não foram lançados (fora do saldo projetado).` : undefined} />
      {sum.adjustCents ? <Line label="Ajustes de saldo" cents={Math.abs(sum.adjustCents)} sign={sum.adjustCents > 0 ? '+' : '−'} note="Conciliação e saldo inicial: não contam como receita." /> : null}
      <Divider />
      <Line label={past ? `Saldo no fim do ${noun}` : `Saldo projetado ao final`} cents={sum.closingCents} strong color={sum.closingCents < 0 ? 'error' : 'textPrimary'} />
      {sum.period.status === 'futuro' ? (
        <>
          <Line label="Provisionado para compromissos" cents={sum.provisionedCents} />
          <Line label="Disponível do período" cents={sum.availableCents ?? 0} color="iris"
            note="O que o período acrescenta, sem furar a margem e depois das metas. A sobra de antes conta no período de hoje." />
        </>
      ) : null}
      {sum.period.openEnd ? <Txt t="small" color="textMuted">Fim estimado: nenhuma renda principal lançada depois desta.</Txt> : null}
    </Panel>
  )
}

function lineTarget(l: PeriodLine) {
  const m = l.m
  if (m.source?.kind === 'conta' || m.source?.kind === 'parcela') return payTarget(m)
  if (m.source?.kind !== 'lancamento' || m.source.t.id <= 0) return undefined
  const t = m.source.t
  return () => router.push({ pathname: '/lancamento', params: { id: String(t.id), mes: ymOf(m.date) } })
}

/** Um dia com os subtotais; tocar abre os lançamentos. */
function DayGroupRow({ g, open, onToggle, today }: { g: DayGroup; open: boolean; onToggle: () => void; today: ISODate }) {
  const c = useColors()
  const mark = dateMark(g.date)
  const n = g.lines.length
  const late = g.lines.some((l) => l.m.status === 'Atrasado')
  const label = `${fullDate(g.date)}, ${n} ${n === 1 ? 'lançamento' : 'lançamentos'}${g.inCents ? `, entradas ${brl(g.inCents)}` : ''}${g.outCents ? `, saídas ${brl(g.outCents)}` : ''}, saldo no fim do dia ${brl(g.balanceCents)}`
  return (
    <View>
      <MotionPressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: open }} onPress={onToggle} style={styles.groupRow}>
        <View style={[styles.mono, { backgroundColor: g.date === today ? c.irisSoft : c.surfaceMuted }]}>
          <Txt t="label" color="textMuted" style={{ fontSize: 10, lineHeight: 12 }}>{mark.weekday}</Txt>
          <Txt t="smallStrong" color={g.date === today ? 'iris' : 'textPrimary'} style={{ lineHeight: 16 }}>{mark.day}</Txt>
        </View>
        <View style={{ flex: 1, gap: 1 }}>
          <Txt t="body" style={{ fontWeight: '500' }} numberOfLines={1}>
            {n === 1 ? g.lines[0].m.descricao : `${n} lançamentos`}
          </Txt>
          <Txt t="small" color={late ? 'error' : 'textMuted'} financial numberOfLines={1}>
            {[g.inCents ? `+ ${brl(g.inCents)}` : null, g.outCents ? `− ${brl(g.outCents)}` : null, `saldo ${brl(g.balanceCents)}`].filter(Boolean).join(' · ')}
          </Txt>
        </View>
        <Icon name={open ? icons.up : icons.down} size={12} color={c.textDisabled} />
      </MotionPressable>
      {open ? (
        <View style={{ paddingLeft: 8 }}>
          {g.lines.map((l, i) => {
            const row = movementRow(l.m)
            return (
              <MoneyRow key={`${l.m.descricao}-${i}`} {...row} subtitle={`${LINE_LABEL[l.kind]} · ${l.m.status}${l.m.movedFrom ? ` · venceu ${dm(l.m.movedFrom)}` : ''}`}
                transfer={l.kind === 'ajuste' || l.kind === 'aporte'} onPress={lineTarget(l)} />
            )
          })}
        </View>
      ) : null}
    </View>
  )
}

/** Os lançamentos do período em ordem, agrupados por dia, com as entradas e saídas somadas. */
export function PeriodGroups({ sum, today }: { sum: PeriodSummary; today: ISODate }) {
  const [open, setOpen] = useState<Set<ISODate>>(() => new Set())
  const all = sum.groups.length > 0 && open.size === sum.groups.length
  const totalIn = sum.groups.reduce((a, g) => a + g.inCents, 0)
  const totalOut = sum.groups.reduce((a, g) => a + g.outCents, 0)
  if (!sum.groups.length) {
    return <Panel><Txt t="small" color="textSecondary">Nenhum lançamento neste período.</Txt></Panel>
  }
  return (
    <View style={{ gap: 6 }}>
      <View style={styles.between}>
        <Txt t="small" color="textSecondary" financial style={{ flex: 1 }}>
          Entradas {brl(totalIn)} · Saídas {brl(totalOut)}
        </Txt>
        <TextAction label={all ? 'Recolher' : 'Abrir todos'} onPress={() => setOpen(all ? new Set() : new Set(sum.groups.map((g) => g.date)))} />
      </View>
      <Panel style={{ paddingVertical: 2 }}>
        {sum.groups.map((g, i) => (
          <View key={g.date}>
            {i > 0 ? <Divider /> : null}
            <DayGroupRow g={g} today={today} open={open.has(g.date)} onToggle={() => setOpen((cur) => {
              const next = new Set(cur)
              if (next.has(g.date)) next.delete(g.date)
              else next.add(g.date)
              return next
            })} />
          </View>
        ))}
      </Panel>
    </View>
  )
}

const styles = StyleSheet.create({
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  navSpacer: { width: 32 },
  box: { borderRadius: radius.md, padding: 10, gap: 6 },
  groupRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  mono: { width: 32, height: 32, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
})
