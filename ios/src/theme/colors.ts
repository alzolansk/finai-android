/**
 * Tokens de cor do Android (`app/.../ui/theme/Color.kt`, `FinaiColors`), com os mesmos hex nos
 * dois temas. É a única fonte de cor crua do app iOS: telas e componentes leem daqui pelo
 * `useColors()`, nunca escrevem hex. Quando o design com Liquid Glass chegar, muda este arquivo.
 */
const light = {
  background: '#FAFAFA',
  surface: '#FFFFFF',
  surfaceSunken: '#FAFAFA',
  surfaceMuted: '#F4F4F5',
  ink: '#18181B',
  inkBorder: '#27272A',
  inkStrong: '#18181B',
  onInkStrong: '#FFFFFF',

  borderHairline: 'rgba(0,0,0,0.06)',
  borderSubtle: '#E4E4E7',
  borderFaint: '#F4F4F5',

  textPrimary: '#18181B',
  textBody: '#27272A',
  textStrong: '#3F3F46',
  textSecondary: '#52525B',
  textTertiary: '#63636B',
  textMuted: '#6B6B73',
  textDisabled: '#D4D4D8',
  textOnDark: '#FFFFFF',
  textOnDarkMuted: 'rgba(255,255,255,0.7)',

  emerald: '#10B981',
  emeraldDark: '#047857',
  emeraldButton: '#047857',
  emeraldDeep: '#065F46',
  emeraldSoftBg: '#ECFDF5',
  emeraldSoftBorder: '#D1FAE5',

  rose: '#F43F5E',
  roseDark: '#BE123C',
  roseButton: '#BE123C',
  roseSoftBg: '#FFF1F2',

  amber: '#F59E0B',
  amberDark: '#B45309',
  amberSoftBg: '#FFFBEB',

  sky: '#0369A1',
  skySoftBg: '#EFF6FF',
  indigo: '#4F46E5',
  indigoSoftBg: '#EEF2FF',

  /** Barra de navegação: ilha escura nos dois temas, como no Android. */
  navBar: 'rgba(24,24,27,0.92)',
  navInactive: '#D4D4D8',
  navActive: '#FAFAFA',
  navIndicator: 'rgba(255,255,255,0.14)',
  assistantLight: '#34D399',
  assistantDark: '#047857',
}

export type Colors = typeof light

const dark: Colors = {
  background: '#0E0E10',
  surface: '#18181B',
  surfaceSunken: '#131316',
  surfaceMuted: '#26262A',
  ink: '#2A2A30',
  inkBorder: '#3A3A42',
  inkStrong: '#F4F4F5',
  onInkStrong: '#18181B',

  borderHairline: 'rgba(255,255,255,0.09)',
  borderSubtle: '#34343A',
  borderFaint: '#26262A',

  textPrimary: '#F4F4F5',
  textBody: '#E4E4E7',
  textStrong: '#D4D4D8',
  textSecondary: '#C4C4CC',
  textTertiary: '#A8A8B0',
  textMuted: '#9A9AA3',
  textDisabled: '#52525B',
  textOnDark: '#FFFFFF',
  textOnDarkMuted: 'rgba(255,255,255,0.7)',

  emerald: '#10B981',
  emeraldDark: '#34D399',
  emeraldButton: '#047857',
  emeraldDeep: '#6EE7B7',
  emeraldSoftBg: '#0F2A22',
  emeraldSoftBorder: '#134034',

  rose: '#F43F5E',
  roseDark: '#FB7185',
  roseButton: '#BE123C',
  roseSoftBg: '#3A1A20',

  amber: '#F59E0B',
  amberDark: '#FBBF24',
  amberSoftBg: '#33280F',

  sky: '#60A5FA',
  skySoftBg: '#152033',
  indigo: '#A5B4FC',
  indigoSoftBg: '#1E1F3A',

  navBar: 'rgba(42,42,48,0.94)',
  navInactive: '#D4D4D8',
  navActive: '#FAFAFA',
  navIndicator: 'rgba(255,255,255,0.14)',
  assistantLight: '#34D399',
  assistantDark: '#047857',
}

export const palettes = { light, dark }
