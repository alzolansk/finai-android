/**
 * "Quando foi pago": hoje, no vencimento (quando já passou) ou outra data. Para conta, fatura e
 * parcela que ficaram como atrasadas só porque não foram marcadas: pagar no dia certo deixa o
 * histórico do saldo como foi de verdade. Nunca no futuro.
 */
import { useState } from 'react'
import { View } from 'react-native'

import { dateIn } from '@agent/interpret'
import { dm, dmy, type ISODate } from '@domain/civil'

import { Txt } from '@/components/base'
import { Choices } from '@/components/controls'
import { Field } from '@/components/form'

type Mode = 'Hoje' | 'No vencimento' | 'Outra data'

export function usePaidOn(due: ISODate | null, today: ISODate) {
  const late = due != null && due < today
  const [mode, setMode] = useState<Mode>(late ? 'No vencimento' : 'Hoje')
  const [text, setText] = useState('')
  const typed = mode === 'Outra data' ? dateIn(text, today) : null
  const date: ISODate | null = mode === 'Hoje' ? today : mode === 'No vencimento' ? due : typed
  const error = mode === 'Outra data' && text.trim() && !typed ? 'Digite a data como dd/mm/aaaa.'
    : date && date > today ? 'O pagamento não pode ficar no futuro.' : null
  const options: Mode[] = late ? ['No vencimento', 'Hoje', 'Outra data'] : ['Hoje', 'Outra data']
  const label = !date ? '' : date === today ? 'hoje' : `em ${dm(date)}`
  return {
    date: error ? null : date, label, error,
    picker: (verb: string) => (
      <View style={{ gap: 8 }}>
        <Txt t="smallStrong" color="textSecondary">{verb}</Txt>
        <Choices label={verb} options={options} selected={mode} segmented onChange={setMode} />
        {mode === 'No vencimento' && due ? <Txt t="small" color="textSecondary">{dmy(due)}: o saldo fica como se tivesse saído no dia certo.</Txt> : null}
        {mode === 'Outra data' ? <Field label="Data" value={text} onChangeText={setText} placeholder="dd/mm/aaaa" keyboardType="numbers-and-punctuation" maxLength={10} /> : null}
        {error ? <Txt t="small" color="error">{error}</Txt> : null}
      </View>
    ),
  }
}
