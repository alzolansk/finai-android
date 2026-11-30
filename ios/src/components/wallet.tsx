/**
 * Peças da Carteira (Fase 4): o jeito de gravar das folhas, a prévia do efeito no livre, o valor
 * digitado pelo teclado de centavos e os rótulos de conta e fatura. Nenhuma regra mora aqui: os
 * números saem de `@domain/wallet` e as gravações dos comandos compartilhados.
 */
import { router } from 'expo-router'
import { useMemo, useState } from 'react'
import { View } from 'react-native'

import { preview, type Draft } from '@data/draft'
import { freeToSpend } from '@domain/cashflow'
import { dm } from '@domain/civil'
import { brl } from '@domain/money'
import type { TipoContaBancaria } from '@domain/types'
import { engine, type CardInvoice } from '@domain/wallet'

import { applyAmountKey } from '@/components/amount-entry'
import { AmountKeys } from '@/components/amount-keys'
import { HeroAmount, icons, Panel, Txt, type IconName } from '@/components/base'
import { Choices } from '@/components/controls'
import { Notice } from '@/components/form'
import { errorMessage, useApp, type NewAction } from '@/state/app'
import { useToday } from '@/state/finance'
import type { Colors } from '@/theme/colors'

/** Grava pela fila do app e fecha a folha; o erro do comando fica na folha, nada é gravado. */
export function useWrite() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const write = async <R,>(spec: NewAction<R>, after: () => void = closeSheet) => {
    setBusy(true)
    setError(null)
    try {
      await useApp.getState().commit(spec)
      after()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, write, setError }
}

export function closeSheet() {
  if (router.canGoBack()) router.back()
  else router.replace('/carteira')
}

/**
 * O livre antes e depois de uma gravação, calculado na memória (`preview`): nada é gravado.
 * O React Compiler mantém `run` estável entre renders. Erro do comando aparece aqui antes do toque.
 */
export function FreeEffect({ run }: { run: ((d: Draft) => unknown) | null }) {
  const snapshot = useApp((s) => s.snapshot)
  const today = useToday()
  const result = useMemo(() => {
    if (!run) return null
    const margin = snapshot.meta.margemCentavos
    const before = freeToSpend(...engine(snapshot), today, margin)
    try {
      // O instante só marca quando foi pago; o livre usa a data civil de hoje.
      const next = preview(snapshot, snapshot.meta.seq, run)
      return { before, after: freeToSpend(...engine(next), today, margin), error: null }
    } catch (e) {
      return { before, after: null, error: errorMessage(e) }
    }
  }, [run, snapshot, today])
  if (!result) return null
  if (result.error) return <Notice text={result.error} />
  const { before, after } = result
  if (!before || !after) return null
  const value = (f: NonNullable<typeof before>) => (f.shortfall ? `falta de ${brl(f.shortfall.cents)} em ${dm(f.shortfall.date)}` : brl(f.freeCents))
  const same = before.freeCents === after.freeCents && (before.shortfall?.cents ?? 0) === (after.shortfall?.cents ?? 0)
  return (
    <Panel style={{ gap: 4 }}>
      <Txt t="smallStrong" color="textSecondary">Efeito no livre até {dm(after.windowEnd)}</Txt>
      <Txt t="support" financial>
        {same ? `O livre não muda: continua ${value(after)}.` : `O livre passa de ${value(before)} para ${value(after)}.`}
      </Txt>
      {same ? <Txt t="small" color="textMuted">Esse valor já estava previsto na Agenda.</Txt> : null}
    </Panel>
  )
}

/** Valor pelo teclado de centavos; `signed` mostra a escolha de saldo positivo ou negativo. */
export function AmountInput({ label, cents, onChange, signed = false }: {
  label: string; cents: number; onChange: (cents: number) => void; signed?: boolean
}) {
  const negative = cents < 0
  const abs = Math.abs(cents)
  return (
    <Panel style={{ gap: 8 }}>
      <Txt t="label" color="textSecondary">{label.toUpperCase()}</Txt>
      <HeroAmount cents={cents} color={negative ? 'error' : 'textPrimary'} />
      {signed ? (
        <Choices label="Sinal do saldo" options={['Positivo', 'Negativo'] as const} selected={negative ? 'Negativo' : 'Positivo'}
          onChange={(v) => onChange(v === 'Negativo' ? -abs : abs)} segmented />
      ) : null}
      <AmountKeys onKey={(key) => {
        const next = applyAmountKey(abs, key)
        onChange(negative ? -next : next)
      }} />
    </Panel>
  )
}

export function accountStyle(tipo: TipoContaBancaria, c: Colors): { icon: IconName; color: string; background: string } {
  switch (tipo) {
    case 'dinheiro': return { icon: icons.cash, color: c.income, background: c.incomeSoft }
    case 'vale_refeicao': return { icon: icons.meal, color: c.warning, background: c.warningSoft }
    case 'investimento': return { icon: icons.invest, color: c.investment, background: c.investmentSoft }
    default: return { icon: icons.bank, color: c.iris, background: c.irisSoft }
  }
}

export function cardStyle(c: Colors) {
  return { icon: icons.card, color: c.iris, background: c.irisSoft }
}

/** "Aberta · fecha 05/04 · vence 12/04", "Venceu em 12/03", "Paga em 10/03"… */
export function invoiceStatusText(inv: CardInvoice): string {
  switch (inv.status) {
    case 'paga': return inv.conta?.pagoDia ? `Paga em ${dm(inv.conta.pagoDia)}` : 'Paga'
    case 'fechada': return inv.atrasada ? `Venceu em ${dm(inv.vencimento)} e não foi paga` : `Fechada · vence ${dm(inv.vencimento)}`
    case 'aberta': return `Aberta · ${inv.fechamento ? `fecha ${dm(inv.fechamento)} · ` : ''}vence ${dm(inv.vencimento)}`
    default: return `Prevista · vence ${dm(inv.vencimento)}`
  }
}

/** A fatura que pede pagamento agora: a fechada mais antiga; sem ela, a aberta com compras. */
export function invoiceToPay(invoices: CardInvoice[]): CardInvoice | null {
  return invoices.find((i) => i.status === 'fechada' && i.conta)
    ?? invoices.find((i) => i.status === 'aberta' && i.conta && i.totalCents > 0) ?? null
}

export function Row({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{children}</View>
}
