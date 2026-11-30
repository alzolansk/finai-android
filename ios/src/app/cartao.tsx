/**
 * Detalhe do cartão: a fatura aberta, a que pede pagamento (Pagar fatura), todas as faturas com
 * os itens ao tocar, e as compras parceladas que ainda têm parcela a pagar. Sem limite (D1).
 */
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'

import { dm, dmy, ymShort, ymOf } from '@domain/civil'
import { brl, count } from '@domain/money'
import { cardDays, cardInstallments, findCard, nameKey, type CardInvoice } from '@domain/wallet'

import { Badge, Button, Divider, EmptyState, HeroAmount, IconButton, icons, MoneyRow, Panel, SectionHeader, TextAction, Txt } from '@/components/base'
import { InnerScreen } from '@/components/chrome'
import { Notice } from '@/components/form'
import { transactionRow } from '@/components/transactions'
import { UndoBar } from '@/components/undo'
import { cardStyle, invoiceStatusText, invoiceToPay } from '@/components/wallet'
import { useFinance } from '@/state/finance'
import { categoryStyle } from '@/theme/categories'
import { useColors } from '@/theme/theme'

/** O que o selo não diz: quando fecha, quando foi paga, se venceu. */
function detail(inv: CardInvoice): string {
  if (inv.status === 'aberta') return inv.fechamento ? `fecha ${dm(inv.fechamento)}` : ''
  if (inv.status === 'paga') return inv.conta?.pagoDia ? `paga em ${dm(inv.conta.pagoDia)}${inv.conta.pagoCom ? ` com ${inv.conta.pagoCom}` : ''}` : ''
  if (inv.status === 'fechada') return inv.atrasada ? 'venceu sem pagamento' : ''
  return ''
}

const TONE = { paga: 'neutral', fechada: 'warn', aberta: 'accent', futura: 'neutral' } as const
const LABEL = { paga: 'Paga', fechada: 'Fechada', aberta: 'Aberta', futura: 'Prevista' } as const

export default function CartaoScreen() {
  const c = useColors()
  const { nome = '' } = useLocalSearchParams<{ nome?: string }>()
  const { cards, snapshot } = useFinance()
  const [open, setOpen] = useState<string | null>(null)
  const [showPaid, setShowPaid] = useState(false)
  const [showFuture, setShowFuture] = useState(false)
  const card = findCard(snapshot, nome)
  const invoices = cards.find((x) => nameKey(x.nome) === nameKey(nome))?.invoices ?? []
  if (!card) {
    return (
      <InnerScreen title="Cartão">
        <EmptyState text="Esse cartão não está mais na Carteira" action="Abrir a Carteira" onAction={() => router.dismissTo('/carteira')} />
      </InnerScreen>
    )
  }
  const days = cardDays(snapshot, card.nome)
  const current = invoices.find((i) => i.status === 'aberta') ?? null
  const pay = invoiceToPay(invoices)
  const plans = cardInstallments(snapshot, card.nome)
  const paid = [...invoices.filter((i) => i.status === 'paga')].reverse()
  const future = invoices.filter((i) => i.status === 'futura')
  // A que pede atenção primeiro: aberta, fechadas a pagar, as próximas previstas e, por último, as pagas.
  const shown = [
    ...invoices.filter((i) => i.status === 'aberta'), ...invoices.filter((i) => i.status === 'fechada'),
    ...(showFuture ? future : future.slice(0, 3)), ...(showPaid ? paid : paid.slice(0, 2)),
  ]
  const key = (i: CardInvoice) => i.vencimento
  return (
    <View style={{ flex: 1 }}>
      <InnerScreen title={card.nome} actions={
        <IconButton label="Editar cartão" icon={icons.edit} onPress={() => router.push({ pathname: '/editar-cartao', params: { nome: card.nome } })} />
      }>
        <Panel style={{ gap: 6 }}>
          <Txt t="label" color="textSecondary">FATURA ABERTA</Txt>
          <HeroAmount cents={current?.totalCents ?? 0} />
          <Txt t="small" color="textSecondary">
            {current ? invoiceStatusText(current) : 'Nenhuma compra em aberto.'}
          </Txt>
          {pay && pay.status === 'aberta' ? (
            <Button label="Pagar antes de fechar" onPress={() => router.push({ pathname: '/pagar-fatura', params: { contaId: String(pay.conta!.id) } })} />
          ) : null}
          <Txt t="small" color="textMuted">
            {days.fechamento && days.vencimento
              ? `Fecha todo dia ${days.fechamento} e vence todo dia ${days.vencimento}${card.final ? ` · final ${card.final}` : ''}. Compra depois do fechamento entra na fatura seguinte.`
              : 'Sem dia de fechamento: a compra vai para a próxima fatura em aberto.'}
          </Txt>
        </Panel>
        {!days.informados ? (
          <Notice tone="info" text={days.fechamento
            ? `Os dias foram lidos das faturas (fecha ${days.fechamento}, vence ${days.vencimento}). Confirme em Editar para o app usar com certeza.`
            : 'Informe o dia de fechamento e o de vencimento para cada compra cair na fatura certa.'} />
        ) : null}

        {pay && pay.status === 'fechada' ? (
          <Panel style={{ gap: 8 }}>
            <Txt t="titleSmall">Fatura fechada para pagar</Txt>
            <Txt t="support" color={pay.atrasada ? 'error' : 'textSecondary'} financial>
              {brl(pay.totalCents)} · {invoiceStatusText(pay)}
            </Txt>
            <Button primary label="Pagar fatura" onPress={() => router.push({ pathname: '/pagar-fatura', params: { contaId: String(pay.conta!.id) } })} />
          </Panel>
        ) : null}

        <View>
          <SectionHeader title="Faturas" />
          {shown.length === 0 ? <EmptyState text="Nenhuma fatura ainda" /> : (
            <Panel style={{ paddingVertical: 2 }}>
              {shown.map((inv, index) => {
                const expanded = open === key(inv)
                const items = inv.fatura ? snapshot.transacoes.filter((t) => t.faturaId === inv.fatura!.id) : []
                return (
                  <View key={key(inv)}>
                    {index > 0 ? <Divider /> : null}
                    <MoneyRow title={`Vence ${dmy(inv.vencimento)}`} cents={-inv.totalCents} category={cardStyle(c)}
                      subtitle={[detail(inv), count(inv.itens, 'compra', 'compras')].filter(Boolean).join(' · ')} state={inv.atrasada ? 'late' : inv.status === 'paga' ? 'paid' : 'pending'}
                      onPress={items.length ? () => setOpen(expanded ? null : key(inv)) : undefined} />
                    <View style={{ flexDirection: 'row', paddingBottom: 8, paddingLeft: 46 }}><Badge label={inv.atrasada ? 'Vencida' : LABEL[inv.status]} tone={inv.atrasada ? 'bad' : TONE[inv.status]} /></View>
                    {expanded ? items.map((t) => (
                      <View key={t.id} style={{ paddingLeft: 12 }}>
                        <MoneyRow {...transactionRow(t)} subtitle={`${dm(t.data)} · ${t.categoria}`}
                          onPress={() => router.push({ pathname: '/lancamento', params: { id: String(t.id) } })} />
                      </View>
                    )) : null}
                  </View>
                )
              })}
            </Panel>
          )}
          {future.length > 3 ? <TextAction label={showFuture ? 'Menos previstas' : `Ver as ${future.length} previstas`} onPress={() => setShowFuture(!showFuture)} /> : null}
          {paid.length > 2 ? <TextAction label={showPaid ? 'Mostrar menos' : `Ver as ${paid.length} pagas`} onPress={() => setShowPaid(!showPaid)} /> : null}
        </View>

        <View>
          <SectionHeader title="Compras parceladas" />
          {plans.length === 0 ? <EmptyState text="Nenhuma parcela a pagar neste cartão" /> : (
            <Panel style={{ paddingVertical: 2 }}>
              {plans.map((p, index) => (
                <View key={p.compraId}>
                  {index > 0 ? <Divider /> : null}
                  <MoneyRow title={p.descricao} cents={-p.restanteCents} category={categoryStyle(p.categoria)}
                    subtitle={`${p.pagas} de ${p.parcelas} pagas · ${brl(p.parcelaCents)} por mês${p.ultimoVencimento ? ` · até ${ymShort(ymOf(p.ultimoVencimento))}` : ''}`} />
                </View>
              ))}
            </Panel>
          )}
        </View>
      </InnerScreen>
      <UndoBar inner />
    </View>
  )
}
