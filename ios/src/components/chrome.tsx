import { router } from 'expo-router'
import type { ReactNode } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { IconButton, icons, Txt } from '@/components/base'
import { NAV_BAR_HEIGHT, NAV_BOTTOM_GAP } from '@/components/navigation'
import { useColors } from '@/theme/theme'
import { space } from '@/theme/type'

export function TabScreen({ title, date, actions, children }: {
  title: string; date?: string; actions?: ReactNode; children: ReactNode
}) {
  const c = useColors()
  const insets = useSafeAreaInsets()
  return (
    <ScrollView keyboardShouldPersistTaps="handled" style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{
        width: '100%', maxWidth: 620, alignSelf: 'center', paddingHorizontal: space.screen,
        paddingTop: insets.top + 8, paddingBottom: insets.bottom + NAV_BAR_HEIGHT + NAV_BOTTOM_GAP + 18,
        gap: space.section,
      }}>
      <View style={styles.header}>
        <View style={{ flex: 1, gap: 3 }}>
          {date ? <Txt t="label" color="textSecondary" style={{ letterSpacing: 0.6 }}>{date.toUpperCase()}</Txt> : null}
          <Txt t="headline" accessibilityRole="header">{title}</Txt>
        </View>
        {actions}
      </View>
      {children}
    </ScrollView>
  )
}

export function InnerScreen({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  const c = useColors()
  const insets = useSafeAreaInsets()
  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.background }} keyboardShouldPersistTaps="handled"
      contentContainerStyle={{
        width: '100%', maxWidth: 620, alignSelf: 'center', paddingHorizontal: space.screen,
        paddingTop: insets.top + 8, paddingBottom: insets.bottom + 20, gap: space.section,
      }}>
      <View style={{ gap: 8 }}>
        <View style={[styles.header, { justifyContent: 'space-between' }]}>
          <IconButton label="Voltar" icon={icons.back} onPress={() => { if (router.canGoBack()) router.back(); else router.navigate('/') }} />
          {actions}
        </View>
        <Txt t="headline" accessibilityRole="header">{title}</Txt>
      </View>
      {children}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 6 },
})
