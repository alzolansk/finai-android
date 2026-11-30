/**
 * Início (Fase 5 do iOS): gráfico por período, visão do ano, próximos compromissos, conta fixa,
 * coach, fechamento do mês e "Para você saber" com dispensa que não volta (só se piorar).
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { addBill, makeRecurring, payBill } from '../src/data/commands'
import { Draft, newId, runAction } from '../src/data/draft'
import { decodeBackup, encodeBackup } from '../src/domain/backup'
import { freeToSpend, monthCashFlow, monthTotals } from '../src/domain/cashflow'
import {
  avisosOf, categoryTrends, dismissInbox, fixedSuggestions, homeBalances, homeCoach, homeWeek, inboxItems, monthClosing, periodFlow,
  visibleInbox, withAvisos, yearExtremes, yearHeadline, yearOverview, type InboxInput,
} from '../src/domain/home'
import { brl0 } from '../src/domain/money'
import { emptySnapshot, novaTransacao, type Snapshot, type Transacao } from '../src/domain/types'
import { engine } from '../src/domain/wallet'

const TODAY = '2026-04-15'

function snap(build: (d: Draft) => void): Snapshot {
  const d = new Draft(emptySnapshot(0), 0)
  d.s.meta.contasBancarias = ['Nubank']
  build(d)
  return d.s
}

const salary = (d: Draft, from = '2026-01-05') =>
  d.put('transacoes', novaTransacao({ data: from, descricao: 'Salário', valorCentavos: 500_000, categoria: 'Renda', contaOrigem: 'Nubank', tipo: 'Receita', recorrente: true, rendaPrincipal: true, diaRecorrencia: 5 }))
const spend = (d: Draft, data: string, descricao: string, cents: number, categoria = 'Alimentação', extra: Partial<Transacao> = {}) =>
  d.put('transacoes', novaTransacao({ data, descricao, valorCentavos: cents, categoria, contaOrigem: 'Nubank', ...extra }))

const input = (s: Snapshot, today = TODAY): InboxInput => ({
  free: freeToSpend(...engine(s), today, s.meta.margemCentavos), limits: new Map(), coach: null, closing: null,
})

describe('dinheiro em reais inteiros', () => {
  it('arredonda como o formatBrl0 do Android', () => {
    expect(brl0(123_456)).toBe('R$ 1.235')
    expect(brl0(-5_049)).toBe('− R$ 50')
    expect(brl0(0)).toBe('R$ 0')
  })
})

describe('visão do ano', () => {
  const s = snap((d) => {
    salary(d)
    spend(d, '2026-01-10', 'Aluguel', 200_000, 'Moradia')
    spend(d, '2026-02-10', 'Aluguel', 200_000, 'Moradia')
    spend(d, '2026-02-20', 'Viagem', 400_000, 'Lazer')
    spend(d, '2026-03-10', 'Aluguel', 200_000, 'Moradia')
    spend(d, '2026-04-10', 'Aluguel', 200_000, 'Moradia')
  })

  it('cada mês vem do fluxo do mês, o de hoje é parcial e não entra no total', () => {
    const y = yearOverview(s, 2026, TODAY)
    expect(y.months.map((m) => [m.month, m.inCents, m.outCents, m.partial])).toEqual([
      ['2026-01', 500_000, 200_000, false], ['2026-02', 500_000, 600_000, false],
      ['2026-03', 500_000, 200_000, false], ['2026-04', 500_000, 200_000, true],
    ])
    for (const m of y.months) {
      const t = monthTotals(monthCashFlow(s.contas, s.transacoes, s.dividas, m.month, TODAY))
      expect([m.inCents, m.outCents]).toEqual([t.entraCents, t.saiCents])
    }
    expect(y.closedMonths).toBe(3)
    expect(y.leftCents).toBe(500_000)
    expect(y.best?.month).toBe('2026-01')
    expect(y.worst?.month).toBe('2026-02')
    expect(yearHeadline(y)).toBe('Sobraram R$ 5.000 em 3 meses fechados.')
    expect(yearExtremes(y)).toBe('Melhor mês: janeiro (R$ 3.000). Mais apertado: fevereiro (−R$ 1.000).')
  })

  it('meses vazios antes do primeiro movimento ficam de fora', () => {
    const late = snap((d) => salary(d, '2026-03-05'))
    expect(yearOverview(late, 2026, TODAY).months.map((m) => m.month)).toEqual(['2026-03', '2026-04'])
    expect(yearOverview(emptySnapshot(0), 2026, TODAY).isEmpty).toBe(true)
  })

  it('categoria que mudou: R$ 50 por mês e 20% a mais ou a menos que os três meses anteriores', () => {
    const t = snap((d) => {
      for (const m of ['2025-10', '2025-11', '2025-12']) spend(d, `${m}-12`, 'Mercado', 30_000)
      for (const m of ['2026-01', '2026-02', '2026-03']) spend(d, `${m}-12`, 'Mercado', 60_000)
      for (const m of ['2025-10', '2025-11', '2025-12', '2026-01', '2026-02', '2026-03']) spend(d, `${m}-15`, 'Uber', 10_000, 'Transporte')
    })
    expect(categoryTrends(t.transacoes, '2026-04')).toEqual([
      { categoria: 'Alimentação', recentMonthlyCents: 60_000, previousMonthlyCents: 30_000, diffCents: 30_000 },
    ])
  })
})

describe('gráfico do Início por período', () => {
  const s = snap((d) => {
    salary(d)
    spend(d, '2026-04-09', 'Mercado', 10_000)
    spend(d, '2026-04-14', 'Padaria', 2_000)
    spend(d, '2026-04-20', 'Internet', 9_000, 'Serviços', { recorrente: true })
    d.put('transacoes', novaTransacao({ data: '2026-04-12', descricao: 'Para a poupança', valorCentavos: 50_000, categoria: 'Transferência', contaOrigem: 'Nubank', tipo: 'Transferencia', contaDestino: 'Inter' }))
  })

  it('semana: só o que já aconteceu nos últimos 7 dias, transferência entre contas não entra', () => {
    const w = periodFlow(s, 'Semana', TODAY)
    expect(w.bars.map((b) => b.key)).toEqual(['2026-04-09', '2026-04-10', '2026-04-11', '2026-04-12', '2026-04-13', '2026-04-14', '2026-04-15'])
    expect([w.inCents, w.outCents, w.leftCents]).toEqual([0, 12_000, -12_000])
  })

  it('mês: por semana do mês, com o previsto até o fim dele', () => {
    const m = periodFlow(s, 'Mês', TODAY)
    expect(m.bars.map((b) => [b.label, b.inCents, b.outCents, b.partial])).toEqual([
      ['1–7', 500_000, 0, false], ['8–14', 0, 12_000, false], ['15–21', 0, 9_000, true], ['22–28', 0, 0, true], ['29–30', 0, 0, true],
    ])
    expect(m.partial).toBe(true)
  })

  it('3 meses e ano somam o fluxo de cada mês', () => {
    const q = periodFlow(s, '3 meses', TODAY)
    expect(q.bars.map((b) => b.key)).toEqual(['2026-02', '2026-03', '2026-04'])
    expect(q.outCents).toBe(9_000 + 12_000)
    const y = periodFlow(s, 'Ano', TODAY)
    expect(y.bars).toHaveLength(4)
    expect(y.year?.months).toHaveLength(4)
    expect(y.inCents).toBe(2_000_000)
  })
})

describe('saldo hoje, menor saldo e depois do salário', () => {
  it('depois do salário é o saldo no dia da renda; a estimativa fica à parte', () => {
    const s = snap((d) => {
      salary(d)
      spend(d, '2026-04-20', 'Internet', 10_000, 'Serviços', { recorrente: true })
      for (const m of ['2026-01', '2026-02', '2026-03']) spend(d, `${m}-18`, 'Mercado', 60_000)
    })
    const free = freeToSpend(...engine(s), TODAY, s.meta.margemCentavos)!
    const b = homeBalances(s, free)
    expect(b.todayCents).toBe(free.accountCents)
    expect(b.lowest).toEqual(free.lowest)
    expect(b.afterIncome.date).toBe('2026-05-05')
    expect(b.afterIncome.cents).toBe(free.lowest.cents + 500_000)
    expect(b.billsCents).toBe(10_000)
    expect(b.estimate?.monthlyCents).toBe(60_000)
    expect(b.estimate!.lowestCents).toBeLessThan(free.lowest.cents)
  })
})

describe('próximos compromissos', () => {
  it('7 dias pela data de vencimento; conta paga continua para reabrir', () => {
    let s = snap((d) => salary(d))
    let ids: number[] = []
    const r = runAction(s, { id: newId(), tipo: 't', resumo: 't', origem: 'tela', run: (d) => {
      ids = [
        addBill(d, { nome: 'Luz', valorCentavos: 15_000, vencimento: '2026-04-18', tipo: 'a_pagar' }).id,
        addBill(d, { nome: 'Água', valorCentavos: 8_000, vencimento: '2026-04-17', tipo: 'a_pagar' }).id,
        addBill(d, { nome: 'Condomínio', valorCentavos: 50_000, vencimento: '2026-04-30', tipo: 'a_pagar' }).id,
      ]
    } }, 0)
    s = r.snapshot
    s = runAction(s, { id: newId(), tipo: 't', resumo: 't', origem: 'tela', run: (d) => payBill(d, ids[0], TODAY) }, 0).snapshot
    const week = homeWeek(s, TODAY)
    expect(week.map((m) => [m.date, m.descricao, m.status])).toEqual([['2026-04-17', 'Água', 'Previsto'], ['2026-04-18', 'Luz', 'Pago']])
  })
})

describe('sugestão de conta fixa', () => {
  it('mesmo lugar uma vez por mês em 3 dos últimos 4 meses, valor e dia parecidos', () => {
    const s = snap((d) => {
      spend(d, '2026-01-10', 'Academia Fit', 9_990, 'Saúde')
      spend(d, '2026-02-11', 'Academia Fit', 9_990, 'Saúde')
      spend(d, '2026-03-09', 'Academia Fit', 10_490, 'Saúde')
      // Hábito, não conta: várias vezes no mesmo mês.
      for (const day of ['02', '09', '16']) spend(d, `2026-03-${day}`, 'Padaria Sol', 2_000)
      spend(d, '2026-01-05', 'Padaria Sol', 2_000)
      spend(d, '2026-02-05', 'Padaria Sol', 2_000)
    })
    const list = fixedSuggestions(s, TODAY)
    expect(list.map((c) => [c.name, c.cents, c.monthsSeen, c.latest.data])).toEqual([['Academia Fit', 9_990, 3, '2026-03-09']])
  })

  it('o que já é recorrente não é sugerido', () => {
    const s = snap((d) => {
      for (const m of ['01', '02', '03']) spend(d, `2026-${m}-10`, 'Academia Fit', 9_990, 'Saúde')
      spend(d, '2026-04-10', 'Academia Fit', 9_990, 'Saúde', { recorrente: true })
    })
    expect(fixedSuggestions(s, TODAY)).toEqual([])
  })
})

describe('coach do Início', () => {
  const s = snap((d) => {
    for (const m of ['01', '02', '03']) spend(d, `2026-${m}-08`, 'iFood', 10_000)
    spend(d, '2026-04-03', 'iFood', 10_000)
    spend(d, '2026-04-10', 'iFood', 10_000)
  })

  it('acima de 1,6 vez a média dos três meses anteriores', () => {
    const p = homeCoach(s.transacoes, TODAY)
    expect(p?.id).toBe('coach:v2:estabelecimento:ifood')
    expect(p?.title).toBe('iFood: R$ 200 em 15 dias.')
    expect(p?.detail).toBe('Nos últimos 3 meses, a média era R$ 100 por mês. No ritmo atual, este mês chega a cerca de R$ 400.')
  })

  it('dispensado não volta (cai para a categoria, depois some)', () => {
    expect(homeCoach(s.transacoes, TODAY, new Set(['coach:v2:estabelecimento:ifood']))?.id).toBe('coach:v2:categoria:Alimentação')
    expect(homeCoach(s.transacoes, TODAY, new Set(['coach:v2:estabelecimento:ifood', 'coach:v2:categoria:Alimentação']))).toBeNull()
  })
})

describe('fechamento do mês', () => {
  const s = snap((d) => {
    salary(d)
    for (const m of ['01', '02']) spend(d, `2026-${m}-12`, 'Conta de luz', 15_000, 'Moradia')
    spend(d, '2026-01-20', 'Mercado', 50_000)
    spend(d, '2026-02-20', 'Mercado', 50_000)
    spend(d, '2026-03-20', 'Mercado', 90_000)
  })

  it('entrou, saiu, sobrou, a maior diferença e a cobrança que não veio', () => {
    const c = monthClosing(s, '2026-04-03')
    expect([c.month, c.inCents, c.outCents, c.leftCents]).toEqual(['2026-03', 500_000, 90_000, 410_000])
    expect(c.averageLeftCents).toBe(435_000)
    expect(c.diffs[0]).toEqual({ categoria: 'Alimentação', cents: 90_000, averageCents: 50_000, diffCents: 40_000 })
    expect(c.missing).toEqual([{ name: 'Conta de luz', cents: 15_000, categoria: 'Moradia' }])
  })

  it('aparece no "Para você saber" só do dia 1 ao 7', () => {
    const at = (today: string) => inboxItems(s, today, { ...input(s, today), closing: monthClosing(s, today) }).filter((i) => i.kind === 'fechamento')
    expect(at('2026-04-07').map((i) => i.id)).toEqual(['fechamento-2026-03'])
    expect(at('2026-04-08')).toEqual([])
  })
})

describe('"Para você saber": dispensado não volta', () => {
  function withBill(cents: number) {
    return runAction(snap((d) => salary(d)), { id: newId(), tipo: 't', resumo: 't', origem: 'tela', run: (d) => {
      addBill(d, { nome: 'Luz', valorCentavos: cents, vencimento: '2026-04-17', tipo: 'a_pagar' })
    } }, 0).snapshot
  }

  it('conta vencendo em até 3 dias pede ação; dispensada some; com valor 20% maior, volta', () => {
    const s = withBill(15_000)
    const items = inboxItems(s, TODAY, input(s))
    const luz = items.find((i) => i.kind === 'conta')!
    expect(luz).toMatchObject({ id: 'conta-1-2026-04', title: 'Luz · 17/04', group: 'act', valueCents: 15_000, level: 0 })
    const avisos = dismissInbox([], luz, TODAY)
    expect(avisos).toEqual([{ id: 'conta-1-2026-04', tipo: 'conta:0', estado: 'dispensado', valorRef: 15_000, vistoEm: TODAY, resolvidoEm: null, dispensadoEm: TODAY, adiadoAte: null }])
    expect(visibleInbox(items, avisos, TODAY).some((i) => i.id === luz.id)).toBe(false)
    // Mesma conta, valor 10% maior: continua dispensada.
    const s2 = withBill(16_500)
    expect(visibleInbox(inboxItems(s2, TODAY, input(s2)), avisos, TODAY).some((i) => i.id === luz.id)).toBe(false)
    // 30% maior: piorou, volta.
    const s3 = withBill(19_500)
    expect(visibleInbox(inboxItems(s3, TODAY, input(s3)), avisos, TODAY).some((i) => i.id === luz.id)).toBe(true)
    // Atrasou: subiu de etapa, volta.
    expect(visibleInbox(inboxItems(s, '2026-04-20', input(s, '2026-04-20')), avisos, '2026-04-20').find((i) => i.id === luz.id)?.title).toBe('Luz está atrasada')
  })

  it('conta fixa recusada não volta nem com valor diferente', () => {
    const s = snap((d) => { for (const m of ['01', '02', '03']) spend(d, `2026-${m}-10`, 'Academia Fit', 9_990, 'Saúde') })
    const fixo = inboxItems(s, TODAY, input(s)).find((i) => i.kind === 'fixo')!
    expect(fixo.id).toBe('fixo-academia fit')
    const avisos = dismissInbox([], fixo, TODAY)
    expect(visibleInbox([{ ...fixo, valueCents: 50_000 }], avisos, TODAY)).toEqual([])
  })

  it('limite: passou, vai passar no ritmo do mês ou chegou a 90%', () => {
    const s = snap((d) => {
      spend(d, '2026-04-02', 'Mercado', 45_000)
      spend(d, '2026-04-05', 'Cinema', 3_000, 'Lazer')
    })
    const limits = new Map([['Alimentação', 50_000], ['Lazer', 20_000]])
    const items = inboxItems(s, TODAY, { ...input(s), limits })
    expect(items.filter((i) => i.kind === 'limite').map((i) => [i.id, i.title, i.level])).toEqual([
      ['limite-Alimentação-2026-04', 'Alimentação perto do limite', 0],
    ])
  })

  it('falta prevista pede ação e vem primeiro', () => {
    const s = runAction(snap((d) => salary(d, '2026-04-05')), { id: newId(), tipo: 't', resumo: 't', origem: 'tela', run: (d) => {
      addBill(d, { nome: 'Aluguel', valorCentavos: 900_000, vencimento: '2026-04-25', tipo: 'a_pagar' })
    } }, 0).snapshot
    const items = inboxItems(s, TODAY, input(s))
    expect(items[0]).toMatchObject({ kind: 'falta', group: 'act', id: 'falta-2026-05-05' })
  })

  it('a dispensa vai no backup no formato do Android e volta igual', () => {
    const s = withBill(15_000)
    const luz = inboxItems(s, TODAY, input(s)).find((i) => i.kind === 'conta')!
    s.meta.preservado = withAvisos(s, dismissInbox(avisosOf(s), luz, TODAY))
    const json = JSON.parse(encodeBackup(s, 0))
    expect(json.avisos).toEqual([{ id: 'conta-1-2026-04', tipo: 'conta:0', estado: 'dispensado', valorRef: 15_000, vistoEm: TODAY, resolvidoEm: null, dispensadoEm: TODAY, adiadoAte: null }])
    const back = decodeBackup(JSON.stringify(json), 'b.json', 0).snapshot
    expect(avisosOf(back)).toEqual(avisosOf(s))
  })
})

describe('cenários do Android (golden)', () => {
  const dir = join(__dirname, 'golden')
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
    const g = JSON.parse(readFileSync(join(dir, file), 'utf8'))
    it(`${g.name}: visão do ano igual à do Android`, () => {
      const { snapshot: s } = decodeBackup(g.backup, file, 0)
      const y = yearOverview(s, Number(g.today.slice(0, 4)), g.today)
      const e = g.expected.yearOverview
      // Os cenários gerados antes da Fase 5 não trazem a visão do ano (regerar com o Gradle).
      if (!e) return expect(y.months.every((m) => Number.isSafeInteger(m.inCents))).toBe(true)
      expect(y.months.map((m) => [m.month, m.inCents, m.outCents, m.partial])).toEqual(e.months)
      expect(y.trends.map((t) => [t.categoria, t.recentMonthlyCents, t.previousMonthlyCents])).toEqual(e.trends)
      expect(yearHeadline(y)).toBe(e.headline)
    })
  }
})

describe('tornar fixo', () => {
  it('o lançamento mais recente vira recorrente e entra na previsão dos próximos meses', () => {
    const s = snap((d) => { for (const m of ['01', '02', '03']) spend(d, `2026-${m}-10`, 'Academia Fit', 9_990, 'Saúde') })
    const c = fixedSuggestions(s, TODAY)[0]
    const after = runAction(s, { id: newId(), tipo: 't', resumo: 't', origem: 'tela', run: (d) => makeRecurring(d, c.latest.id, c.latest.rev) }, 0).snapshot
    expect(after.transacoes.find((t) => t.id === c.latest.id)?.recorrente).toBe(true)
    expect(fixedSuggestions(after, TODAY)).toEqual([])
    expect(homeWeek(after, '2026-04-08').map((m) => [m.date, m.descricao])).toEqual([['2026-04-10', 'Academia Fit']])
    expect(() => runAction(after, { id: newId(), tipo: 't', resumo: 't', origem: 'tela', run: (d) => makeRecurring(d, c.latest.id) }, 0)).toThrow('já se repete')
  })
})
