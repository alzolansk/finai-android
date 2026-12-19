/**
 * "Posso comprar?" com o conselho (regra nova): além do fluxo lançado, o dia a dia que ainda vai
 * sair, o que as metas pedem e o limite da categoria. Uma compra que deixa o saldo positivo mas
 * come as metas ou estoura o limite não sai como confortável.
 */
import { describe, expect, it } from 'vitest'
import { saveLimit } from '../src/data/commands'
import { Draft } from '../src/data/draft'
import { purchaseAdvice } from '../src/domain/plan'
import { emptySnapshot, novaTransacao, type Snapshot } from '../src/domain/types'

const TODAY = '2026-04-15'

function snap(build: (d: Draft) => void): Snapshot {
  const d = new Draft(emptySnapshot(0), 0)
  d.s.meta.contasBancarias = ['Nubank']
  build(d)
  return d.s
}
const opening = (d: Draft, cents: number) =>
  d.put('transacoes', novaTransacao({ data: '2026-01-01', descricao: 'Saldo inicial', valorCentavos: cents, categoria: 'Renda', contaOrigem: 'Nubank', tipo: 'Receita', extra: true }))
const salary = (d: Draft, cents = 500_000, data = '2026-01-05') =>
  d.put('transacoes', novaTransacao({ data, descricao: 'Salário', valorCentavos: cents, categoria: 'Renda', contaOrigem: 'Nubank', tipo: 'Receita', recorrente: true, rendaPrincipal: true, diaRecorrencia: 5 }))
const rent = (d: Draft, cents: number, data = '2026-04-10') =>
  d.put('transacoes', novaTransacao({ data, descricao: 'Aluguel', valorCentavos: cents, categoria: 'Moradia', contaOrigem: 'Nubank', recorrente: true, diaRecorrencia: 10 }))
const spend = (d: Draft, cents: number, data: string, categoria = 'Alimentação') =>
  d.put('transacoes', novaTransacao({ data, descricao: 'Mercado', valorCentavos: cents, categoria, contaOrigem: 'Nubank' }))
const goal = (d: Draft, alvo: number, prazo: string) =>
  d.put('objetivos', { id: 0, tipo: 'meta', nome: 'Viagem', valorAlvoCentavos: alvo, valorGuardadoCentavos: 0, prazo, prioridade: 1, descricao: '', concluidoEm: null, aporteMensalCentavos: 0, rev: 0 })
const buy = (valorCentavos: number, categoria: string | null = null) => ({ valorCentavos, data: TODAY, cartao: null, parcelas: 1, categoria })

describe('conselho do Posso comprar?', () => {
  it('com folga em tudo é confortável', () => {
    const s = snap((d) => { opening(d, 2_000_000); salary(d) })
    const a = purchaseAdvice(s, TODAY, buy(50_000))
    expect(a.level).toBe('Confortável')
    expect(a.reasons.every((r) => r.tone === 'ok')).toBe(true)
  })

  it('saldo positivo, mas tira das metas: não é confortável', () => {
    // Saldo de R$ 4.000 hoje; a meta pede R$ 1.000 por mês, a sobra do mês é R$ 1.000.
    const s = snap((d) => { opening(d, 300_000); salary(d, 500_000, '2026-04-05'); rent(d, 400_000); goal(d, 1_100_000, '2027-03-01') })
    const a = purchaseAdvice(s, TODAY, buy(300_000))
    expect(a.sim.verdict).toBe('Cabe')
    expect(a.goalsPendingCents).toBeGreaterThan(0)
    const metas = a.reasons.find((r) => r.topic === 'metas')!
    expect(metas.tone).toBe('bad')
    expect(a.level).toBe('Não recomendado')
    // Sem a meta, a mesma compra cabe.
    const free = snap((d) => { opening(d, 300_000); salary(d, 500_000, '2026-04-05'); rent(d, 400_000) })
    expect(purchaseAdvice(free, TODAY, buy(300_000)).level).toBe('Confortável')
  })

  it('o dia a dia que ainda vai sair pesa, sem contar de novo o que já foi lançado no mês', () => {
    const s = snap((d) => {
      opening(d, 100_000); salary(d); rent(d, 150_000, '2026-01-10')
      for (const m of ['01', '02', '03']) spend(d, 300_000, `2026-${m}-12`)
      spend(d, 120_000, '2026-04-03')
    })
    const a = purchaseAdvice(s, TODAY, buy(300_000))
    expect(a.daily).toEqual({ monthlyCents: 300_000, remainingMonthCents: 180_000 })
    expect(['Cabe', 'Apertado']).toContain(a.sim.verdict)
    expect(a.reasons.find((r) => r.topic === 'dia_a_dia')!.tone).toBe('bad')
    expect(a.level).toBe('Não recomendado')
    expect(a.lows.dailyCents).toBeLessThan(a.lows.cashCents)
  })

  it('limite da categoria: aperta se dá para compensar nos outros limites do mês; senão, não é recomendado', () => {
    const s = snap((d) => {
      opening(d, 2_000_000); salary(d)
      saveLimit(d, 'Lazer', '2026-04', 50_000)
      saveLimit(d, 'Transporte', '2026-04', 10_000)
      spend(d, 30_000, '2026-04-10', 'Lazer')
    })
    const small = purchaseAdvice(s, TODAY, buy(25_000, 'Lazer'))
    expect(small.category).toEqual({ categoria: 'Lazer', limitCents: 50_000, spentCents: 30_000, afterCents: 55_000, otherRoomCents: 10_000 })
    // Passa R$ 50 e sobram R$ 100 em Transporte: dá para compensar.
    expect(small.level).toBe('Apertado')
    // Passa R$ 200, mais que a sobra dos outros limites.
    expect(purchaseAdvice(s, TODAY, buy(40_000, 'Lazer')).level).toBe('Não recomendado')
    expect(purchaseAdvice(s, TODAY, buy(15_000, 'Lazer')).level).toBe('Confortável')
    expect(purchaseAdvice(s, TODAY, buy(40_000, 'Compras')).category).toBeNull()
    // Sem outro limite, qualquer excesso passa do total.
    const only = snap((d) => { opening(d, 2_000_000); salary(d); saveLimit(d, 'Lazer', '2026-04', 50_000); spend(d, 30_000, '2026-04-10', 'Lazer') })
    expect(purchaseAdvice(only, TODAY, buy(25_000, 'Lazer')).level).toBe('Não recomendado')
  })

  it('metas que podem esperar: o mesmo corte vira apertado, e o motivo diz de qual meta sai', () => {
    const build = (d: Draft) => {
      opening(d, 300_000); salary(d, 500_000, '2026-04-05'); rent(d, 400_000)
      goal(d, 1_100_000, '2027-03-01')
      d.put('objetivos', { id: 0, tipo: 'meta', nome: 'Carro', valorAlvoCentavos: 2_400_000, valorGuardadoCentavos: 0, prazo: '2028-04-01', prioridade: 2, descricao: '', concluidoEm: null, aporteMensalCentavos: 0, rev: 0 })
    }
    const strict = purchaseAdvice(snap(build), TODAY, buy(300_000))
    expect(strict.level).toBe('Não recomendado')
    // Carro tem prioridade 2 (abaixo de Viagem): o corte sai dele primeiro.
    expect(strict.goalCut!.goals[0].nome).toBe('Carro')
    const soft = purchaseAdvice(snap((d) => { build(d); d.s.meta.planejamento = { aportes: { modo: 'automatico', recebimento: 0, partes: [] }, metasNaCompra: 'flexivel' } }), TODAY, buy(300_000))
    expect(soft.reasons.find((r) => r.topic === 'metas')!.tone).toBe('warn')
    expect(soft.level).toBe('Apertado')
    expect(soft.reasons.every((r) => r.rule.length > 0)).toBe(true)
  })

  it('o gráfico tem as duas perspectivas, sem e com a compra; a realista fica abaixo da lançada', () => {
    const s = snap((d) => {
      opening(d, 500_000); salary(d); rent(d, 150_000, '2026-01-10')
      for (const m of ['01', '02', '03']) spend(d, 100_000, `2026-${m}-12`)
      goal(d, 600_000, '2027-04-01')
    })
    const a = purchaseAdvice(s, TODAY, buy(80_000))
    const { lancado, realista } = a.perspectives
    expect(lancado.map((m) => m.month)).toEqual(realista.map((m) => m.month))
    for (let i = 0; i < lancado.length; i++) {
      expect(lancado[i].withCents).toBeLessThanOrEqual(lancado[i].withoutCents)
      expect(realista[i].withCents).toBeLessThanOrEqual(realista[i].withoutCents)
      expect(realista[i].withoutCents).toBeLessThanOrEqual(lancado[i].withoutCents)
    }
    expect(lancado).toEqual(a.sim.months)
  })

  it('o que fura a margem no fluxo lançado continua não recomendado', () => {
    const s = snap((d) => { opening(d, 100_000); salary(d, 500_000, '2026-04-05'); rent(d, 450_000) })
    const a = purchaseAdvice(s, TODAY, buy(130_000))
    expect(a.sim.verdict).toBe('Não cabe')
    expect(a.level).toBe('Não recomendado')
    expect(a.reasons[0].topic).toBe('fluxo')
  })
})
