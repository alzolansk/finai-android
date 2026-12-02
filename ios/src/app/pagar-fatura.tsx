/**
 * Pagar fatura, pagar conta ou marcar como recebida: escolhe de qual conta sai (grava `pagoCom`) e
 * quando foi pago (hoje, no vencimento ou outra data), com o efeito no livre antes do sim.
 * Normalmente o livre não muda: o valor já estava previsto na Agenda.
 */
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'

import { payBill, reopenBill } from '@data/commands'
import type { Draft } from '@data/draft'
import { dm, dmy } from '@domain/civil'
import { brl } from '@domain/money'
import { invoiceOfConta } from '@domain/queries'

import { Button, EmptyState, HeroAmount, Panel, Txt } from '@/components/base'
import { Choices } from '@/components/controls'
import { Notice } from '@/components/form'
import { usePaidOn } from '@/components/paid-on'
import { Sheet } from '@/components/sheet'
import { FreeEffect, useWrite } from '@/components/wallet'
import { useFinance } from '@/state/finance'
import { useTheme } from '@/theme/theme'

export default function PagarFatura() {
  const { contaId } = useLocalSearchParams<{ contaId?: string }>()
  const { snapshot, balances, today } = useFinance()
  const conta = snapshot.contas.find((c) => String(c.id) === contaId) ?? null
  const fatura = conta ? invoiceOfConta(snapshot, conta.id) : null
  const receive = conta?.tipo === 'a_receber'
  const options = balances.contas.filter((a) => a.noLivre).map((a) => a.conta.nome)
  const [from, setFrom] = useState(options.includes(balances.principal) ? balances.principal : options[0] ?? '')
  const paidOn = usePaidOn(conta?.vencimento ?? null, today)
  const { busy, error, write } = useWrite()
  const { valuesHidden } = useTheme()
  const day = paidOn.date
  const run = (d: Draft) => (conta && day ? payBill(d, conta.id, day, conta.rev, receive ? null : from) : null)
  const title = fatura ? `Fatura ${fatura.referencia}` : conta?.nome ?? 'Conta'
  const sheetTitle = fatura ? 'Pagar fatura' : receive ? 'Recebi' : 'Pagar conta'
  const verb = receive ? 'Recebido' : 'Pago'
  return (
    <Sheet title={sheetTitle} size="large">
      {!conta ? <EmptyState text="Essa conta não existe mais" /> : conta.status === 'pago' ? (
        <>
          <Notice tone="info" text={`${title} já foi ${receive ? 'recebida' : 'paga'}${conta.pagoDia ? ` em ${dm(conta.pagoDia)}` : ''}${conta.pagoCom ? ` com ${conta.pagoCom}` : ''}.`} />
          <Button label={receive ? 'Reabrir o recebimento' : 'Reabrir o pagamento'} disabled={busy} onPress={() => void write({
            tipo: 'reabrir_conta', resumo: `${title}: ${receive ? 'recebimento' : 'pagamento'} reaberto`, run: (d) => reopenBill(d, conta.id, conta.rev),
          })} />
          {error ? <Notice text={error} /> : null}
        </>
      ) : (
        <>
          <Panel style={{ gap: 4 }}>
            <Txt t="label" color="textSecondary">{title.toUpperCase()}</Txt>
            <HeroAmount cents={conta.valorCentavos} color={receive ? 'income' : 'textPrimary'} />
            <Txt t="small" color={conta.vencimento < today ? 'error' : 'textSecondary'}>
              {conta.vencimento < today ? `Venceu em ${dmy(conta.vencimento)} e está em aberto` : `Vence em ${dmy(conta.vencimento)}`}
              {fatura?.fechamento && fatura.fechamento >= today ? ` · ainda não fechou (fecha ${dm(fatura.fechamento)}): compras novas até lá entram nela` : ''}
            </Txt>
          </Panel>
          <Panel style={{ gap: 12 }}>
            {paidOn.picker(receive ? 'Quando recebeu' : 'Quando pagou')}
            {receive ? null : options.length === 0 ? <Notice text="Cadastre uma conta corrente ou dinheiro para pagar." /> : (
              <>
                <Txt t="smallStrong" color="textSecondary">Pagar com</Txt>
                <Choices label="Pagar com" options={options} selected={from} onChange={setFrom} />
              </>
            )}
          </Panel>
          <FreeEffect run={day && (receive || from) ? run : null} />
          {error ? <Notice text={error} /> : null}
          <Button primary disabled={busy || !day || (!receive && !from)}
            label={`${receive ? 'Marcar como recebida' : valuesHidden ? 'Pagar' : `Pagar ${brl(conta.valorCentavos)}`} ${paidOn.label}`.trim()}
            onPress={() => void write({
              tipo: fatura ? 'pagar_fatura' : receive ? 'receber_conta' : 'pagar_conta',
              resumo: `${title}: ${verb.toLowerCase()} ${paidOn.label}${receive ? '' : ` com ${from}`} (${brl(conta.valorCentavos)})`, run,
            }, () => router.back())} />
        </>
      )}
    </Sheet>
  )
}
