/**
 * A bolha desenhada em SVG: a reserva da gota de Skia (`liquid-drop.tsx`) enquanto o CanvasKit
 * carrega no navegador, ou se ele faltar. Mesmo ritmo e mesmo arco azul ao pensar, sem refração.
 */
import { useEffect } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, { Easing, useAnimatedProps, useAnimatedStyle, useFrameCallback, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated'
import Svg, { Defs, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg'

import { Txt } from '@/components/base'
import { blobPath } from '@/components/blob'
import { useTheme } from '@/theme/theme'

import type { BubbleMode, DropProps } from '@/components/bubble-types'

const AnimatedPath = Animated.createAnimatedComponent(Path)

const MOTION: Record<BubbleMode, { speed: number; amp: number; think: number }> = {
  idle: { speed: 0.55, amp: 0.035, think: 0 },
  typing: { speed: 1.05, amp: 0.06, think: 0 },
  thinking: { speed: 2.3, amp: 0.1, think: 1 },
  done: { speed: 0.4, amp: 0.03, think: 0 },
}

export function SvgDrop({ size, mode, text, placeholder }: DropProps) {
  const { colors, scheme, reducedMotion } = useTheme()
  const dark = scheme === 'dark'
  const box = size * 1.5
  const r = size * 0.42
  const perimeter = 2 * Math.PI * r

  const phase = useSharedValue(0)
  const speed = useSharedValue(MOTION.idle.speed)
  const amp = useSharedValue(MOTION.idle.amp)
  const think = useSharedValue(0)
  const bar = useSharedValue(0)

  useFrameCallback((frame) => {
    const dt = Math.min(0.05, (frame.timeSincePreviousFrame ?? 16) / 1000)
    phase.value += dt * speed.value
  }, !reducedMotion)

  useEffect(() => {
    const m = MOTION[mode]
    const t = { duration: 700, easing: Easing.inOut(Easing.quad) }
    speed.set(withTiming(m.speed, t))
    amp.set(withTiming(reducedMotion ? 0.02 : m.amp, t))
    think.set(withTiming(m.think, { duration: 400 }))
    if (mode === 'thinking' && !reducedMotion) bar.set(withRepeat(withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.cubic) }), -1, true))
    else bar.set(withTiming(0, { duration: 200 }))
  }, [amp, bar, mode, reducedMotion, speed, think])

  const body = useAnimatedProps(() => ({ d: blobPath(box / 2, box / 2, r, phase.value, amp.value) }))
  const arc = useAnimatedProps(() => ({
    d: blobPath(box / 2, box / 2, r, phase.value, amp.value),
    strokeDashoffset: -phase.value * perimeter * 0.22,
    strokeOpacity: think.value,
  }))
  const glow = useAnimatedStyle(() => ({
    opacity: 0.55 + 0.25 * Math.sin(phase.value * 1.4) + think.value * 0.2,
    transform: [{ scale: 1 + 0.04 * Math.sin(phase.value * 0.9) + think.value * 0.06 }],
  }))
  const drift = useAnimatedStyle(() => ({
    transform: [{ translateX: Math.cos(phase.value * 0.7) * 3 }, { translateY: Math.sin(phase.value * 0.9) * 4 }],
  }))
  const barFill = useAnimatedStyle(() => ({ opacity: think.value, transform: [{ translateX: bar.value * 54 }] }))
  const barTrack = useAnimatedStyle(() => ({ opacity: think.value }))

  const shown = text.trim() || placeholder
  const bodyStops = dark ? ['#4A4A50', '#2E2E33', '#1C1C20'] : ['#FFFFFF', '#F1F0F7', '#DCDAE8']

  return (
    <View pointerEvents="none" style={{ width: box, height: box, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, glow]}>
        <Svg width={box} height={box}>
          <Defs>
            <RadialGradient id="glow" cx="50%" cy="55%" r="50%">
              <Stop offset="0.45" stopColor={dark ? '#FFFFFF' : colors.iris} stopOpacity={dark ? 0.1 : 0.12} />
              <Stop offset="1" stopColor={dark ? '#FFFFFF' : colors.iris} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Path d={`M0 0H${box}V${box}H0Z`} fill="url(#glow)" />
        </Svg>
      </Animated.View>

      <Svg width={box} height={box} style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          <RadialGradient id="body" cx="48%" cy="36%" r="62%">
            <Stop offset="0" stopColor={bodyStops[0]} />
            <Stop offset="0.62" stopColor={bodyStops[1]} />
            <Stop offset="1" stopColor={bodyStops[2]} />
          </RadialGradient>
          <LinearGradient id="rim" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity={dark ? 0.08 : 0.5} />
            <Stop offset="0.55" stopColor="#FFFFFF" stopOpacity={dark ? 0.22 : 0.7} />
            <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0.95} />
          </LinearGradient>
          <LinearGradient id="arc" x1="0" y1="1" x2="1" y2="0">
            <Stop offset="0" stopColor="#3D8BFF" />
            <Stop offset="1" stopColor={colors.iris} />
          </LinearGradient>
        </Defs>
        <AnimatedPath animatedProps={body} fill="url(#body)" />
        <AnimatedPath animatedProps={body} fill="none" stroke="url(#rim)" strokeWidth={1.6} />
        <AnimatedPath animatedProps={arc} fill="none" stroke="url(#arc)" strokeWidth={3} strokeLinecap="round"
          strokeDasharray={`${perimeter * 0.16} ${perimeter * 0.84}`} />
      </Svg>

      <Animated.View pointerEvents="none" style={[styles.center, { width: size * 0.62, gap: 14 }, drift]}>
        <Txt t={text.trim() ? 'bodyStrong' : 'support'} color={text.trim() ? 'textPrimary' : 'textSecondary'}
          numberOfLines={4} adjustsFontSizeToFit minimumFontScale={0.7} style={{ textAlign: 'center' }}>{shown}</Txt>
        <Animated.View style={[styles.barTrack, barTrack, { backgroundColor: dark ? 'rgba(255,255,255,0.18)' : 'rgba(13,14,18,0.12)' }]}>
          <Animated.View style={[styles.barFill, barFill]} />
        </Animated.View>
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  barTrack: { width: 72, height: 5, borderRadius: 3, overflow: 'hidden' },
  barFill: { width: 18, height: 5, borderRadius: 3, backgroundColor: '#3D8BFF' },
})
