/**
 * Nova meta ou editar uma (Fase 8): nome, com valor ou reserva contínua, prazo pelo mês, aporte
 * mensal planejado da reserva, quanto já está guardado (corrige sem mexer nas contas) e os itens
 * (passagens, hotel…). O que a meta pede por mês aparece
 * antes de salvar. Concluir, reabrir e excluir ficam aqui. Os textos digitados ficam como estão e
 * só viram número ao salvar.
 */
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'

import { newId } from '@data/draft'
import { completeGoal, deleteGoal, saveGoal } from '@data/commands'
import { ymAdd, ymDiff, ymEnd, ymLong, ymOf } from '@domain/civil'
import { brl, moneyInput, parseMoney } from '@domain/money'
import type { ItemMeta } from '@domain/types'

import { Button, IconButton, icons, Panel, TextAction, Txt } from '@/components/base'
import { Choices } from '@/components/controls'
import { Field, Notice } from '@/components/form'
import { Sheet } from '@/components/sheet'
import { useWrite } from '@/components/wallet'
import { useApp } from '@/state/app'
import { useToday } from '@/state/finance'

const KINDS = ['Com valor e prazo', 'Reserva contínua'] as const
interface ItemText { id: string; nome: string; valor: string; feito: boolean }

export default function Meta() {
  const { id } = useLocalSearchParams<{ id?: string }>()
  const snapshot = useApp((s) => s.snapshot)
  const today = useToday()
  const goal = snapshot.objetivos.find((o) => String(o.id) === id) ?? null
  const [nome, setNome] = useState(goal?.nome ?? '')
  const [kind, setKind] = useState<(typeof KINDS)[number]>(goal && goal.valorAlvoCentavos <= 0 ? KINDS[1] : KINDS[0])
  const [alvo, setAlvo] = useState(goal && goal.valorAlvoCentavos > 0 ? moneyInput(goal.valorAlvoCentavos) : '')
  const [aporte, setAporte] = useState(goal?.aporteMensalCentavos ? moneyInput(goal.aporteMensalCentavos) : '')
  const [guardado, setGuardado] = useState(goal ? moneyInput(goal.valorGuardadoCentavos) : '')
  const [prazo, setPrazo] = useState(goal ? ymOf(goal.prazo) : ymAdd(ymOf(today), 12))
  const [itens, setItens] = useState<ItemText[]>((goal?.itens ?? []).map((i) => ({ id: i.id, nome: i.nome, valor: moneyInput(i.valorCentavos), feito: i.feito })))
  const [typing, setTyping] = useState(false)
  const { busy, error, write, setError } = useWrite()
  const focus = { onFocus: () => setTyping(true), onBlur: () => setTyping(false) }
  const continua = kind === KINDS[1]
  const alvoCents = parseMoney(alvo) ?? 0
  const itemsCents = itens.reduce((a, i) => a + (parseMoney(i.valor) ?? 0), 0)
  const months = Math.max(1, ymDiff(ymOf(today), prazo))
  const guardadoCents = guardado.trim() ? parseMoney(guardado) : 0
  const missing = Math.max(0, alvoCents - (guardadoCents ?? goal?.valorGuardadoCentavos ?? 0))
  const close = () => router.back()

  const setItem = (i: number, patch: Partial<ItemText>) => setItens(itens.map((x, n) => (n === i ? { ...x, ...patch } : x)))
  const save = () => {
    if (!continua && (alvoCents <= 0)) return setError('Digite o valor da meta (ou use a soma dos itens).')
    const aporteCents = aporte.trim() ? parseMoney(aporte) : 0
    if (aporteCents == null) return setError('O aporte mensal não é um valor válido.')
    if (guardadoCents == null) return setError('O valor guardado não é um valor válido.')
    const list: ItemMeta[] = []
    for (const i of itens) {
      if (!i.nome.trim()) continue
      const v = i.valor.trim() ? parseMoney(i.valor) : 0
      if (v == null) return setError(`O valor de "${i.nome.trim()}" não é válido.`)
      list.push({ id: i.id, nome: i.nome, valorCentavos: v, feito: i.feito })
    }
    void write({
      tipo: goal ? 'editar_meta' : 'nova_meta', resumo: goal ? `Meta ${nome.trim()} atualizada` : `Meta criada: ${nome.trim()}`,
      run: (d) => saveGoal(d, {
        id: goal?.id, rev: goal?.rev, nome, valorAlvoCentavos: continua ? 0 : alvoCents, prazo: ymEnd(prazo), continua,
        aporteMensalCentavos: aporteCents, itens: list, guardadoCentavos: guardadoCents,
      }),
    }, close)
  }

  return (
    <Sheet title={goal ? 'Editar meta' : 'Nova meta'} size="large" keyboardFocused={typing}>
      <Panel style={{ gap: 10 }}>
        <Field label="Nome" value={nome} onChangeText={setNome} placeholder="Ex.: Viagem ao Chile" maxLength={40} returnKeyType="done" {...focus} />
        <Choices label="Tipo de meta" options={KINDS} selected={kind} onChange={setKind} segmented />
        {continua ? (
          <>
            <Txt t="small" color="textSecondary">Sem valor-alvo nem conclusão: o app mostra quantos meses do seu custo essencial ela cobre.</Txt>
            <Field label="Aporte planejado por mês (opcional)" value={aporte} onChangeText={setAporte} placeholder="R$ 0,00" keyboardType="decimal-pad" {...focus}
              hint="Entra no que as metas pedem. Só sai do saldo quando você registra o aporte." />
          </>
        ) : (
          <>
            <Field label="Valor da meta" value={alvo} onChangeText={setAlvo} placeholder="R$ 0,00" keyboardType="decimal-pad" {...focus} />
            <Txt t="smallStrong" color="textSecondary">Prazo</Txt>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <IconButton label="Mês anterior" icon={icons.back} onPress={() => setPrazo(ymDiff(ymOf(today), prazo) > 0 ? ymAdd(prazo, -1) : prazo)} />
              <Txt t="bodyStrong" style={{ flex: 1, textAlign: 'center' }}>{ymLong(prazo)}</Txt>
              <IconButton label="Próximo mês" icon={icons.chevron} onPress={() => setPrazo(ymAdd(prazo, 1))} />
            </View>
            {alvoCents > 0 ? (
              <Txt t="support" financial>
                {missing > 0 ? `Pede ${brl(Math.ceil(missing / months))} por mês em ${months === 1 ? '1 mês' : `${months} meses`}.` : 'Já está guardado.'}
              </Txt>
            ) : null}
          </>
        )}
        <Field label={goal ? 'Quanto está guardado hoje' : 'Já tenho guardado (opcional)'} value={guardado} onChangeText={setGuardado}
          placeholder="R$ 0,00" keyboardType="decimal-pad" {...focus}
          hint={goal
            ? 'Corrige o número (para mais ou para menos) sem mexer no saldo das contas. Para guardar dinheiro novo, use Guardar.'
            : 'O que já está separado para esta meta. Não sai do saldo das contas.'} />
        {goal && guardadoCents != null && guardadoCents !== goal.valorGuardadoCentavos ? (
          <Txt t="small" color="textSecondary" financial>De {brl(goal.valorGuardadoCentavos)} para {brl(guardadoCents)} ao salvar.</Txt>
        ) : null}
      </Panel>

      <Panel style={{ gap: 10 }}>
        <Txt t="smallStrong" color="textSecondary">Itens da meta (opcional)</Txt>
        {itens.map((item, i) => (
          <View key={item.id} style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
            <View style={{ flex: 3 }}><Field label={`Item ${i + 1}`} value={item.nome} onChangeText={(v) => setItem(i, { nome: v })} placeholder="Ex.: Passagens" maxLength={60} {...focus} /></View>
            <View style={{ flex: 2 }}><Field label="Valor" value={item.valor} onChangeText={(v) => setItem(i, { valor: v })} placeholder="R$ 0,00" keyboardType="decimal-pad" {...focus} /></View>
            <IconButton label={`Tirar o item ${i + 1}`} icon={icons.close} onPress={() => setItens(itens.filter((_, n) => n !== i))} />
          </View>
        ))}
        <TextAction label="Adicionar item" onPress={() => setItens([...itens, { id: newId(), nome: '', valor: '', feito: false }])} />
        {!continua && itemsCents > 0 && itemsCents !== alvoCents ? (
          <TextAction label={`Usar a soma dos itens: ${brl(itemsCents)}`} onPress={() => setAlvo(moneyInput(itemsCents))} />
        ) : null}
      </Panel>

      {error ? <Notice text={error} /> : null}
      <Button primary disabled={busy || !nome.trim()} label={goal ? 'Salvar meta' : 'Criar meta'} onPress={save} />
      {goal ? (
        <>
          {goal.valorAlvoCentavos > 0 ? (
            <Button label={goal.concluidoEm != null ? 'Reabrir meta' : 'Marcar como concluída'} disabled={busy} onPress={() => void write({
              tipo: 'concluir_meta', resumo: `${goal.nome} ${goal.concluidoEm != null ? 'reaberta' : 'concluída'}`,
              run: (d) => completeGoal(d, goal.id, goal.concluidoEm == null, goal.rev),
            }, close)} />
          ) : null}
          <Button label="Excluir meta" disabled={busy} onPress={() => void write({
            tipo: 'excluir_meta', resumo: `Meta ${goal.nome} excluída`, run: (d) => deleteGoal(d, goal.id, goal.rev),
          }, close)} />
          <Txt t="small" color="textMuted">Excluir não desfaz os aportes: eles ficam no histórico como transferências.</Txt>
        </>
      ) : null}
    </Sheet>
  )
}
