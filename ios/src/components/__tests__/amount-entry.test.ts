import { applyAmountKey, type AmountKey } from '../amount-entry'

const typeKeys = (...keys: AmountKey[]) => keys.reduce(applyAmountKey, 0)

test('digita centavos primeiro, com atalho para dois zeros', () => {
  expect(typeKeys('4', '5')).toBe(45)
  expect(typeKeys('4', '5', '00')).toBe(4500)
  expect(typeKeys('0', '00', '5')).toBe(5)
})

test('apaga um dígito e mantém zero quando o campo está vazio', () => {
  expect(typeKeys('1', '2', '3', 'erase')).toBe(12)
  expect(typeKeys('erase')).toBe(0)
})

test('recusa dígitos que ultrapassam o limite sem mudar o valor anterior', () => {
  expect(applyAmountKey(9_999_999_999_999, '1')).toBe(9_999_999_999_999)
  expect(applyAmountKey(999_999_999_999, '00')).toBe(999_999_999_999)
})
