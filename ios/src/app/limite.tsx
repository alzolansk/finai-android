/**
 * Limite de uma categoria no mês (Fase 8): o valor pelo teclado de centavos, a sugestão pela média
 * dos 3 meses fechados (regra 10 do Android) e o selo que o limite daria hoje. O Android guarda um
 * limite por categoria e mês; "Repetir os limites do mês passado" fica no Orçamento.
 */
import { useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'

import { removeLimit, saveLimit } from '@data/commands'
import { budgetMonth, limitSuggestions, limitsOf, paceNote } from '@domain/budget'
import { ymLong, ymOf } from '@domain/civil'
import { brl } from '@domain/money'
import { CATEGORIAS } from '@domain/types'

import { Badge, Button, Panel, TextAction, Txt } from '@/components/base'
import { Choices } from '@/components/controls'
import { Notice } from '@/components/form'
import { Sheet } from '@/components/sheet'
import { AmountInput, useWrite } from '@/components/wallet'
import { useFinance } from '@/state/finance'

export default function Limite() {
  const { categoria: param } = useLocalSearchParams<{ categoria?: string }>()
  const { snapshot: s, today } = useFinance()
  const month = ymOf(today)
  const limits = limitsOf(s, month)
  const [categoria, setCategoria] = useState(param && param.trim() ? param : CATEGORIAS.find((c) => !limits.has(c)) ?? CATEGORIAS[0])
  const current = limits.get(categoria) ?? null
  const [cents, setCents] = useState(current ?? 0)
  const { busy, error, write } = useWrite()
  const spent = budgetMonth(s, today).categories.find((c) => c.categoria === categoria)?.cents ?? 0
  const suggestion = limitSuggestions(s, today).find((p) => p.categoria === categoria)
  const pace = cents > 0 ? paceNote(spent, cents, month, today) : null
  const pick = (name: string) => {
    setCategoria(name)
    setCents(limits.get(name) ?? 0)
  }
  return (
    <Sheet title={current ? `Limite de ${categoria}` : 'Novo limite'} size="large">
      {param ? null : (
        <Panel style={{ gap: 8 }}>
          <Txt t="smallStrong" color="textSecondary">Categoria</Txt>
          <Choices label="Categoria do limite" options={CATEGORIAS} selected={categoria} onChange={pick} />
        </Panel>
      )}
      <AmountInput label={`Limite em ${ymLong(month).toLowerCase()}`} cents={cents} onChange={setCents} />
      <Panel style={{ gap: 6 }}>
        <Txt t="support" financial>Gasto em {categoria} até hoje: {brl(spent)}</Txt>
        {pace ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Badge label={pace.seal!} tone={pace.tone === 'over' ? 'bad' : pace.tone === 'warn' ? 'warn' : 'accent'} />
            <Txt t="small" color="textSecondary" style={{ flex: 1 }} financial>{pace.note}</Txt>
          </View>
        ) : null}
        {suggestion ? (
          <>
            <Txt t="small" color="textMuted" financial>
              Média dos últimos meses: {brl(suggestion.averageCents)}{suggestion.overBefore ? ', e o limite estourou: a sugestão é 5% menor' : ''}.
            </Txt>
            {suggestion.suggestedCents !== cents ? <TextAction label={`Usar ${brl(suggestion.suggestedCents)}`} onPress={() => setCents(suggestion.suggestedCents)} /> : null}
          </>
        ) : null}
      </Panel>
      {error ? <Notice text={error} /> : null}
      <Button primary disabled={busy || cents <= 0} label={cents <= 0 ? 'Digite o limite' : 'Salvar limite'} onPress={() => void write({
        tipo: 'limite', resumo: `Limite de ${categoria}: ${brl(cents)}`, run: (d) => saveLimit(d, categoria, month, cents),
      })} />
      {current ? (
        <Button label="Tirar o limite" disabled={busy} onPress={() => void write({
          tipo: 'tirar_limite', resumo: `Limite de ${categoria} retirado`, run: (d) => removeLimit(d, categoria, month),
        })} />
      ) : null}
    </Sheet>
  )
}
