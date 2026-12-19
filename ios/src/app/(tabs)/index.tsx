/**
 * Início (Fase 5, redesenho de 19/12): o livre depois das metas abre a tela (o livre antes delas
 * logo abaixo), com "Em conta" e a conta completa a um toque; logo abaixo, o que vence nos próximos 7 dias (os atrasados primeiro). Depois o "Para você
 * saber" enxuto, cartões, objetivos em uma linha cada e, por último, entradas e saídas do período
 * com uma frase no lugar de três totais. Tudo do motor compartilhado; nada grava sem o toque no
 * botão que diz o que vai acontecer.
 */
import { router } from 'expo-router'
import { useMemo, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import type { FreeToSpend } from '@domain/cashflow'
import { dayMonthLong, dm } from '@domain/civil'
import { periodSummaries, salaryCycles } from '@domain/cycles'
import { periodFlow, type HomeBalances, type HomePeriod } from '@domain/home'
import { brl, brlSpoken, count } from '@domain/money'

import { Badge, Divider, EmptyState, HeroAmount, Icon, IconButton, icons, MoneyRow, Panel, ProgressTrack, SectionHeader, TextAction, Txt } from '@/components/base'
import { TabScreen } from '@/components/chrome'
import { ConfirmBadge, FlowPanel, InboxCard, WeekRow } from '@/components/home'
import { InfoButton } from '@/components/info'
import { MotionPressable } from '@/components/motion'
import { longToday } from '@/format'
import { useFinance } from '@/state/finance'
import { firstName, useDevice } from '@/state/device'
import { restoreDismissed, useHome } from '@/state/home'
import { useTheme } from '@/theme/theme'

/** Avisos visíveis de cara; o resto fica a um toque, para o Início não virar uma lista. */
const NOTICES_SHOWN = 2

/** "Boa tarde, Ana": o nome do Perfil, que fica só no aparelho. */
function greeting(nome: string, now = new Date()): string {
  const h = now.getHours()
  const hello = h < 5 ? 'Boa noite' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'
  const name = firstName(nome)
  return name ? `${hello}, ${name}` : hello
}

export default function Inicio() {
  const f = useFinance()
  const home = useHome()
  const { colors, valuesHidden, toggleValues } = useTheme()
  const [period, setPeriod] = useState<HomePeriod>('Mês')
  const [allNotices, setAllNotices] = useState(false)
  const notices = allNotices ? home.inbox : home.inbox.slice(0, NOTICES_SHOWN)
  const flow = useMemo(() => periodFlow(f.snapshot, period, f.today), [f.snapshot, period, f.today])
  const principal = f.balances.principal
  const nome = useDevice((d) => d.nome)
  const upcoming = [...home.overdue, ...home.week]
  // O que as metas ainda pedem no ciclo de hoje: liga o livre daqui ao "livre depois das metas" do Planejar.
  const goalsNow = useMemo(() => {
    const now = salaryCycles(f.snapshot, f.today, 0, 0).filter((p) => p.status === 'atual')
    return now.length ? periodSummaries(f.snapshot, f.today, now)[0].goalsPendingCents : 0
  }, [f.snapshot, f.today])
  return (
    <TabScreen title={greeting(nome)} date={longToday(f.today)} actions={
      <View style={styles.actions}>
        <IconButton label={valuesHidden ? 'Mostrar valores' : 'Ocultar valores'}
          icon={valuesHidden ? icons.eyeOff : icons.eye} onPress={toggleValues} />
        <IconButton label="Abrir carteira" icon={icons.wallet} onPress={() => router.push('/carteira')} />
        <IconButton label="Abrir perfil" icon={icons.profile} onPress={() => router.push('/perfil')} />
      </View>
    }>
      {f.free && home.balances ? <FreeCard free={f.free} b={home.balances} goalsCents={goalsNow} />
        : <EmptyState text="Livre até o salário" detail="Cadastre uma renda recorrente para calcular o livre." action="Cadastrar renda" onAction={() => router.push('/renda')} />}

      <View>
        <SectionHeader title="Próximos 7 dias" action="Ver o fluxo" onAction={() => router.navigate({ pathname: '/planejar', params: { secao: 'Fluxo' } })} />
        {home.overdue.length ? (
          <Txt t="smallStrong" color="error" style={styles.lateNote}>
            {home.overdue.length === 1 ? '1 em atraso · toque para pagar' : `${home.overdue.length} em atraso · toque para pagar`}
          </Txt>
        ) : null}
        {upcoming.length === 0 ? (
          <EmptyState text="Nada vence nos próximos 7 dias" />
        ) : (
          <Panel style={styles.list}>
            {upcoming.map((move, index) => (
              <View key={`${move.date}-${move.descricao}-${index}`}>
                {index > 0 ? <Divider /> : null}
                <WeekRow move={move} snapshot={f.snapshot} today={f.today} principal={principal} />
              </View>
            ))}
          </Panel>
        )}
      </View>

      {home.inbox.length || home.hasDismissed ? (
        <View style={{ gap: 8 }}>
          <View style={styles.line}>
            <View style={{ flex: 1 }}><SectionHeader title="Para você saber" /></View>
            <ConfirmBadge n={home.toConfirm} />
          </View>
          {home.inbox.length === 0 ? <Txt t="small" color="textSecondary">Nada pendente. Os avisos dispensados não voltam, a não ser que piorem.</Txt> : null}
          {notices.map((item) => <InboxCard key={item.id} item={item} snapshot={f.snapshot} today={f.today} principal={principal} />)}
          <View style={styles.links}>
            {home.inbox.length > NOTICES_SHOWN ? (
              <TextAction label={allNotices ? 'Mostrar menos' : `Mais ${home.inbox.length - NOTICES_SHOWN}`} onPress={() => setAllNotices(!allNotices)} />
            ) : null}
            {home.hasDismissed ? <TextAction label="Ver os dispensados" onPress={() => void restoreDismissed()} /> : null}
          </View>
        </View>
      ) : null}

      {home.cards.length ? (
        <View>
          <SectionHeader title="Cartões" action="Carteira" onAction={() => router.push('/carteira')} />
          <Panel style={styles.list}>
            {home.cards.map(({ nome, invoice }, index) => (
              <View key={nome}>
                {index > 0 ? <Divider /> : null}
                <MoneyRow title={nome} cents={-invoice.totalCents}
                  subtitle={`${invoice.status === 'fechada' ? (invoice.atrasada ? 'Fatura atrasada' : 'Fatura fechada') : 'Fatura aberta'} · vence ${dm(invoice.vencimento)}`}
                  state={invoice.atrasada ? 'late' : 'pending'}
                  category={{ icon: icons.card, color: colors.iris, background: colors.irisSoft }}
                  onPress={() => router.push({ pathname: '/cartao', params: { nome } })} />
              </View>
            ))}
          </Panel>
        </View>
      ) : null}

      {home.goals.length ? (
        <View>
          <SectionHeader title="Objetivos" action="Ver todos" onAction={() => router.navigate({ pathname: '/planejar', params: { secao: 'Metas' } })} />
          <Panel style={{ gap: 14 }}>
            {home.goals.map(({ goal, progress, seal, tone }) => (
              <MotionPressable key={goal.id} accessibilityRole="button" style={{ gap: 4 }}
                accessibilityLabel={`${goal.nome}, ${seal}, ${valuesHidden ? 'valor oculto' : `${brlSpoken(goal.valorGuardadoCentavos)} guardados`}`}
                onPress={() => router.navigate({ pathname: '/planejar', params: { secao: 'Metas' } })}>
                <View style={styles.line}>
                  <Txt t="body" style={{ flex: 1, fontWeight: '500' }}>{goal.nome}</Txt>
                  <Badge label={seal} tone={tone === 'good' ? 'accent' : tone === 'warn' ? 'warn' : 'neutral'} />
                </View>
                {goal.valorAlvoCentavos > 0 ? <ProgressTrack progress={progress} /> : null}
                <Txt t="small" color="textSecondary" financial>
                  {goal.valorAlvoCentavos > 0 ? `${brl(goal.valorGuardadoCentavos)} de ${brl(goal.valorAlvoCentavos)}` : `${brl(goal.valorGuardadoCentavos)} guardados`}
                </Txt>
              </MotionPressable>
            ))}
          </Panel>
        </View>
      ) : null}

      <View>
        <SectionHeader title="Entradas e saídas" />
        <FlowPanel flow={flow} onPeriod={setPeriod} />
      </View>
    </TabScreen>
  )
}

function FreeCard({ free, b, goalsCents }: { free: FreeToSpend; b: HomeBalances; goalsCents: number }) {
  const [details, setDetails] = useState(false)
  const { colors, valuesHidden } = useTheme()
  const shortfall = free.shortfall
  // O valor principal já tira o que as metas pedem no ciclo: mostrar o livre inteiro convida a gastar
  // o dinheiro delas. O livre antes das metas fica logo abaixo.
  const goals = Math.min(goalsCents, free.freeCents)
  const afterGoals = free.freeCents - goals
  const amount = shortfall?.cents ?? afterGoals
  // O livre vai até a véspera da renda (regra), não até o dia do salário.
  const until = dayMonthLong(free.windowEnd)
  const heading = shortfall ? `Falta prevista em ${dm(shortfall.date)}` : goalsCents > 0 ? `Livre depois das metas até ${until}` : `Livre até ${until}`
  const lowest = Math.max(0, free.lowest.cents)
  const parts = [
    { label: 'Livre', cents: afterGoals, color: colors.iris },
    { label: 'Metas', cents: goals, color: colors.income },
    { label: 'Margem', cents: Math.min(free.marginCents, lowest), color: colors.warning },
    { label: 'Contas até a renda', cents: Math.max(0, free.accountCents - free.lowest.cents), color: colors.borderSubtle },
  ]
  return (
    <Panel style={styles.free}>
      <MotionPressable accessibilityRole="button" aria-expanded={details}
        accessibilityLabel={`${heading}. ${valuesHidden ? 'Valor oculto' : brlSpoken(amount)}. ${details ? 'Esconder' : 'Ver'} a conta do livre`}
        onPress={() => setDetails(!details)} style={{ gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Txt t="support" color={shortfall ? 'error' : 'textSecondary'}>{heading}</Txt>
          <InfoButton title={goalsCents > 0 ? 'Livre depois das metas' : 'Livre até a renda'} text={[
            'O livre é o menor saldo previsto até a véspera da próxima renda, menos a margem de segurança. Fonte: Agenda, só o que está lançado ou previsto.',
            goalsCents > 0
              ? 'O valor grande tira também o que as metas ainda pedem neste ciclo (a divisão está em Planejar › Metas). O livre antes das metas aparece logo abaixo.'
              : 'Nenhuma meta pede aporte neste ciclo.',
            b.estimate ? `A estimativa do dia a dia (cerca de ${brl(b.estimate.monthlyCents)} por mês) não entra aqui: só no “Posso comprar?”.` : 'A estimativa do dia a dia não entra aqui: só no “Posso comprar?”.',
          ]} />
        </View>
        <HeroAmount cents={amount} color={shortfall ? 'error' : afterGoals > 0 ? 'textPrimary' : 'warning'} />
        <Txt t="small" color="textSecondary" financial={!shortfall}>
          {shortfall ? 'O saldo previsto fica negativo antes da próxima renda.'
            : afterGoals > 0 ? `≈ ${brl(Math.trunc(afterGoals / free.days))} por dia · ${count(free.days, 'dia', 'dias')}`
              : 'As metas do ciclo pedem todo o livre.'}
        </Txt>
        {!shortfall && goalsCents > 0 ? (
          <Txt t="small" color="textMuted" financial>Antes das metas {brl(free.freeCents)} · metas {brl(goalsCents)}</Txt>
        ) : null}
      </MotionPressable>
      {!shortfall && !valuesHidden ? (
        <View accessible={false} style={[styles.track, { backgroundColor: colors.surfaceMuted }]}>
          {parts.filter(({ cents }) => cents > 0).map(({ label, cents, color }) => (
            <View key={label} style={{ flex: cents, backgroundColor: color }} />
          ))}
        </View>
      ) : null}
      {details ? (
        <View style={{ gap: 9 }}>
          <BalanceLine label={`Contas até ${dm(free.windowEnd)}`} cents={-b.billsCents} />
          <BalanceLine label={`Menor saldo · ${dm(free.lowest.date)}`} cents={free.lowest.cents} />
          <BalanceLine label="Margem de segurança" cents={-free.marginCents} />
          <BalanceLine label={goalsCents > 0 ? 'Livre antes das metas' : 'Livre'} cents={free.freeCents} strong={goalsCents === 0} />
          {goalsCents > 0 ? <BalanceLine label="Metas a separar no ciclo" cents={-goalsCents} /> : null}
          {goalsCents > 0 ? <BalanceLine label="Livre depois das metas" cents={Math.max(0, free.freeCents - goalsCents)} strong /> : null}
          <BalanceLine label={`Depois da renda · ${dm(b.afterIncome.date)}`} cents={b.afterIncome.cents} />
        </View>
      ) : null}
      <Divider />
      <MotionPressable accessibilityRole="button" onPress={() => router.push('/carteira')} style={styles.account}
        accessibilityLabel={`Em conta hoje: ${valuesHidden ? 'valor oculto' : brlSpoken(b.todayCents)}. Abrir carteira`}>
        <Txt t="support" color="textSecondary" style={{ flex: 1 }}>Em conta hoje</Txt>
        <Txt t="support" financial color={b.todayCents < 0 ? 'error' : 'textPrimary'} style={{ fontWeight: '600' }}>{brl(b.todayCents)}</Txt>
        <Icon name={icons.chevron} size={11} color={colors.textDisabled} />
      </MotionPressable>
      <TextAction label={details ? 'Esconder a conta' : 'Como foi calculado?'} onPress={() => setDetails(!details)} />
    </Panel>
  )
}

function BalanceLine({ label, cents, strong = false }: { label: string; cents: number; strong?: boolean }) {
  return (
    <View style={styles.line}>
      <Txt t={strong ? 'bodyStrong' : 'support'} color={strong ? 'textPrimary' : 'textSecondary'} style={{ flex: 1 }}>{label}</Txt>
      <Txt t={strong ? 'bodyStrong' : 'support'} financial style={{ flexShrink: 1, textAlign: 'right' }}>{brl(cents)}</Txt>
    </View>
  )
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: 6 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  links: { flexDirection: 'row', gap: 16 },
  list: { paddingVertical: 0 },
  lateNote: { marginBottom: 6 },
  free: { gap: 10, paddingTop: 16, paddingBottom: 2 },
  track: { flexDirection: 'row', height: 6, borderRadius: 3, overflow: 'hidden' },
  account: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40 },
})
