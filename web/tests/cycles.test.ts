/**
 * Planejar por ciclo salarial e por mês (regra nova): ciclos tirados das receitas principais,
 * atravessando meses; saldo inicial que não é receita; soma que bate com o calendário; o que as
 * metas pedem sem contar duas vezes o aporte lançado; nenhuma estimativa do dia a dia.
 */
import { describe, expect, it } from 'vitest'
import { addBill, addCardPurchase, contribute, saveCard } from '../src/data/commands'
import { Draft } from '../src/data/draft'
import { balanceOn, project } from '../src/domain/cashflow'
import { calendarMonths, isOpeningBalance, payEvents, periodSummaries, periodSummary, periodsUntil, salaryCycles } from '../src/domain/cycles'
import { flowCalendar } from '../src/domain/plan'
import { savingsCapacity } from '../src/domain/queries'
import { decodeBackup, encodeBackup } from '../src/domain/backup'
import { DEFAULT_PLANNING, allocate, planningOf, readPlanning, splitWeights } from '../src/domain/split'
import { encodeOverrides } from '../src/domain/series'
import { emptySnapshot, novaTransacao, type Snapshot } from '../src/domain/types'
import { engine } from '../src/domain/wallet'

function snap(build: (d: Draft) => void): Snapshot {
  const d = new Draft(emptySnapshot(0), 0)
  d.s.meta.contasBancarias = ['Nubank']
  build(d)
  return d.s
}

const income = (d: Draft, descricao: string, cents: number, day: number, from: string, extra: Partial<Parameters<typeof novaTransacao>[0]> = {}) =>
  d.put('transacoes', novaTransacao({ data: from, descricao, valorCentavos: cents, categoria: 'Renda', contaOrigem: 'Nubank', tipo: 'Receita', recorrente: true, rendaPrincipal: true, diaRecorrencia: day, ...extra }))
const opening = (d: Draft, cents: number, data: string) =>
  d.put('transacoes', novaTransacao({ data, descricao: 'Saldo inicial', valorCentavos: cents, categoria: 'Renda', contaOrigem: 'Nubank', tipo: 'Receita', extra: true }))
const spend = (d: Draft, descricao: string, cents: number, data: string, categoria = 'Alimentação') =>
  d.put('transacoes', novaTransacao({ data, descricao, valorCentavos: cents, categoria, contaOrigem: 'Nubank' }))
const contributionOf = (d: Draft, goalId: number, cents: number, data: string) => contribute(d, goalId, cents, 'Nubank', data)
const goal = (d: Draft, nome: string, alvo: number, prazo: string, guardado = 0) =>
  d.put('objetivos', { id: 0, tipo: 'meta', nome, valorAlvoCentavos: alvo, valorGuardadoCentavos: guardado, prazo, prioridade: 1, descricao: '', concluidoEm: null, aporteMensalCentavos: 0, rev: 0 })

/** Duas rendas principais por mês (dia 15 e dia 30): o salário de 30/12 paga o ciclo de 30/12 a 14/01. */
const TODAY = '2027-01-05'
const base = snap((d) => {
  opening(d, 100_000, '2026-12-01')
  income(d, 'Salário', 400_000, 30, '2026-11-30')
  income(d, 'Adiantamento', 200_000, 15, '2026-11-15')
  addBill(d, { nome: 'Cartão de luz', valorCentavos: 30_000, vencimento: '2027-01-12', tipo: 'a_pagar' })
  addBill(d, { nome: 'Internet', valorCentavos: 10_000, vencimento: '2027-01-20', tipo: 'a_pagar' })
  spend(d, 'Mercado', 25_000, '2027-01-02')
})

describe('ciclos salariais', () => {
  it('saem das receitas principais e atravessam o mês: a conta de 12/01 é do ciclo de 30/12', () => {
    const cycles = salaryCycles(base, TODAY, 1, 2)
    const cur = cycles.find((c) => c.status === 'atual')!
    expect([cur.from, cur.to]).toEqual(['2026-12-30', '2027-01-14'])
    expect(cur.income?.descricao).toBe('Salário')
    expect(cycles.map((c) => c.from)).toEqual(['2026-12-15', '2026-12-30', '2027-01-15', '2027-01-30'])
    const sum = periodSummary(base, TODAY, cur)
    const names = sum.groups.flatMap((g) => g.lines.map((l) => l.m.descricao))
    expect(names).toContain('Cartão de luz')
    expect(names).not.toContain('Internet')
    expect(sum.pending.map((m) => m.descricao)).toEqual(['Cartão de luz'])
    // No mês-calendário, a mesma conta é de janeiro (e a renda de 30/12 é de dezembro).
    const [dez, jan] = periodSummaries(base, TODAY, calendarMonths(TODAY, 1, 0))
    expect(dez.groups.flatMap((g) => g.lines.map((l) => l.m.descricao))).not.toContain('Cartão de luz')
    expect(jan.billsCents).toBe(40_000)
  })

  it('o saldo inicial do cadastro não é receita; o ciclo começa com o saldo da véspera', () => {
    const dec = salaryCycles(base, '2026-12-05', 0, 0)[0]
    expect([dec.from, dec.to]).toEqual(['2026-11-30', '2026-12-14'])
    const sum = periodSummary(base, '2026-12-05', dec)
    expect(sum.incomeCents).toBe(400_000)
    expect(sum.adjustCents).toBe(100_000)
    expect(isOpeningBalance(base.transacoes.find((t) => t.descricao === 'Saldo inicial')!)).toBe(true)
  })

  it('a soma de cada período bate com o calendário e o fim de um é o começo do outro', () => {
    const cycles = salaryCycles(base, TODAY, 2, 3)
    const sums = periodSummaries(base, TODAY, cycles)
    for (const s of sums) {
      expect(s.closingCents).toBe(s.openingCents + s.incomeCents + s.adjustCents - s.billsCents - s.spentCents - s.goalsRegisteredCents)
      const cal = flowCalendar(base, TODAY, s.period.to.slice(0, 7) as `${number}-${number}`)
      expect(cal.days.find((d) => d.date === s.period.to)!.balanceCents).toBe(s.closingCents)
    }
    for (let i = 1; i < sums.length; i++) expect(sums[i].openingCents).toBe(sums[i - 1].closingCents)
  })

  it('provisionado, projetado e disponível do ciclo atual sem desconto duplo', () => {
    const cur = salaryCycles(base, TODAY, 0, 0)[0]
    const s = periodSummary(base, TODAY, cur)
    const p = project(...engine(base), TODAY, cur.to)
    // saldo de hoje + entradas previstas − provisionado − aportes agendados = projetado
    expect(p.accountCents + s.incomePendingCents - s.committedCents - s.goalsScheduledPendingCents).toBe(s.closingCents)
    expect(s.committedCents).toBe(30_000)
    expect(s.closingCents).toBe(balanceOn(p, cur.to))
    expect(s.lowest).toEqual(p.lowest)
    expect(s.availableCents).toBe(Math.max(0, p.lowest.cents - base.meta.margemCentavos - s.goalsPendingCents))
  })

  it('a mudança da data do recebimento move o ciclo', () => {
    const moved = snap((d) => {
      income(d, 'Salário', 400_000, 30, '2026-11-30', { excecoes: encodeOverrides([{ mes: '2026-12', data: '2026-12-23' }]) })
      income(d, 'Adiantamento', 200_000, 15, '2026-11-15')
    })
    const cur = salaryCycles(moved, TODAY, 0, 0)[0]
    expect([cur.from, cur.to]).toEqual(['2026-12-23', '2027-01-14'])
  })

  it('sem renda principal não há ciclo; os períodos à frente viram meses', () => {
    const s = snap((d) => spend(d, 'Mercado', 10_000, '2027-01-02'))
    expect(salaryCycles(s, TODAY)).toEqual([])
    expect(payEvents(s, '2026-01-01', '2027-12-31')).toEqual([])
    expect(periodsUntil(s, TODAY, '2027-03-31').map((p) => p.kind)).toEqual(['mes', 'mes', 'mes'])
  })

  it('antes da primeira renda, o ciclo atual vai de hoje até a véspera dela', () => {
    const s = snap((d) => income(d, 'Salário', 400_000, 10, '2027-01-10'))
    const [first, next] = salaryCycles(s, TODAY, 0, 1)
    expect([first.from, first.to, first.income]).toEqual([TODAY, '2027-01-09', null])
    expect(next.from).toBe('2027-01-10')
  })

  it('compra parcelada: cada fatura cai no ciclo do vencimento', () => {
    const s = snap((d) => {
      income(d, 'Salário', 500_000, 5, '2026-11-05')
      saveCard(d, { nome: 'Roxinho', diaFechamento: 1, diaVencimento: 8, final: null })
      addCardPurchase(d, { cartao: 'Roxinho', valorCentavos: 90_000, parcelas: 3, data: '2027-01-03', descricao: 'Geladeira', categoria: 'Casa' })
    })
    const sums = periodSummaries(s, TODAY, salaryCycles(s, TODAY, 0, 3))
    const invoices = sums.map((x) => x.groups.flatMap((g) => g.lines).filter((l) => l.kind === 'fatura').reduce((a, l) => a - l.m.cents, 0))
    // Comprada em 03/01 com fechamento no dia 1: a primeira parcela fecha em 01/02 e vence em 08/02.
    expect(invoices).toEqual([0, 30_000, 30_000, 30_000])
    expect(sums[1].billsCents).toBe(30_000)
  })
})

describe('metas no período', () => {
  it('o valor do mês vai para o recebimento do mês; o aporte lançado abate e não entra de novo no projetado', () => {
    const s = snap((d) => {
      opening(d, 300_000, '2026-12-01')
      income(d, 'Salário', 500_000, 5, '2026-11-05')
      const g = goal(d, 'Viagem', 1_200_000, '2027-12-01')
      contributionOf(d, g.id, 40_000, '2027-01-08')
    })
    const cur = salaryCycles(s, TODAY, 0, 0)[0]
    expect([cur.from, cur.to]).toEqual(['2027-01-05', '2027-02-04'])
    const sum = periodSummary(s, TODAY, cur)
    // 12.000 em 11 meses (janeiro a novembro) = 1.090,91 por mês, todo no único recebimento de janeiro.
    const monthly = Math.ceil(1_200_000 / 11)
    expect(sum.goals[0]).toMatchObject({ monthlyCents: monthly, askCents: monthly, registeredCents: 40_000, pendingCents: monthly - 40_000 })
    expect(sum.goalsPendingCents).toBe(monthly - 40_000)
    expect(sum.goalsScheduledPendingCents).toBe(40_000)
    expect(sum.closingCents).toBe(sum.openingCents + 500_000 - 40_000)
    expect(sum.availableCents).toBe(Math.max(0, sum.lowest!.cents - s.meta.margemCentavos - sum.goalsPendingCents))
    // O aporte entra no guardado e mesmo assim o valor do mês não muda (só o que falta separar).
    expect(s.objetivos[0].valorGuardadoCentavos).toBe(40_000)
  })

  it('não usa a estimativa do dia a dia: histórico de gastos não muda o ciclo', () => {
    const s = snap((d) => {
      income(d, 'Salário', 500_000, 5, '2026-09-05')
      for (const m of ['2026-10', '2026-11', '2026-12']) spend(d, 'Mercado', 150_000, `${m}-10`)
    })
    const cur = salaryCycles(s, TODAY, 0, 0)[0]
    const sum = periodSummary(s, TODAY, cur)
    expect(sum.closingCents).toBe(balanceOn(project(...engine(s), TODAY, cur.to), cur.to))
    expect(sum.spentCents).toBe(0)
  })

  it('capacidade de poupança antes dos gastos variáveis: o histórico do dia a dia não desconta, o gasto lançado sim', () => {
    const plain = snap((d) => { income(d, 'Salário', 500_000, 5, '2026-09-05') })
    const busy = snap((d) => {
      income(d, 'Salário', 500_000, 5, '2026-09-05')
      for (const m of ['2026-10', '2026-11', '2026-12']) spend(d, 'Mercado', 150_000, `${m}-10`)
    })
    expect(savingsCapacity(busy, TODAY, null).porMesCents).toBe(savingsCapacity(plain, TODAY, null).porMesCents)
    expect(savingsCapacity(busy, TODAY, null).estimativaMensalCents).toBe(150_000)
    // Um gasto já lançado para fevereiro entra.
    const booked = snap((d) => { income(d, 'Salário', 500_000, 5, '2026-09-05'); spend(d, 'Geladeira', 60_000, '2027-02-10') })
    expect(savingsCapacity(booked, TODAY, null).porMesCents).toBe(savingsCapacity(plain, TODAY, null).porMesCents - 10_000)
  })
})

/** Salário dividido (adiantamento dia 15 e saldo dia 30): a regra de divisão dos aportes. */
describe('metas divididas pelos recebimentos', () => {
  const split = (modo: 'automatico' | 'unico' | 'personalizado', extra: { recebimento?: number; partes?: number[] } = {}, build?: (d: Draft, goalId: number) => void) => snap((d) => {
    opening(d, 500_000, '2026-11-01')
    income(d, 'Salário', 400_000, 30, '2026-11-30')
    income(d, 'Adiantamento', 200_000, 15, '2026-11-15')
    const g = goal(d, 'Reserva', 1_100_000, '2027-12-01')
    d.s.meta.planejamento = { aportes: { modo, recebimento: extra.recebimento ?? 0, partes: extra.partes ?? [] }, metasNaCompra: 'proteger' }
    build?.(d, g.id)
  })
  const shares = (s: Snapshot) => {
    const cycles = salaryCycles(s, TODAY, 1, 4)
    return periodSummaries(s, TODAY, cycles).map((x) => ({ from: x.period.from, ref: x.period.income?.ref, g: x.goals[0] }))
  }
  // O ciclo de hoje começou em 30/12 (salário de dezembro): o plano conta de dezembro a novembro, 12 meses.
  const monthly = Math.ceil(1_100_000 / 12)

  it('automática: na proporção de cada recebimento (1/3 no adiantamento, 2/3 no salário), e o mês soma o valor mensal', () => {
    const list = shares(split('automatico'))
    const jan = list.filter((x) => x.ref === '2027-01')
    expect(jan.map((x) => x.from)).toEqual(['2027-01-15', '2027-01-30'])
    expect(jan.reduce((a, x) => a + x.g.askCents, 0)).toBe(monthly)
    expect(jan[0].g.askCents).toBe(Math.round(monthly / 3))
    // O ciclo que atravessa o mês (30/12 a 14/01) leva a parte de dezembro do salário de 30/12.
    const cur = list.find((x) => x.from === '2026-12-30')!
    expect(cur.g.askCents).toBe(monthly - Math.round(monthly / 3))
    // O ciclo de 15/12 já passou: não há o que separar nele.
    expect(list.find((x) => x.from === '2026-12-15')?.g?.pendingCents ?? 0).toBe(0)
  })

  it('um recebimento só: o valor inteiro no salário (2º do mês), nada no adiantamento', () => {
    const list = shares(split('unico', { recebimento: 1 }))
    expect(list.filter((x) => x.ref === '2027-01').map((x) => x.g?.askCents ?? 0)).toEqual([0, monthly])
    expect(list.find((x) => x.from === '2026-12-30')!.g.askCents).toBe(monthly)
    // Pedir o 3º num mês com dois cai no último.
    expect(shares(split('unico', { recebimento: 2 })).filter((x) => x.ref === '2027-01').map((x) => x.g?.askCents ?? 0)).toEqual([0, monthly])
  })

  it('personalizada: os percentuais na ordem dos recebimentos, somando o valor mensal ao centavo', () => {
    const list = shares(split('personalizado', { partes: [70, 30] }))
    const jan = list.filter((x) => x.ref === '2027-01').map((x) => x.g.askCents)
    expect(jan[0] + jan[1]).toBe(monthly)
    expect(jan[0]).toBe(Math.round(monthly * 0.7))
  })

  it('aporte parcial: o que faltou no ciclo que passou vai para o próximo do mesmo mês; o que sobrou abate', () => {
    const LATE = '2027-01-20'
    const partial = split('automatico', {}, (d, id) => contributionOf(d, id, 10_000, '2027-01-16'))
    const at = (s: Snapshot) => periodSummaries(s, LATE, salaryCycles(s, LATE, 1, 2)).map((x) => [x.period.from, x.goals[0]] as const)
    // Hoje é 20/01: o ciclo de 15/01 é o atual e o plano conta de janeiro (11 meses).
    const cur = at(partial).find(([f]) => f === '2027-01-15')![1]
    expect(cur.registeredCents).toBe(10_000)
    const plan = Math.ceil(1_100_000 / 11)
    expect(cur.askCents).toBe(Math.round(plan / 3))
    expect(cur.pendingCents).toBe(cur.askCents - 10_000)
    // Guardar a mais no ciclo de 15/01 abate do de 30/01 (mesmo mês).
    const over = split('automatico', {}, (d, id) => contributionOf(d, id, plan, '2027-01-16'))
    const list = at(over)
    const next = list.find(([f]) => f === '2027-01-30')![1]
    expect(next.carryCents).toBe(-(plan - Math.round(plan / 3)))
    expect(next.pendingCents).toBe(0)
    expect(list.find(([f]) => f === '2027-01-15')![1].pendingCents).toBe(0)
  })

  it('aporte que faltou num ciclo já encerrado passa para o seguinte do mesmo mês', () => {
    // 05/02: o ciclo de 30/01 (de janeiro) é o atual; o de 15/01 passou sem aporte.
    const s = split('automatico')
    const day = '2027-01-31'
    const list = periodSummaries(s, day, salaryCycles(s, day, 1, 1))
    const cur = list.find((x) => x.period.from === '2027-01-30')!.goals[0]
    const plan = list.find((x) => x.period.from === '2027-01-30')!.goals[0].monthlyCents
    expect(cur.carryCents).toBe(Math.round(plan / 3))
    expect(cur.pendingCents).toBe(plan)
  })

  it('mudança de data do salário: os ciclos acompanham e o mês continua somando o valor mensal', () => {
    // O salário de janeiro foi antecipado de 30/01 para 25/01.
    const s = split('automatico', {}, (d) => {
      const sal = d.s.transacoes.find((t) => t.descricao === 'Salário')!
      d.put('transacoes', { ...sal, excecoes: encodeOverrides([{ mes: '2027-01', data: '2027-01-25' }]) })
    })
    const list = shares(s)
    const jan = list.filter((x) => x.ref === '2027-01')
    expect(jan.map((x) => x.from)).toEqual(['2027-01-15', '2027-01-25'])
    expect(jan.reduce((a, x) => a + x.g.askCents, 0)).toBe(monthly)
    const cycles = salaryCycles(s, TODAY, 1, 4)
    expect(cycles.find((c) => c.from === '2027-01-25')?.to).toBe('2027-02-14')
  })

  it('o resumo do mês-calendário pede o valor mensal inteiro, menos o lançado no mês', () => {
    const s = split('automatico', {}, (d, id) => contributionOf(d, id, 20_000, '2027-01-03'))
    const [jan] = periodSummaries(s, TODAY, calendarMonths(TODAY, 0, 0))
    // No mês, o plano conta de janeiro: 11.000 em 11 meses (o aporte de 03/01 volta para a conta).
    expect(jan.goals[0]).toMatchObject({ askCents: 100_000, registeredCents: 20_000, pendingCents: 80_000 })
  })
})

describe('backup do planejamento', () => {
  it('a divisão dos aportes vai e volta no backup; backup sem ela abre com o padrão e não ganha a chave', () => {
    const s = snap((d) => {
      income(d, 'Salário', 400_000, 30, '2026-11-30')
      d.s.meta.planejamento = { aportes: { modo: 'personalizado', recebimento: 0, partes: [30, 70] }, metasNaCompra: 'flexivel' }
    })
    const back = decodeBackup(encodeBackup(s, 0), 'b.json', 0).snapshot
    expect(planningOf(back.meta)).toEqual(s.meta.planejamento)
    const plain = snap((d) => income(d, 'Salário', 400_000, 30, '2026-11-30'))
    const text = encodeBackup(plain, 0)
    expect(JSON.parse(text).web.planejamento).toBeUndefined()
    expect(planningOf(decodeBackup(text, 'b.json', 0).snapshot.meta)).toEqual(DEFAULT_PLANNING)
    // Valor estragado de outro aparelho cai no padrão do que não presta.
    expect(readPlanning({ aportes: { modo: 'x', partes: ['a', -1, 40] }, metasNaCompra: 1 })).toEqual({ aportes: { modo: 'automatico', recebimento: 0, partes: [40] }, metasNaCompra: 'proteger' })
  })

  it('a divisão soma o total ao centavo, em qualquer peso', () => {
    expect(allocate(100_001, [1, 1, 1]).reduce((a, x) => a + x, 0)).toBe(100_001)
    expect(allocate(1000, [0, 3, 1])).toEqual([0, 750, 250])
    expect(splitWeights({ aportes: { modo: 'personalizado', recebimento: 0, partes: [20, 30, 50] }, metasNaCompra: 'proteger' }, [100, 100])).toEqual([20, 80])
    expect(splitWeights({ aportes: { modo: 'automatico', recebimento: 0, partes: [] }, metasNaCompra: 'proteger' }, [0, 0])).toEqual([1, 1])
  })
})
