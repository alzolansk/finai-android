import { TabList, TabSlot, TabTrigger, Tabs } from 'expo-router/ui'

import { icons } from '@/components/base'
import { NavShell, NavTab, PlusButton } from '@/components/chrome'

/** Hoje · Agenda · [+] · Gastos · Planos, na ordem do Android. */
export default function TabsLayout() {
  return (
    <Tabs>
      <TabSlot style={{ flex: 1 }} />
      <TabList asChild>
        <NavShell>
          <TabTrigger name="index" href="/" asChild>
            <NavTab label="Hoje" icon={icons.home} />
          </TabTrigger>
          <TabTrigger name="agenda" href="/agenda" asChild>
            <NavTab label="Agenda" icon={icons.agenda} />
          </TabTrigger>
          <PlusButton />
          <TabTrigger name="gastos" href="/gastos" asChild>
            <NavTab label="Gastos" icon={icons.gastos} />
          </TabTrigger>
          <TabTrigger name="planos" href="/planos" asChild>
            <NavTab label="Planos" icon={icons.planos} />
          </TabTrigger>
        </NavShell>
      </TabList>
    </Tabs>
  )
}
