/**
 * Planejar (Fase 7 do iOS): projeção em degraus, comprometimento da renda, simulador de compra e
 * lista de desejos. O critério da fase: a compra simulada dá os mesmos números que ela gravada, e
 * nada é gravado sem o sim.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { addBill, addCardPurchase, addEntry, saveCard } from '../src/data/commands'
import { Draft, preview } from '../src/data/draft'
import { decodeBackup } from '../src/domain/backup'
import { monthLows, project } from '../src/domain/cashflow'
import { ymAdd, ymEnd, ymOf } from '../src/domain/civil'
import {
  COMMITMENT_WARN, flowCalendar, flowProjection, incomeCommitment, purchaseSchedule, simulatePurchase, wishlistPlan,
} from '../src/domain/plan'
import { emptySnapshot, novaTransacao, type Snapshot } from '../src/domain/types'
import { engine } from '../src/domain/wallet'

const TODAY = '2026-04-15'

function snap(build: (d: Draft) => void): Snapshot {
  const d = new Draft(emptySnapshot(0), 0)
  d.s.meta.contasBancarias = ['Nubank']
  build(d)
  return d.s
}

const salary = (d: Draft, cents = 500_000, from = '2026-01-05') =>
  d.put('transacoes', novaTransacao({ data: from, descricao: 'Salário', valorCentavos: cents, categoria: 'Renda', contaOrigem: 'Nubank', tipo: 'Receita', recorrente: true, rendaPrincipal: true, diaRecorrencia: 5 }))
const fixed = (d: Draft, descricao: string, cents: number, day: number, month = '01') =>
  d.put('transacoes', novaTransacao({ data: `2026-${month}-${String(day).padStart(2, '0')}`, descricao, valorCentavos: cents, categoria: 'Moradia', contaOrigem: 'Nubank', recorrente: true, diaRecorrencia: day }))
const opening = (d: Draft, cents: number, data = '2026-01-01') =>
  d.put('transacoes', novaTransacao({ data, descricao: 'Saldo inicial', valorCentavos: cents, categoria: 'Renda', contaOrigem: 'Nubank', tipo: 'Receita', extra: true }))

describe('comprometimento da renda', () => {
  it('faturas, contas, gastos fixos e parcelas contra a renda do mês; aviso acima de 60%', () => {
    const s = snap((d) => {
      salary(d)
      fixed(d, 'Aluguel', 200_000, 10)
      addBill(d, { nome: 'Internet', valorCentavos: 10_000, vencimento: '2026-04-20', tipo: 'a_pagar' })
    })
    const c = incomeCommitment(s, '2026-04', TODAY)
    expect(c.incomeCents).toBe(500_000)
    expect(c.committedCents).toBe(210_000)
    expect(c.ratio).toBeCloseTo(0.42)
    expect(c.high).toBe(false)
    expect(c.parts.map((p) => p.label)).toEqual(['Contas a pagar', 'Gastos fixos'])
    const more = incomeCommitment(s, '2026-04', TODAY, 100_000)
    expect(more.ratio).toBeCloseTo(0.62)
    expect(more.ratio! > COMMITMENT_WARN && more.high).toBe(true)
  })

  it('sem renda no mês não inventa porcentagem', () => {
    const s = snap((d) => fixed(d, 'Aluguel', 200_000, 10))
    expect(incomeCommitment(s, '2026-04', TODAY).ratio).toBeNull()
  })
})

describe('Fluxo', () => {
  const s = snap((d) => {
    opening(d, 300_000)
    salary(d)
    fixed(d, 'Aluguel', 200_000, 20)
  })

  it('a projeção vai até o fim do mês seguinte e acha o dia mais apertado e a causa', () => {
    const p = flowProjection(s, TODAY)
    expect(p.end).toBe('2026-05-31')
    expect(p.series[0].date).toBe(TODAY)
    expect(p.tightest.date).toBe('2026-04-20')
    expect(p.tightest.causa).toBe('Aluguel')
    expect(p.belowMargin).toBe(false)
  })

  it('o calendário tem o mês inteiro, o saldo ao fim do dia e começa no dia da semana certo', () => {
    const cal = flowCalendar(s, TODAY, '2026-04')
    expect(cal.days).toHaveLength(30)
    expect(cal.leading).toBe(3) // 1º de abril de 2026 é quarta
    const rent = cal.days.find((d) => d.date === '2026-04-20')!
    expect(rent.movements.map((m) => m.descricao)).toContain('Aluguel')
    expect(rent.balanceCents).toBe(flowProjection(s, TODAY).tightest.cents)
  })
})

describe('simulador de compra', () => {
  // Hoje 600 mil em conta; o aluguel do dia 20 leva a 150 mil; cada mês sobra 50 mil a mais.
  const base = snap((d) => {
    opening(d, 100_000, '2026-04-01')
    salary(d, 500_000, '2026-04-05')
    fixed(d, 'Aluguel', 450_000, 20, '04')
    saveCard(d, { nome: 'Lume', diaFechamento: 3, diaVencimento: 10 })
  })
  const end = ymEnd(ymAdd(ymOf(TODAY), 6))
  const lowsAfter = (s: Snapshot) => monthLows(project(...engine(s), TODAY, end)).map((m) => m.low.cents)

  it('à vista: os números da simulação são os da compra gravada, e nada foi gravado', () => {
    const before = JSON.stringify(base)
    const sim = simulatePurchase(base, TODAY, { valorCentavos: 50_000, data: TODAY, cartao: null, parcelas: 1 })
    expect(JSON.stringify(base)).toBe(before)
    const saved = preview(base, 0, (d) => addEntry(d, { tipo: 'Gasto', data: TODAY, descricao: 'Fone', valorCentavos: 50_000, categoria: 'Compras', conta: 'Nubank' }))
    expect(sim.months.map((m) => m.withCents)).toEqual(lowsAfter(saved))
    expect(sim.verdict).toBe('Cabe')
    expect(sim.firstViable).toBe(TODAY)
    expect(sim.free.after!.freeCents).toBe(sim.free.before!.freeCents - 50_000)
  })

  it('cartão: parcelas nos vencimentos do cartão, iguais à compra gravada', () => {
    const input = { valorCentavos: 120_001, data: TODAY, cartao: 'Lume', parcelas: 12 }
    const sched = purchaseSchedule(base, input)
    expect(sched.certa).toBe(true)
    expect(sched.payments[0]).toMatchObject({ date: '2026-05-10', cents: 10_001 })
    expect(sched.payments[11]).toMatchObject({ date: '2027-04-10', cents: 10_000 })
    const sim = simulatePurchase(base, TODAY, input)
    const saved = preview(base, 0, (d) => addCardPurchase(d, { data: TODAY, descricao: 'TV', valorCentavos: 120_001, categoria: 'Compras', cartao: 'Lume', parcelas: 12 }))
    // Até o último mês, igual. Nele, as parcelas que passam do horizonte pesam no último dia (como no Android).
    const recorded = lowsAfter(saved)
    expect(sim.months.map((m) => m.withCents).slice(0, -1)).toEqual(recorded.slice(0, -1))
    expect(sim.months.at(-1)!.withCents).toBeLessThan(recorded.at(-1)!)
    // A parcela vence depois do salário: o livre até a véspera não muda.
    expect(sim.free.after!.freeCents).toBe(sim.free.before!.freeCents)
  })

  it('não cabe hoje: diz faltando quanto e acha a primeira data que cabe', () => {
    const sim = simulatePurchase(base, TODAY, { valorCentavos: 200_000, data: TODAY, cartao: null, parcelas: 1 })
    expect(sim.verdict).toBe('Não cabe')
    expect(sim.sentence).toBe('Faltariam R$ 500 em abril.')
    // Junho é o primeiro mês em que o menor saldo, tirando 2 mil, fica acima da margem.
    expect(sim.firstViable).toBe('2026-06-05')
    const later = simulatePurchase(base, TODAY, { valorCentavos: 200_000, data: sim.firstViable!, cartao: null, parcelas: 1 })
    expect(later.verdict).not.toBe('Não cabe')
  })

  it('no cartão a primeira data viável também anda as faturas', () => {
    const sim = simulatePurchase(base, TODAY, { valorCentavos: 300_000, data: TODAY, cartao: 'Lume', parcelas: 1 })
    expect(sim.verdict).toBe('Não cabe')
    // Comprada a partir de 04/07 (depois do fechamento do dia 3), vence em 10/08: agosto aguenta.
    expect(sim.firstViable).toBe('2026-07-04')
    expect(simulatePurchase(base, TODAY, { valorCentavos: 300_000, data: '2026-07-04', cartao: 'Lume', parcelas: 1 }).verdict).not.toBe('Não cabe')
    expect(simulatePurchase(base, TODAY, { valorCentavos: 300_000, data: '2026-07-03', cartao: 'Lume', parcelas: 1 }).verdict).toBe('Não cabe')
  })

  it('o comprometimento mostra o mês em que a parcela mais pesa', () => {
    const sim = simulatePurchase(base, TODAY, { valorCentavos: 240_000, data: TODAY, cartao: 'Lume', parcelas: 2 })
    expect(sim.commitment).not.toBeNull()
    expect(sim.commitment!.after.committedCents - sim.commitment!.before.committedCents).toBe(120_000)
    expect(simulatePurchase(base, TODAY, { valorCentavos: 240_000, data: TODAY, cartao: null, parcelas: 1 }).commitment).toBeNull()
  })

  it('a estimativa do dia a dia fica ao lado, sem mudar o veredito', () => {
    const s = snap((d) => {
      opening(d, 1_000_000)
      salary(d, 500_000, '2026-04-05')
      fixed(d, 'Aluguel', 450_000, 20, '04')
      for (const m of ['01', '02', '03']) d.put('transacoes', novaTransacao({ data: `2026-${m}-12`, descricao: 'Mercado', valorCentavos: 250_000, categoria: 'Alimentação', contaOrigem: 'Nubank' }))
    })
    const sim = simulatePurchase(s, TODAY, { valorCentavos: 10_000, data: TODAY, cartao: null, parcelas: 1 })
    expect(sim.verdict).toBe('Cabe')
    expect(sim.estimate?.monthlyCents).toBe(250_000)
    expect(sim.estimate?.worst.withCents).toBeLessThan(0)
    expect(sim.estimate?.note).toMatch(/^Contando seus gastos do dia a dia \(cerca de R\$ 2\.500 por mês, estimativa fora da Agenda\), faltariam R\$ [\d.]+ em [a-zç]+\.$/)
  })

  it('cartão sem dias informados: datas estimadas, um mês depois da compra', () => {
    const s = snap((d) => { salary(d) })
    const sched = purchaseSchedule(s, { valorCentavos: 30_000, data: TODAY, cartao: 'Sem dias', parcelas: 3 })
    expect(sched.certa).toBe(false)
    expect(sched.payments.map((p) => p.date)).toEqual(['2026-05-15', '2026-06-15', '2026-07-15'])
  })
})

describe('lista de desejos', () => {
  it('cada desejo usa o que sobrou depois dos anteriores', () => {
    const s = snap((d) => {
      opening(d, 100_000, '2026-04-01')
      salary(d, 500_000, '2026-04-05')
      fixed(d, 'Aluguel', 450_000, 20, '04')
    })
    const one = wishlistPlan(s, TODAY, [{ id: 'a', nome: 'Bicicleta', valorCentavos: 100_000 }])
    expect(one.linhas[0].quando).toBe(TODAY)
    const two = wishlistPlan(s, TODAY, [{ id: 'a', nome: 'Bicicleta', valorCentavos: 100_000 }, { id: 'b', nome: 'Fone', valorCentavos: 100_000 }])
    expect(two.linhas[1].quando).toBe('2026-06-05')
    expect(two.extras).toHaveLength(two.linhas.filter((l) => l.quando).length)
  })
})

describe('com os backups do Android', () => {
  const dir = join(__dirname, 'golden')
  const goldens = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')))
  it.each(goldens.map((g) => [g.name, g]))('%s: sem a compra é a projeção de sempre', (_n, g) => {
    const { snapshot: s } = decodeBackup(g.backup, 'g.json', 0)
    s.meta.margemCentavos = g.marginCents
    const sim = simulatePurchase(s, g.today, { valorCentavos: 10_000, data: g.today, cartao: null, parcelas: 1 })
    const plain = monthLows(project(...engine(s), g.today, sim.horizonEnd)).map((m) => m.low.cents)
    expect(sim.months.map((m) => m.withoutCents)).toEqual(plain)
    expect(sim.free.before?.freeCents ?? null).toBe(g.expected.free?.freeCents ?? null)
    expect(Number.isSafeInteger(flowProjection(s, g.today).tightest.cents)).toBe(true)
  })
})
