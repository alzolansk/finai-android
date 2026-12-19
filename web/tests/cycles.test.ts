/**
 * Planejar por ciclo salarial e por mês (regra nova): ciclos tirados das receitas principais,
 * atravessando meses; saldo inicial que não é receita; soma que bate com o calendário; o que as
 * metas pedem sem contar duas vezes o aporte lançado; nenhuma estimativa do dia a dia.
 */
import { describe, expect, it } from 'vitest'
import { addBill, addCardPurchase, saveCard } from '../src/data/commands'
import { Draft } from '../src/data/draft'
import { balanceOn, project } from '../src/domain/cashflow'
import { calendarMonths, isOpeningBalance, payEvents, periodSummaries, periodSummary, periodsUntil, salaryCycles } from '../src/domain/cycles'
import { flowCalendar } from '../src/domain/plan'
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
    expect(p.accountCents + s.incomePendingCents - s.provisionedCents - s.goalsScheduledPendingCents).toBe(s.closingCents)
    expect(s.provisionedCents).toBe(30_000)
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
  it('o que a meta pede sai proporcional aos dias, menos o aporte lançado; não entra no projetado', () => {
    const s = snap((d) => {
      opening(d, 300_000, '2026-12-01')
      income(d, 'Salário', 500_000, 5, '2026-11-05')
      const g = goal(d, 'Viagem', 1_200_000, '2027-12-01')
      d.put('transacoes', novaTransacao({ data: '2027-01-08', descricao: 'Aporte · Viagem', valorCentavos: 40_000, categoria: 'Metas', contaOrigem: 'Nubank', tipo: 'Transferencia', objetivoId: g.id, contaDestino: 'Viagem' }))
    })
    const cur = salaryCycles(s, TODAY, 0, 0)[0]
    expect([cur.from, cur.to]).toEqual(['2027-01-05', '2027-02-04'])
    const sum = periodSummary(s, TODAY, cur)
    // 12.000 em 11 meses ≈ 1.090,91 por mês; 27 dias de janeiro + 4 de fevereiro.
    const ask = sum.goals[0].askCents
    expect(ask).toBe(Math.round((Math.ceil(1_200_000 / 11) * 27) / 31 + (Math.ceil(1_200_000 / 11) * 4) / 28))
    expect(sum.goals[0].registeredCents).toBe(40_000)
    expect(sum.goalsPendingCents).toBe(ask - 40_000)
    expect(sum.goalsScheduledPendingCents).toBe(40_000)
    expect(sum.closingCents).toBe(sum.openingCents + 500_000 - 40_000)
    expect(sum.availableCents).toBe(Math.max(0, sum.lowest!.cents - s.meta.margemCentavos - sum.goalsPendingCents))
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
})
