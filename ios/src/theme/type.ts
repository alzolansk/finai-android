import type { TextStyle } from 'react-native'

const style = (fontSize: number, fontWeight: TextStyle['fontWeight']): TextStyle => ({ fontSize, fontWeight })
const amount = (fontSize: number): TextStyle => ({ ...style(fontSize, '700'), fontVariant: ['tabular-nums'] })

export const type = {
  hero: { ...amount(58), letterSpacing: -2.8 },
  display: amount(34),
  headline: style(34, '700'),
  title: style(28, '700'),
  subtitle: style(22, '700'),
  titleSmall: style(17, '600'),
  body: style(17, '400'),
  bodyStrong: style(17, '600'),
  support: style(15, '400'),
  caption: style(13, '400'),
  button: style(15, '600'),
  label: style(11, '600'),
  small: style(13, '400'),
  smallStrong: style(13, '600'),
} satisfies Record<string, TextStyle>

export type TypeName = keyof typeof type

export const radius = { xs: 4, sm: 12, md: 16, lg: 18, panel: 22, sheet: 38, pill: 999 }
export const space = { screen: 20, gap: 24, section: 30, panel: 16, row: 12, chip: 8, icon: 4 }
export const maxFontSizeMultiplier = 2.35
