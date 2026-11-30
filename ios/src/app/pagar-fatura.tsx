/**
 * Pagar fatura: escolhe de qual conta sai (grava `pagoCom`) e mostra o efeito no livre antes do
 * sim. Normalmente o livre não muda: a fatura já estava prevista na Agenda.
 */
import { useLocalSearchParams } from 'expo-router'
import { useState } from 'react'

import { payBill, reopenBill } from '@data/commands'
import type { Draft } from '@data/draft'
import { dm, dmy } from '@domain/civil'
import { brl } from '@domain/money'
import { invoiceOfConta } from '@domain/queries'

import { Button, EmptyState, HeroAmount, Panel, Txt } from '@/components/base'
import { Choices } from '@/components/controls'
import { Notice } from '@/components/form'
import { Sheet } from '@/components/sheet'
import { FreeEffect, useWrite } from '@/components/wallet'
import { useFinance } from '@/state/finance'
import { useTheme } from '@/theme/theme'

export default function PagarFatura() {
  const { contaId } = useLocalSearchParams<{ contaId?: string }>()
  const { snapshot, balances, today } = useFinance()
  const conta = snapshot.contas.find((c) => String(c.id) === contaId) ?? null
  const fatura = conta ? invoiceOfConta(snapshot, conta.id) : null
  const options = balances.contas.filter((a) => a.noLivre).map((a) => a.conta.nome)
  const [from, setFrom] = useState(options.includes(balances.principal) ? balances.principal : options[0] ?? '')
  const { busy, error, write } = useWrite()
  const { valuesHidden } = useTheme()
  const run = (d: Draft) => (conta ? payBill(d, conta.id, today, conta.rev, from) : null)
  const title = fatura ? `Fatura ${fatura.referencia}` : conta?.nome ?? 'Fatura'
  return (
    <Sheet title="Pagar fatura" size="large">
      {!conta ? <EmptyState text="Essa fatura não existe mais" /> : conta.status === 'pago' ? (
        <>
          <Notice tone="info" text={`${title} já foi paga${conta.pagoDia ? ` em ${dm(conta.pagoDia)}` : ''}${conta.pagoCom ? ` com ${conta.pagoCom}` : ''}.`} />
          <Button label="Reabrir o pagamento" disabled={busy} onPress={() => void write({
            tipo: 'reabrir_conta', resumo: `${title}: pagamento reaberto`, run: (d) => reopenBill(d, conta.id, conta.rev),
          })} />
          {error ? <Notice text={error} /> : null}
        </>
      ) : (
        <>
          <Panel style={{ gap: 4 }}>
            <Txt t="label" color="textSecondary">{title.toUpperCase()}</Txt>
            <HeroAmount cents={conta.valorCentavos} />
            <Txt t="small" color={conta.vencimento < today ? 'error' : 'textSecondary'}>
              {conta.vencimento < today ? `Venceu em ${dmy(conta.vencimento)}` : `Vence em ${dmy(conta.vencimento)}`}
              {fatura?.fechamento && fatura.fechamento >= today ? ` · ainda não fechou (fecha ${dm(fatura.fechamento)}): compras novas até lá entram nela` : ''}
            </Txt>
          </Panel>
          {options.length === 0 ? <Notice text="Cadastre uma conta corrente ou dinheiro para pagar." /> : (
            <Panel style={{ gap: 8 }}>
              <Txt t="smallStrong">Pagar com</Txt>
              <Choices label="Pagar com" options={options} selected={from} onChange={setFrom} />
            </Panel>
          )}
          <FreeEffect run={from ? run : null} />
          {error ? <Notice text={error} /> : null}
          <Button primary disabled={busy || !from} label={valuesHidden ? 'Pagar hoje' : `Pagar ${brl(conta.valorCentavos)} hoje`} onPress={() => void write({
            tipo: 'pagar_fatura', resumo: `${title} paga com ${from} (${brl(conta.valorCentavos)})`, run,
          })} />
        </>
      )}
    </Sheet>
  )
}
