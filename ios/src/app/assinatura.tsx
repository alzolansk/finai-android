/**
 * Nova assinatura ou editar uma (Fase 8): nome, valor por mês e o custo no ano. "Usei hoje" é o
 * único jeito de o app saber do uso: o iPhone não informa uso de outros apps (planning-ios 4.3).
 */
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'

import { deleteSubscription, markSubscriptionUsed, saveSubscription, setSubscriptionActive } from '@data/commands'
import { subscriptionLines } from '@domain/budget'
import { dm } from '@domain/civil'
import { brl } from '@domain/money'

import { Button, Panel, Txt } from '@/components/base'
import { Field, Notice } from '@/components/form'
import { Sheet } from '@/components/sheet'
import { AmountInput, useWrite } from '@/components/wallet'
import { useFinance } from '@/state/finance'

export default function Assinatura() {
  const { id } = useLocalSearchParams<{ id?: string }>()
  const { snapshot: s, today } = useFinance()
  const line = subscriptionLines(s, today).find((l) => String(l.assinatura.id) === id) ?? null
  const a = line?.assinatura ?? null
  const [nome, setNome] = useState(a?.nome ?? '')
  const [cents, setCents] = useState(a?.valorCentavos ?? 0)
  const [typing, setTyping] = useState(false)
  const { busy, error, write } = useWrite()
  const close = () => router.back()
  return (
    <Sheet title={a ? a.nome : 'Nova assinatura'} size="large" keyboardFocused={typing}>
      <Panel style={{ gap: 8 }}>
        <Field label="Nome" value={nome} onChangeText={setNome} placeholder="Ex.: Netflix" maxLength={40} returnKeyType="done"
          onFocus={() => setTyping(true)} onBlur={() => setTyping(false)}
          hint="O nome liga a assinatura às cobranças lançadas: Netflix acha NETFLIX.COM." />
      </Panel>
      <AmountInput label="Valor por mês" cents={cents} onChange={setCents} />
      {cents > 0 ? <Txt t="support" color="textSecondary" financial>{brl(cents * 12)} por ano.</Txt> : null}
      {line ? (
        <Panel style={{ gap: 6 }}>
          <Txt t="support">{line.nota}</Txt>
          <Txt t="small" color={line.semUso ? 'warning' : 'textMuted'}>
            {line.ultimoUso ? `Último uso marcado: ${dm(line.ultimoUso)}${line.semUso ? `, há ${line.diasSemUso} dias` : ''}.` : 'Nenhum uso marcado ainda.'}
          </Txt>
          {line.ativa ? <Button label="Usei hoje" disabled={busy} onPress={() => void write({
            tipo: 'uso_assinatura', resumo: `${a!.nome}: uso marcado hoje`, run: (d) => markSubscriptionUsed(d, a!.id, a!.rev),
          }, close)} /> : null}
        </Panel>
      ) : null}
      {error ? <Notice text={error} /> : null}
      <Button primary disabled={busy || !nome.trim() || cents <= 0} label={a ? 'Salvar' : 'Cadastrar assinatura'} onPress={() => void write({
        tipo: a ? 'editar_assinatura' : 'nova_assinatura', resumo: `${nome.trim()}: ${brl(cents)} por mês`,
        run: (d) => saveSubscription(d, { id: a?.id, rev: a?.rev, nome, valorCentavos: cents }),
      }, close)} />
      {a ? (
        <>
          <Button label={line!.ativa ? 'Marcar como cancelada' : 'Reativar'} disabled={busy} onPress={() => void write({
            tipo: 'status_assinatura', resumo: `${a.nome} ${line!.ativa ? 'cancelada' : 'reativada'}`,
            run: (d) => setSubscriptionActive(d, a.id, !line!.ativa, a.rev),
          }, close)} />
          <Button label="Excluir" disabled={busy} onPress={() => void write({
            tipo: 'excluir_assinatura', resumo: `${a.nome} excluída`, run: (d) => deleteSubscription(d, a.id, a.rev),
          }, close)} />
        </>
      ) : null}
    </Sheet>
  )
}
