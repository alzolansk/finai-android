/** Aviso da última gravação, com "Desfazer" (some sozinho em 8 s; o histórico fica em Configurações). */
import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { Txt } from '@/components/base'
import { NAV_BAR_HEIGHT } from '@/components/chrome'
import { errorMessage, useApp } from '@/state/app'
import { useColors } from '@/theme/theme'
import { radius } from '@/theme/type'

export function UndoBar() {
  const c = useColors()
  const insets = useSafeAreaInsets()
  const last = useApp((s) => s.lastAction)
  const undo = useApp((s) => s.undo)
  const dismiss = useApp((s) => s.dismissLast)
  // O erro de um desfazer vale só para a ação em que aconteceu.
  const [failed, setFailed] = useState<{ id: string; text: string } | null>(null)
  const error = failed && failed.id === last?.id ? failed.text : null

  useEffect(() => {
    if (!last) return
    const t = setTimeout(dismiss, 8000)
    return () => clearTimeout(t)
  }, [last, dismiss])

  if (!last) return null
  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: insets.bottom + NAV_BAR_HEIGHT + 24 }]}>
      <View accessibilityLiveRegion="polite" style={[styles.bar, { backgroundColor: c.inkStrong }]}>
        <Txt t="support" color="onInkStrong" style={{ flex: 1 }} numberOfLines={2}>{error ?? `${last!.resumo}: salvo.`}</Txt>
        {error ? (
          <Pressable accessibilityRole="button" onPress={dismiss} hitSlop={8}><Txt t="button" color="onInkStrong">OK</Txt></Pressable>
        ) : (
          <Pressable accessibilityRole="button" accessibilityLabel={`Desfazer ${last!.resumo}`} hitSlop={8}
            onPress={() => { const id = last!.id; undo(id).catch((e) => setFailed({ id, text: errorMessage(e) })) }}>
            <Txt t="button" color="emerald">Desfazer</Txt>
          </Pressable>
        )}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: radius.lg, paddingHorizontal: 16, paddingVertical: 12 },
})
