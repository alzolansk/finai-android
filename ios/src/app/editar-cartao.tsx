/**
 * Novo cartão ou editar um: nome, dia de fechamento, dia de vencimento e final. Sem limite (D1).
 * A prévia diz em que fatura uma compra de hoje entraria com esses dias.
 */
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'

import { deleteCard, saveCard } from '@data/commands'
import { dm } from '@domain/civil'
import { cardDays, cycleFor, findCard } from '@domain/wallet'

import { Button, Panel, Txt } from '@/components/base'
import { Field, Notice } from '@/components/form'
import { Sheet } from '@/components/sheet'
import { closeSheet, useWrite } from '@/components/wallet'
import { useApp } from '@/state/app'
import { useToday } from '@/state/finance'

const day = (text: string) => {
  const n = Number(text)
  return text.trim() && Number.isInteger(n) && n >= 1 && n <= 31 ? n : null
}

export default function EditarCartao() {
  const { nome: param } = useLocalSearchParams<{ nome?: string }>()
  const snapshot = useApp((s) => s.snapshot)
  const today = useToday()
  const existing = param ? findCard(snapshot, param) : null
  const days = existing ? cardDays(snapshot, existing.nome) : null
  const [nome, setNome] = useState(existing?.nome ?? '')
  const [fecha, setFecha] = useState(days?.fechamento ? String(days.fechamento) : '')
  const [vence, setVence] = useState(days?.vencimento ? String(days.vencimento) : '')
  const [final, setFinal] = useState(existing?.final ?? '')
  const [typing, setTyping] = useState(false)
  const { busy, error, write, setError } = useWrite()
  const focus = { onFocus: () => setTyping(true), onBlur: () => setTyping(false) }
  const f = day(fecha), v = day(vence)
  const cycle = f && v && f !== v ? cycleFor(f, v, today) : null
  const renamed = existing != null && existing.nome !== nome.trim()
  const hasInvoices = existing ? snapshot.faturas.some((x) => x.referencia.trim().toLowerCase() === existing.nome.toLowerCase()) : false

  const save = () => {
    if ((fecha.trim() && f == null) || (vence.trim() && v == null)) return setError('Os dias precisam ficar entre 1 e 31.')
    void write({
      tipo: existing ? 'editar_cartao' : 'novo_cartao', resumo: existing ? `Cartão ${nome.trim()} atualizado` : `Cartão ${nome.trim()} criado`,
      run: (d) => saveCard(d, { nomeAtual: existing?.nome ?? null, rev: existing?.id ? existing.rev : null, nome, diaFechamento: f, diaVencimento: v, final }),
    }, renamed ? () => router.dismissTo('/carteira') : closeSheet)
  }

  return (
    <Sheet title={existing ? 'Editar cartão' : 'Novo cartão'} size="large" keyboardFocused={typing}>
      <Panel style={{ gap: 10 }}>
        <Field label="Nome" value={nome} onChangeText={setNome} placeholder="Ex.: Nubank Crédito" maxLength={40} returnKeyType="done" {...focus}
          hint={renamed ? 'O nome novo vale também para as faturas e compras que já existem.' : undefined} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Field label="Dia do fechamento" value={fecha} onChangeText={setFecha} placeholder="5" keyboardType="number-pad" maxLength={2} {...focus} />
          </View>
          <View style={{ flex: 1 }}>
            <Field label="Dia do vencimento" value={vence} onChangeText={setVence} placeholder="12" keyboardType="number-pad" maxLength={2} {...focus} />
          </View>
        </View>
        <Field label="Final do cartão (opcional)" value={final} onChangeText={setFinal} placeholder="1234" keyboardType="number-pad" maxLength={4} {...focus}
          hint="Só os últimos 4 dígitos, para reconhecer o cartão." />
      </Panel>
      <Panel style={{ gap: 4 }}>
        <Txt t="smallStrong" color="textSecondary">Como as compras entram</Txt>
        <Txt t="support">
          {cycle
            ? `Uma compra feita hoje entra na fatura que fecha em ${dm(cycle.fechamento)} e vence em ${dm(cycle.vencimento)}. Compra depois do fechamento vai para a seguinte.`
            : 'Com o dia de fechamento e o de vencimento, o app escolhe a fatura de cada compra.'}
        </Txt>
      </Panel>
      {error ? <Notice text={error} /> : null}
      <Button primary disabled={busy || !nome.trim()} label={existing ? 'Salvar cartão' : 'Criar cartão'} onPress={save} />
      {existing && !hasInvoices ? (
        <Button label="Tirar da Carteira" disabled={busy} onPress={() => void write({
          tipo: 'apagar_cartao', resumo: `Cartão ${existing.nome} removido`, run: (d) => deleteCard(d, existing.nome),
        }, () => router.dismissTo('/carteira'))} />
      ) : null}
    </Sheet>
  )
}
