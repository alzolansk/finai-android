/**
 * Planejar › Fluxo por período (ciclo salarial ou mês): o navegador do período, o dinheiro de
 * hoje (em conta, comprometido com contas, separado nas metas, livre e livre depois das metas), o
 * resumo do período com as metas divididas e os lançamentos agrupados por dia, que abrem ao tocar. Os números vêm de `@domain/cycles`; aqui só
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
import { Expandable, InfoButton, InfoLabel } from '@/components/info'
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

function Line({ label, cents, sign, strong, color, info, muted }: {
  label: string; cents: number; sign?: '+' | '−'; strong?: boolean; color?: 'income' | 'warning' | 'error' | 'iris' | 'textPrimary' | 'textMuted'
  info?: { title?: string; text: string | string[] }; muted?: boolean
}) {
  return (
    <View style={styles.between}>
      <View style={[styles.row, { flex: 1 }]}>
        <Txt t={strong ? 'bodyStrong' : 'support'} color={strong ? 'textPrimary' : muted ? 'textMuted' : 'textSecondary'} style={{ flexShrink: 1 }}>{label}</Txt>
        {info ? <InfoButton title={info.title ?? label} text={info.text} /> : null}
      </View>
      <Txt t={strong ? 'bodyStrong' : 'smallStrong'} financial color={color ?? (muted ? 'textMuted' : 'textPrimary')}>{sign ? `${sign} ` : ''}{brl(cents)}</Txt>
    </View>
  )
}

const COMMITTED_INFO = (end: string) => [
  `Contas, faturas, parcelas e gastos com data marcada que ainda vão sair até ${end}.`,
  'Esse dinheiro continua na sua conta: ele só tem destino. Não foi separado.',
]
const SEPARATED_INFO = [
  'O que você já guardou em metas e reservas.',
  'Ele saiu do saldo em conta quando você lançou o aporte, então não é descontado de novo aqui.',
]
const GOALS_INFO = [
  'A parte do valor mensal das metas que cabe a este período pela divisão escolhida em Planejar › Metas, menos os aportes já lançados.',
  'Não entra no saldo projetado: só no livre depois das metas.',
]

/**
 * O dinheiro de hoje, em duas contas que fecham: o saldo projetado (conta + entradas − o que está
 * comprometido) e o livre (menor saldo − margem, o mesmo do Início no ciclo de hoje) e o livre
 * depois das metas. O menor saldo já desconta o comprometido: nada sai duas vezes.
 */
export function MoneyToday({ sum, accountCents, savedCents, homeFreeCents }: { sum: PeriodSummary; accountCents: number; savedCents: number; homeFreeCents: number | null }) {
  const c = useColors()
  const end = dm(sum.period.to)
  const low = sum.lowest
  const free = sum.freeCents ?? 0
  const afterGoals = free - sum.goalsPendingCents
  // O Início mostra o mesmo livre depois das metas no ciclo de hoje.
  const sameAsHome = sum.period.kind === 'ciclo' && homeFreeCents != null && homeFreeCents === Math.max(0, free)
  return (
    <Panel style={{ gap: 10 }}>
      <View style={{ gap: 2 }}>
        <InfoLabel label={`Livre depois das metas · até ${end}`} t="support" title="Livre depois das metas" text={[
          `O livre até ${end} (menor saldo previsto menos a margem de segurança) menos o que as metas ainda pedem neste período.`,
          sameAsHome ? 'É o mesmo número do Início.' : sum.period.kind === 'ciclo' ? 'No ciclo de hoje, é o mesmo cálculo do Início.' : 'No mês, o livre vai até o último dia do mês; no Início, até a véspera da próxima renda.',
          'Sem a estimativa do dia a dia: ela só entra no “Posso comprar?”.',
        ]} />
        <Txt t="display" financial color={sum.availableCents ? 'textPrimary' : 'warning'}>{brl(sum.availableCents ?? 0)}</Txt>
        <Txt t="small" color="textSecondary" financial>
          {free < 0 ? `Falta prevista de ${brl(-free)} ${low ? `em ${dm(low.date)}` : ''}` : `Antes das metas: ${brl(free)}`}
          {sum.goalsPendingCents ? ` · metas a separar ${brl(sum.goalsPendingCents)}` : ''}
        </Txt>
      </View>
      <Expandable label="Ver a conta" openLabel="Esconder a conta">
        <View style={[styles.box, { backgroundColor: c.surfaceMuted }]}>
          <Line label="Em conta hoje" cents={accountCents} />
          {sum.incomePendingCents ? <Line label={`Entradas até ${end}`} cents={sum.incomePendingCents} sign="+" color="income" /> : null}
          <Line label="Comprometido com contas" cents={sum.committedCents} sign="−" info={{ text: COMMITTED_INFO(end) }} />
          {sum.goalsScheduledPendingCents ? <Line label="Aportes agendados" cents={sum.goalsScheduledPendingCents} sign="−" /> : null}
          <Divider />
          <Line label={`Saldo previsto em ${end}`} cents={sum.closingCents} strong color={sum.closingCents < 0 ? 'error' : 'textPrimary'} />
        </View>
        {low ? (
          <View style={[styles.box, { backgroundColor: c.surfaceMuted }]}>
            <Line label={`Menor saldo previsto · ${dm(low.date)}`} cents={low.cents} color={low.cents < 0 ? 'error' : 'textPrimary'}
              info={{ title: 'Menor saldo previsto', text: 'O dia mais apertado até o fim do período. Ele já desconta o comprometido com contas e os aportes agendados: nada sai duas vezes.' }} />
            <Line label="Margem de segurança" cents={sum.marginCents} sign="−" />
            <Line label={`Livre até ${end}`} cents={free} strong color={free < 0 ? 'error' : 'textPrimary'} />
            {sum.goalsPendingCents ? <Line label="Metas a separar" cents={sum.goalsPendingCents} sign="−" info={{ text: GOALS_INFO }} /> : null}
            {sum.goalsPendingCents ? <Divider /> : null}
            {sum.goalsPendingCents ? <Line label="Livre depois das metas" cents={Math.max(0, afterGoals)} strong color={afterGoals > 0 ? 'iris' : 'warning'} /> : null}
          </View>
        ) : null}
      </Expandable>
      {savedCents > 0 ? <Line label="Separado nas metas" cents={savedCents} muted info={{ text: SEPARATED_INFO }} /> : null}
    </Panel>
  )
}

/** O resumo do período: o que entra, o que sai e como termina. Explicações no ⓘ. */
export function PeriodTotals({ sum }: { sum: PeriodSummary }) {
  const past = sum.period.status === 'passado'
  const noun = sum.period.kind === 'ciclo' ? 'ciclo' : 'mês'
  const end = dm(sum.period.to)
  return (
    <Panel style={{ gap: 8 }}>
      <Txt t="label" color="textSecondary">{`RESUMO DO ${noun.toUpperCase()}`}</Txt>
      <Line label="Saldo inicial" cents={sum.openingCents}
        info={{ text: [`O saldo no fim de ${dm(addDays(sum.period.from, -1))}.`, 'Não é receita: o “Saldo inicial” do cadastro e as conciliações aparecem em Ajustes de saldo.'] }} />
      <Line label={past ? 'Receitas' : 'Receitas previstas'} cents={sum.incomeCents} sign="+" color="income" />
      <Line label="Contas a pagar" cents={sum.billsCents} sign="−"
        info={{ text: [`Contas, faturas, parcelas e gastos fixos de ${dm(sum.period.from)} a ${end}.`, sum.billsDoneCents ? `${brl(sum.billsDoneCents)} já pagos.` : 'Nenhuma paga ainda.'] }} />
      {sum.spentCents ? <Line label="Gastos lançados" cents={sum.spentCents} sign="−" /> : null}
      <Line label="Aportes lançados" cents={sum.goalsRegisteredCents} sign="−" />
      {sum.adjustCents ? <Line label="Ajustes de saldo" cents={Math.abs(sum.adjustCents)} sign={sum.adjustCents > 0 ? '+' : '−'} /> : null}
      <Divider />
      <Line label={past ? `Saldo no fim do ${noun}` : 'Saldo projetado ao final'} cents={sum.closingCents} strong color={sum.closingCents < 0 ? 'error' : 'textPrimary'}
        info={sum.period.openEnd ? { text: 'Fim estimado: nenhuma renda principal lançada depois desta.' } : undefined} />
      {sum.period.status === 'futuro' ? (
        <>
          <Line label="Comprometido com contas" cents={sum.committedCents} muted info={{ text: COMMITTED_INFO(end) }} />
          <Line label="Livre depois das metas" cents={sum.availableCents ?? 0} color="iris"
            info={{ text: ['O que este período acrescenta, sem passar da margem de segurança e depois do que as metas pedem nele.', 'A sobra de antes conta no período de hoje.'] }} />
        </>
      ) : null}
      {sum.goals.length ? <GoalSplit sum={sum} /> : null}
    </Panel>
  )
}

/** As metas no período: a parte de cada uma, o que já foi lançado e o que falta. */
function GoalSplit({ sum }: { sum: PeriodSummary }) {
  const past = sum.period.status === 'passado'
  return (
    <Expandable label={past ? 'Metas neste período' : `Metas: ${sum.goalsPendingCents ? `faltam ${brl(sum.goalsPendingCents)}` : 'em dia'}`}>
      <View style={{ gap: 6 }}>
        {sum.goals.map((g) => (
          <View key={g.id} style={{ gap: 1 }}>
            <View style={styles.between}>
              <Txt t="support" style={{ flex: 1 }} numberOfLines={1}>{g.nome}</Txt>
              <Txt t="smallStrong" financial color={g.pendingCents ? 'warning' : 'textSecondary'}>
                {past ? brl(g.registeredCents) : g.pendingCents ? `faltam ${brl(g.pendingCents)}` : 'em dia'}
              </Txt>
            </View>
            <Txt t="small" color="textMuted" financial>
              {`${brl(g.askCents)} de ${brl(g.monthlyCents)} do mês · lançado ${brl(g.registeredCents)}`}
              {g.carryCents > 0 ? ` · ${brl(g.carryCents)} que faltaram antes` : g.carryCents < 0 ? ` · ${brl(-g.carryCents)} guardados a mais antes` : ''}
            </Txt>
          </View>
        ))}
      </View>
    </Expandable>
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
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  navSpacer: { width: 32 },
  box: { borderRadius: radius.md, padding: 10, gap: 6 },
  groupRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  mono: { width: 32, height: 32, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
})
