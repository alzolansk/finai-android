import { useState } from 'react'
import { Keyboard, View } from 'react-native'

import { CATEGORIAS } from '@domain/types'

import { applyAmountKey } from '@/components/amount-entry'
import { AmountKeys } from '@/components/amount-keys'
import { Button, HeroAmount, Panel, TextAction, Txt } from '@/components/base'
import { Choices } from '@/components/controls'
import { Field } from '@/components/form'
import { Sheet } from '@/components/sheet'

const KINDS = ['Saída', 'Entrada', 'Transferência'] as const
const PAYMENTS = ['Conta Lume', 'Cartão Lume', 'Carteira'] as const
const ACCOUNTS = ['Conta Lume', 'Carteira'] as const
const PARCELS = ['1x', '2x', '3x', '6x', '12x'] as const
const DATES = ['Hoje', 'Ontem'] as const
const REPEAT = ['Uma vez', 'Todo mês'] as const

export default function Lancar() {
  const [kind, setKind] = useState<(typeof KINDS)[number]>('Saída')
  const [cents, setCents] = useState(0)
  const [category, setCategory] = useState(CATEGORIAS[0])
  const [account, setAccount] = useState<(typeof PAYMENTS)[number]>('Conta Lume')
  const [destination, setDestination] = useState<(typeof ACCOUNTS)[number]>('Carteira')
  const [parcels, setParcels] = useState<(typeof PARCELS)[number]>('1x')
  const [date, setDate] = useState<(typeof DATES)[number]>('Hoje')
  const [repeat, setRepeat] = useState<(typeof REPEAT)[number]>('Uma vez')
  const [description, setDescription] = useState('')
  const [editAmount, setEditAmount] = useState(true)
  const [descriptionFocused, setDescriptionFocused] = useState(false)

  return (
    <Sheet title="Novo lançamento" size="large" keyboardFocused={descriptionFocused}>
      <Choices label="Tipo" options={KINDS} selected={kind} onChange={setKind} segmented />
      <Panel style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Txt t="label" color="textSecondary">VALOR</Txt>
            <HeroAmount cents={cents} />
          </View>
          <TextAction label={editAmount ? 'Concluir valor' : 'Editar valor'} onPress={() => {
            Keyboard.dismiss()
            setEditAmount(!editAmount)
          }} />
        </View>
        {editAmount ? <AmountKeys onKey={(key) => setCents((value) => applyAmountKey(value, key))} /> : null}
      </Panel>
      <Panel style={{ gap: 10 }}>
        <Field label="Descrição" value={description} onChangeText={setDescription} placeholder="Ex.: Uber"
          returnKeyType="done" onFocus={() => setDescriptionFocused(true)} onBlur={() => setDescriptionFocused(false)} />
        {kind === 'Saída' ? (
          <View style={{ gap: 6 }}>
            <Txt t="smallStrong">Categoria</Txt>
            <Choices label="Categoria" options={CATEGORIAS} selected={category} onChange={setCategory} />
          </View>
        ) : null}
        <Txt t="smallStrong">{kind === 'Saída' ? 'Pago com' : 'Conta'}</Txt>
        {kind === 'Saída'
          ? <Choices label="Pago com" options={PAYMENTS} selected={account} onChange={setAccount} />
          : <Choices label="Conta de origem" options={ACCOUNTS} selected={account === 'Cartão Lume' ? 'Conta Lume' : account} onChange={setAccount} />}
        {kind === 'Transferência' ? (
          <View style={{ gap: 6 }}>
            <Txt t="smallStrong">Conta de destino</Txt>
            <Choices label="Conta de destino" options={ACCOUNTS} selected={destination} onChange={setDestination} />
          </View>
        ) : null}
        {kind === 'Saída' && account === 'Cartão Lume' ? (
          <View style={{ gap: 6 }}>
            <Txt t="smallStrong">Parcelas</Txt>
            <Choices label="Parcelas" options={PARCELS} selected={parcels} onChange={setParcels} />
          </View>
        ) : null}
        <Txt t="smallStrong">Data</Txt>
        <Choices label="Data" options={DATES} selected={date} onChange={setDate} />
        <Txt t="smallStrong">Repetir</Txt>
        <Choices label="Repetir" options={REPEAT} selected={repeat} onChange={setRepeat} />
      </Panel>
      <Txt t="small" color="textSecondary">Prévia do formulário. Gravação disponível na Fase 6.</Txt>
      <Button primary disabled label="Salvar lançamento" />
    </Sheet>
  )
}
