import { LOCK_AFTER_MS, shouldLock } from '../lock'
import { cleanName, firstName } from '../device-name'

describe('bloqueio', () => {
  it('volta a pedir só depois de 60 s fora, e só ligado', () => {
    expect(shouldLock(true, 1_000, 1_000 + LOCK_AFTER_MS - 1)).toBe(false)
    expect(shouldLock(true, 1_000, 1_000 + LOCK_AFTER_MS)).toBe(true)
    expect(shouldLock(false, 1_000, 1_000 + LOCK_AFTER_MS * 5)).toBe(false)
    expect(shouldLock(true, null, 10 ** 9)).toBe(false)
  })
})

describe('nome da saudação', () => {
  it('limpa espaços e usa o primeiro nome', () => {
    expect(cleanName('  Ana   Clara  ')).toBe('Ana Clara')
    expect(firstName('Ana Clara')).toBe('Ana')
    expect(firstName('')).toBe('')
    expect(cleanName('x'.repeat(60))).toHaveLength(40)
  })
})
