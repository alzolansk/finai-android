/**
 * As abas. No iPhone, a barra é a nativa do iOS 26 (`NativeTabs`): o vidro, a lente que amplia ao
 * arrastar e a refração são do sistema e seguem os Ajustes (Reduzir transparência, Reduzir
 * movimento). O círculo de Lançar/Simular é a aba de `role="search"`, que o iOS põe numa superfície
 * própria ao lado da barra. No navegador e no Android fica a barra desenhada (`NavShell`).
 */
import { useIsFocused, usePathname } from 'expo-router'
import { NativeTabs } from 'expo-router/native-tabs'
import { TabList, TabSlot, TabTrigger, Tabs } from 'expo-router/ui'
import { useEffect } from 'react'
import { Platform, View } from 'react-native'

import { icons } from '@/components/base'
import { NavShell, NavTab } from '@/components/navigation'
import { UndoBar } from '@/components/undo'
import { lastTab, rememberTab, TABS } from '@/state/tabs'
import { useTheme } from '@/theme/theme'

const SF: Record<string, { default: string; selected: string }> = {
  index: { default: 'house', selected: 'house.fill' },
  transacoes: { default: 'list.bullet.rectangle', selected: 'list.bullet.rectangle.fill' },
  planejar: { default: 'chart.line.uptrend.xyaxis', selected: 'chart.line.uptrend.xyaxis' },
  intelligence: { default: 'sparkles', selected: 'sparkles' },
}

function NativeLayout() {
  const { colors } = useTheme()
  const pathname = usePathname()
  rememberTab(pathname)
  const action = lastTab().action
  return (
    <View style={{ flex: 1 }}>
      <NativeTabs tintColor={colors.iris}>
        {TABS.map((t) => (
          // As telas já reservam o espaço da barra: sem o ajuste automático do iOS, não dobra.
          <NativeTabs.Trigger key={t.name} name={t.name} disableAutomaticContentInsets>
            <NativeTabs.Trigger.Icon sf={SF[t.name] as never} />
            <NativeTabs.Trigger.Label>{t.label}</NativeTabs.Trigger.Label>
          </NativeTabs.Trigger>
        ))}
        <NativeTabs.Trigger name="acao" role="search" prominent
          accessibilityLabel={action === 'simular' ? 'Simular compra' : 'Novo lançamento'} disableAutomaticContentInsets>
          <NativeTabs.Trigger.Icon sf={(action === 'simular' ? icons.calculator.ios : icons.plus.ios) as never} />
        </NativeTabs.Trigger>
      </NativeTabs>
      <UndoBar />
    </View>
  )
}

function DrawnLayout() {
  const focused = useIsFocused()
  return (
    <View style={{ flex: 1 }} aria-hidden={!focused} accessibilityElementsHidden={!focused}
      importantForAccessibility={focused ? 'auto' : 'no-hide-descendants'}>
      <Tabs>
        <TabSlot style={{ flex: 1 }} />
        <TabList asChild>
          <NavShell routes={TABS}>
            {TABS.map(({ name, path, label, icon }, index) => (
              <TabTrigger key={name} name={name} href={path as '/'} asChild>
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

export default function TabsLayout() {
  const pathname = usePathname()
  useEffect(() => { rememberTab(pathname) }, [pathname])
  return Platform.OS === 'ios' ? <NativeLayout /> : <DrawnLayout />
}
