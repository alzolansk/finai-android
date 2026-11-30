/**
 * Conferir saldo (a conciliação do Android): o saldo que o banco mostra contra o registrado no
 * FinAI para esta conta. A diferença entra como um ajuste próprio, com sinal, sem mexer nos outros
 * lançamentos. O valor vem do teclado de centavos: nada reescreve um campo de texto a cada tecla
 * (a lição de 08/11 no Android).
 */
import { useLocalSearchParams } from 'expo-router'
import { useState } from 'react'

import { reconcile } from '@data/commands'
import type { Draft } from '@data/draft'
import { brl, brlSigned } from '@domain/money'
import { nameKey } from '@domain/wallet'

import { Button, EmptyState, Panel, Txt } from '@/components/base'
import { Notice } from '@/components/form'
import { Sheet } from '@/components/sheet'
import { AmountInput, FreeEffect, useWrite } from '@/components/wallet'
import { useFinance } from '@/state/finance'
import { useTheme } from '@/theme/theme'

/** As mesmas frases do Android (`Reconciliation.diffNote`). */
function diffNote(diff: number): string {
  if (diff === 0) return 'Tudo certo. Saldo do FinAI bate com o banco.'
  return diff < 0
    ? 'O banco tem menos do que o FinAI registrou. Pode ser um gasto não lançado ou uma tarifa.'
    : 'O banco tem mais do que o FinAI registrou. Pode ser uma entrada não lançada.'
}

export default function ConferirSaldo() {
  const { nome = '' } = useLocalSearchParams<{ nome?: string }>()
  const { balances, today } = useFinance()
  const { valuesHidden } = useTheme()
  const row = balances.contas.find((r) => nameKey(r.conta.nome) === nameKey(nome))
  const [bank, setBank] = useState(0)
  const [typed, setTyped] = useState(false)
  const { busy, error, write } = useWrite()
  const registered = row?.cents ?? 0
  const diff = bank - registered
  const conta = row?.conta.nome ?? nome
  const run = (d: Draft) => reconcile(d, conta, diff, today)
  return (
    <Sheet title="Conferir saldo" size="large">
      {!row ? <EmptyState text="Essa conta não está mais na Carteira" /> : (
        <>
          <Panel style={{ gap: 4 }}>
            <Txt t="support" color="textSecondary">Registrado no FinAI para {conta}</Txt>
            <Txt t="title" financial>{brl(registered)}</Txt>
          </Panel>
          <AmountInput label="Saldo que o banco mostra" cents={bank} signed onChange={(v) => { setBank(v); setTyped(true) }} />
          {typed ? (
            <Panel style={{ gap: 6 }}>
              <Txt t="smallStrong" color={diff === 0 ? 'income' : diff < 0 ? 'error' : 'iris'} financial>
                {diff === 0 ? 'Sem diferença' : `Diferença de ${brlSigned(diff)}`}
              </Txt>
              <Txt t="support" color="textSecondary">{diffNote(diff)}</Txt>
              {diff !== 0 ? <Txt t="small" color="textMuted">O ajuste entra como lançamento separado, na data de hoje, e não altera os outros.</Txt> : null}
            </Panel>
          ) : <Txt t="small" color="textSecondary">Digite o saldo como aparece no app do banco agora.</Txt>}
          {typed && diff !== 0 && row.noLivre ? <FreeEffect run={run} /> : null}
          {error ? <Notice text={error} /> : null}
          {typed && diff !== 0 ? (
            <Button primary disabled={busy} label={valuesHidden ? 'Lançar ajuste' : `Lançar ajuste de ${brlSigned(diff)}`}
              onPress={() => void write({ tipo: 'conciliar', resumo: `Ajuste de saldo de ${brlSigned(diff)} em ${conta}`, run })} />
          ) : null}
        </>
      )}
    </Sheet>
  )
}
