/**
 * A bolha do "Escrever ou ditar": uma gota de água em Skia (`liquid-drop.tsx`) que refrata o que
 * está embaixo dela, inclusive o texto do pedido, e muda de forma num ritmo assimétrico. Aqui fica
 * só o toque e a leitura para o VoiceOver; no navegador a gota carrega depois do CanvasKit, com a
 * bolha em SVG no lugar enquanto isso.
 */
import type { BubbleMode } from '@/components/bubble-types'
import { Drop } from '@/components/liquid-drop-loader'
import { MotionPressable } from '@/components/motion'

export type { BubbleMode }

export function ThoughtBubble({ size, mode, text, placeholder, onPress }: {
  size: number; mode: BubbleMode; text: string; placeholder: string; onPress?: () => void
}) {
  const box = size * 1.5
  return (
    <MotionPressable accessibilityRole={onPress ? 'button' : 'text'} accessibilityLabel={text.trim() ? `Pedido: ${text.trim()}` : placeholder}
      accessibilityHint={onPress ? 'Volta a escrever o pedido' : undefined} accessibilityState={{ busy: mode === 'thinking' }}
      feedback={onPress ? 'light' : false} disabled={!onPress} onPress={onPress}
      style={{ width: box, height: box, alignItems: 'center', justifyContent: 'center' }}>
      <Drop size={size} mode={mode} text={text} placeholder={placeholder} />
    </MotionPressable>
  )
}
