import { BlurView } from 'expo-blur'
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect'
import type { ReactNode } from 'react'
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'

import { useTheme } from '@/theme/theme'

export function GlassSurface({ children, corner, strong = false, interactive = false, elevated = false, material = 'glass', style }: {
  children?: ReactNode
  corner: number
  strong?: boolean
  interactive?: boolean
  elevated?: boolean
  material?: 'glass' | 'blur' | 'lens'
  style?: StyleProp<ViewStyle>
}) {
  const { colors, reducedTransparency, scheme } = useTheme()
  const lens = material === 'lens'
  const nativeGlass = material !== 'blur' && !reducedTransparency && Platform.OS === 'ios'
    && isGlassEffectAPIAvailable() && isLiquidGlassAvailable()
  const fill = lens ? colors.glassLens : strong ? colors.glassStrong : colors.glassFill

  return (
    <View style={[{ borderRadius: corner }, elevated && {
      shadowColor: colors.shadow, shadowOpacity: 0.14, shadowRadius: 22,
      shadowOffset: { width: 0, height: 8 },
    }, style]}>
      <View
        pointerEvents="none"
        accessible={false}
        style={[StyleSheet.absoluteFill, {
          borderRadius: corner, overflow: 'hidden',
          backgroundColor: reducedTransparency ? (lens ? colors.irisSoft : colors.surface) : undefined,
        }]}>
        {nativeGlass ? (
          <GlassView style={[StyleSheet.absoluteFill, { borderRadius: corner }]} glassEffectStyle={strong || lens ? 'regular' : 'clear'}
            colorScheme={scheme} tintColor={fill} isInteractive={interactive} />
        ) : !reducedTransparency ? (
          <>
            {lens ? null : <BlurView style={StyleSheet.absoluteFill} tint={scheme} intensity={strong ? 65 : 46} />}
            <View style={[StyleSheet.absoluteFill, { backgroundColor: fill }]} />
          </>
        ) : null}
        <View style={[StyleSheet.absoluteFill, {
          borderRadius: corner, borderWidth: lens ? 1 : StyleSheet.hairlineWidth,
          borderColor: reducedTransparency ? colors.borderSubtle : colors.glassEdge,
        }]} />
      </View>
      {children}
    </View>
  )
}
