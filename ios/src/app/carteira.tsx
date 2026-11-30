import { Divider, EmptyState, HeroAmount, MoneyRow, Panel, SectionHeader, Txt } from '@/components/base'
import { InnerScreen } from '@/components/chrome'
import { useFinance } from '@/state/finance'

export default function Carteira() {
  const { accounts } = useFinance()
  return (
    <InnerScreen title="Carteira">
      <Panel>
        <Txt t="label" color="textSecondary">SALDO NAS CONTAS</Txt>
        <HeroAmount cents={accounts.shares.reduce((sum, account) => sum + account.cents, 0)} />
      </Panel>
      <SectionHeader title="Contas" />
      {accounts.shares.length === 0 ? <EmptyState text="Nenhuma conta cadastrada" /> : (
        <Panel style={{ paddingVertical: 2 }}>
          {accounts.shares.map(({ account, cents }, index) => (
            <AccountRow key={account} account={account} cents={cents} divider={index > 0} />
          ))}
        </Panel>
      )}
    </InnerScreen>
  )
}

function AccountRow({ account, cents, divider }: { account: string; cents: number; divider: boolean }) {
  return (
    <>
      {divider ? <Divider /> : null}
      <MoneyRow title={account} cents={cents} transfer />
    </>
  )
}
