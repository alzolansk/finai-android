import { sheetDragResult, tabAtPoint } from '../gesture-targets'

test('retorna a aba sob o ponto de soltura e ignora a área fora da barra', () => {
  expect(tabAtPoint(0, 24, 300, 48, 5)).toBe(0)
  expect(tabAtPoint(121, 24, 300, 48, 5)).toBe(2)
  expect(tabAtPoint(299, 24, 300, 48, 5)).toBe(4)
  expect(tabAtPoint(300, 24, 300, 48, 5)).toBe(-1)
  expect(tabAtPoint(-4, 24, 300, 48, 5)).toBe(-1)
  expect(tabAtPoint(121, -1, 300, 48, 5)).toBe(-1)
  expect(tabAtPoint(121, 50, 300, 48, 5)).toBe(-1)
})

test('rolar para cima não dispensa a folha e um gesto cancelado restaura a posição', () => {
  expect(sheetDragResult(-120, -1000, false, false)).toBe('settle')
  expect(sheetDragResult(-120, -1000, true, false)).toBe('expand')
  expect(sheetDragResult(120, 1000, true, true)).toBe('settle')
})

test('dispensa a folha com um arraste para baixo firme ou rápido', () => {
  expect(sheetDragResult(90, 20, false, false)).toBe('dismiss')
  expect(sheetDragResult(30, 700, false, false)).toBe('dismiss')
  expect(sheetDragResult(16, 700, false, false)).toBe('settle')
})
