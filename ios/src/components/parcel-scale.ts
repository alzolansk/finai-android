/**
 * A barra de parcelas do "+": de 1 (à vista) a 24. Devagar, o dedo anda de uma em uma; rápido,
 * ela pula entre as quantidades comuns (3, 6, 10, 12, 18, 24), e um arremesso no fim segue até a
 * próxima delas. Funções puras (worklets) para o gesto e para o teste.
 */
export const PARCEL_MIN = 1
export const PARCEL_MAX = 24
export const PARCEL_PRESETS = [1, 3, 6, 10, 12, 18, 24] as const
/** Marcas embaixo do trilho. */
export const PARCEL_MARKS = [1, 6, 12, 18, 24] as const
/** Abaixo disto (px/s) o arrasto anda de uma em uma parcela. */
export const SLOW_DRAG = 650
/** Acima disto (px/s), soltar o dedo segue até a próxima quantidade comum. */
export const FLING = 900

const clamp = (n: number) => {
  'worklet'
  return Math.min(PARCEL_MAX, Math.max(PARCEL_MIN, n))
}

/** Posição no trilho (0…width) → parcelas, sem arredondar. */
export function parcelAtX(x: number, width: number): number {
  'worklet'
  if (width <= 0) return PARCEL_MIN
  const f = Math.min(1, Math.max(0, x / width))
  return PARCEL_MIN + f * (PARCEL_MAX - PARCEL_MIN)
}

export function xOfParcel(n: number, width: number): number {
  'worklet'
  return ((clamp(n) - PARCEL_MIN) / (PARCEL_MAX - PARCEL_MIN)) * width
}

export function nearestPreset(raw: number): number {
  'worklet'
  let best: number = PARCEL_PRESETS[0]
  for (const p of PARCEL_PRESETS) if (Math.abs(p - raw) < Math.abs(best - raw)) best = p
  return best
}

/** Durante o arrasto: devagar, a parcela sob o dedo; rápido, a quantidade comum mais perto. */
export function dragParcel(x: number, width: number, velocityX: number): number {
  'worklet'
  const raw = parcelAtX(x, width)
  return Math.abs(velocityX) < SLOW_DRAG ? clamp(Math.round(raw)) : nearestPreset(raw)
}

/** Ao soltar: arremesso vai até a próxima quantidade comum no sentido do gesto; senão fica. */
export function flingParcel(current: number, x: number, width: number, velocityX: number): number {
  'worklet'
  if (Math.abs(velocityX) < FLING || width <= 0) return current
  const projected = parcelAtX(x + velocityX * 0.035, width)
  const target = nearestPreset(projected)
  if (velocityX > 0) {
    if (target > current) return target
    for (const p of PARCEL_PRESETS) if (p > current) return p
    return PARCEL_MAX
  }
  if (target < current) return target
  for (let i = PARCEL_PRESETS.length - 1; i >= 0; i--) if (PARCEL_PRESETS[i] < current) return PARCEL_PRESETS[i]
  return PARCEL_MIN
}

export const isPreset = (n: number) => {
  'worklet'
  return (PARCEL_PRESETS as readonly number[]).includes(n)
}
