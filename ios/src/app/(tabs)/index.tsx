import { router } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { dayMonthLong, dm } from '@domain/civil'
import type { FreeToSpend } from '@domain/cashflow'
import { brl, count } from '@domain/money'

import { Divider, EmptyState, HeroAmount, Icon, IconButton, icons, MoneyRow, Panel, ProgressTrack, SectionHeader, Txt } from '@/components/base'
import { PreviewChart } from '@/components/chart'
import { TabScreen } from '@/components/chrome'
import { MotionPressable } from '@/components/motion'
import { dateMark, longToday, movementRow } from '@/format'
import { useApp } from '@/state/app'
import { useFinance } from '@/state/finance'
import { useTheme } from '@/theme/theme'

export default function Inicio() {
  const f = useFinance()
  const demo = useApp((state) => state.space === 'demo')
  const { valuesHidden, toggleValues } = useTheme()
  return (
    <TabScreen title="Início" date={longToday(f.today)} actions={
      <>
        <IconButton label={valuesHidden ? 'Mostrar valores' : 'Ocultar valores'}
          icon={valuesHidden ? icons.eyeOff : icons.eye} onPress={toggleValues} />
        <IconButton label="Abrir carteira" icon={icons.wallet} onPress={() => router.push('/carteira')} />
      </>
    }>
      {f.free ? <FreeCard free={f.free} /> : <EmptyState text="Livre até o salário" detail="Cadastre uma renda recorrente para calcular o livre." />}

      {demo ? (
        <Panel style={{ gap: 10 }}>
          <Txt t="titleSmall">Evolução do saldo</Txt>
          <Txt t="small" color="textSecondary">Gráfico de exemplo</Txt>
          <PreviewChart />
        </Panel>
      ) : null}

      <View>
        <SectionHeader title="Próximos compromissos" action="Fluxo" onAction={() => router.navigate('/planejar')} />
        {f.week.length === 0 ? (
          <EmptyState text="Nenhum compromisso nos próximos dias" action="Lançar" onAction={() => router.push('/lancar')} />
        ) : (
          <Panel style={{ paddingVertical: 2 }}>
            {f.week.map((move, index) => (
              <View key={`${move.date}-${move.descricao}-${index}`}>
                {index > 0 ? <Divider /> : null}
                <MoneyRow {...movementRow(move)} dateMark={dateMark(move.date)} />
              </View>
            ))}
          </Panel>
        )}
      </View>

      <View>
        <SectionHeader title="Objetivos" action="Ver todos" onAction={() => router.navigate({ pathname: '/planejar', params: { secao: 'Metas' } })} />
        {f.snapshot.objetivos.length ? (
          <Panel style={{ gap: 12 }}>
            {f.snapshot.objetivos.slice(0, 3).map((goal) => {
              const progress = goal.valorGuardadoCentavos / Math.max(1, goal.valorAlvoCentavos)
              return (
                <View key={goal.id}>
                  <Txt t="titleSmall">{goal.nome}</Txt>
                  <ProgressTrack progress={progress} />
                  <Txt t="small" color="textSecondary" financial>{Math.floor(progress * 100)}% guardado</Txt>
                </View>
              )
            })}
          </Panel>
        ) : <EmptyState text="Nenhum objetivo cadastrado" />}
      </View>

      <View>
        <SectionHeader title="Para você saber" />
        {demo ? (
          <Panel style={{ gap: 6 }}>
            <Txt t="titleSmall">Fatura do cartão</Txt>
            <Txt t="support" color="textSecondary">Exemplo de aviso. Aqui você verá o vencimento e o efeito no livre.</Txt>
          </Panel>
        ) : <EmptyState text="Nenhum aviso por aqui" />}
      </View>
    </TabScreen>
  )
}

function FreeCard({ free }: { free: FreeToSpend }) {
  const [details, setDetails] = useState(false)
  const { colors, valuesHidden } = useTheme()
  const shortfall = free.shortfall
  const lowest = Math.max(0, free.lowest.cents)
  const parts = [
    { label: 'Livre', cents: free.freeCents, color: colors.iris },
    { label: 'Margem', cents: Math.min(free.marginCents, lowest), color: colors.warning },
    { label: 'Contas até a renda', cents: Math.max(0, free.accountCents - free.lowest.cents), color: colors.borderSubtle },
  ]
  return (
    <Panel style={{ gap: 14 }}>
      <MotionPressable accessible={false} onPress={() => setDetails(!details)} style={{ gap: 3 }}>
        <View style={styles.line}>
          <Txt t="support" color={shortfall ? 'error' : 'textSecondary'} style={{ flex: 1 }}>
            {shortfall ? `Falta prevista em ${dm(shortfall.date)}` : `Livre para gastar até ${dayMonthLong(free.windowEnd)}`}
          </Txt>
          <Icon name={icons.down} size={14} color={colors.iris} />
        </View>
        <HeroAmount cents={shortfall?.cents ?? free.freeCents} color={shortfall ? 'error' : 'textPrimary'} />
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
      <MotionPressable accessibilityRole="button" accessibilityState={{ expanded: details }}
        onPress={() => setDetails(!details)} style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }}>
        <Txt t="button" color="iris">{details ? 'Recolher a conta do livre' : 'Ver a conta do livre'}</Txt>
      </MotionPressable>
      {details ? (
        <View style={{ gap: 10 }}>
          <Divider />
          <BalanceLine label="Saldo em conta hoje" cents={free.accountCents} />
          <BalanceLine label={`Menor saldo · ${dm(free.lowest.date)}`} cents={free.lowest.cents} />
          <BalanceLine label="Margem de segurança" cents={free.marginCents} />
          <Txt t="small" color="textSecondary">Fonte: Agenda</Txt>
        </View>
      ) : null}
    </Panel>
  )
}

function BalanceLine({ label, cents }: { label: string; cents: number }) {
  return (
    <View style={styles.line}>
      <Txt t="support" color="textSecondary" style={{ flex: 1 }}>{label}</Txt>
      <Txt t="support" financial style={{ flexShrink: 1, textAlign: 'right' }}>{brl(cents)}</Txt>
    </View>
  )
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  track: { flexDirection: 'row', height: 7, borderRadius: 4, overflow: 'hidden' },
})
