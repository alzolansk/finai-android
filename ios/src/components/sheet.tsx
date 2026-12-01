import { router } from 'expo-router'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { BackHandler, Keyboard, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { scheduleOnRN } from 'react-native-worklets'

import { IconButton, icons, Txt } from '@/components/base'
import { sheetDragResult } from '@/components/gesture-targets'
import { GlassSurface } from '@/components/glass'
import { useTheme } from '@/theme/theme'
import { radius, space } from '@/theme/type'

const EXIT_MS = 200
const ENTER_OFFSET = 16
const settle = { mass: 0.72, damping: 25, stiffness: 360, overshootClamping: true }

export function Sheet({ title, size, children, keyboardFocused = false, footer, header }: {
  title: string
  size: 'medium' | 'large'
  children: ReactNode
  keyboardFocused?: boolean
  /** Fica fixo embaixo, fora da rolagem (o teclado de valor e o salvar do "+"). */
  footer?: ReactNode
  /** Fica fixo logo abaixo do título, fora da rolagem. */
  header?: ReactNode
}) {
  const { colors, reducedMotion } = useTheme()
  const { height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const [expanded, setExpanded] = useState(size === 'large')
  const [exitDuration, setExitDuration] = useState<number | null>(null)
  const closing = useSharedValue(false)
  const offset = useSharedValue(reducedMotion ? 0 : ENTER_OFFSET)
  const dragStart = useSharedValue(0)
  const visible = useSharedValue(0)
  const large = Math.max(0, height - insets.top - 12)
  const medium = Math.min(large, Math.max(340, Math.round(height * 0.54)))
  const sheetHeight = useSharedValue(size === 'large' ? large : medium)

  useEffect(() => {
    if (exitDuration !== null) return
    visible.set(withTiming(1, { duration: reducedMotion ? 150 : 230, reduceMotion: ReduceMotion.Never }))
    offset.set(reducedMotion ? 0 : withTiming(0, { duration: 280, easing: Easing.out(Easing.cubic) }))
  }, [exitDuration, offset, reducedMotion, visible])
  useEffect(() => {
    const target = expanded ? large : medium
    sheetHeight.set(reducedMotion ? target : withSpring(target, settle))
  }, [expanded, large, medium, reducedMotion, sheetHeight])
  useEffect(() => {
    if (exitDuration === null) return
    // A navegação também termina se o sistema interromper a animação.
    const timer = setTimeout(() => {
      if (router.canGoBack()) router.back()
      else router.replace('/')
    }, exitDuration)
    return () => clearTimeout(timer)
  }, [exitDuration])

  const close = useCallback(() => {
    if (closing.get()) return
    Keyboard.dismiss()
    const duration = reducedMotion ? 130 : EXIT_MS
    closing.set(true)
    visible.set(withTiming(0, { duration, reduceMotion: ReduceMotion.Never }))
    if (!reducedMotion) {
      offset.set(withTiming(Math.max(offset.get(), ENTER_OFFSET) + 42, { duration, easing: Easing.in(Easing.cubic) }))
    }
    setExitDuration(duration)
  }, [closing, offset, reducedMotion, visible])

  useEffect(() => {
    if (Platform.OS === 'android') {
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        close()
        return true
      })
      return () => subscription.remove()
    }
    if (Platform.OS !== 'web' || typeof window === 'undefined') return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (keyboardFocused) Keyboard.dismiss()
      else close()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [close, keyboardFocused])

  const drag = useMemo(() => Gesture.Pan()
    .activeOffsetY([-8, 8])
    .failOffsetX([-28, 28])
    .maxPointers(1)
    .onStart(() => { dragStart.set(offset.value) })
    .onUpdate(({ translationY }) => {
      if (!reducedMotion && !closing.value) offset.set(Math.max(0, dragStart.value + translationY))
    })
    .onEnd(({ translationY, velocityY }, success) => {
      if (closing.value) return
      const result = sheetDragResult(translationY, velocityY, size === 'medium', !success)
      if (result === 'dismiss') scheduleOnRN(close)
      else {
        if (result === 'expand') scheduleOnRN(setExpanded, true)
        offset.set(reducedMotion ? 0 : withSpring(0, settle))
      }
    }), [close, closing, dragStart, offset, reducedMotion, size])
  const backdropStyle = useAnimatedStyle(() => ({ opacity: visible.value }))
  const containerStyle = useAnimatedStyle(() => ({
    height: sheetHeight.value,
    transform: [{ translateY: reducedMotion ? 0 : offset.value }],
    opacity: Math.max(0.01, visible.value),
  }))

  return (
    <View style={styles.frame}>
      <Animated.View style={[StyleSheet.absoluteFill, backdropStyle]}>
        <Pressable accessible={false} aria-hidden tabIndex={-1} onPress={close}
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]} />
      </Animated.View>
      <Animated.View role="dialog" aria-modal accessibilityViewIsModal onAccessibilityEscape={close}
        style={[styles.container, containerStyle]}>
        <GlassSurface strong corner={radius.sheet} style={styles.glass}>
          <GestureDetector gesture={drag} touchAction="none">
            <View collapsable={false} style={styles.header}>
              <View accessible={false} pointerEvents="none" style={[styles.handle, { backgroundColor: colors.textMuted }]} />
              <Txt t="subtitle" style={{ flex: 1 }} accessibilityRole="header">{title}</Txt>
              {keyboardFocused ? <IconButton label="Ocultar teclado" icon={icons.keyboardDown} onPress={Keyboard.dismiss} /> : null}
              {size === 'medium' ? (
                <IconButton label={expanded ? 'Reduzir folha' : 'Expandir folha'}
                  icon={expanded ? icons.down : icons.up} onPress={() => setExpanded(!expanded)} />
              ) : null}
              <IconButton label="Fechar" icon={icons.close} onPress={close} />
            </View>
          </GestureDetector>
          {header ? <View style={{ paddingHorizontal: space.screen, paddingTop: 8 }}>{header}</View> : null}
          <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'} automaticallyAdjustKeyboardInsets
            contentInsetAdjustmentBehavior="never"
            contentContainerStyle={{ paddingHorizontal: space.screen, paddingTop: 6, paddingBottom: footer ? 12 : Math.max(insets.bottom, 12) + 12, gap: space.gap }}>
            {children}
          </ScrollView>
          {footer ? (
            <View style={{ paddingHorizontal: space.screen, paddingTop: 8, paddingBottom: keyboardFocused ? 8 : Math.max(insets.bottom, 12), gap: 10 }}>
              {footer}
            </View>
          ) : null}
        </GlassSurface>
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  frame: { flex: 1, justifyContent: 'flex-end' },
  container: { width: '100%', maxWidth: 600, alignSelf: 'center', overflow: 'hidden', borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet },
  glass: { flex: 1, marginBottom: -radius.sheet, paddingBottom: radius.sheet },
  handle: { position: 'absolute', top: 6, left: '50%', marginLeft: -17, width: 34, height: 4, borderRadius: radius.pill, opacity: 0.55 },
  header: { paddingHorizontal: space.screen, paddingTop: 14, flexDirection: 'row', alignItems: 'center', gap: 6 },
})
