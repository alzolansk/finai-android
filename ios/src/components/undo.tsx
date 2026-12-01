import { useEffect, useState } from 'react'
import { StyleSheet } from 'react-native'
import Animated, { FadeIn, FadeInUp, FadeOut } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { TextAction, Txt } from '@/components/base'
import { NAV_BAR_HEIGHT, NAV_BOTTOM_GAP } from '@/components/navigation'
import { GlassSurface } from '@/components/glass'
import { haptic } from '@/components/motion'
import { errorMessage, useApp } from '@/state/app'
import { useTheme } from '@/theme/theme'
import { radius } from '@/theme/type'

/** `inner`: em página sem a barra de abas (Carteira, conta, cartão). */
export function UndoBar({ inner = false }: { inner?: boolean }) {
  const { reducedMotion, valuesHidden } = useTheme()
  const insets = useSafeAreaInsets()
  const last = useApp((s) => s.lastAction)
  const undo = useApp((s) => s.undo)
  const dismiss = useApp((s) => s.dismissLast)
  const [failed, setFailed] = useState<{ id: string; text: string } | null>(null)
  const error = failed && failed.id === last?.id ? failed.text : null

  useEffect(() => {
    if (!last) return
    haptic('success')
    const timer = setTimeout(dismiss, 8000)
    return () => clearTimeout(timer)
  }, [last, dismiss])

  // O que o Intelligence gravou tem o Desfazer na própria resposta, ao lado do composer.
  if (!last || last.origem === 'agente') return null
  return (
    <Animated.View key={last.id} pointerEvents="box-none"
      entering={reducedMotion ? FadeIn.duration(160) : FadeInUp.duration(220)} exiting={FadeOut.duration(160)}
      style={[styles.wrap, { bottom: insets.bottom + (inner ? 12 : NAV_BAR_HEIGHT + NAV_BOTTOM_GAP + 10) }]}>
      <GlassSurface strong corner={radius.lg} elevated style={styles.bar}>
        <Txt t="support" accessibilityLiveRegion="polite" style={{ flex: 1 }}>
          {error ? (valuesHidden ? 'Não foi possível desfazer.' : error) : (valuesHidden ? 'Alteração salva.' : `${last.resumo} · salvo`)}
        </Txt>
        {error ? <TextAction label="OK" onPress={dismiss} /> : (
          <TextAction label="Desfazer" onPress={() => {
            const id = last.id
            undo(id).catch((e) => setFailed({ id, text: errorMessage(e) }))
          }} />
        )}
      </GlassSurface>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', alignSelf: 'center', width: '92%', maxWidth: 500 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 6 },
})
