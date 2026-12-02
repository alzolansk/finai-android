/**
 * Fase 10, acessibilidade: o texto passa no contraste AA (4,5:1) sobre o fundo, as superfícies e
 * os campos, nos dois temas. Fórmula da WCAG 2.1 (luminância relativa).
 */
import { palettes, type Colors } from '@/theme/colors'

function luminance(hex: string): number {
  const n = hex.replace('#', '')
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

const TEXT: (keyof Colors)[] = ['textPrimary', 'textSecondary', 'textMuted', 'iris', 'income', 'error', 'warning']
const BACKS: (keyof Colors)[] = ['background', 'surface', 'surfaceMuted']

describe('contraste AA', () => {
  for (const [name, p] of Object.entries(palettes)) {
    for (const fg of TEXT) {
      for (const bg of BACKS) {
        it(`${name}: ${fg} sobre ${bg}`, () => expect(contrast(p[fg] as string, p[bg] as string)).toBeGreaterThanOrEqual(4.5))
      }
    }
    it(`${name}: texto do botão principal`, () => expect(contrast(p.onIris, p.iris)).toBeGreaterThanOrEqual(4.5))
  }
})
