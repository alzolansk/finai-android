/**
 * Guardar numa meta (Fase 8): o aporte é uma transferência para a meta e o valor guardado andando,
 * juntos (`contribute`). Sai do livre: a prévia mostra o efeito antes do sim.
 */
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'

import { contribute } from '@data/commands'
import type { Draft } from '@data/draft'
import { goalAsks, isOpenReserve } from '@domain/goals'
import { brl } from '@domain/money'
import { outsideFree } from '@domain/wallet'

import { Button, EmptyState, Panel, TextAction, Txt } from '@/components/base'
import { Choices } from '@/components/controls'
import { Notice } from '@/components/form'
import { Sheet } from '@/components/sheet'
import { AmountInput, FreeEffect, useWrite } from '@/components/wallet'
import { useFinance } from '@/state/finance'
import { useTheme } from '@/theme/theme'

export default function Guardar() {
  const { id } = useLocalSearchParams<{ id?: string }>()
  const { snapshot: s, balances, today } = useFinance()
  const goal = s.objetivos.find((o) => String(o.id) === id) ?? null
  const ask = goal ? goalAsks([goal], today)[0]?.monthlyCents ?? 0 : 0
  // Vale-refeição e investimento ficam fora: o aporte e a parcela saem do dinheiro do livre.
  const names = balances.contas.filter((a) => !outsideFree(a.conta.tipo)).map((a) => a.conta.nome)
  const [conta, setConta] = useState(balances.principal ?? names[0] ?? '')
  const [cents, setCents] = useState(0)
  const { busy, error, write } = useWrite()
  const { valuesHidden } = useTheme()
  if (!goal) return <Sheet title="Guardar" size="medium"><EmptyState text="Essa meta não existe mais" /></Sheet>
  const run = (d: Draft) => contribute(d, goal.id, cents, conta, today, goal.rev)
  const after = goal.valorGuardadoCentavos + cents
  const reserve = isOpenReserve(goal)
  return (
    <Sheet title={`Guardar em ${goal.nome}`} size="large">
      <AmountInput label="Quanto guardar" cents={cents} onChange={setCents} />
      {ask > 0 && cents !== ask ? <TextAction label={`Usar o que a meta pede: ${brl(ask)}`} onPress={() => setCents(ask)} /> : null}
      <Panel style={{ gap: 8 }}>
        <Txt t="smallStrong" color="textSecondary">Sai de</Txt>
        <Choices label="Conta de onde sai o aporte" options={names} selected={conta} onChange={setConta} />
        {cents > 0 ? (
          <Txt t="support" financial>
            {goal.nome} vai para {brl(after)}{!reserve ? ` (${Math.min(100, Math.floor((after / Math.max(1, goal.valorAlvoCentavos)) * 100))}% da meta)` : ''}.
            {!reserve && after >= goal.valorAlvoCentavos ? ' A meta fica concluída.' : ''}
          </Txt>
        ) : null}
      </Panel>
      <FreeEffect run={cents > 0 && conta ? run : null} />
      {error ? <Notice text={error} /> : null}
      <Button primary disabled={busy || cents <= 0 || !conta} label={cents <= 0 ? 'Digite o valor' : valuesHidden ? 'Guardar' : `Guardar ${brl(cents)}`}
        onPress={() => void write({ tipo: 'aporte', resumo: `${brl(cents)} guardados em ${goal.nome}`, run }, () => router.back())} />
    </Sheet>
  )
}
