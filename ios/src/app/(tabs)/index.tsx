/**
 * Início (Fase 5): saudação, o livre com a conta aberta ao tocar, saldo hoje · menor saldo ·
 * depois do salário, o gráfico por período, próximos compromissos, cartões, objetivos com o
 * ritmo e o "Para você saber" (avisos, coach, conta fixa, fechamento do mês). Tudo do motor
 * compartilhado; nada grava sem o toque no botão que diz o que vai acontecer.
 */
import { router } from 'expo-router'
import { useMemo, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import type { FreeToSpend } from '@domain/cashflow'
import { dayMonthLong, dm } from '@domain/civil'
import { periodFlow, type HomeBalances, type HomePeriod } from '@domain/home'
import { brl, brlSpoken, count } from '@domain/money'

import { Badge, Divider, EmptyState, HeroAmount, Icon, IconButton, icons, MoneyRow, Panel, ProgressTrack, SectionHeader, TextAction, Txt } from '@/components/base'
import { TabScreen } from '@/components/chrome'
import { BalanceStrip, ConfirmBadge, FlowPanel, InboxCard, WeekRow } from '@/components/home'
import { MotionPressable } from '@/components/motion'
import { longToday, monthsText } from '@/format'
import { useFinance } from '@/state/finance'
import { firstName, useDevice } from '@/state/device'
import { restoreDismissed, useHome } from '@/state/home'
import { useTheme } from '@/theme/theme'

const NOTICES_SHOWN = 3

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
  // Os que pedem ação vêm primeiro; o resto fica a um toque, para o Início não virar uma lista.
  const notices = allNotices ? home.inbox : home.inbox.slice(0, NOTICES_SHOWN)
  const flow = useMemo(() => periodFlow(f.snapshot, period, f.today), [f.snapshot, period, f.today])
  const principal = f.balances.principal
  const nome = useDevice((d) => d.nome)
  return (
    <TabScreen title={greeting(nome)} date={longToday(f.today)} actions={
      <>
        <IconButton label={valuesHidden ? 'Mostrar valores' : 'Ocultar valores'}
          icon={valuesHidden ? icons.eyeOff : icons.eye} onPress={toggleValues} />
        <IconButton label="Abrir carteira" icon={icons.wallet} onPress={() => router.push('/carteira')} />
        <IconButton label="Abrir perfil" icon={icons.profile} onPress={() => router.push('/perfil')} />
      </>
    }>
      {f.free && home.balances ? (
        <>
          <FreeCard free={f.free} b={home.balances} />
          <BalanceStrip b={home.balances} />
        </>
      ) : <EmptyState text="Livre até o salário" detail="Cadastre uma renda recorrente para calcular o livre." />}

      {home.inbox.length || home.hasDismissed ? (
        <View style={{ gap: 8 }}>
          <View style={styles.line}>
            <View style={{ flex: 1 }}><SectionHeader title="Para você saber" /></View>
            <ConfirmBadge n={home.toConfirm} />
          </View>
          {home.inbox.length === 0 ? <EmptyState text="Nada pendente por aqui" detail="Os avisos que você dispensou não voltam, a não ser que piorem." /> : null}
          {notices.map((item) => <InboxCard key={item.id} item={item} snapshot={f.snapshot} today={f.today} principal={principal} />)}
          {home.inbox.length > NOTICES_SHOWN ? (
            <TextAction label={allNotices ? 'Mostrar menos' : `Mostrar mais ${home.inbox.length - NOTICES_SHOWN}`} onPress={() => setAllNotices(!allNotices)} />
          ) : null}
          {home.hasDismissed ? <TextAction label="Mostrar os dispensados" onPress={() => void restoreDismissed()} /> : null}
        </View>
      ) : null}

      <View>
        <SectionHeader title="Entradas e saídas" />
        <FlowPanel flow={flow} onPeriod={setPeriod} />
      </View>

      <View>
        <SectionHeader title="Próximos compromissos" action="Fluxo" onAction={() => router.navigate({ pathname: '/planejar', params: { secao: 'Fluxo' } })} />
        {home.overdue.length ? (
          <View style={{ marginBottom: 10, gap: 6 }}>
            <Txt t="smallStrong" color="error">{home.overdue.length === 1 ? 'Em atraso: toque para pagar' : `${home.overdue.length} em atraso: toque para pagar`}</Txt>
            <Panel style={{ paddingVertical: 2 }}>
              {home.overdue.map((move, index) => (
                <View key={`atraso-${move.date}-${move.descricao}-${index}`}>
                  {index > 0 ? <Divider /> : null}
                  <WeekRow move={move} snapshot={f.snapshot} />
                </View>
              ))}
            </Panel>
          </View>
        ) : null}
        {home.week.length === 0 ? (
          <EmptyState text="Nenhum compromisso nos próximos 7 dias" action="Lançar" onAction={() => router.push('/lancar')} />
        ) : (
          <Panel style={{ paddingVertical: 2 }}>
            {home.week.map((move, index) => (
              <View key={`${move.date}-${move.descricao}-${index}`}>
                {index > 0 ? <Divider /> : null}
                <WeekRow move={move} snapshot={f.snapshot} today={f.today} principal={principal} />
              </View>
            ))}
          </Panel>
        )}
      </View>

      {home.cards.length ? (
        <View>
          <SectionHeader title="Cartões" action="Carteira" onAction={() => router.push('/carteira')} />
          <Panel style={{ paddingVertical: 2 }}>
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

      <View>
        <SectionHeader title="Objetivos" action="Ver todos" onAction={() => router.navigate({ pathname: '/planejar', params: { secao: 'Metas' } })} />
        {home.goals.length ? (
          <Panel style={{ gap: 12 }}>
            {home.goals.map(({ goal, progress, seal, tone, askCents, rhythm, reserveMonths }) => (
              <View key={goal.id} style={{ gap: 2 }}>
                <View style={styles.line}>
                  <Txt t="titleSmall" style={{ flex: 1 }}>{goal.nome}</Txt>
                  <Badge label={seal} tone={tone === 'good' ? 'accent' : tone === 'warn' ? 'warn' : 'neutral'} />
                </View>
                {goal.valorAlvoCentavos > 0 ? <ProgressTrack progress={progress} /> : null}
                <Txt t="small" color="textSecondary" financial>
                  {goal.valorAlvoCentavos > 0 ? `${brl(goal.valorGuardadoCentavos)} de ${brl(goal.valorAlvoCentavos)}` : `${brl(goal.valorGuardadoCentavos)} guardados`}
                  {goal.valorAlvoCentavos > 0 && askCents > 0 ? ` · pede ${brl(askCents)} por mês` : ''}
                  {reserveMonths != null ? ` · cobre ${monthsText(reserveMonths)}` : ''}
                  {rhythm && rhythm.recentMonthlyCents > 0 && rhythm.state === 'abaixo' ? ` · você tem guardado ${brl(rhythm.recentMonthlyCents)} por mês` : ''}
                </Txt>
              </View>
            ))}
          </Panel>
        ) : <EmptyState text="Nenhum objetivo em andamento" />}
      </View>
    </TabScreen>
  )
}

function FreeCard({ free, b }: { free: FreeToSpend; b: HomeBalances }) {
  const [details, setDetails] = useState(false)
  const { colors, valuesHidden } = useTheme()
  const shortfall = free.shortfall
  const amount = shortfall?.cents ?? free.freeCents
  // O livre vai até a véspera da renda (regra), não até o dia do salário.
  const heading = shortfall ? `Falta prevista em ${dm(shortfall.date)}` : `Livre para gastar até ${dayMonthLong(free.windowEnd)}`
  const lowest = Math.max(0, free.lowest.cents)
  const parts = [
    { label: 'Livre', cents: free.freeCents, color: colors.iris },
    { label: 'Margem', cents: Math.min(free.marginCents, lowest), color: colors.warning },
    { label: 'Contas até a renda', cents: Math.max(0, free.accountCents - free.lowest.cents), color: colors.borderSubtle },
  ]
  return (
    <Panel style={{ gap: 9 }}>
      <MotionPressable accessibilityRole="button" aria-expanded={details}
        accessibilityLabel={`${heading}. ${valuesHidden ? 'Valor oculto' : brlSpoken(amount)}. ${details ? 'Esconder' : 'Ver'} a conta do livre`}
        onPress={() => setDetails(!details)} style={{ gap: 2 }}>
        <View style={styles.line}>
          <Txt t="support" color={shortfall ? 'error' : 'textSecondary'} style={{ flex: 1 }}>{heading}</Txt>
          <Icon name={details ? icons.up : icons.down} size={14} color={colors.iris} />
        </View>
        <HeroAmount cents={amount} color={shortfall ? 'error' : 'textPrimary'} />
      </MotionPressable>
      <Txt t="small" color="textSecondary" financial={!shortfall}>
        {shortfall ? 'O saldo previsto fica negativo antes da próxima renda.' : `≈ ${brl(free.perDayCents)} por dia · ${count(free.days, 'dia', 'dias')} até a renda`}
      </Txt>
      {!shortfall && !valuesHidden ? (
        <View accessible={false} style={[styles.track, { backgroundColor: colors.surfaceMuted }]}>
          {parts.filter(({ cents }) => cents > 0).map(({ label, cents, color }) => (
            <View key={label} style={{ flex: cents, backgroundColor: color }} />
          ))}
        </View>
      ) : null}
      {details ? (
        <View style={{ gap: 10 }}>
          <Divider />
          <BalanceLine label="Saldo em conta hoje" cents={free.accountCents} />
          <BalanceLine label={`Contas até ${dm(free.windowEnd)}`} cents={-b.billsCents} />
          <BalanceLine label={`Menor saldo · ${dm(free.lowest.date)}`} cents={free.lowest.cents} />
          <BalanceLine label="Margem de segurança" cents={-free.marginCents} />
          <BalanceLine label="Livre" cents={free.freeCents} strong />
          <Txt t="small" color="textSecondary">Fonte: Agenda. Só o que está lançado ou previsto; nada estimado.</Txt>
          {b.estimate ? (
            <View style={{ gap: 4 }}>
              <Divider />
              <Txt t="smallStrong">Estimativa do dia a dia (fora da Agenda)</Txt>
              <Txt t="small" color="textSecondary" financial>
                Cerca de {brl(b.estimate.monthlyCents)} por mês, pela média dos últimos meses. Contando com ela, o menor saldo
                ficaria em {brl(b.estimate.lowestCents)} em {dm(b.estimate.lowestDate)}. O livre acima não muda por isso.
              </Txt>
            </View>
          ) : null}
        </View>
      ) : null}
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
  line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  track: { flexDirection: 'row', height: 7, borderRadius: 4, overflow: 'hidden' },
})
