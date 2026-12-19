/**
 * Peças de Planejar › Orçamento e Metas (Fase 8). Nenhuma regra mora aqui: os números saem de
 * `@domain/budget` e `@domain/goals` (pelo modelo em `state/goals-model.ts`).
 */
import { router } from 'expo-router'
import { StyleSheet, View } from 'react-native'

import { dm, dmy, ymOf } from '@domain/civil'
import type { BudgetCategory, BudgetMonth, BudgetSeal, PaceNote, SubscriptionLine } from '@domain/budget'
import type { CardInstallment, DebtPlan, GoalConflict, PrepaySuggestion } from '@domain/goals'
import { brl, count } from '@domain/money'

import { Badge, Button, Divider, Icon, icons, Panel, ProgressTrack, TextAction, Txt } from '@/components/base'
import { MotionPressable } from '@/components/motion'
import { monthsText, monthYear } from '@/format'
import type { GoalCard } from '@/state/goals-model'
import { categoryStyle } from '@/theme/categories'
import { InfoLabel } from '@/components/info'
import { useColors } from '@/theme/theme'
import { radius } from '@/theme/type'

// ── orçamento ───────────────────────────────────────────────────────────

const sealTone = (seal: BudgetSeal | null) => (seal === 'Passou' || seal === 'No limite' ? 'bad' : seal === 'Atenção' ? 'warn' : 'accent')

function paceColor(c: ReturnType<typeof useColors>, pace: PaceNote | null, fallback: string) {
  if (!pace?.seal) return fallback
  return pace.tone === 'over' ? c.error : pace.tone === 'warn' ? c.warning : fallback
}

export function BudgetHeader({ b, onRepeat }: { b: BudgetMonth; onRepeat: () => void }) {
  const c = useColors()
  return (
    <Panel style={{ gap: 6 }}>
      <Txt t="label" color="textSecondary">GASTOS VARIÁVEIS ATÉ HOJE</Txt>
      <Txt t="display" financial>{brl(b.variableCents)}</Txt>
      <Txt t="small" color="textSecondary" financial>
        {b.fixedCents > 0 ? `Mais ${brl(b.fixedCents)} em gastos que se repetem todo mês. ` : ''}
        {b.variableAverageCents != null ? `Média dos últimos meses: ${brl(b.variableAverageCents)}.` : ''}
      </Txt>
      {b.total ? (
        <View style={{ gap: 2, marginTop: 6 }}>
          <View style={styles.between}>
            <Txt t="smallStrong" style={{ flex: 1 }} financial>{brl(b.limitedSpentCents)} de {brl(b.limitTotalCents)} nos limites</Txt>
            <Badge label={b.total.seal!} tone={sealTone(b.total.seal)} />
          </View>
          <ProgressTrack progress={b.limitedSpentCents / Math.max(1, b.limitTotalCents)} color={paceColor(c, b.total, c.iris)} />
          <Txt t="small" color={b.total.tone === 'ok' ? 'textSecondary' : b.total.tone === 'warn' ? 'warning' : 'error'} financial>{b.total.note}</Txt>
        </View>
      ) : (
        <Txt t="small" color="textMuted">Toque numa categoria para dar um limite.</Txt>
      )}
      {b.canRepeatPrevious ? <TextAction label="Repetir os limites do mês passado" onPress={onRepeat} /> : null}
    </Panel>
  )
}

export function BudgetRow({ cat }: { cat: BudgetCategory }) {
  const c = useColors()
  const style = categoryStyle(cat.categoria)
  const hasLimit = cat.limitCents != null
  return (
    <MotionPressable accessibilityRole="button" accessibilityLabel={`${cat.categoria}, ${hasLimit ? 'editar limite' : 'dar um limite'}`}
      onPress={() => router.push({ pathname: '/limite', params: { categoria: cat.categoria } })} style={{ gap: 2, paddingVertical: 4 }}>
      <View style={styles.between}>
        <View style={[styles.mono, { backgroundColor: style.background }]}><Icon name={style.icon} size={16} color={style.color} /></View>
        <View style={{ flex: 1, gap: 1 }}>
          <Txt t="titleSmall">{cat.categoria}</Txt>
          <Txt t="small" color="textMuted">{cat.n ? count(cat.n, 'lançamento', 'lançamentos') : 'Nenhum gasto ainda'}</Txt>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 3 }}>
          <Txt t="bodyStrong" financial>{brl(cat.cents)}</Txt>
          {cat.seal ? <Badge label={cat.seal} tone={sealTone(cat.seal)} /> : null}
        </View>
      </View>
      {hasLimit ? (
        <>
          <ProgressTrack progress={cat.cents / Math.max(1, cat.limitCents!)} color={paceColor(c, cat, style.color)} />
          <View style={styles.between}>
            <Txt t="small" color={cat.tone === 'ok' ? 'textSecondary' : cat.tone === 'warn' ? 'warning' : 'error'} style={{ flex: 1 }} financial>{cat.note}</Txt>
            <Txt t="small" color="textMuted" financial>limite {brl(cat.limitCents!)}</Txt>
          </View>
        </>
      ) : (
        <Txt t="small" color="iris">Dar um limite</Txt>
      )}
    </MotionPressable>
  )
}

export function SubscriptionRow({ line }: { line: SubscriptionLine }) {
  const { assinatura: a } = line
  return (
    <MotionPressable accessibilityRole="button" accessibilityLabel={`${a.nome}, ${line.nota}`}
      onPress={() => router.push({ pathname: '/assinatura', params: { id: String(a.id) } })} style={[styles.between, { paddingVertical: 8 }]}>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt t="titleSmall" color={line.ativa ? 'textPrimary' : 'textMuted'}>{a.nome}</Txt>
        <Txt t="small" color="textMuted">
          {line.nota}{line.ultimoUso ? ` · usada em ${dm(line.ultimoUso)}` : ''}
        </Txt>
        {line.semUso ? <Badge label={`Sem uso desde ${dm(line.ultimoUso!)}`} tone="warn" /> : null}
      </View>
      <View style={{ alignItems: 'flex-end', gap: 1 }}>
        <Txt t="bodyStrong" financial color={line.ativa ? 'textPrimary' : 'textMuted'}>{brl(line.mensalCents)}</Txt>
        <Txt t="small" color="textMuted" financial>{brl(line.anualCents)} por ano</Txt>
      </View>
    </MotionPressable>
  )
}

// ── metas ───────────────────────────────────────────────────────────────

export function CapacityPanel({ fits, asks, dailyCents, onIncome }: { fits: number; asks: number; dailyCents: number | null; onIncome: () => void }) {
  const c = useColors()
  const ok = asks <= fits
  return (
    <Panel style={{ gap: 6 }}>
      <InfoLabel label="CAPACIDADE DE POUPANÇA ANTES DOS GASTOS VARIÁVEIS" title="Capacidade de poupança antes dos gastos variáveis" text={[
        'A média do que sobra por mês nos próximos 6 meses: entradas menos contas, faturas, parcelas e gastos já lançados.',
        dailyCents != null
          ? `O dia a dia (mercado, transporte, lazer) não é descontado. Ele costuma levar cerca de ${brl(dailyCents)} por mês e sai dessa sobra.`
          : 'O dia a dia (mercado, transporte, lazer) não é descontado e sai dessa sobra.',
        'A estimativa do dia a dia só entra no “Posso comprar?”.',
      ]} />
      <Txt t="display" financial>{brl(fits)}</Txt>
      {dailyCents != null ? <Txt t="small" color="textMuted" financial>Dia a dia ≈ {brl(dailyCents)}/mês, não descontado</Txt> : null}
      {asks > 0 ? (
        <View style={{ gap: 2, marginTop: 6 }}>
          <View style={styles.between}>
            <Txt t="support" color="textSecondary" style={{ flex: 1 }}>Suas metas pedem</Txt>
            <Txt t="bodyStrong" color={ok ? 'income' : 'warning'} financial>{brl(asks)}/mês</Txt>
          </View>
          <ProgressTrack progress={fits <= 0 ? 1 : asks / fits} color={ok ? c.income : c.warning} />
          <Txt t="small" color={ok ? 'textMuted' : 'warning'} financial>{ok ? `${brl(fits - asks)} de folga, antes do dia a dia.` : `Passa ${brl(asks - fits)} da capacidade.`}</Txt>
        </View>
      ) : null}
      {fits === 0 ? <TextAction label="Conferir minha renda" onPress={onIncome} /> : null}
    </Panel>
  )
}

export function ConflictCard({ conflict, onMove, onKeep }: { conflict: GoalConflict; onMove: () => void; onKeep: () => void }) {
  const c = useColors()
  return (
    <View style={[styles.callout, { backgroundColor: c.warningSoft }]}>
      <Txt t="titleSmall">“{conflict.goalName}” não cabe no prazo</Txt>
      <Txt t="support" color="textSecondary" financial>
        {conflict.newDeadline
          ? `Com o prazo em ${monthYear(conflict.newDeadline)}, ela pede ${brl(conflict.newMonthlyCents)}/mês e todas as metas cabem.`
          : 'Mesmo adiando esta meta, as outras já pedem mais do que cabe guardar. Vale rever os valores.'}
      </Txt>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {conflict.newDeadline ? <View style={{ flex: 1 }}><Button primary label={`Mudar para ${monthYear(conflict.newDeadline)}`} onPress={onMove} /></View> : null}
        <View style={{ flex: conflict.newDeadline ? 0.6 : 1 }}><Button label="Manter" onPress={onKeep} /></View>
      </View>
    </View>
  )
}

const goalTone = (tone: GoalCard['tone']) => (tone === 'good' ? 'accent' : tone === 'warn' ? 'warn' : 'neutral')

export function GoalPanel({ card, today, onToggleItem }: { card: GoalCard; today: string; onToggleItem: (itemId: string, feito: boolean) => void }) {
  const c = useColors()
  const { goal, seal, askCents, rhythm, items } = card
  const reserve = goal.valorAlvoCentavos <= 0
  const last = card.contributions[0]
  const why = seal === 'Sem aporte recente' ? (rhythm?.last == null ? 'Nenhum aporte registrado ainda.' : 'Nada guardado nos últimos dois meses.')
    : seal === 'Abaixo do ritmo' ? `Você tem guardado cerca de ${brl(rhythm?.recentMonthlyCents ?? 0)}/mês.` : null
  return (
    <Panel style={{ gap: 6 }}>
      <View style={styles.between}>
        <Txt t="titleSmall" style={{ flex: 1 }}>{goal.nome}</Txt>
        <Badge label={seal} tone={goalTone(card.tone)} />
      </View>
      {reserve ? (
        <>
          <Txt t="title" financial>{brl(goal.valorGuardadoCentavos)}</Txt>
          <Txt t="small" color="textSecondary" financial>
            {goal.aporteMensalCentavos > 0 ? `Guardados · plano de ${brl(goal.aporteMensalCentavos)}/mês` : 'Guardados · sem valor-alvo'}
          </Txt>
          <Txt t="support" color={card.reserveMonths != null && card.reserveMonths < 3 ? 'warning' : 'textPrimary'}>
            {card.reserveMonths != null ? `Cobre ${monthsText(card.reserveMonths)} do seu custo essencial.` : 'Lance seus gastos para ver quantos meses ela cobre.'}
          </Txt>
        </>
      ) : (
        <>
          <View style={styles.between}>
            <Txt t="support" color="textSecondary" style={{ flex: 1 }} financial>{brl(goal.valorGuardadoCentavos)} de {brl(goal.valorAlvoCentavos)}</Txt>
            <Txt t="bodyStrong" financial>{Math.floor(card.progress * 100)}%</Txt>
          </View>
          <ProgressTrack progress={card.progress} color={seal === 'Não cabe' ? c.warning : c.income} />
          <Txt t="small" color="textMuted" financial>
            {seal === 'Concluída' ? 'Meta alcançada.' : goal.prazo < today ? `O prazo de ${monthYear(ymOf(goal.prazo))} passou. Edite para mudar.` : `${brl(askCents)}/mês até ${monthYear(ymOf(goal.prazo))}`}
          </Txt>
          {why ? <Txt t="small" color="warning" financial>{why}</Txt> : null}
        </>
      )}
      {items.itens.length ? (
        <View style={{ gap: 2, marginTop: 4 }}>
          <Txt t="smallStrong" color="textSecondary" financial>
            Itens · {items.feitos} de {items.itens.length} feitos{items.faltaCents > 0 ? ` · faltam ${brl(items.faltaCents)}` : ''}
          </Txt>
          {items.itens.map((item) => (
            <MotionPressable key={item.id} accessibilityRole="checkbox" aria-checked={item.feito} feedback="selection"
              accessibilityLabel={`${item.nome}, ${item.feito ? 'feito' : 'a fazer'}`} onPress={() => onToggleItem(item.id, !item.feito)}
              style={[styles.between, { minHeight: 36 }]}>
              <View style={[styles.check, { borderColor: item.feito ? c.income : c.borderSubtle, backgroundColor: item.feito ? c.income : 'transparent' }]}>
                {item.feito ? <Icon name={icons.check} size={12} color={c.onIris} /> : null}
              </View>
              <Txt t="support" color={item.feito ? 'textMuted' : 'textPrimary'} style={{ flex: 1, textDecorationLine: item.feito ? 'line-through' : 'none' }}>{item.nome}</Txt>
              <Txt t="small" color="textSecondary" financial>{brl(item.valorCentavos)}</Txt>
            </MotionPressable>
          ))}
          {!reserve && items.totalCents !== goal.valorAlvoCentavos ? (
            <Txt t="small" color="textMuted" financial>Os itens somam {brl(items.totalCents)}; a meta é de {brl(goal.valorAlvoCentavos)}.</Txt>
          ) : null}
        </View>
      ) : null}
      <Txt t="small" color="textMuted" financial>
        {last ? `Último aporte: ${brl(last.cents)} em ${dm(last.date)}` : 'Nenhum aporte registrado ainda.'}
        {rhythm && rhythm.recentMonthlyCents > 0 ? ` · ritmo de ${brl(rhythm.recentMonthlyCents)}/mês` : ''}
      </Txt>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 2 }}>
        {seal !== 'Concluída' ? (
          <View style={{ flex: 1 }}><Button primary label="Guardar" onPress={() => router.push({ pathname: '/guardar', params: { id: String(goal.id) } })} /></View>
        ) : null}
        <View style={{ flex: 1 }}><Button label="Editar" onPress={() => router.push({ pathname: '/meta', params: { id: String(goal.id) } })} /></View>
      </View>
    </Panel>
  )
}

// ── dívidas e parcelados ────────────────────────────────────────────────

const rate = (bp: number) => `${(bp / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}% a.m.`

export function DebtPanel({ plan, today }: { plan: DebtPlan; today: string }) {
  const c = useColors()
  const d = plan.divida
  const end = plan.end.kind === 'sem_fim' ? 'Do jeito que está, a parcela não cobre os juros: não acaba.'
    : plan.end.date ? `${plan.end.kind === 'contrato' ? 'Última parcela em' : 'Fim previsto em'} ${dmy(plan.end.date)}` : null
  return (
    <Panel style={{ gap: 6 }}>
      <View style={styles.between}>
        <View style={{ flex: 1, gap: 1 }}>
          <Txt t="titleSmall">{d.nome}</Txt>
          <Txt t="small" color="textMuted">
            {plan.pagas != null ? `${plan.pagas} de ${d.parcelasTotais} pagas` : 'Sem parcelas combinadas'}
            {d.proximoVencimento ? ` · vence ${dm(d.proximoVencimento)}${d.proximoVencimento < today ? ' (atrasada)' : ''}` : ''}
          </Txt>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 1 }}>
          <Txt t="bodyStrong" financial>{brl(d.valorAbertoCentavos)}</Txt>
          <Txt t="small" color={d.taxaJurosMensalBasisPoints >= 300 ? 'error' : 'textMuted'}>{d.taxaJurosMensalBasisPoints > 0 ? rate(d.taxaJurosMensalBasisPoints) : 'sem juros informados'}</Txt>
        </View>
      </View>
      <ProgressTrack progress={plan.progress} color={c.income} />
      {end ? <Txt t="small" color={plan.end.kind === 'sem_fim' ? 'warning' : 'textSecondary'}>{end}</Txt> : null}
      {plan.monthlyInterestCents > 0 ? <Txt t="small" color="textMuted" financial>Juros de cerca de {brl(plan.monthlyInterestCents)} por mês sobre o saldo.</Txt> : null}
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 2 }}>
        {d.parcelasRestantes > 0 && d.valorParcelaCentavos > 0 ? (
          <View style={{ flex: 1 }}><Button primary label="Paguei a parcela" onPress={() => router.push({ pathname: '/pagar-parcela', params: { id: String(d.id) } })} /></View>
        ) : null}
        <View style={{ flex: 1 }}><Button label="Editar" onPress={() => router.push({ pathname: '/divida', params: { id: String(d.id) } })} /></View>
      </View>
    </Panel>
  )
}

export function InstallmentRow({ p }: { p: CardInstallment }) {
  return (
    <View style={{ gap: 2, paddingVertical: 6 }}>
      <View style={styles.between}>
        <Txt t="titleSmall" style={{ flex: 1 }} numberOfLines={1}>{p.descricao}</Txt>
        <Txt t="bodyStrong" financial>{brl(p.restanteCents)}</Txt>
      </View>
      <ProgressTrack progress={p.pagas / Math.max(1, p.parcelas)} />
      <Txt t="small" color="textMuted" financial>
        {p.cartao} · {p.pagas} de {p.parcelas} pagas · {brl(p.parcelaCents)} por mês{p.ultimoVencimento ? ` · até ${monthYear(ymOf(p.ultimoVencimento))}` : ''}
      </Txt>
    </View>
  )
}

export function PrepayCard({ s }: { s: PrepaySuggestion }) {
  const c = useColors()
  const p = s.prepayment
  return (
    <View style={[styles.callout, { backgroundColor: c.incomeSoft }]}>
      <Txt t="titleSmall">Antecipar “{p.nome}” com {s.extra.descricao}</Txt>
      <Txt t="support" color="textSecondary" financial>
        {`Juros de ${p.ratePercent.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}% ao mês. Com ${brl(s.extra.cents)} previstos para ${dm(s.extra.date)}, antecipar ${brl(p.amountCents)} elimina ${p.installmentsCut === 1 ? 'a última parcela' : `as ${p.installmentsCut} últimas parcelas`} e economiza cerca de ${brl(p.savedCents)}.`}
      </Txt>
      <Txt t="small" color="textMuted">Sugestão: nada muda no livre até você registrar. O desconto real depende do contrato.</Txt>
    </View>
  )
}

export function Rows({ children }: { children: React.ReactNode[] }) {
  return (
    <Panel style={{ paddingVertical: 2 }}>
      {children.map((child, i) => <View key={i}>{i > 0 ? <Divider /> : null}{child}</View>)}
    </Panel>
  )
}

const styles = StyleSheet.create({
  between: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  mono: { width: 32, height: 32, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  callout: { borderRadius: radius.panel, padding: 14, gap: 8 },
  check: { width: 20, height: 20, borderRadius: 6, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
})
