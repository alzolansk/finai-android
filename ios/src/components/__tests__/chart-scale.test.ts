import { axisLabel, axisTicks } from '../chart-scale'

describe('escala do gráfico', () => {
  it('marcas redondas que cobrem os valores', () => {
    expect(axisTicks([72_200, 489_300, 30_000])).toEqual([0, 200_000, 400_000, 600_000])
    const t = axisTicks([-150_000, 320_000, 30_000])
    expect(t[0]).toBeLessThanOrEqual(-150_000)
    expect(t[t.length - 1]).toBeGreaterThanOrEqual(320_000)
    expect(t.length).toBeGreaterThanOrEqual(2)
    expect(axisTicks([50_000, 50_000]).length).toBeGreaterThanOrEqual(2)
  })

  it('rótulos curtos', () => {
    expect(axisLabel(0)).toBe('R$ 0')
    expect(axisLabel(80_000)).toBe('R$ 800')
    expect(axisLabel(150_000)).toBe('R$ 1,5 mil')
    expect(axisLabel(1_200_000)).toBe('R$ 12 mil')
    expect(axisLabel(-200_000)).toBe('−R$ 2 mil')
  })
})
