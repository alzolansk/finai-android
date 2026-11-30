import { router } from 'expo-router'
import { StyleSheet, View } from 'react-native'

import { dayMonthLong, dm } from '@domain/civil'
import { incomeNoun, type FreeToSpend } from '@domain/cashflow'
import { count } from '@domain/money'

import { Button, Divider, EmptyState, MoneyRow, Panel, ProgressTrack, SectionHeader, TextAction, Txt } from '@/components/base'
import { TabScreen } from '@/components/chrome'
import { longToday, money, movementRow } from '@/format'
import { useFinance } from '@/state/finance'
import { useColors } from '@/theme/theme'
import { radius } from '@/theme/type'

/** Hoje (HomeScreen do Android): livre até o salário, próximos 7 dias e metas. */
export default function Hoje() {
  const f = useFinance()
  return (
    <TabScreen title="Hoje" subtitle={longToday(f.today)}>
      <FreeCard free={f.free} />

      <View>
        <SectionHeader title="Próximos 7 dias" action="Agenda ›" onAction={() => router.navigate('/agenda')} />
        {f.week.length === 0
          ? <EmptyState text="Nada previsto nos próximos 7 dias." action="Lançar conta" onAction={() => router.push('/lancar')} />
          : (
            <Panel style={{ paddingVertical: 4 }}>
              {f.week.map((m, i) => (
                <View key={`${m.date}-${m.descricao}-${i}`}>
                  {i > 0 ? <Divider /> : null}
                  <MoneyRow {...movementRow(m)} />
                </View>
              ))}
            </Panel>
          )}
        <Txt t="small" color="textMuted" style={{ marginTop: 6 }}>Toque para pagar ou reabrir. Parcelas e lançamentos abrem suas ações.</Txt>
      </View>

      <Panel>
        <SectionHeader title="Metas" action="Planos ›" onAction={() => router.navigate('/planos')} />
        {f.snapshot.objetivos.length === 0 ? <Txt t="support" color="textMuted">Nenhuma meta ainda.</Txt> : null}
        {f.snapshot.objetivos.slice(0, 2).map((g) => {
          const progress = g.valorAlvoCentavos > 0 ? g.valorGuardadoCentavos / g.valorAlvoCentavos : 0
          return (
            <View key={g.id} style={{ paddingVertical: 6 }}>
              <View style={styles.between}>
                <Txt t="body">{g.nome}</Txt>
                <Txt t="button" color="emeraldDark">{Math.floor(progress * 100)}%</Txt>
              </View>
              <ProgressTrack progress={progress} />
            </View>
          )
        })}
      </Panel>
    </TabScreen>
  )
}

function FreeCard({ free }: { free: FreeToSpend | null }) {
  const c = useColors()
  if (!free) {
    return (
      <Panel>
        <Txt t="support" color="textMuted">Informe uma renda recorrente para calcular a janela e a margem.</Txt>
        <TextAction label="Informar renda" />
      </Panel>
    )
  }
  const short = free.shortfall
  const lowest = Math.max(0, free.lowest.cents)
  const parts = [
    { label: 'Vai sair', cents: Math.max(0, free.accountCents - free.lowest.cents), color: c.textDisabled, text: 'textMuted' as const },
    { label: 'Margem', cents: Math.min(free.marginCents, lowest), color: c.amber, text: 'amberDark' as const },
    { label: 'Livre', cents: free.freeCents, color: c.emerald, text: 'emeraldDark' as const },
  ]
  const total = Math.max(1, parts.reduce((s, p) => s + p.cents, 0))
  return (
    <Panel>
      <Txt t="label" color={short ? 'roseDark' : 'textMuted'}>
        {short
          ? `FALTA PREVISTA · ${dm(short.date)}`
          : `LIVRE ATÉ ${dayMonthLong(free.windowEnd).toUpperCase()}, VÉSPERA DO ${incomeNoun(free.nextIncome).toUpperCase()}`}
      </Txt>
      <Txt t="hero" color={short ? 'roseDark' : 'textPrimary'} style={{ marginTop: 14 }}>
        {short ? `Faltam ${money(short.cents)}` : money(free.freeCents)}
      </Txt>
      <Txt t="support" color="textSecondary" style={{ marginTop: 4 }}>
        {short
          ? short.causa ?? 'O saldo previsto fica negativo antes da próxima renda.'
          : `cerca de ${money(free.perDayCents)} por dia nos próximos ${count(free.days, 'dia', 'dias')}`}
      </Txt>

      {!short ? (
        <>
          <View accessible accessibilityLabel={parts.map((p) => `${p.label} ${money(p.cents)}`).join(', ')}
            style={[styles.bar, { backgroundColor: c.surfaceMuted }]}>
            {parts.map((p) => p.cents > 0 ? <View key={p.label} style={{ flex: p.cents / total, backgroundColor: p.color }} /> : null)}
          </View>
          <View style={styles.legend}>
            {parts.map((p) => (
              <View key={p.label} style={{ flex: 1 }}>
                <Txt t="small" color={p.text}>■ {p.label}</Txt>
                <Txt t="smallStrong" color={p.label === 'Livre' ? 'emeraldDark' : 'textPrimary'}>{money(p.cents)}</Txt>
              </View>
            ))}
          </View>
          {free.insideMargin
            ? <Txt t="small" color="amberDark" style={{ marginTop: 8 }}>O saldo previsto usa parte da margem de segurança de {money(free.marginCents)}. Nada livre por enquanto.</Txt>
            : null}
        </>
      ) : null}

      <View style={{ marginTop: 14 }}><Divider /></View>
      <View style={[styles.between, { minHeight: 52 }]}>
        <Txt t="small" color="textSecondary" style={{ flex: 1 }}>Em conta {money(free.accountCents)} · ainda não conferido</Txt>
        <TextAction label="Por quê ›" />
      </View>
      <View style={styles.actions}>
        <Button label="Posso comprar?" primary />
        <Button label="Conferir saldo" />
      </View>
    </Panel>
  )
}

const styles = StyleSheet.create({
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  bar: { flexDirection: 'row', height: 10, borderRadius: radius.xs, overflow: 'hidden', marginTop: 14 },
  legend: { flexDirection: 'row', gap: 8, marginTop: 10 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
})
