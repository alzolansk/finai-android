/**
 * A escala vertical dos gráficos de saldo: marcas "redondas" (1, 2 ou 5 × 10ⁿ reais) que cobrem os
 * valores, e o rótulo curto de cada uma ("R$ 2 mil", "−R$ 500"). Puro, sem React (testável).
 */

/** De 3 a 5 marcas em centavos, da menor para a maior, cobrindo todos os valores. */
export function axisTicks(values: number[], target = 4): number[] {
  const lo = Math.min(...values), hi = Math.max(...values)
  const span = Math.max(100, hi - lo)
  const raw = span / Math.max(1, target - 1)
  const pow = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? 10 * pow
  const first = Math.floor(lo / step) * step
  const out: number[] = []
  for (let v = first; v < hi + step; v += step) {
    out.push(v)
    if (v >= hi) break
  }
  if (out.length < 2) out.push(first + step)
  return out
}

/** Rótulo curto da marca: "R$ 0", "R$ 800", "R$ 1,5 mil", "R$ 12 mil", "−R$ 2 mil". */
export function axisLabel(cents: number): string {
  const reais = Math.round(Math.abs(cents) / 100)
  const sign = cents < 0 ? '−' : ''
  if (reais < 1000) return `${sign}R$ ${reais}`
  const mil = reais / 1000
  const text = Number.isInteger(mil) ? String(mil) : mil.toFixed(mil < 10 ? 1 : 0).replace('.', ',')
  return `${sign}R$ ${text} mil`
}
