/**
 * Perfil › Renda (Fase 10): o salário líquido, o dia em que cai (dia fixo ou **Nº dia útil**, com
 * os feriados nacionais), a divisão em adiantamento e saldo e a conta. Porta da "Minha renda" do
 * Android (`IncomePlanner`): o que já caiu fica como está; a mudança vale do próximo recebimento.
 * O efeito no livre aparece antes de salvar, calculado na memória.
 */
import { useMemo, useState } from 'react'
import { View } from 'react-native'

import { saveIncome, type IncomeInput } from '@data/commands'
import { preview, type Draft } from '@data/draft'
import { dayMonthLong, weekday, ymAdd, ymLong, ymOf } from '@domain/civil'
import {
  ADVANCE_DAY, BALANCE_DAY, FIXED_STEP_CENTS, MAX_FIXED_CENTS, MAX_PCT, MIN_FIXED_CENTS, MIN_PCT, PCT_STEP,
  advanceCents, balanceCents, currentIncome, incomeFamily, newSplit, payDayLabel, type IncomeSplit, type PayDay,
} from '@domain/income'
import { brl, brlSpoken } from '@domain/money'
import { transactionsInMonth } from '@domain/series'
import type { Transacao } from '@domain/types'
import { wallet, outsideFree } from '@domain/wallet'
import { MAX_BUSINESS_DAY, holidayOn } from '@domain/workdays'

import { Button, Panel, Txt } from '@/components/base'
import { Choices, NumberStepper } from '@/components/controls'
import { Notice } from '@/components/form'
import { Sheet } from '@/components/sheet'
import { AmountInput, FreeEffect, useWrite } from '@/components/wallet'
import { useFinance } from '@/state/finance'
import { useTheme } from '@/theme/theme'

const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
type DayKind = 'Dia fixo' | 'Dia útil'
type SplitKind = 'Integral' | 'Adiantamento e saldo'
type RuleKind = 'Porcentagem' | 'Valor fixo'

export default function Renda() {
  const { snapshot: s, today } = useFinance()
  const { valuesHidden } = useTheme()
  const current = useMemo(() => currentIncome(s.transacoes, today), [s.transacoes, today])
  const pay0 = current?.pay ?? { kind: 'util', n: 5 }
  const accounts = wallet(s).contas.filter((c) => !outsideFree(c.tipo)).map((c) => c.nome)

  const [cents, setCents] = useState(current?.totalCents ?? 0)
  const [dayKind, setDayKind] = useState<DayKind>(pay0.kind === 'util' ? 'Dia útil' : 'Dia fixo')
  const [fixedDay, setFixedDay] = useState(pay0.kind === 'fixo' ? pay0.dia : BALANCE_DAY)
  const [utilN, setUtilN] = useState(pay0.kind === 'util' ? pay0.n : 5)
  const [splitKind, setSplitKind] = useState<SplitKind>(current?.split ? 'Adiantamento e saldo' : 'Integral')
  const rule0 = current?.split?.rule
  const [ruleKind, setRuleKind] = useState<RuleKind>(rule0?.kind === 'fixo' ? 'Valor fixo' : 'Porcentagem')
  const [pct, setPct] = useState(rule0?.kind === 'pct' ? rule0.pct : 40)
  const [fixedCents, setFixedCents] = useState(rule0?.kind === 'fixo' ? rule0.cents : 200_000)
  const [advanceDay, setAdvanceDay] = useState(current?.split?.advanceDay ?? ADVANCE_DAY)
  const [conta, setConta] = useState(current?.conta ?? accounts[0] ?? 'Conta principal')
  const { busy, error, write } = useWrite()

  const pay: PayDay = dayKind === 'Dia útil' ? { kind: 'util', n: utilN } : { kind: 'fixo', dia: fixedDay }
  const split: IncomeSplit | null = splitKind === 'Integral' ? null
    : newSplit(ruleKind === 'Porcentagem' ? { kind: 'pct', pct } : { kind: 'fixo', cents: fixedCents }, advanceDay, pay)
  const input: IncomeInput = { totalCents: cents, pay, split, conta, today }
  // O React Compiler mantém `run` estável entre renders iguais (a prévia do livre não recalcula à toa).
  const run = cents > 0 ? (d: Draft) => saveIncome(d, input) : null

  // Os próximos três recebimentos depois de salvar, calculados na memória.
  const upcoming = ((): { list: Transacao[]; error: string | null } => {
    if (!run) return { list: [], error: null }
    try {
      const next = preview(s, s.meta.seq, run)
      const rows = incomeFamily(next.transacoes)
      const list = [0, 1, 2, 3].flatMap((i) => transactionsInMonth(rows, ymAdd(ymOf(today), i)))
        .filter((t) => t.data > today).sort((a, b) => (a.data < b.data ? -1 : 1)).slice(0, 3)
      return { list, error: null }
    } catch (e) {
      return { list: [], error: e instanceof Error ? e.message : String(e) }
    }
  })()

  const splitLine = (money: (c: number) => string) => (split && cents > 0
    ? `Adiantamento de ${money(advanceCents(split, cents))} no dia ${advanceDay}; saldo de ${money(balanceCents(split, cents))} no ${payDayLabel(pay)}${split.balanceNextMonth ? ' do mês seguinte' : ''}.`
    : null)
  const splitText = splitLine(brl)
  const resumo = `Renda: ${brl(cents)}, ${split ? `adiantamento dia ${advanceDay} e saldo no ${payDayLabel(pay)}` : `todo ${payDayLabel(pay)}`}`

  return (
    <Sheet title={current ? 'Renda' : 'Cadastrar renda'} size="large">
      <AmountInput label="Salário líquido do mês" cents={cents} onChange={setCents} />

      <Panel style={{ gap: 10 }}>
        <Txt t="smallStrong" color="textSecondary">{split ? 'Quando cai o saldo' : 'Quando cai'}</Txt>
        <Choices label="Tipo do dia" options={['Dia fixo', 'Dia útil'] as const} selected={dayKind} onChange={setDayKind} segmented />
        {dayKind === 'Dia útil' ? (
          <>
            <NumberStepper label="Dia útil do mês" value={utilN} min={1} max={MAX_BUSINESS_DAY} format={(n) => `${n}º dia útil`} onChange={setUtilN} />
            <Txt t="small" color="textMuted">Segunda a sexta, sem feriados nacionais, Carnaval e Corpus Christi (dias sem banco). Feriado da sua cidade não entra.</Txt>
          </>
        ) : (
          <NumberStepper label="Dia do mês" value={fixedDay} min={1} max={31} format={(n) => `dia ${n}`} onChange={setFixedDay} />
        )}
      </Panel>

      <Panel style={{ gap: 10 }}>
        <Txt t="smallStrong" color="textSecondary">Como recebe</Txt>
        <Choices label="Divisão do salário" options={['Integral', 'Adiantamento e saldo'] as const} selected={splitKind} onChange={setSplitKind} segmented />
        {split ? (
          <>
            <Choices label="Como o adiantamento é definido" options={['Porcentagem', 'Valor fixo'] as const} selected={ruleKind} onChange={setRuleKind} />
            {ruleKind === 'Porcentagem'
              ? <NumberStepper label="Adiantamento" value={pct} min={MIN_PCT} max={MAX_PCT} step={PCT_STEP} format={(n) => `${n}%`} onChange={setPct} />
              : <NumberStepper label="Adiantamento" value={fixedCents} min={MIN_FIXED_CENTS} max={MAX_FIXED_CENTS} step={FIXED_STEP_CENTS}
                  format={(n) => (valuesHidden ? '••••' : brl(n).replace(',00', ''))} onChange={setFixedCents} />}
            <NumberStepper label="Dia do adiantamento" value={advanceDay} min={1} max={31} format={(n) => `dia ${n}`} onChange={setAdvanceDay} />
            {splitText ? <Txt t="small" color="textSecondary" financial accessibilityLabel={splitLine(brlSpoken) ?? undefined}>{splitText}</Txt> : null}
          </>
        ) : null}
      </Panel>

      {accounts.length > 1 ? (
        <Panel style={{ gap: 8 }}>
          <Txt t="smallStrong" color="textSecondary">Cai na conta</Txt>
          <Choices label="Conta da renda" options={accounts} selected={conta} onChange={setConta} />
        </Panel>
      ) : null}

      {upcoming.list.length ? (
        <Panel style={{ gap: 6 }}>
          <Txt t="smallStrong" color="textSecondary">Próximos recebimentos</Txt>
          {upcoming.list.map((t) => {
            const h = holidayOn(t.data)
            return (
              <View key={`${t.id}-${t.data}`} style={{ flexDirection: 'row', gap: 8 }}>
                <Txt t="support" style={{ flex: 1 }}>{WEEKDAYS[weekday(t.data)]}, {dayMonthLong(t.data)}{h ? ` (${h.nome})` : ''}</Txt>
                <Txt t="support" color="income" financial>{brl(t.valorCentavos)}</Txt>
              </View>
            )
          })}
          {current ? <Txt t="small" color="textMuted">O que já caiu fica como está. A mudança vale a partir da competência de {ymLong(current.nextCompetence).toLowerCase()}.</Txt> : null}
        </Panel>
      ) : null}

      {cents > 0 && !upcoming.error ? <FreeEffect run={run} /> : null}
      {upcoming.error ? <Notice text={upcoming.error} /> : null}
      {error ? <Notice text={error} /> : null}
      <Button primary disabled={busy || cents <= 0 || !!upcoming.error} label={cents <= 0 ? 'Digite o salário' : 'Salvar renda'}
        onPress={() => run && void write({ tipo: 'renda', resumo, run })} />
    </Sheet>
  )
}
