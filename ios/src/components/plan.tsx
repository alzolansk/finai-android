/**
 * Peças do Planejar (Fase 7): o calendário do Fluxo, o dia tocado, a projeção em degraus com a
 * linha da margem, o comprometimento da renda e o gráfico dos meses do simulador. Os números vêm
 * de `@domain/plan`; aqui só se desenha.
 */
import { router } from 'expo-router'
import { useState } from 'react'
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native'
import Svg, { Circle, Line, Path } from 'react-native-svg'

import type { Movement } from '@domain/cashflow'
import { MONTHS_ABBR, dm, fullDate, ymLong, ymOf, type ISODate } from '@domain/civil'
import { brl } from '@domain/money'
import { COMMITMENT_WARN, dayHasIn, dayHasOut, percent, type FlowCalendar, type FlowProjection, type IncomeCommitment, type MonthLow } from '@domain/plan'
import type { AgendaDay } from '@domain/queries'

import { axisLabel, axisTicks } from '@/components/chart-scale'
import { Badge, Divider, IconButton, icons, MoneyRow, Panel, ProgressTrack, TextAction, Txt } from '@/components/base'
import { Choices } from '@/components/controls'
import { payTarget } from '@/components/home'
import { Notice } from '@/components/form'
import { MotionPressable } from '@/components/motion'
import { movementRow, speakMoney } from '@/format'
import { useColors, useTheme } from '@/theme/theme'
import { radius } from '@/theme/type'

const WEEKDAY_INITIALS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S']
const W = 310

// ── calendário ──────────────────────────────────────────────────────────

export function MonthCalendar({ cal, today, selected, tightest, onSelect, onMonth }: {
  cal: FlowCalendar; today: ISODate; selected: ISODate; tightest: ISODate | null
  onSelect: (date: ISODate) => void; onMonth: (by: -1 | 1 | 0) => void
}) {
  const c = useColors()
  const { width, fontScale } = useWindowDimensions()
  const compact = width < 340 || fontScale >= 1.45
  const withMoves = cal.days.filter((d) => d.movements.length || d.emAberto.length)
  return (
    <Panel style={{ gap: 8 }}>
      <View style={styles.between}>
        <IconButton label="Mês anterior" icon={icons.back} onPress={() => onMonth(-1)} />
        <MotionPressable accessibilityRole="button" accessibilityLabel={`${ymLong(cal.month)}. Tocar volta para hoje`}
          onPress={() => onMonth(0)} style={{ flex: 1, alignItems: 'center' }}>
          <Txt t="titleSmall">{ymLong(cal.month)}</Txt>
          {cal.month !== ymOf(today) ? <Txt t="small" color="iris">Voltar para hoje</Txt> : null}
        </MotionPressable>
        <IconButton label="Próximo mês" icon={icons.chevron} onPress={() => onMonth(1)} />
      </View>
      {compact ? (
        withMoves.length ? (
          <Choices label="Dias com movimentos" options={withMoves.map((d) => dm(d.date))} selected={dm(selected)}
            onChange={(v) => { const d = withMoves.find((x) => dm(x.date) === v); if (d) onSelect(d.date) }} />
        ) : <Txt t="small" color="textSecondary">Nenhum movimento neste mês.</Txt>
      ) : (
        <View style={styles.grid}>
          {WEEKDAY_INITIALS.map((letter, i) => (
            <Txt key={`w${i}`} t="label" color="textMuted" style={styles.weekday}>{letter}</Txt>
          ))}
          {Array.from({ length: cal.leading }, (_, i) => <View key={`b${i}`} style={styles.cell} />)}
          {cal.days.map((d) => {
            const isSel = d.date === selected
            const isToday = d.date === today
            const isLow = d.date === tightest
            const label = [fullDate(d.date), isToday ? 'hoje' : null, isLow ? 'dia mais apertado' : null,
              d.movements.length ? `${d.movements.length} ${d.movements.length === 1 ? 'movimento' : 'movimentos'}` : null].filter(Boolean).join(', ')
            return (
              <MotionPressable key={d.date} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: isSel }}
                feedback="selection" onPress={() => onSelect(d.date)}
                style={[styles.cell, styles.day, {
                  backgroundColor: isSel ? c.irisSoft : isLow ? c.warningSoft : 'transparent',
                  borderColor: isToday ? c.iris : 'transparent',
                }]}>
                <Txt t="smallStrong" color={isSel || isToday ? 'iris' : d.date < today ? 'textMuted' : 'textPrimary'}>{Number(d.date.slice(8, 10))}</Txt>
                <View style={styles.dots}>
                  {dayHasIn(d) ? <View style={[styles.dot, { backgroundColor: c.income }]} /> : null}
                  {dayHasOut(d) ? <View style={[styles.dot, { backgroundColor: d.emAberto.length ? c.error : c.textSecondary }]} /> : null}
                </View>
              </MotionPressable>
            )
          })}
        </View>
      )}
      <View style={styles.legend}>
        <Legend color={c.income} label="Entrada" />
        <Legend color={c.textSecondary} label="Saída" />
        <Legend color={c.error} label="Em aberto" />
        <Legend color={c.warning} label="Dia mais apertado" square />
      </View>
    </Panel>
  )
}

function Legend({ color, label, square }: { color: string; label: string; square?: boolean }) {
  return (
    <View style={styles.legendItem}>
      <View style={{ width: 8, height: 8, borderRadius: square ? 2 : 4, backgroundColor: color }} />
      <Txt t="small" color="textSecondary">{label}</Txt>
    </View>
  )
}

/** O dia tocado: o saldo ao fim dele e o que vence (ou aconteceu) nele. */
export function DayDetail({ day, today }: { day: AgendaDay; today: ISODate }) {
  const future = day.date >= today
  const open = (m: Movement) => {
    if (m.source?.kind === 'conta' || m.source?.kind === 'parcela') return payTarget(m)
    if (m.source?.kind !== 'lancamento' || m.source.t.id <= 0) return undefined
    const t = m.source.t
    return () => router.push({ pathname: '/lancamento', params: { id: String(t.id), mes: ymOf(m.date) } })
  }
  return (
    <Panel style={{ gap: 8 }}>
      <Txt t="titleSmall">{fullDate(day.date).replace(/^./, (x) => x.toUpperCase())}</Txt>
      {day.balanceCents != null ? (
        <View style={styles.between}>
          <Txt t="support" color="textSecondary">{future ? 'Saldo previsto no fim do dia' : 'Saldo no fim do dia'}</Txt>
          <Txt t="bodyStrong" financial color={day.balanceCents < 0 ? 'error' : 'textPrimary'}>{brl(day.balanceCents)}</Txt>
        </View>
      ) : <Txt t="small" color="textSecondary">Antes do primeiro registro não há saldo a mostrar.</Txt>}
      {day.movements.length ? (
        <View>
          {day.movements.map((m, i) => (
            <View key={`${m.descricao}-${i}`}>
              {i > 0 ? <Divider /> : null}
              <MoneyRow {...movementRow(m)} onPress={open(m)} />
            </View>
          ))}
        </View>
      ) : <Txt t="small" color="textSecondary">{future ? 'Nada vence neste dia.' : 'Nenhum movimento neste dia.'}</Txt>}
      {day.emAberto.map((m, i) => (
        <View key={`a${i}`} style={{ gap: 2 }}>
          <Txt t="small" color="error" financial>
            {m.descricao} venceu neste dia e continua em aberto: {brl(-m.cents)} conta no saldo de hoje.
          </Txt>
          {payTarget(m) ? <TextAction label={m.cents > 0 ? `Recebi ${m.descricao}` : `Pagar ${m.descricao}`} onPress={payTarget(m)!} /> : null}
        </View>
      ))}
    </Panel>
  )
}

// ── projeção em degraus ─────────────────────────────────────────────────

function scaleY(values: number[], H: number, pad = 8) {
  const lo = Math.min(...values), hi = Math.max(...values)
  const span = Math.max(1, hi - lo)
  return (v: number) => pad + (H - 2 * pad) * (1 - (v - lo) / span)
}

export function StepProjection({ p }: { p: FlowProjection }) {
  const { colors: c, valuesHidden } = useTheme()
  const H = 120
  const n = p.series.length
  const y = scaleY([...p.series.map((d) => d.cents), p.marginCents, Math.min(0, ...p.series.map((d) => d.cents))], H)
  const x = (i: number) => (n <= 1 ? 6 : 6 + (i / (n - 1)) * (W - 12))
  let d = `M ${x(0)} ${y(p.series[0]?.cents ?? 0)}`
  p.series.forEach((s, i) => { if (i > 0) d += ` H ${x(i)} V ${y(s.cents)}` })
  const lowIndex = p.series.findIndex((s) => s.date === p.tightest.date)
  const monthStart = p.series.findIndex((s) => s.date.endsWith('-01'))
  const summary = `Saldo previsto de hoje até ${dm(p.end)}. Dia mais apertado: ${dm(p.tightest.date)}, com ${brl(p.tightest.cents)}. Margem de segurança: ${brl(p.marginCents)}.`
  return (
    <Panel style={{ gap: 8 }}>
      <View style={styles.between}>
        <Txt t="titleSmall" style={{ flex: 1 }}>Projeção do saldo</Txt>
        <Txt t="small" color="textSecondary">até {dm(p.end)}</Txt>
      </View>
      {valuesHidden ? <Txt t="small" financial>Valores do gráfico</Txt> : (
        <View accessible accessibilityRole="image" accessibilityLabel={speakMoney(summary)}>
          <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
            {p.negative ? <Line x1={0} y1={y(0)} x2={W} y2={y(0)} stroke={c.error} strokeWidth={1} /> : null}
            <Line x1={0} y1={y(p.marginCents)} x2={W} y2={y(p.marginCents)} stroke={c.warning} strokeDasharray="4 4" />
            {monthStart > 0 ? <Line x1={x(monthStart)} y1={0} x2={x(monthStart)} y2={H} stroke={c.borderSubtle} /> : null}
            <Path d={d} fill="none" stroke={c.iris} strokeWidth={2.2} />
            {lowIndex >= 0 ? <Circle cx={x(lowIndex)} cy={y(p.tightest.cents)} r={4} fill={c.warning} /> : null}
          </Svg>
          <View style={styles.between}>
            <Txt t="label" color="textMuted">HOJE</Txt>
            {monthStart > 0 ? <Txt t="label" color="textMuted">{MONTHS_ABBR[Number(p.series[monthStart].date.slice(5, 7)) - 1].toUpperCase()}</Txt> : null}
            <Txt t="label" color="textMuted">{dm(p.end)}</Txt>
          </View>
        </View>
      )}
      <View style={styles.between}>
        <Txt t="support" color="textSecondary" style={{ flex: 1 }}>Dia mais apertado</Txt>
        <Txt t="bodyStrong" financial color={p.negative ? 'error' : p.belowMargin ? 'warning' : 'textPrimary'}>{brl(p.tightest.cents)} em {dm(p.tightest.date)}</Txt>
      </View>
      {p.tightest.causa ? <Txt t="small" color="textSecondary">Depois de {p.tightest.causa}.</Txt> : null}
      {p.negative ? <Notice text={`O saldo fica negativo em ${dm(p.tightest.date)}. Veja o que vence antes disso no calendário.`} />
        : p.belowMargin ? <Notice tone="warn" text={`O saldo fica abaixo da margem de segurança de ${brl(p.marginCents)} em ${dm(p.tightest.date)}.`} /> : null}
      <Txt t="small" color="textMuted">Linha tracejada: margem de segurança.</Txt>
    </Panel>
  )
}

// ── comprometimento da renda ────────────────────────────────────────────

export function CommitmentPanel({ c }: { c: IncomeCommitment }) {
  const colors = useColors()
  const month = ymLong(c.month).replace(/ de \d{4}$/, '').toLowerCase()
  return (
    <Panel style={{ gap: 8 }}>
      <View style={styles.between}>
        <Txt t="titleSmall" style={{ flex: 1 }}>Comprometimento da renda</Txt>
        {c.ratio != null ? <Badge label={c.high ? 'Acima de 60%' : 'Até 60%'} tone={c.high ? 'warn' : 'neutral'} /> : null}
      </View>
      {c.ratio == null ? (
        <Txt t="support" color="textSecondary">Sem renda que se repete em {month}. Cadastre a renda principal para ver quanto dela já tem destino.</Txt>
      ) : (
        <>
          <Txt t="support" financial>
            Os compromissos de {month} levam <Txt t="bodyStrong" color={c.high ? 'warning' : 'textPrimary'}>{percent(c.ratio)}</Txt> da renda: {brl(c.committedCents)} de {brl(c.incomeCents)}.
          </Txt>
          <ProgressTrack progress={c.ratio} color={c.high ? colors.warning : colors.iris} />
          {c.parts.map((p) => (
            <View key={p.label} style={styles.between}>
              <Txt t="small" color="textSecondary">{p.label}</Txt>
              <Txt t="smallStrong" financial>{brl(p.cents)}</Txt>
            </View>
          ))}
          {c.high ? <Notice tone="warn" text={`Acima de ${percent(COMMITMENT_WARN)}, sobra pouco para o dia a dia e para imprevistos.`} /> : null}
        </>
      )}
      <Txt t="small" color="textMuted">Faturas, contas, gastos fixos e parcelas, sem o dia a dia.</Txt>
    </Panel>
  )
}

// ── os meses do simulador ───────────────────────────────────────────────

/**
 * Menor saldo de cada mês, sem e com a compra, com a escala em reais à esquerda. Tocar num mês
 * mostra os dois valores e a diferença (o mesmo texto vai para o leitor de tela).
 */
export function MonthLowsChart({ months, marginCents }: { months: MonthLow[]; marginCents: number }) {
  const { colors: c, valuesHidden } = useTheme()
  const [sel, setSel] = useState<number | null>(null)
  if (valuesHidden || months.length === 0) return null
  const H = 140
  const PAD = 10
  const ticks = axisTicks([...months.flatMap((m) => [m.withoutCents, m.withCents]), marginCents])
  const lo = ticks[0], hi = ticks[ticks.length - 1]
  const y = (v: number) => PAD + (H - 2 * PAD) * (1 - (v - lo) / Math.max(1, hi - lo))
  const slot = W / months.length
  const x = (i: number) => slot * i + slot / 2
  const line = (pick: (m: MonthLow) => number) => months.map((m, i) => `${i ? 'L' : 'M'} ${x(i)} ${y(pick(m))}`).join(' ')
  const at = sel != null && sel < months.length ? months[sel] : null
  const spoken = (m: MonthLow) => `${ymLong(m.month)}: sem a compra ${brl(m.withoutCents)}, com a compra ${brl(m.withCents)}`
  return (
    <View style={{ gap: 6 }}>
      <View style={[styles.readout, { backgroundColor: c.surfaceMuted }]} accessibilityLiveRegion="polite">
        {at ? (
          <>
            <Txt t="smallStrong">{ymLong(at.month)} · menor saldo</Txt>
            <View style={styles.between}>
              <Txt t="small" color="textSecondary" financial>Sem a compra {brl(at.withoutCents)}</Txt>
              <Txt t="smallStrong" financial color={at.withCents < marginCents ? 'error' : 'iris'}>Com {brl(at.withCents)}</Txt>
            </View>
            <Txt t="small" color="textMuted" financial>
              {at.withoutCents - at.withCents > 0 ? `A compra tira ${brl(at.withoutCents - at.withCents)} neste mês` : 'A compra não pesa neste mês'}
              {at.withCents < marginCents ? ` · abaixo da margem de ${brl(marginCents)}` : ''}
            </Txt>
          </>
        ) : <Txt t="small" color="textSecondary">Toque num mês para ver os valores.</Txt>}
      </View>
      <View style={{ flexDirection: 'row' }}>
        <View style={{ width: 58, height: H }} accessible={false}>
          {ticks.map((t) => (
            <Txt key={t} t="label" color="textMuted" numberOfLines={1}
              style={{ position: 'absolute', right: 6, top: y(t) - 7, fontSize: 10, lineHeight: 14 }}>{axisLabel(t)}</Txt>
          ))}
        </View>
        <View style={{ flex: 1, height: H }}>
          <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
            {ticks.map((t) => <Line key={t} x1={0} y1={y(t)} x2={W} y2={y(t)} stroke={c.borderHairline} strokeWidth={1} />)}
            {at ? <Line x1={x(sel!)} y1={PAD / 2} x2={x(sel!)} y2={H - PAD / 2} stroke={c.textMuted} strokeWidth={1} /> : null}
            <Line x1={0} y1={y(marginCents)} x2={W} y2={y(marginCents)} stroke={c.warning} strokeDasharray="4 4" />
            <Path d={line((m) => m.withoutCents)} fill="none" stroke={c.textMuted} strokeWidth={1.6} strokeDasharray="5 4" />
            <Path d={line((m) => m.withCents)} fill="none" stroke={c.iris} strokeWidth={2.4} />
            {months.map((m, i) => (
              <Circle key={`s-${m.month}`} cx={x(i)} cy={y(m.withoutCents)} r={i === sel ? 3.5 : 0} fill={c.textMuted} />
            ))}
            {months.map((m, i) => (
              <Circle key={m.month} cx={x(i)} cy={y(m.withCents)} r={i === sel ? 5.5 : 3.5} fill={m.withCents < marginCents ? c.error : c.iris} />
            ))}
          </Svg>
          <View style={StyleSheet.absoluteFill}>
            <View style={{ flex: 1, flexDirection: 'row' }}>
              {months.map((m, i) => (
                <Pressable key={m.month} accessibilityRole="button" accessibilityLabel={speakMoney(spoken(m))} accessibilityState={{ selected: i === sel }}
                  onPress={() => setSel(i === sel ? null : i)} style={{ flex: 1 }} />
              ))}
            </View>
          </View>
        </View>
      </View>
      <View style={{ flexDirection: 'row', paddingLeft: 58 }}>
        {months.map((m, i) => (
          <Txt key={m.month} t="label" color={i === sel ? 'iris' : 'textMuted'} style={{ flex: 1, textAlign: 'center' }}>{MONTHS_ABBR[Number(m.month.slice(5, 7)) - 1].toUpperCase()}</Txt>
        ))}
      </View>
      <View style={styles.legend}>
        <LegendLine color={c.iris} label="Com a compra" />
        <LegendLine color={c.textMuted} label="Sem a compra" dashed />
        <LegendLine color={c.warning} label="Margem" dashed />
      </View>
    </View>
  )
}

function LegendLine({ color, label, dashed }: { color: string; label: string; dashed?: boolean }) {
  return (
    <View style={styles.legendItem}>
      <Svg width={16} height={6}><Line x1={0} y1={3} x2={16} y2={3} stroke={color} strokeWidth={2} strokeDasharray={dashed ? '3 2' : undefined} /></Svg>
      <Txt t="small" color="textSecondary">{label}</Txt>
    </View>
  )
}

const styles = StyleSheet.create({
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  weekday: { width: '14.28%', textAlign: 'center', paddingBottom: 2 },
  cell: { width: '14.28%' },
  day: { minHeight: 44, alignItems: 'center', justifyContent: 'center', gap: 3, borderRadius: radius.sm, borderWidth: 1.5 },
  dots: { flexDirection: 'row', gap: 3, height: 5 },
  dot: { width: 5, height: 5, borderRadius: 2.5 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'center' },
  readout: { borderRadius: radius.sm, paddingHorizontal: 10, paddingVertical: 8, gap: 2, minHeight: 62, justifyContent: 'center' },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
})
