/**
 * Carteira (Fase 4): saldo nas contas que entram no livre, a reserva e o vale à parte, as faturas
 * que pedem pagamento, e a lista de contas e cartões. Números de `@domain/wallet`.
 */
import { router } from 'expo-router'
import { View } from 'react-native'

import { brl } from '@domain/money'
import { accountTypeLabel, cardDays } from '@domain/wallet'

import { Button, Divider, EmptyState, HeroAmount, IconButton, icons, MoneyRow, Panel, SectionHeader, Txt } from '@/components/base'
import { InnerScreen } from '@/components/chrome'
import { UndoBar } from '@/components/undo'
import { accountStyle, cardStyle, invoiceStatusText, invoiceToPay, Row } from '@/components/wallet'
import { useFinance } from '@/state/finance'
import { useColors } from '@/theme/theme'
import { speakMoney } from '@/speak'

export default function Carteira() {
  const c = useColors()
  const { balances, cards, snapshot } = useFinance()
  const inFree = balances.contas.filter((a) => a.noLivre)
  const outside = balances.contas.filter((a) => !a.noLivre)
  const toPay = cards.map((card) => ({ card: card.nome, inv: invoiceToPay(card.invoices) })).filter((x) => x.inv != null)
  return (
    <View style={{ flex: 1 }}>
      <InnerScreen title="Carteira" actions={
        balances.contas.length > 1 ? <IconButton label="Transferir entre contas" icon={icons.transfer} onPress={() => router.push('/transferir')} /> : null
      }>
        <Panel style={{ gap: 4 }}>
          <Txt t="label" color="textSecondary">SALDO NAS CONTAS</Txt>
          <HeroAmount cents={balances.noLivreCents} color={balances.noLivreCents < 0 ? 'error' : 'textPrimary'} />
          <Txt t="small" color="textSecondary">
            {inFree.length > 1 ? `Soma de ${inFree.map((a) => a.conta.nome).join(', ')}. ` : ''}É o saldo de onde sai o livre.
          </Txt>
        </Panel>

        {outside.length ? (
          <Panel style={{ gap: 4 }}>
            {balances.reservaCents || outside.some((a) => a.conta.tipo === 'investimento') ? (
              <Line label="Reserva (investimentos)" cents={balances.reservaCents} />
            ) : null}
            {outside.some((a) => a.conta.tipo === 'vale_refeicao') ? <Line label="Vale-refeição" cents={balances.valeCents} /> : null}
            <Txt t="small" color="textMuted">Fica à parte: não entra no saldo em conta nem no livre.</Txt>
          </Panel>
        ) : null}

        {toPay.length ? (
          <View>
            <SectionHeader title="Faturas" />
            <Panel style={{ paddingVertical: 2 }}>
              {toPay.map(({ card, inv }, index) => (
                <View key={card}>
                  {index > 0 ? <Divider /> : null}
                  <MoneyRow title={`Fatura ${card}`} subtitle={invoiceStatusText(inv!)} cents={-inv!.totalCents} category={cardStyle(c)}
                    state={inv!.atrasada ? 'late' : 'pending'} onPress={() => router.push({ pathname: '/cartao', params: { nome: card } })} />
                </View>
              ))}
            </Panel>
          </View>
        ) : null}

        <View>
          <SectionHeader title="Contas" action="Nova conta" onAction={() => router.push('/editar-conta')} />
          {balances.contas.length === 0 ? (
            <EmptyState text="Nenhuma conta ainda" detail="Contas aparecem aqui quando você lança ou cadastra uma." action="Nova conta"
              onAction={() => router.push('/editar-conta')} />
          ) : (
            <Panel style={{ paddingVertical: 2 }}>
              {balances.contas.map(({ conta, cents, noLivre }, index) => (
                <View key={conta.nome}>
                  {index > 0 ? <Divider /> : null}
                  <MoneyRow title={conta.nome} cents={cents} transfer category={accountStyle(conta.tipo, c)}
                    subtitle={accountTypeLabel(conta.tipo) + (noLivre ? '' : ' · fora do livre') + (conta.nome === balances.principal ? ' · principal' : '')}
                    onPress={() => router.push({ pathname: '/conta', params: { nome: conta.nome } })} />
                </View>
              ))}
            </Panel>
          )}
        </View>

        <View>
          <SectionHeader title="Cartões" action="Novo cartão" onAction={() => router.push('/editar-cartao')} />
          {cards.length === 0 ? (
            <EmptyState text="Nenhum cartão ainda" detail="Com o dia de fechamento, cada compra cai na fatura certa." action="Novo cartão"
              onAction={() => router.push('/editar-cartao')} />
          ) : (
            <Panel style={{ paddingVertical: 2 }}>
              {cards.map(({ nome, invoices }, index) => {
                const open = invoices.find((i) => i.status === 'aberta')
                const days = cardDays(snapshot, nome)
                const rec = snapshot.cartoes.find((x) => x.nome === nome)
                const subtitle = days.fechamento && days.vencimento
                  ? `Fecha dia ${days.fechamento} · vence dia ${days.vencimento}${rec?.final ? ` · final ${rec.final}` : ''}`
                  : 'Sem dia de fechamento'
                return (
                  <View key={nome}>
                    {index > 0 ? <Divider /> : null}
                    <MoneyRow title={nome} subtitle={subtitle} cents={-(open?.totalCents ?? 0)} category={cardStyle(c)}
                      onPress={() => router.push({ pathname: '/cartao', params: { nome } })} />
                  </View>
                )
              })}
            </Panel>
          )}
        </View>
        <Row>
          {balances.contas.length > 1 ? <Button label="Transferir" onPress={() => router.push('/transferir')} /> : null}
        </Row>
      </InnerScreen>
      <UndoBar inner />
    </View>
  )
}

function Line({ label, cents }: { label: string; cents: number }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Txt t="bodyStrong" style={{ flex: 1 }}>{label}</Txt>
      <Txt t="bodyStrong" financial accessibilityLabel={speakMoney(`${label}: ${brl(cents)}`)}>{brl(cents)}</Txt>
    </View>
  )
}
