/**
 * Planejar › Metas: como o valor mensal das metas se divide entre os recebimentos do mês
 * (automática pelo valor de cada um, tudo num recebimento ou percentuais escolhidos) e quanto as
 * metas pesam no "Posso comprar?". Grava só no `meta.planejamento` (não é dado financeiro); a
 * divisão vale para o Planejar por ciclo e para o simulador.
 */
import { useMemo } from 'react'
import { StyleSheet, View } from 'react-native'

import { dm, ymLong } from '@domain/civil'
import { goalSplitPreview } from '@domain/cycles'
import { brl } from '@domain/money'
import { planningOf, receiptName } from '@domain/split'
import type { AporteModo, Planejamento } from '@domain/types'

import { Divider, IconButton, icons, Panel, Txt } from '@/components/base'
import { Choices } from '@/components/controls'
import { InfoLabel } from '@/components/info'
import { useApp } from '@/state/app'
import { useToday } from '@/state/finance'

const MODES: { modo: AporteModo; label: string }[] = [
  { modo: 'automatico', label: 'Automática' },
  { modo: 'unico', label: 'Um recebimento' },
  { modo: 'personalizado', label: 'Personalizada' },
]
const PURCHASE = { proteger: 'Não recomendar', flexivel: 'Só avisar' } as const
const STEP = 5

/** Percentuais iniciais da divisão personalizada: os da automática, arredondados, somando 100. */
function startParts(cents: number[]): number[] {
  const total = cents.reduce((a, x) => a + x, 0)
  const parts = cents.map((x) => (total > 0 ? Math.round((x * 100) / total / STEP) * STEP : Math.round(100 / cents.length)))
  parts[parts.length - 1] = Math.max(0, 100 - parts.slice(0, -1).reduce((a, x) => a + x, 0))
  return parts
}

export function GoalSplitPanel() {
  const snapshot = useApp((s) => s.snapshot)
  const today = useToday()
  const plan = planningOf(snapshot.meta)
  const preview = useMemo(() => goalSplitPreview(snapshot, today, plan), [snapshot, today, plan])
  const receipts = preview?.receipts ?? []
  const save = (next: Planejamento) => void useApp.getState().updateMeta({ planejamento: next })
  const setMode = (label: string) => {
    const modo = MODES.find((m) => m.label === label)?.modo ?? 'automatico'
    const partes = modo === 'personalizado' && plan.aportes.partes.length !== receipts.length && receipts.length ? startParts(receipts.map((r) => r.cents)) : plan.aportes.partes
    save({ ...plan, aportes: { ...plan.aportes, modo, partes } })
  }
  const parts = plan.aportes.partes.length === receipts.length ? plan.aportes.partes : startParts(receipts.map((r) => r.cents))
  const nudge = (i: number, by: number) => {
    const next = [...parts]
    const last = next.length - 1
    const value = Math.max(0, Math.min(100, next[i] + by))
    const others = next.slice(0, last).reduce((a, x, j) => a + (j === i ? value : x), 0)
    if (others > 100) return
    next[i] = value
    next[last] = 100 - others
    save({ ...plan, aportes: { ...plan.aportes, partes: next } })
  }
  const modeLabel = MODES.find((m) => m.modo === plan.aportes.modo)!.label

  return (
    <Panel style={{ gap: 10 }}>
      <InfoLabel label="APORTES POR RECEBIMENTO" title="Aportes por recebimento" text={[
        'O valor mensal das metas é dividido entre os recebimentos da renda principal de cada mês.',
        'Automática: na proporção do valor de cada recebimento. Um recebimento: tudo nele. Personalizada: os percentuais que você escolher.',
        'A soma do mês é sempre o valor mensal, mesmo quando o ciclo atravessa o mês (o salário de 30/12 leva a parte de dezembro).',
      ]} />
      <Choices label="Divisão dos aportes" options={MODES.map((m) => m.label)} selected={modeLabel} onChange={setMode} />
      {!preview ? (
        <Txt t="small" color="textSecondary">Cadastre a renda principal para dividir os aportes pelos recebimentos.</Txt>
      ) : (
        <>
          {plan.aportes.modo === 'unico' && receipts.length > 1 ? (
            <Choices label="Recebimento dos aportes" options={receipts.map((_, i) => receiptName(i))}
              selected={receiptName(Math.min(plan.aportes.recebimento, receipts.length - 1))}
              onChange={(label) => save({ ...plan, aportes: { ...plan.aportes, recebimento: Math.max(0, receipts.findIndex((_, i) => receiptName(i) === label)) } })} />
          ) : null}
          <View style={{ gap: 6 }}>
            {receipts.map((r, i) => {
              const editable = plan.aportes.modo === 'personalizado' && receipts.length > 1 && i < receipts.length - 1
              return (
                <View key={r.date} style={styles.between}>
                  <View style={{ flex: 1, gap: 1 }}>
                    <Txt t="support" numberOfLines={1}>{receiptName(i)} · {dm(r.date)}</Txt>
                    <Txt t="small" color="textMuted" financial numberOfLines={1}>{r.descricao}: {brl(r.cents)}</Txt>
                  </View>
                  {editable ? (
                    <View style={styles.stepper}>
                      <IconButton label={`Menos ${STEP}% no ${receiptName(i)}`} icon={icons.down} onPress={() => nudge(i, -STEP)} />
                      <Txt t="smallStrong" style={{ minWidth: 40, textAlign: 'center' }}>{parts[i]}%</Txt>
                      <IconButton label={`Mais ${STEP}% no ${receiptName(i)}`} icon={icons.up} onPress={() => nudge(i, STEP)} />
                    </View>
                  ) : plan.aportes.modo === 'personalizado' && receipts.length > 1 ? (
                    <Txt t="smallStrong" color="textSecondary" style={{ minWidth: 40, textAlign: 'center' }}>{parts[i]}%</Txt>
                  ) : null}
                  <Txt t="bodyStrong" financial style={{ minWidth: 92, textAlign: 'right' }}>{brl(preview.shares[i] ?? 0)}</Txt>
                </View>
              )
            })}
          </View>
          <Txt t="small" color="textMuted" financial>
            {preview.monthlyCents ? `As metas pedem ${brl(preview.monthlyCents)} em ${ymLong(preview.month).toLowerCase()}.` : 'Nenhuma meta pede aporte neste mês.'}
          </Txt>
        </>
      )}
      <Divider />
      <InfoLabel label="Compra que tira das metas" t="support" title="No “Posso comprar?”" text={[
        'Não recomendar: suas metas vêm antes de compras, então qualquer compra que tire delas sai como “Não recomendado”.',
        'Só avisar: as metas podem esperar; a compra sai como “Apertado” e o motivo diz de qual meta sairia.',
      ]} />
      <Choices label="Compra que tira das metas" options={[PURCHASE.proteger, PURCHASE.flexivel]} selected={PURCHASE[plan.metasNaCompra]} segmented
        onChange={(label) => save({ ...plan, metasNaCompra: label === PURCHASE.flexivel ? 'flexivel' : 'proteger' })} />
    </Panel>
  )
}

const styles = StyleSheet.create({
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 4 },
})
