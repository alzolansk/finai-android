import type { TextStyle } from 'react-native'

const style = (fontSize: number, fontWeight: TextStyle['fontWeight']): TextStyle => ({ fontSize, fontWeight })
const amount = (fontSize: number): TextStyle => ({ ...style(fontSize, '700'), fontVariant: ['tabular-nums'] })

export const type = {
  hero: { ...amount(46), letterSpacing: -1.8 },
  display: amount(28),
  headline: { ...style(26, '700'), letterSpacing: -0.4 },
  title: style(20, '700'),
  subtitle: { ...style(17, '700'), letterSpacing: -0.2 },
  titleSmall: style(16, '600'),
  body: style(16, '400'),
  bodyStrong: style(16, '600'),
  support: style(14, '400'),
  caption: style(13, '400'),
  button: style(14, '600'),
  label: { ...style(11, '600'), letterSpacing: 0.3 },
  small: style(13, '400'),
  smallStrong: style(13, '600'),
} satisfies Record<string, TextStyle>

export type TypeName = keyof typeof type

export const radius = { xs: 4, sm: 10, md: 14, lg: 16, panel: 18, sheet: 28, pill: 999 }
export const space = { screen: 16, gap: 16, section: 22, panel: 14, row: 12, chip: 6, icon: 4 }
export const maxFontSizeMultiplier = 2.35
