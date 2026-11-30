import { useIsFocused } from 'expo-router'
import { TabList, TabSlot, TabTrigger, Tabs } from 'expo-router/ui'
import { View } from 'react-native'

import { icons } from '@/components/base'
import { NavShell, NavTab } from '@/components/navigation'
import { UndoBar } from '@/components/undo'

const routes = [
  { name: 'index', path: '/', label: 'Início', icon: icons.home, action: 'lancar' },
  { name: 'transacoes', path: '/transacoes', label: 'Transações', icon: icons.transactions, action: 'lancar' },
  { name: 'planejar', path: '/planejar', label: 'Planejar', icon: icons.plan, action: 'simular' },
  { name: 'intelligence', path: '/intelligence', label: 'Intelligence', icon: icons.sparkles },
  { name: 'perfil', path: '/perfil', label: 'Perfil', icon: icons.profile },
] as const

export default function TabsLayout() {
  const focused = useIsFocused()
  return (
    <View style={{ flex: 1 }} aria-hidden={!focused} accessibilityElementsHidden={!focused}
      importantForAccessibility={focused ? 'auto' : 'no-hide-descendants'}>
      <Tabs>
        <TabSlot style={{ flex: 1 }} />
        <TabList asChild>
          <NavShell routes={routes}>
            {routes.map(({ name, path, label, icon }, index) => (
              <TabTrigger key={name} name={name} href={path} asChild>
                <NavTab label={label} icon={icon} index={index} />
              </TabTrigger>
            ))}
          </NavShell>
        </TabList>
        <UndoBar />
      </Tabs>
    </View>
  )
}
