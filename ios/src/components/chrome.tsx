import { router } from 'expo-router'
import { useTabTrigger, type TabTriggerSlotProps } from 'expo-router/ui'
import { useEffect, type ReactNode } from 'react'
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { Icon, IconButton, icons, Txt, type IconName } from '@/components/base'
import { GlassSurface } from '@/components/glass'
import { MotionPressable } from '@/components/motion'
import { useColors, useTheme } from '@/theme/theme'
import { radius, space } from '@/theme/type'

export const NAV_BAR_HEIGHT = 62
export const NAV_BOTTOM_GAP = 8

export function TabScreen({ title, date, actions, children }: {
  title: string; date?: string; actions?: ReactNode; children: ReactNode
}) {
  const c = useColors()
  const insets = useSafeAreaInsets()
  return (
    <ScrollView keyboardShouldPersistTaps="handled" style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{
        width: '100%', maxWidth: 620, alignSelf: 'center', paddingHorizontal: space.screen,
        paddingTop: insets.top + 12, paddingBottom: insets.bottom + NAV_BAR_HEIGHT + NAV_BOTTOM_GAP + 24,
        gap: space.section,
      }}>
      <View style={styles.header}>
        <View style={{ flex: 1, gap: 4 }}>
          {date ? <Txt t="label" color="textSecondary" style={{ letterSpacing: 1 }}>{date.toUpperCase()}</Txt> : null}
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
        paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24, gap: space.section,
      }}>
      <View style={{ gap: 16 }}>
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

export function NavShell({ children, routes }: {
  children?: ReactNode
  routes: readonly { name: string; action?: 'lancar' | 'simular' }[]
}) {
  const { colors, reducedMotion } = useTheme()
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const { getTrigger } = useTabTrigger({ name: routes[0].name })
  const selected = Math.max(0, routes.findIndex(({ name }) => getTrigger(name)?.isFocused))
  const action = routes[selected].action
  const lane = useSharedValue(0)
  const tab = useSharedValue(selected)
  const highlight = useSharedValue(1)
  useEffect(() => {
    tab.set(selected)
    if (reducedMotion) {
      highlight.set(0.25)
      highlight.set(withTiming(1, { duration: 160 }))
    }
  }, [highlight, reducedMotion, selected, tab])
  const lens = useAnimatedStyle(() => ({
    width: lane.value,
    transform: [{ translateX: withTiming(tab.value * lane.value, { duration: reducedMotion ? 0 : 420 }) }],
    opacity: lane.value > 0 ? highlight.value : 0,
  }))

  return (
    <View pointerEvents="box-none" style={[styles.navWrap, { bottom: insets.bottom + NAV_BOTTOM_GAP }]}>
      <GlassSurface corner={radius.pill} elevated style={styles.nav}>
        <View accessibilityRole="tablist" accessibilityLabel="Navegação principal"
          onLayout={(event) => lane.set(event.nativeEvent.layout.width / routes.length)} style={styles.tabList}>
          <Animated.View pointerEvents="none" style={[styles.lens, { backgroundColor: colors.irisSoft }, lens]} />
          {children}
        </View>
      </GlassSurface>
      {action ? (
        <GlassSurface corner={radius.pill} interactive elevated>
          <MotionPressable accessibilityRole="button" feedback="medium"
            accessibilityLabel={action === 'lancar' ? 'Novo lançamento' : 'Simular compra'}
            style={[styles.context, { width: width < 370 ? 48 : 56 }]}
            onPress={() => router.push(action === 'lancar' ? '/lancar' : '/simular')}>
            <Icon name={action === 'lancar' ? icons.plus : icons.calculator} size={25} color={colors.iris} />
          </MotionPressable>
        </GlassSurface>
      ) : null}
    </View>
  )
}

export function NavTab({ label, icon, isFocused, ref: _ref, ...props }: TabTriggerSlotProps & {
  label: string; icon: IconName
}) {
  const c = useColors()
  const { width, fontScale } = useWindowDimensions()
  const compact = width < 370 || fontScale > 1.2
  const color = isFocused ? c.iris : c.textSecondary
  return (
    <MotionPressable {...props} style={styles.tab} accessibilityRole="tab" accessibilityLabel={label}
      accessibilityState={{ selected: !!isFocused }} feedback={isFocused ? false : 'selection'}>
      <Icon name={icon} size={21} color={color} />
      {!compact ? <Txt t="label" maxFontSizeMultiplier={1} numberOfLines={1} style={{ color }}>{label}</Txt> : null}
    </MotionPressable>
  )
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  navWrap: {
    position: 'absolute', alignSelf: 'center', width: '100%', maxWidth: 540, paddingHorizontal: 12,
    flexDirection: 'row', gap: 8, alignItems: 'center',
  },
  nav: { flex: 1, padding: 5 },
  tabList: { flexDirection: 'row', height: NAV_BAR_HEIGHT - 10 },
  lens: { position: 'absolute', top: 0, bottom: 0, borderRadius: radius.pill },
  tab: { flex: 1, minWidth: 44, alignItems: 'center', justifyContent: 'center', gap: 3 },
  context: { height: 56, alignItems: 'center', justifyContent: 'center' },
})
