import { router } from 'expo-router'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { BackHandler, KeyboardAvoidingView, PanResponder, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { scheduleOnRN } from 'react-native-worklets'

import { IconButton, icons, Txt } from '@/components/base'
import { GlassSurface } from '@/components/glass'
import { useTheme } from '@/theme/theme'
import { radius, space } from '@/theme/type'

function leaveSheet() {
  if (router.canGoBack()) router.back()
  else router.replace('/')
}

export function Sheet({ title, size, children }: { title: string; size: 'medium' | 'large'; children: ReactNode }) {
  const { colors, reducedMotion } = useTheme()
  const { height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const [expanded, setExpanded] = useState(size === 'large')
  const dismissed = useSharedValue(false)
  const offset = useSharedValue(height)
  const visible = useSharedValue(0)
  const large = Math.max(0, height - insets.top - 12)
  const medium = Math.min(large, Math.max(380, Math.round(height * 0.56)))
  const sheetHeight = useSharedValue(size === 'large' ? large : medium)

  useEffect(() => {
    if (dismissed.get()) return
    visible.set(withTiming(1, { duration: reducedMotion ? 160 : 280 }))
    offset.set(reducedMotion ? 0 : withSpring(0, { duration: 480, dampingRatio: 0.87 }))
  }, [dismissed, offset, reducedMotion, visible])
  useEffect(() => {
    const target = expanded ? large : medium
    sheetHeight.set(reducedMotion ? target : withTiming(target, { duration: 220 }))
  }, [expanded, large, medium, reducedMotion, sheetHeight])

  const close = useCallback(() => {
    if (dismissed.get()) return
    dismissed.set(true)
    visible.set(withTiming(0, { duration: 180 }, (finished) => {
      if (finished) scheduleOnRN(leaveSheet)
    }))
    if (!reducedMotion) offset.set(withTiming(height, { duration: 200 }))
  }, [dismissed, height, offset, reducedMotion, visible])

  useEffect(() => {
    if (Platform.OS === 'android') {
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        close()
        return true
      })
      return () => subscription.remove()
    }
    if (Platform.OS !== 'web' || typeof window === 'undefined') return
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') close() }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [close])

  const drag = PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dy) > 8 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
    onPanResponderMove: (_, gesture) => {
      if (!reducedMotion && !dismissed.get()) offset.set(Math.max(0, gesture.dy))
    },
    onPanResponderRelease: (_, gesture) => {
      if (gesture.dy > 82 || (gesture.dy > 24 && gesture.vy > 0.65)) { close(); return }
      if (gesture.dy < -36 && size === 'medium') setExpanded(true)
      offset.set(withSpring(0, { duration: 210 }))
    },
    onPanResponderTerminate: () => { offset.set(withSpring(0, { duration: 210 })) },
  })
  const backdropStyle = useAnimatedStyle(() => ({ opacity: visible.value }))
  const containerStyle = useAnimatedStyle(() => ({
    height: sheetHeight.value,
    transform: [{ translateY: reducedMotion ? 0 : offset.value }],
    opacity: reducedMotion ? Math.max(0.01, visible.value) : 1,
  }))

  return (
    <KeyboardAvoidingView style={styles.frame} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Animated.View style={[StyleSheet.absoluteFill, backdropStyle]}>
        <Pressable accessible={false} aria-hidden tabIndex={-1} onPress={close}
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]} />
      </Animated.View>
      <Animated.View role="dialog" aria-modal accessibilityViewIsModal onAccessibilityEscape={close}
        style={[styles.container, containerStyle]}>
        <GlassSurface strong corner={radius.sheet} style={styles.glass}>
          <View {...drag.panHandlers}>
            <Pressable accessibilityRole="button"
              accessibilityLabel={size === 'large' ? 'Fechar folha' : expanded ? 'Reduzir folha' : 'Expandir folha'}
              onPress={size === 'large' ? close : () => setExpanded(!expanded)} style={styles.handleTarget}>
              <View style={[styles.handle, { backgroundColor: colors.textMuted }]} />
            </Pressable>
            <View style={styles.header}>
              <IconButton label="Fechar" icon={icons.close} onPress={close} />
              <Txt t="subtitle" style={{ flex: 1 }} accessibilityRole="header">{title}</Txt>
            </View>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
            contentContainerStyle={{ padding: space.screen, paddingBottom: Math.max(insets.bottom, 16) + 16, gap: 18 }}>
            {children}
          </ScrollView>
        </GlassSurface>
      </Animated.View>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  frame: { flex: 1, justifyContent: 'flex-end' },
  container: { width: '100%', maxWidth: 600, alignSelf: 'center', overflow: 'hidden', borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet },
  glass: { flex: 1, marginBottom: -radius.sheet, paddingBottom: radius.sheet },
  handleTarget: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  handle: { width: 36, height: 4, borderRadius: radius.pill, opacity: 0.55 },
  header: { paddingHorizontal: space.screen, flexDirection: 'row', alignItems: 'center', gap: space.row },
})
