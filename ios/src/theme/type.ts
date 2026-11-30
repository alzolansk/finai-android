import type { TextStyle } from 'react-native'

/**
 * Inter em todo o app, com a escala curta do Android (`Type.kt`): valor principal 32, título 19,
 * subtítulo 15, corpo 14, apoio 13, legenda 12,5 e rótulo 12. Nenhum texto útil abaixo de 12.
 * Cada peso é uma família própria ("Inter-700"), carregada em `app/_layout.tsx`: assim o mesmo
 * nome funciona no Expo Go, no app instalado e no navegador.
 */
export const fontFiles = {
  'Inter-400': require('@/assets/fonts/Inter-400.ttf'),
  'Inter-500': require('@/assets/fonts/Inter-500.ttf'),
  'Inter-600': require('@/assets/fonts/Inter-600.ttf'),
  'Inter-700': require('@/assets/fonts/Inter-700.ttf'),
  'Inter-800': require('@/assets/fonts/Inter-800.ttf'),
}

export type Weight = 400 | 500 | 600 | 700 | 800

export const font = (weight: Weight): string => `Inter-${weight}`

const style = (size: number, weight: Weight, lineHeight?: number, letterSpacingEm = 0): TextStyle => ({
  fontFamily: font(weight),
  fontSize: size,
  ...(lineHeight ? { lineHeight } : null),
  letterSpacing: letterSpacingEm * size,
})

export const type = {
  display: style(32, 800, 38, -0.04),
  hero: style(36, 800, 42, -0.04),
  headline: style(24, 800, 30, -0.03),
  /** Título de tela. */
  title: style(19, 700, 25, -0.03),
  /** Cabeçalho de seção e de cartão. */
  subtitle: style(15, 700, 21, -0.02),
  titleSmall: style(13, 600, 18, -0.01),
  body: style(14, 400, 20),
  bodyStrong: style(14, 700, 20, -0.02),
  support: style(13, 400, 19),
  caption: style(12.5, 400, 17),
  button: style(13, 700, 18, -0.01),
  /** Rótulo em caixa alta e navegação: o menor tamanho do app. */
  label: style(12, 700, 16, 0.04),
  small: style(12, 400, 16),
  smallStrong: style(12, 700, 16),
} satisfies Record<string, TextStyle>

export type TypeName = keyof typeof type

/** Raios do protótipo (`Shape.kt`). */
export const radius = { xs: 8, sm: 12, md: 14, lg: 16, xl: 18, xxl: 20, panel: 22, huge: 24, pill: 999 }

export const space = { screen: 16, gap: 20, panel: 16 }
