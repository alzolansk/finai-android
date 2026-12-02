import { router } from 'expo-router'
import { useTabTrigger, type TabTriggerSlotProps } from 'expo-router/ui'
import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from 'react'
import { Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native'
import { Gesture, GestureDetector, type GestureStateChangeEvent, type PanGestureHandlerEventPayload } from 'react-native-gesture-handler'
import Animated, { interpolate, ReduceMotion, useAnimatedStyle, useDerivedValue, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { scheduleOnRN } from 'react-native-worklets'

import { Icon, icons, Txt, type IconName } from '@/components/base'
import { GlassSurface } from '@/components/glass'
import { haptic, MotionPressable } from '@/components/motion'
import { tabAtPoint } from '@/components/gesture-targets'
import { useTheme } from '@/theme/theme'
import { radius } from '@/theme/type'

export const NAV_BAR_HEIGHT = 56
export const NAV_BOTTOM_GAP = 8

/**
 * Até onde vai a barra de abas, a partir da borda de baixo da tela. No iPhone a barra é a nativa
 * (`NativeTabs`): a área segura de baixo de uma aba já inclui a barra, então somar a altura da barra
 * desenhada empurrava o campo do Intelligence para o meio da tela. O piso de 83 pt é a altura da
 * barra nativa com o indicador de início, para o caso de a área segura não trazer a barra.
 * Na web e no Android a barra é a desenhada, flutuando acima da área segura.
 */
export const NATIVE_TAB_BAR_FLOOR = 83

export function tabBarClearance(insetBottom: number): number {
  return Platform.OS === 'ios' ? Math.max(insetBottom, NATIVE_TAB_BAR_FLOOR) : insetBottom + NAV_BAR_HEIGHT + NAV_BOTTOM_GAP
}
const TRACK_HEIGHT = NAV_BAR_HEIGHT - 8
const CONTEXT_SIZE = 50
const NAV_GAP = 7
const settle = { mass: 0.72, damping: 25, stiffness: 360, overshootClamping: true }

type NavRoute = { name: string; label: string; icon: IconName; action?: 'lancar' | 'simular' }
const Lens = createContext<{
  center: SharedValue<number>
  width: SharedValue<number>
  lane: SharedValue<number>
  suppressPressUntil: SharedValue<number>
  compact: boolean
} | null>(null)

export function NavShell({ children, routes }: { children?: ReactNode; routes: readonly NavRoute[] }) {
  'use no memo'
  const { colors, reducedMotion, reducedTransparency } = useTheme()
  const insets = useSafeAreaInsets()
  const { width, fontScale } = useWindowDimensions()
  const { getTrigger, switchTab } = useTabTrigger({ name: routes[0].name })
  const selected = Math.max(0, routes.findIndex(({ name }) => getTrigger(name)?.isFocused))
  const action = routes[selected].action
  const compact = width < 365 || fontScale > 1.25
  const track = useSharedValue(0)
  const lane = useDerivedValue(() => track.value / routes.length)
  const committed = useSharedValue(selected)
  const held = useSharedValue(false)
  const pointer = useSharedValue(0)
  const lift = useSharedValue(0)
  const selectionOpacity = useSharedValue(1)
  const suppressPressUntil = useSharedValue(0)

  useEffect(() => {
    committed.set(selected)
    if (reducedMotion) {
      selectionOpacity.set(0.62)
      selectionOpacity.set(withTiming(1, { duration: 150, reduceMotion: ReduceMotion.Never }))
    }
  }, [committed, reducedMotion, selected, selectionOpacity])

  const select = useCallback((index: number) => {
    if (routes[index] && !getTrigger(routes[index].name)?.isFocused) {
      haptic('selection')
      switchTab(routes[index].name, {})
    }
  }, [getTrigger, routes, switchTab])

  const endScrub = useCallback(({ x, y }: GestureStateChangeEvent<PanGestureHandlerEventPayload>, success: boolean) => {
    'worklet'
    // O fim do pan pode gerar um clique no botão que recebeu o primeiro toque.
    suppressPressUntil.set(Date.now() + 180)
    const index = success ? tabAtPoint(x, y, track.value, TRACK_HEIGHT, routes.length) : -1
    if (index >= 0) {
      committed.set(index)
      scheduleOnRN(select, index)
    }
  }, [committed, routes.length, select, suppressPressUntil, track])

  const scrub = useMemo(() => Gesture.Pan()
    .minDistance(4)
    .maxPointers(1)
    .shouldCancelWhenOutside(false)
    .cancelsTouchesInView(true)
    .onBegin(({ x }) => {
      suppressPressUntil.set(0)
      held.set(true)
      pointer.set(x)
      lift.set(reducedMotion ? 0 : withSpring(1, settle))
    })
    .onUpdate(({ x }) => {
      pointer.set(x)
    })
    .onEnd(endScrub)
    .onFinalize(() => {
      held.set(false)
      lift.set(reducedMotion ? 0 : withSpring(0, settle))
    }), [endScrub, held, lift, pointer, reducedMotion, suppressPressUntil])

  const lensWidth = useDerivedValue(() => lane.value * interpolate(lift.value, [0, 1], [1, 1.68]))
  const position = useDerivedValue(() => {
    const slot = (committed.value + 0.5) * lane.value
    if (reducedMotion) return slot
    return held.value ? pointer.value : withSpring(slot, settle)
  })
  const lensCenter = useDerivedValue(() => {
    const half = lensWidth.value / 2
    return Math.max(half, Math.min(track.value - half, position.value))
  })
  const lensStyle = useAnimatedStyle(() => ({
    width: lensWidth.value,
    opacity: track.value > 0 ? selectionOpacity.value : 0,
    transform: [{ translateX: lensCenter.value - lensWidth.value / 2 }, { scaleY: 1 + 0.12 * lift.value }],
  }))
  const magnification = useAnimatedStyle(() => {
    const zoom = reducedTransparency ? 1 : interpolate(lift.value, [0, 1], [1, 1.23])
    return {
      width: track.value,
      transform: [{ translateX: lensWidth.value / 2 - lensCenter.value * zoom }, { scale: zoom }],
    }
  })
  const navAlignment = useAnimatedStyle(() => {
    const centerOffset = action ? 0 : (CONTEXT_SIZE + NAV_GAP) / 2
    return { transform: [{ translateX: reducedMotion ? centerOffset : withSpring(centerOffset, settle) }] }
  })

  return (
    <Animated.View pointerEvents="box-none" style={[styles.navWrap, { bottom: insets.bottom + NAV_BOTTOM_GAP }, navAlignment]}>
      <GlassSurface corner={radius.pill} material="blur" elevated style={styles.nav}>
        <GestureDetector gesture={scrub} touchAction="none">
          <View collapsable={false} accessibilityRole="tablist" accessibilityLabel="Navegação principal"
            onLayout={(event) => track.set(event.nativeEvent.layout.width)} style={styles.tabList}>
            <Lens.Provider value={{ center: lensCenter, width: lensWidth, lane, compact, suppressPressUntil }}>{children}</Lens.Provider>
            <Animated.View pointerEvents="none" aria-hidden accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants" style={[styles.lens, lensStyle]}>
              <GlassSurface corner={radius.pill} material="lens" style={StyleSheet.absoluteFill} />
              <View style={styles.clip}>
                <Animated.View style={[styles.replica, magnification]}>
                  {routes.map(({ name, label, icon }) => (
                    <View key={name} style={styles.tab}><TabGlyph label={label} icon={icon} color={colors.iris} compact={compact} /></View>
                  ))}
                </Animated.View>
              </View>
            </Animated.View>
          </View>
        </GestureDetector>
      </GlassSurface>
      <View pointerEvents="box-none" style={{ width: CONTEXT_SIZE }}>
        {action ? (
          <GlassSurface corner={radius.pill} interactive elevated>
            <MotionPressable accessibilityRole="button" feedback="medium"
              accessibilityLabel={action === 'lancar' ? 'Novo lançamento' : 'Simular compra'}
              style={[styles.context, { height: CONTEXT_SIZE }]}
              accessibilityHint={action === 'lancar' ? 'Toque longo para escrever ou ditar o lançamento' : undefined}
              onPress={() => router.push(action === 'lancar' ? '/lancar' : '/simular')}
              onLongPress={action === 'lancar' ? () => router.push({ pathname: '/lancar', params: { modo: 'dizer' } }) : undefined}>
              <Icon name={action === 'lancar' ? icons.plus : icons.calculator} size={22} color={colors.iris} />
            </MotionPressable>
          </GlassSurface>
        ) : null}
      </View>
    </Animated.View>
  )
}

export function NavTab({ label, icon, index, isFocused, ref: _ref, href: _href, onLongPress: _onLongPress, onPress, ...props }: TabTriggerSlotProps & {
  label: string; icon: IconName; index: number
}) {
  'use no memo'
  const { colors } = useTheme()
  const { center, width, lane, compact, suppressPressUntil } = useContext(Lens)!
  const underneath = useAnimatedStyle(() => {
    const distance = Math.abs((index + 0.5) * lane.value - center.value)
    const opacity = width.value > 0 ? interpolate(distance / width.value, [0.30, 0.58], [0, 1], 'clamp') : 1
    return { opacity }
  })
  return (
    <Pressable {...props} style={styles.tab} accessibilityRole="tab" accessibilityLabel={label} aria-selected={!!isFocused}
      pressRetentionOffset={0}
      onPress={(event) => {
        if (Date.now() < suppressPressUntil.get()) return
        if (!isFocused) haptic('selection')
        onPress?.(event)
      }}>
      <Animated.View pointerEvents="none" style={[styles.glyph, underneath]}>
        <TabGlyph label={label} icon={icon} color={isFocused ? colors.iris : colors.textSecondary} compact={compact} />
      </Animated.View>
    </Pressable>
  )
}

function TabGlyph({ label, icon, color, compact }: { label: string; icon: IconName; color: string; compact: boolean }) {
  return (
    <>
      <Icon name={icon} size={20} color={color} />
      {!compact ? <Txt t="label" maxFontSizeMultiplier={1} numberOfLines={1} style={{ color }}>{label}</Txt> : null}
    </>
  )
}

const styles = StyleSheet.create({
  navWrap: {
    position: 'absolute', alignSelf: 'center', width: '100%', maxWidth: 540, paddingHorizontal: 10,
    flexDirection: 'row', gap: NAV_GAP, alignItems: 'center',
  },
  nav: { flex: 1, padding: 4 },
  tabList: { flexDirection: 'row', height: TRACK_HEIGHT },
  lens: { position: 'absolute', top: 0, bottom: 0, left: 0, borderRadius: radius.pill },
  clip: { ...StyleSheet.absoluteFill, overflow: 'hidden', borderRadius: radius.pill },
  replica: { position: 'absolute', left: 0, height: '100%', flexDirection: 'row', transformOrigin: 'left center' },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3 },
  glyph: { alignItems: 'center', justifyContent: 'center', gap: 3 },
  context: { alignItems: 'center', justifyContent: 'center' },
})
