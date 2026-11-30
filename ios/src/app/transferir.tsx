/**
 * Transferir entre contas. Entre contas que entram no livre é neutro; para o investimento é
 * aporte (sai do livre); do investimento é resgate (volta). A prévia mostra o efeito antes do sim.
 */
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'

import { addEntry } from '@data/commands'
import type { Draft } from '@data/draft'
import { brl } from '@domain/money'
import { nameKey, outsideFree } from '@domain/wallet'

import { Button, EmptyState, Panel, Txt } from '@/components/base'
import { Choices } from '@/components/controls'
import { Field, Notice } from '@/components/form'
import { Sheet } from '@/components/sheet'
import { AmountInput, FreeEffect, useWrite } from '@/components/wallet'
import { useFinance } from '@/state/finance'
import { useTheme } from '@/theme/theme'

export default function Transferir() {
  const { de } = useLocalSearchParams<{ de?: string }>()
  const { balances, today } = useFinance()
  const names = balances.contas.map((a) => a.conta.nome)
  const [from, setFrom] = useState(names.find((n) => nameKey(n) === nameKey(de)) ?? balances.principal ?? names[0] ?? '')
  const targets = names.filter((n) => nameKey(n) !== nameKey(from))
  const [to, setTo] = useState(targets[0] ?? '')
  const dest = targets.includes(to) ? to : targets[0] ?? ''
  const [cents, setCents] = useState(0)
  const [descricao, setDescricao] = useState('')
  const [typing, setTyping] = useState(false)
  const { busy, error, write } = useWrite()
  const { valuesHidden } = useTheme()
  const type = (n: string) => balances.contas.find((a) => a.conta.nome === n)?.conta.tipo ?? 'corrente'
  const label = descricao.trim() || (outsideFree(type(dest)) && type(dest) === 'investimento' ? `Aporte em ${dest}` : outsideFree(type(from)) && type(from) === 'investimento' ? `Resgate de ${from}` : `Para ${dest}`)
  const run = (d: Draft) => addEntry(d, {
    tipo: 'Transferencia', data: today, descricao: label, valorCentavos: cents, categoria: 'Transferência', conta: from, contaDestino: dest,
  })
  const kind = outsideFree(type(dest)) && !outsideFree(type(from)) ? 'Sai do livre: o dinheiro passa a ficar à parte, como reserva.'
    : outsideFree(type(from)) && !outsideFree(type(dest)) ? 'Volta para o livre: o dinheiro sai da reserva e entra no saldo em conta.'
      : 'Entre contas que entram no livre: o total não muda.'
  return (
    <Sheet title="Transferir" size="large" keyboardFocused={typing}>
      {names.length < 2 ? (
        <EmptyState text="É preciso ter duas contas para transferir" action="Nova conta" onAction={() => router.replace('/editar-conta')} />
      ) : (
        <>
          <AmountInput label="Valor" cents={cents} onChange={setCents} />
          <Panel style={{ gap: 8 }}>
            <Txt t="smallStrong">De</Txt>
            <Choices label="Conta de origem" options={names} selected={from} onChange={setFrom} />
            <Txt t="smallStrong">Para</Txt>
            <Choices label="Conta de destino" options={targets} selected={dest} onChange={setTo} />
            <Txt t="small" color="textSecondary">{kind}</Txt>
            <Field label="Descrição" value={descricao} onChangeText={setDescricao} placeholder={label} returnKeyType="done"
              onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} />
          </Panel>
          <FreeEffect run={cents > 0 && dest ? run : null} />
          {error ? <Notice text={error} /> : null}
          <Button primary disabled={busy || cents <= 0 || !dest} label={cents <= 0 ? 'Digite o valor' : valuesHidden ? 'Transferir' : `Transferir ${brl(cents)}`}
            onPress={() => void write({ tipo: 'transferir', resumo: `${label}: ${brl(cents)} de ${from} para ${dest}`, run })} />
        </>
      )}
    </Sheet>
  )
}
