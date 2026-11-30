import * as Haptics from 'expo-haptics'
import { Platform, Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native'
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated'

import { useTheme } from '@/theme/theme'

type Feedback = 'selection' | 'light' | 'medium' | 'key' | 'success'

export function haptic(kind: Feedback) {
  if (Platform.OS !== 'ios') return
  if (kind === 'selection') void Haptics.selectionAsync().catch(() => {})
  else if (kind === 'success') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
  else {
    const styles = { light: Haptics.ImpactFeedbackStyle.Light, medium: Haptics.ImpactFeedbackStyle.Medium, key: Haptics.ImpactFeedbackStyle.Rigid }
    void Haptics.impactAsync(styles[kind]).catch(() => {})
  }
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable)

export function MotionPressable({ style, feedback = 'light', onPress, onPressIn, onPressOut, ...props }: Omit<PressableProps, 'style'> & {
  style?: StyleProp<ViewStyle>
  feedback?: Feedback | false
}) {
  const { reducedMotion } = useTheme()
  const pressed = useSharedValue(false)
  const animated = useAnimatedStyle(() => reducedMotion
    ? { opacity: withTiming(pressed.value ? 0.66 : 1, { duration: 120, reduceMotion: ReduceMotion.Never }), transform: [{ scale: 1 }] }
    : { opacity: 1, transform: [{ scale: withSpring(pressed.value ? 0.97 : 1, { duration: 210, dampingRatio: 0.88 }) }] })

  return (
    <AnimatedPressable
      {...props}
      style={[style, animated]}
      onPressIn={(event) => {
        pressed.value = true
        onPressIn?.(event)
      }}
      onPressOut={(event) => {
        pressed.value = false
        onPressOut?.(event)
      }}
      onPress={onPress ? (event) => {
        if (feedback) haptic(feedback)
        onPress(event)
      } : undefined}
    />
  )
}
