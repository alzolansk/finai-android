/**
 * Detalhe de uma conta: saldo de hoje, o que a conta é (tipo, recarga do vale, rendimento da
 * reserva), Transferir, Lançar, Conferir saldo (a conciliação do Android) e os movimentos.
 */
import { router, useLocalSearchParams } from 'expo-router'
import { View } from 'react-native'

import { addDays, dm } from '@domain/civil'
import { brl } from '@domain/money'
import { accountMovements, accountTypeLabel, monthlyYieldCents, nameKey, nextRecharge, VR_DEFAULT_CATEGORIES } from '@domain/wallet'

import { Button, Divider, EmptyState, HeroAmount, IconButton, icons, MoneyRow, Panel, SectionHeader, Txt } from '@/components/base'
import { InnerScreen } from '@/components/chrome'
import { UndoBar } from '@/components/undo'
import { Row } from '@/components/wallet'
import { dateMark } from '@/format'
import { useFinance } from '@/state/finance'

const HISTORY_DAYS = 90

export default function ContaScreen() {
  const { nome = '' } = useLocalSearchParams<{ nome?: string }>()
  const { balances, snapshot, today } = useFinance()
  const row = balances.contas.find((r) => nameKey(r.conta.nome) === nameKey(nome))
  if (!row) {
    return (
      <InnerScreen title="Conta">
        <EmptyState text="Essa conta não está mais na Carteira" action="Abrir a Carteira" onAction={() => router.dismissTo('/carteira')} />
      </InnerScreen>
    )
  }
  const { conta, cents, noLivre } = row
  const principal = nameKey(conta.nome) === nameKey(balances.principal)
  const moves = accountMovements(snapshot, conta.nome, addDays(today, -HISTORY_DAYS), today, balances.principal).slice(0, 80)
  const yieldCents = conta.tipo === 'investimento' ? monthlyYieldCents(cents, conta.rendimentoAnualBasisPoints) : null
  const params = { nome: conta.nome }
  return (
    <View style={{ flex: 1 }}>
      <InnerScreen title={conta.nome} actions={
        <IconButton label="Editar conta" icon={icons.edit} onPress={() => router.push({ pathname: '/editar-conta', params })} />
      }>
        <Panel style={{ gap: 6 }}>
          <Txt t="label" color="textSecondary">{accountTypeLabel(conta.tipo).toUpperCase()} · SALDO HOJE</Txt>
          <HeroAmount cents={cents} color={cents < 0 ? 'error' : 'textPrimary'} />
          <Txt t="small" color="textSecondary">
            {!noLivre
              ? 'Fica fora do saldo em conta e do livre.'
              : principal && balances.contas.length > 1
                ? 'Conta principal: contas pagas sem dizer de onde e parcelas de dívida saem daqui.'
                : 'Entra no saldo em conta e no livre.'}
          </Txt>
          {conta.tipo === 'vale_refeicao' ? (
            <Txt t="small" color="textSecondary" financial>
              Só paga {(conta.categoriasPermitidas.length ? conta.categoriasPermitidas : VR_DEFAULT_CATEGORIES).join(', ')}.
              {conta.diaRecarga && conta.valorRecargaCentavos
                ? ` Recarga de ${brl(conta.valorRecargaCentavos)} todo dia ${conta.diaRecarga} (a próxima em ${dm(nextRecharge(conta.diaRecarga, today))}).`
                : ' Sem recarga cadastrada.'}
            </Txt>
          ) : null}
          {conta.tipo === 'investimento' ? (
            <Txt t="small" color="textSecondary" financial>
              {yieldCents != null
                ? `Rende cerca de ${brl(yieldCents)} por mês, pela taxa de ${(conta.rendimentoAnualBasisPoints! / 100).toLocaleString('pt-BR')}% ao ano que você informou. Estimativa, sem consulta ao banco.`
                : 'Aporte e resgate são transferências: aportar tira do livre, resgatar devolve.'}
            </Txt>
          ) : null}
        </Panel>

        <Row>
          {balances.contas.length > 1 ? <Button label="Transferir" onPress={() => router.push({ pathname: '/transferir', params: { de: conta.nome } })} /> : null}
          <Button label="Conferir saldo" onPress={() => router.push({ pathname: '/conferir-saldo', params })} />
          <Button label="Lançar" onPress={() => router.push({ pathname: '/lancar', params: { conta: conta.nome } })} />
        </Row>

        <View>
          <SectionHeader title="Movimentos" />
          <Txt t="small" color="textSecondary" style={{ marginBottom: 8 }}>Últimos {HISTORY_DAYS} dias</Txt>
          {moves.length === 0 ? <EmptyState text="Nada passou por esta conta nesse período" /> : (
            <Panel style={{ paddingVertical: 2 }}>
              {moves.map((m, index) => {
                const transfer = m.transacao?.tipo === 'Transferencia'
                return (
                  <View key={m.key}>
                    {index > 0 ? <Divider /> : null}
                    <MoneyRow title={m.descricao} cents={m.cents} transfer={transfer} dateMark={dateMark(m.date)}
                      subtitle={transfer ? (m.cents > 0 ? `De ${m.transacao!.contaOrigem}` : `Para ${m.transacao!.contaDestino ?? ''}`) : m.conta ? 'Conta paga' : m.categoria}
                      onPress={m.transacao && m.transacao.id > 0 ? () => router.push({ pathname: '/lancamento', params: { id: String(m.transacao!.id) } }) : undefined} />
                  </View>
                )
              })}
            </Panel>
          )}
        </View>
      </InnerScreen>
      <UndoBar inner />
    </View>
  )
}
