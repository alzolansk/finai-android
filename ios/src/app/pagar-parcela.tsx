/**
 * "Paguei a parcela" (Fase 8): grava o gasto do pagamento e anda a dívida uma parcela, juntos
 * (`payDebtInstallment`, a regra do `DebtSchedule.afterPayment`). A parcela já estava prevista na
 * Agenda, então o livre só muda se o pagamento vier antes de quando ela estava prevista.
 */
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'

import { payDebtInstallment } from '@data/commands'
import type { Draft } from '@data/draft'
import { installmentInMonth } from '@domain/cashflow'
import { dmy, ymOf } from '@domain/civil'
import { brl } from '@domain/money'
import { outsideFree } from '@domain/wallet'

import { Button, EmptyState, Panel, Txt } from '@/components/base'
import { Choices } from '@/components/controls'
import { Notice } from '@/components/form'
import { usePaidOn } from '@/components/paid-on'
import { Sheet } from '@/components/sheet'
import { FreeEffect, useWrite } from '@/components/wallet'
import { useFinance } from '@/state/finance'

export default function PagarParcela() {
  const { id } = useLocalSearchParams<{ id?: string }>()
  const { snapshot: s, balances, today } = useFinance()
  const debt = s.dividas.find((d) => String(d.id) === id) ?? null
  // Vale-refeição e investimento ficam fora: o aporte e a parcela saem do dinheiro do livre.
  const names = balances.contas.filter((a) => !outsideFree(a.conta.tipo)).map((a) => a.conta.nome)
  const [conta, setConta] = useState(balances.principal ?? names[0] ?? '')
  const { busy, error, write } = useWrite()
  const p = debt ? installmentInMonth(debt, debt.proximoVencimento ? ymOf(debt.proximoVencimento) : ymOf(today), today) : null
  const paidOn = usePaidOn(p?.vencimento ?? null, today)
  if (!debt || !p) return <Sheet title="Paguei a parcela" size="medium"><EmptyState text="Essa dívida não tem parcela em aberto" /></Sheet>
  const day = paidOn.date
  const run = (d: Draft) => (day ? payDebtInstallment(d, debt.id, conta, day, debt.rev) : null)
  return (
    <Sheet title="Paguei a parcela" size="large">
      <Panel style={{ gap: 6 }}>
        <Txt t="titleSmall">{debt.nome}{p.numero != null ? ` · parcela ${p.numero} de ${p.total}` : ''}</Txt>
        <Txt t="display" financial>{brl(p.valorCentavos)}</Txt>
        <Txt t="small" color={p.atrasada ? 'error' : 'textSecondary'}>
          {p.vencimento ? `${p.atrasada ? 'Venceu' : 'Vence'} em ${dmy(p.vencimento)}` : 'Sem vencimento cadastrado'}
          {debt.parcelasRestantes > 1 ? `. Depois desta, faltam ${debt.parcelasRestantes - 1}.` : '. É a última.'}
        </Txt>
      </Panel>
      <Panel style={{ gap: 12 }}>
        {paidOn.picker('Quando pagou')}
        <Txt t="smallStrong" color="textSecondary">Saiu de</Txt>
        <Choices label="Conta de onde saiu o pagamento" options={names} selected={conta} onChange={setConta} />
      </Panel>
      <FreeEffect run={conta && day ? run : null} />
      {error ? <Notice text={error} /> : null}
      <Button primary disabled={busy || !conta || !day} label={`Registrar pagamento ${paidOn.label}`.trim()} onPress={() => void write({
        tipo: 'pagar_parcela', resumo: `Parcela de ${debt.nome}: ${brl(p.valorCentavos)} ${paidOn.label}`, run,
      }, () => router.back())} />
    </Sheet>
  )
}
