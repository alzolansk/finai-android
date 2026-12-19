/**
 * Peças do Início (Fase 5): o gráfico de entradas e saídas por período, os três saldos, os
 * próximos compromissos com pagar/reabrir e os cartões do "Para você saber". Os números vêm de
 * `@domain/home`; as gravações, dos comandos compartilhados com o sim de um toque e o Desfazer.
 */
import { router } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import Svg, { G, Line, Rect } from 'react-native-svg'

import { makeRecurring, reopenBill } from '@data/commands'
import type { Movement } from '@domain/cashflow'
import { dm, type ISODate } from '@domain/civil'
import { HOME_PERIODS, yearExtremes, yearHeadline, type HomePeriod, type InboxItem, type PeriodFlow } from '@domain/home'
import { brl } from '@domain/money'
import type { Snapshot } from '@domain/types'

import { Badge, Button, Divider, Icon, icons, MoneyRow, Panel, TextAction, Txt } from '@/components/base'
import { Choices } from '@/components/controls'
import { dateMark, movementRow, speakMoney } from '@/format'
import { errorMessage, useApp, type NewAction } from '@/state/app'
import { dismiss } from '@/state/home'
import { useColors, useTheme } from '@/theme/theme'
import { radius } from '@/theme/type'

/** Grava com um toque (o sim é o próprio botão, com o que vai acontecer escrito nele) e mostra o erro ali. */
function useAct() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const act = async (task: () => Promise<unknown>) => {
    setBusy(true)
    setError(null)
    try {
      await task()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, act }
}

const commit = <R,>(spec: NewAction<R>) => useApp.getState().commit(spec)

// ── gráfico do período ──────────────────────────────────────────────────

export function FlowPanel({ flow, onPeriod }: { flow: PeriodFlow; onPeriod: (p: HomePeriod) => void }) {
  const { colors: c, valuesHidden } = useTheme()
  const max = Math.max(1, ...flow.bars.flatMap((b) => [b.inCents, b.outCents]))
  const n = Math.max(1, flow.bars.length)
  const slot = 310 / n
  const w = Math.min(14, slot * 0.3)
  const H = 100
  const summary = `${flow.period}: entraram ${brl(flow.inCents)}, saíram ${brl(flow.outCents)}, sobra de ${brl(flow.leftCents)}`
  return (
    <Panel style={{ gap: 10 }}>
      <Choices label="Período do gráfico" options={HOME_PERIODS} selected={flow.period} onChange={onPeriod} segmented />
      <View style={{ gap: 2 }} accessible accessibilityLabel={valuesHidden ? `${PERIOD_LEAD[flow.period]}: valor oculto` : speakMoney(summary)}>
        <Txt t="support" color="textSecondary">{PERIOD_LEAD[flow.period]}, {flow.leftCents < 0 ? 'faltou' : 'sobrou'}</Txt>
        <Txt t="display" financial color={flow.leftCents < 0 ? 'error' : 'textPrimary'}>{brl(Math.abs(flow.leftCents))}</Txt>
        <View style={styles.legend}>
          <Legend color={c.income} label={`Entrou ${valuesHidden ? '••••' : brl(flow.inCents)}`} />
          <Legend color={c.textSecondary} label={`Saiu ${valuesHidden ? '••••' : brl(flow.outCents)}`} />
        </View>
      </View>
      {valuesHidden ? null : flow.inCents === 0 && flow.outCents === 0 ? (
        <Txt t="small" color="textSecondary">Nenhum movimento neste período.</Txt>
      ) : (
        <View accessible accessibilityRole="image" accessibilityLabel={speakMoney(summary + '. ' + flow.bars.map((b) =>
          `${b.longLabel}: entrada ${brl(b.inCents)}, saída ${brl(b.outCents)}${b.partial ? ', com previsão' : ''}`).join('; '))}>
          <Svg width="100%" height={110} viewBox={`0 0 310 ${H + 4}`} preserveAspectRatio="none">
            <Line x1={0} y1={H} x2={310} y2={H} stroke={c.borderSubtle} />
            {flow.bars.map((b, i) => {
              const x = i * slot + slot / 2
              const hi = (b.inCents / max) * (H - 6), ho = (b.outCents / max) * (H - 6)
              const opacity = b.partial ? 0.45 : 1
              return (
                <G key={b.key}>
                  {hi > 0 ? <Rect x={x - w - 1} y={H - hi} width={w} height={hi} rx={Math.min(3, w / 2)} fill={c.income} opacity={opacity} /> : null}
                  {ho > 0 ? <Rect x={x + 1} y={H - ho} width={w} height={ho} rx={Math.min(3, w / 2)} fill={c.textSecondary} opacity={opacity} /> : null}
                </G>
              )
            })}
          </Svg>
          <View style={styles.axis}>
            {flow.bars.map((b) => <Txt key={b.key} t="label" color="textMuted" numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>{b.label}</Txt>)}
          </View>
        </View>
      )}
      {flow.partial && !valuesHidden ? <Txt t="small" color="textMuted">Barras mais claras incluem o que ainda está previsto.</Txt> : null}
      {flow.year && flow.period === 'Ano' && !flow.year.isEmpty ? (
        <View style={{ gap: 6 }}>
          <Divider />
          <Txt t="support" financial>{yearHeadline(flow.year)}</Txt>
          {yearExtremes(flow.year) ? <Txt t="small" color="textSecondary" financial>{yearExtremes(flow.year)}</Txt> : null}
          {flow.year.trends.map((t) => (
            <Txt key={t.categoria} t="small" color="textSecondary" financial>
              {t.categoria}: {brl(t.recentMonthlyCents)} por mês nos últimos três meses, {brl(Math.abs(t.diffCents))} {t.diffCents > 0 ? 'a mais' : 'a menos'} que nos três anteriores.
            </Txt>
          ))}
        </View>
      ) : null}
    </Panel>
  )
}

/** O começo da frase do período: "Neste mês, sobrou R$ 820,00". */
const PERIOD_LEAD: Record<HomePeriod, string> = { Semana: 'Nesta semana', Mês: 'Neste mês', '3 meses': 'Nos últimos 3 meses', Ano: 'Neste ano' }

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }} accessible={false}>
      <View style={{ width: 9, height: 9, borderRadius: 2, backgroundColor: color }} />
      <Txt t="small" color="textSecondary">{label}</Txt>
    </View>
  )
}

// ── próximos compromissos ───────────────────────────────────────────────

/** Onde se paga um compromisso da Agenda: a folha da conta (ou fatura) ou a da parcela da dívida. */
export function payTarget(move: Movement): (() => void) | undefined {
  const src = move.source
  if (src?.kind === 'conta') return () => router.push({ pathname: '/pagar-fatura', params: { contaId: String(src.c.id) } })
  if (src?.kind === 'parcela') return () => router.push({ pathname: '/pagar-parcela', params: { id: String(src.p.divida.id) } })
  return undefined
}

/**
 * Uma linha de compromisso com Pagar (ou Recebi) e Reabrir. Pagar abre a folha, onde se escolhe a
 * conta e quando foi pago (hoje, no vencimento ou outra data); a linha inteira também abre.
 */
export function WeekRow({ move, snapshot }: { move: Movement; snapshot: Snapshot; today?: ISODate; principal?: string }) {
  const { busy, error, act } = useAct()
  const src = move.source
  const open = payTarget(move)
  let action: { label: string; run: () => void } | null = null
  if (src?.kind === 'conta') {
    const c = src.c
    const fatura = snapshot.faturas.some((f) => f.contaId === c.id)
    const paid = c.status === 'pago'
    if (paid && !fatura) {
      action = { label: 'Reabrir', run: () => void act(() => commit({ tipo: 'reabrir_conta', resumo: `${c.nome}: pagamento reaberto`, run: (d) => reopenBill(d, c.id, c.rev) })) }
    } else if (open) action = { label: paid ? 'Ver' : c.tipo === 'a_receber' ? 'Recebi' : 'Pagar', run: open }
  } else if (src?.kind === 'parcela' && open) action = { label: 'Pagar', run: open }
  return (
    <View>
      <View style={styles.weekRow}>
        <View style={{ flex: 1 }}><MoneyRow {...movementRow(move)} dateMark={dateMark(move.date)} onPress={open} /></View>
        {action ? <TextAction label={busy ? '…' : action.label} onPress={action.run} /> : null}
      </View>
      {error ? <Txt t="small" color="error" accessibilityRole="alert">{error}</Txt> : null}
    </View>
  )
}

// ── "Para você saber" ───────────────────────────────────────────────────

const KIND_ICON: Record<InboxItem['kind'], { icon: typeof icons.warning; tone: 'iris' | 'warning' | 'error' | 'income' }> = {
  conta: { icon: icons.cash, tone: 'warning' },
  entrada: { icon: icons.bank, tone: 'income' },
  limite: { icon: icons.warning, tone: 'warning' },
  falta: { icon: icons.warning, tone: 'error' },
  fixo: { icon: icons.scale, tone: 'iris' },
  coach: { icon: icons.sparkles, tone: 'iris' },
  fechamento: { icon: icons.plan, tone: 'iris' },
  acompanhamento: { icon: icons.sparkles, tone: 'warning' },
}

export function InboxCard({ item, snapshot, today, principal }: { item: InboxItem; snapshot: Snapshot; today: ISODate; principal: string }) {
  const c = useColors()
  const { busy, error, act } = useAct()
  const { icon, tone } = KIND_ICON[item.kind]
  const toneColor = { iris: c.iris, warning: c.warning, error: c.error, income: c.income }[tone]
  const toneSoft = { iris: c.irisSoft, warning: c.warningSoft, error: c.errorSoft, income: c.incomeSoft }[tone]
  const drop = () => void act(() => dismiss(item, today))
  const actions: { label: string; primary?: boolean; run: () => void }[] = []
  const src = item.movement?.source
  const open = item.movement ? payTarget(item.movement) : undefined
  if (item.kind === 'conta' && src?.kind === 'conta' && open) {
    actions.push({ label: snapshot.faturas.some((f) => f.contaId === src.c.id) ? 'Pagar fatura' : 'Já paguei', primary: true, run: open })
  } else if (item.kind === 'conta' && src?.kind === 'parcela' && open) {
    actions.push({ label: 'Já paguei', primary: true, run: open })
  } else if (item.kind === 'entrada' && src?.kind === 'conta' && open) {
    actions.push({ label: 'Recebi', primary: true, run: open })
  } else if (item.kind === 'fixo' && item.fixed) {
    const t = item.fixed.latest
    actions.push({
      label: 'Tornar fixo', primary: true,
      run: () => void act(async () => {
        await commit({ tipo: 'tornar_fixo', resumo: `${item.fixed!.name}: todo mês`, run: (d) => makeRecurring(d, t.id, t.rev) })
        await dismiss(item, today)
      }),
    })
  } else if (item.kind === 'limite') actions.push({ label: 'Ver orçamento', run: () => router.navigate({ pathname: '/planejar', params: { secao: 'Orçamento' } }) })
  else if (item.kind === 'falta') actions.push({ label: 'Ver o fluxo', run: () => router.navigate({ pathname: '/planejar', params: { secao: 'Fluxo' } }) })
  const dismissLabel = item.kind === 'fixo' ? 'Não é fixo' : item.kind === 'coach' ? 'Já sei' : item.kind === 'fechamento' ? 'Pronto' : 'Dispensar'
  const closing = item.closing
  return (
    <Panel style={{ gap: 8 }}>
      <View style={styles.inboxHead}>
        <View style={[styles.inboxIcon, { backgroundColor: toneSoft }]} accessible={false}><Icon name={icon} size={14} color={toneColor} /></View>
        <View style={{ flex: 1, gap: 2 }}>
          <Txt t="body" style={{ fontWeight: '600' }}>{item.title}</Txt>
          <Txt t="support" color="textSecondary" financial={item.kind === 'fechamento' || item.kind === 'coach' || item.kind === 'limite' || item.kind === 'acompanhamento'}>{item.body}</Txt>
        </View>
        {item.valueCents > 0 && (item.kind === 'conta' || item.kind === 'entrada' || item.kind === 'fixo') ? (
          <Txt t="bodyStrong" financial color={item.kind === 'entrada' ? 'income' : 'textPrimary'}>{item.kind === 'entrada' ? '+ ' : ''}{brl(item.valueCents)}</Txt>
        ) : null}
      </View>
      {closing && (closing.diffs.length || closing.missing.length) ? (
        <View style={{ gap: 4, paddingLeft: 38 }}>
          {closing.missing.map((m) => <Txt key={m.name} t="small" color="textSecondary" financial>Não apareceu: {m.name}, que costuma ser {brl(m.cents)}.</Txt>)}
          {closing.diffs.map((d) => <Txt key={d.categoria} t="small" color="textSecondary" financial>{d.categoria}: {brl(d.cents)} (média {brl(d.averageCents)})</Txt>)}
        </View>
      ) : null}
      <View style={styles.inboxActions}>
        {actions.map((a) => <View key={a.label} style={{ flexGrow: 1 }}><Button label={a.label} primary={a.primary} disabled={busy} onPress={a.run} /></View>)}
        <TextAction label={dismissLabel} onPress={() => { if (!busy) drop() }} />
      </View>
      {error ? <Txt t="small" color="error" accessibilityRole="alert">{error}</Txt> : null}
    </Panel>
  )
}

export function ConfirmBadge({ n }: { n: number }) {
  if (!n) return null
  return <Badge tone="warn" label={n === 1 ? '1 para confirmar' : `${n} para confirmar`} />
}

const styles = StyleSheet.create({
  axis: { flexDirection: 'row', marginTop: 2 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
  weekRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  inboxHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  inboxIcon: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  inboxActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 16, paddingLeft: 38 },
})
