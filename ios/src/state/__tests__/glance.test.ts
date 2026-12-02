/// <reference types="jest" />
/**
 * Fase 13: o resumo dos widgets, da Siri e do relógio sai do motor (o mesmo livre do Início), e
 * com valores ocultos nenhum valor vai para fora do app. A Live Activity aparece só nos 5 dias
 * antes do salário com o livre por dia abaixo de R$ 400, e na fatura que vence hoje.
 */
import { demoSnapshot } from '@data/demo'
import { freeToSpend } from '@domain/cashflow'
import { brl } from '@domain/money'
import { engine } from '@domain/wallet'

import { buildGlance, HIDDEN, livePlan, type Glance } from '../glance'

const TODAY = '2026-12-02'

it('o livre do resumo é o do motor, formatado', () => {
  const s = demoSnapshot(TODAY, 0)
  const g = buildGlance(s, TODAY, false, 1)
  const free = freeToSpend(...engine(s), TODAY, s.meta.margemCentavos)!
  expect(g.livre!.texto).toBe(brl(free.freeCents))
  expect(g.livre!.salario).toBe(free.nextIncome.date)
  expect(g.proximas.length).toBeGreaterThan(0)
  expect(JSON.parse(JSON.stringify(g))).toEqual(g)
})

it('com valores ocultos, nenhum R$ sai no resumo', () => {
  const g = buildGlance(demoSnapshot(TODAY, 0), TODAY, true, 1)
  const json = JSON.stringify(g)
  expect(json).not.toMatch(/R\$/)
  expect(g.livre!.texto).toBe(HIDDEN)
  expect(g.livre!.cents).toBe(0)
})

const base = (livre: Partial<NonNullable<Glance['livre']>>, proximas: Glance['proximas'] = []): Glance => ({
  v: 1, em: 0, hoje: TODAY, oculto: false, meta: null, mes: null, proximas,
  livre: { texto: 'R$ 600,00', cents: 60000, ate: '05/12', salario: '2026-12-05', dias: 3, porDia: 'R$ 200,00', porDiaCents: 20000, falta: false, ...livre },
})

it('Live Activity: perto do salário e apertado aparece; folgado ou longe, não; fatura de hoje aparece', () => {
  expect(livePlan(base({})).map((p) => p.tipo)).toEqual(['salario'])
  expect(livePlan(base({ porDiaCents: 50000 }))).toEqual([])
  expect(livePlan(base({ dias: 9 }))).toEqual([])
  expect(livePlan(base({ dias: 9, falta: true }))).toEqual([])
  expect(livePlan(base({ dias: 2, porDiaCents: 90000, falta: true }))[0].detalhe).toMatch(/Falta/)
  const fatura = livePlan(base({ dias: 20 }, [{ nome: 'Fatura Nubank', valor: 'R$ 383,55', dia: '02/12', data: TODAY, hoje: true }]))
  expect(fatura).toEqual([{ tipo: 'fatura', titulo: 'Fatura Nubank', valor: 'R$ 383,55', detalhe: 'Vence hoje', progresso: 1 }])
})
