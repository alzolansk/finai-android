export const amountKeyRows = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['00', '0', 'erase'],
] as const

export type AmountKey = (typeof amountKeyRows)[number][number]
const MAX_CENTS = 9_999_999_999_999

export function applyAmountKey(cents: number, key: AmountKey): number {
  if (key === 'erase') return Math.floor(cents / 10)
  const next = cents * (key === '00' ? 100 : 10) + Number(key)
  return next > MAX_CENTS ? cents : next
}
