/**
 * Fase 10 do iOS: dias úteis com feriados nacionais e "Minha renda" (porta do `IncomeSplitTest`
 * do Android, mais os casos do N-ésimo dia útil).
 */
import { describe, expect, it } from 'vitest'
import { Draft } from '../src/data/draft'
import { saveIncome } from '../src/data/commands'
import { decodeBackup, encodeBackup } from '../src/domain/backup'
import { findNextIncome, freeToSpend } from '../src/domain/cashflow'
import { ymAtDay } from '../src/domain/civil'
import {
  advanceCents, balanceCents, competenceReceipts, currentIncome, decodeRule, encodeRule, generateIncome, incomePart, newSplit,
  regenerateIncome, type IncomePlan, type IncomeSplit, type PayDay,
} from '../src/domain/income'
import { occurrenceFor, regularDate, transactionsInMonth } from '../src/domain/series'
import { emptySnapshot, novaTransacao, type Transacao } from '../src/domain/types'
import { bankHolidays, easter, isBusinessDay, nthBusinessDay } from '../src/domain/workdays'

describe('dias úteis', () => {
  it('Páscoa pelo algoritmo gregoriano', () => {
    expect(easter(2024)).toBe('2024-03-31')
    expect(easter(2025)).toBe('2025-04-20')
    expect(easter(2026)).toBe('2026-04-05')
    expect(easter(2027)).toBe('2027-03-28')
  })

  it('feriados bancários de 2026: fixos, Carnaval, Sexta-feira Santa e Corpus Christi', () => {
    const dates = bankHolidays(2026).map((h) => h.date)
    expect(dates).toEqual([
      '2026-01-01', '2026-02-16', '2026-02-17', '2026-04-03', '2026-04-21', '2026-05-01', '2026-06-04',
      '2026-09-07', '2026-10-12', '2026-11-02', '2026-11-15', '2026-11-20', '2026-12-25',
    ])
    // Consciência Negra só é nacional a partir de 2024.
    expect(bankHolidays(2023).some((h) => h.date === '2023-11-20')).toBe(false)
  })

  it('o 5º dia útil de dezembro de 2026 é segunda, 7/12 (planning-ios.md 4.3)', () => {
    expect(nthBusinessDay('2026-12', 5)).toBe('2026-12-07')
    expect(isBusinessDay('2026-12-05')).toBe(false) // sábado
  })

  it('pula feriado e fim de semana', () => {
    // Janeiro de 2027: 1º é feriado (sexta), 2 e 3 fim de semana → 1º dia útil é 4/1.
    expect(nthBusinessDay('2027-01', 1)).toBe('2027-01-04')
    expect(nthBusinessDay('2027-01', 5)).toBe('2027-01-08')
    // Março de 2025: Carnaval em 3 e 4/3 → 5º dia útil é 11/3 (sáb 1, dom 2, seg 3 e ter 4 de fora).
    expect(nthBusinessDay('2025-03', 1)).toBe('2025-03-05')
    expect(nthBusinessDay('2025-03', 5)).toBe('2025-03-11')
    // Setembro de 2026: 7/9 é segunda e feriado.
    expect(nthBusinessDay('2026-09', 5)).toBe('2026-09-08')
  })

  it('N fora da faixa vira o limite', () => {
    expect(nthBusinessDay('2026-12', 0)).toBe('2026-12-01')
    expect(nthBusinessDay('2026-12', 99)).toBe(nthBusinessDay('2026-12', 10))
  })
})

const total = 585_000

function template(p: Partial<Transacao> = {}): Transacao {
  return novaTransacao({
    id: 1, data: '2026-10-05', descricao: 'Salário', valorCentavos: total, categoria: 'Salário', contaOrigem: 'Itaú',
    recorrente: true, tipo: 'Receita', ...p,
  })
}

/** Grava o plano numa "tabela" em memória, dando ids novos, como o repositório faz. */
function apply(table: Transacao[], plan: Partial<IncomePlan>): Transacao[] {
  const gone = new Set((plan.delete ?? []).map((t) => t.id))
  const updates = new Map((plan.update ?? []).map((t) => [t.id, t]))
  let next = table.reduce((m, t) => Math.max(m, t.id), 0) + 1
  return [...table.filter((t) => !gone.has(t.id)).map((t) => updates.get(t.id) ?? t), ...(plan.insert ?? []).map((t) => ({ ...t, id: next++ }))]
}

const pct = (n: number): IncomeSplit => newSplit({ kind: 'pct', pct: n })
const fixed5: PayDay = { kind: 'fixo', dia: 5 }
const sum = (list: Transacao[]) => list.reduce((a, t) => a + t.valorCentavos, 0)

describe('renda dividida (porta do IncomeSplitTest)', () => {
  it('porcentagem soma o salário em centavos', () => {
    for (let p = 10; p <= 90; p += 5) {
      for (const salary of [585_000, 585_001, 100_001, 333_333, 100_000, 777_777]) {
        expect(advanceCents(pct(p), salary) + balanceCents(pct(p), salary)).toBe(salary)
      }
    }
  })

  it('arredonda meio centavo para cima', () => {
    expect(advanceCents(pct(40), 585_005)).toBe(234_002)
    expect(advanceCents(pct(10), 1_005)).toBe(101)
  })

  it('valor fixo nunca passa do total', () => {
    const s = newSplit({ kind: 'fixo', cents: 200_000 })
    expect(advanceCents(s, total)).toBe(200_000)
    expect(advanceCents(newSplit({ kind: 'fixo', cents: 500_000 }), 100_000)).toBe(100_000)
  })

  it('a regra vai e volta no texto do Android', () => {
    expect(decodeRule(encodeRule({ kind: 'pct', pct: 35 }))).toEqual({ kind: 'pct', pct: 35 })
    expect(decodeRule(encodeRule({ kind: 'fixo', cents: 150_050 }))).toEqual({ kind: 'fixo', cents: 150_050 })
    expect(decodeRule('lixo')).toBeNull()
  })

  it('entradas geradas têm competência e data de recebimento', () => {
    const rows = generateIncome(template(), total, pct(40), '2026-11', fixed5, 'g')
    const adv = rows.find((t) => incomePart(t) === 'adiantamento')!
    const bal = rows.find((t) => incomePart(t) === 'saldo')!
    expect(adv.data).toBe('2026-11-20')
    expect(bal.data).toBe('2026-12-05')
    expect(bal.competenciaDeslocamento).toBe(-1)
    expect(adv.valorCentavos + bal.valorCentavos).toBe(total)
    expect(adv.rendaPrincipal && !bal.rendaPrincipal).toBe(true)
  })

  it('o salário inteiro conta uma vez na competência', () => {
    const rows = apply([], { insert: generateIncome(template(), total, pct(40), '2026-11', fixed5, 'g') })
    expect(sum(competenceReceipts(rows, '2026-11'))).toBe(total)
    expect(sum(competenceReceipts(rows, '2026-12'))).toBe(total)
    expect(sum(transactionsInMonth(rows, '2026-11'))).toBe(234_000)
    expect(sum(transactionsInMonth(rows, '2026-12'))).toBe(351_000 + 234_000)
  })

  it('dias além do fim do mês e reabrir a configuração', () => {
    const split = newSplit({ kind: 'pct', pct: 40 }, 30, { kind: 'fixo', dia: 31 })
    const rows = apply([], { insert: generateIncome(template(), total, split, '2027-02', fixed5, 'g') })
    expect(rows[0].data).toBe('2027-02-28')
    expect(regularDate(rows[0], '2027-03')).toBe('2027-03-30')
    expect(currentIncome(rows, '2027-02-01')?.split).toEqual(split)
  })

  it('regenerar guarda o que foi pago e troca o futuro', () => {
    const today = '2026-11-25'
    const initial = apply([], { insert: generateIncome(template(), total, pct(40), '2026-11', fixed5, 'g') })
    const adv0 = initial.find((t) => incomePart(t) === 'adiantamento')!
    const after = apply(initial, regenerateIncome(initial, total, pct(50), today))
    const nov = competenceReceipts(after, '2026-11')
    expect(sum(nov)).toBe(total)
    expect(nov.find((t) => t.data === '2026-11-20')!.valorCentavos).toBe(234_000)
    expect(nov.find((t) => t.data === '2026-12-05')!.valorCentavos).toBe(351_000)
    const dec = competenceReceipts(after, '2026-12')
    expect(sum(dec)).toBe(total)
    expect(dec.find((t) => incomePart(t) === 'adiantamento')!.valorCentavos).toBe(292_500)
    expect(after.find((t) => t.id === adv0.id)!.recorrenteAte).toBe('2026-11')
  })

  it('salário integral vira duas partes a partir da próxima competência', () => {
    const today = '2026-11-12'
    const after = apply([template()], regenerateIncome([template()], total, pct(40), today))
    expect(competenceReceipts(after, '2026-11').map((t) => t.valorCentavos)).toEqual([total])
    const dec = competenceReceipts(after, '2026-12')
    expect(dec).toHaveLength(2)
    expect(sum(dec)).toBe(total)
  })

  it('voltar a integral guarda o que foi pago', () => {
    const today = '2026-11-25'
    const initial = apply([], { insert: generateIncome(template(), total, pct(40), '2026-11', fixed5, 'g') })
    const after = apply(initial, regenerateIncome(initial, total, null, today))
    expect(sum(competenceReceipts(after, '2026-11'))).toBe(total)
    expect(sum(competenceReceipts(after, '2027-01'))).toBe(total)
  })
})

describe('renda no N-ésimo dia útil', () => {
  const util5: PayDay = { kind: 'util', n: 5 }

  it('a série cai no 5º dia útil de cada mês', () => {
    const [t] = apply([], { insert: generateIncome(template(), total, null, '2026-12', util5, 'g') })
    expect(t.data).toBe('2026-12-07')
    expect(t.diaUtil).toBe(5)
    expect(t.diaRecorrencia).toBe(7) // o Android segue num dia fixo parecido
    expect(occurrenceFor(t, '2027-01')!.data).toBe('2027-01-08')
    expect(occurrenceFor(t, '2027-02')!.data).toBe('2027-02-05')
  })

  it('a próxima renda e o livre seguem o dia útil', () => {
    const [t] = apply([], { insert: generateIncome(template(), total, null, '2026-12', util5, 'g') })
    const gasto = novaTransacao({ id: 9, data: '2026-12-02', descricao: 'Saldo', valorCentavos: 100_000, categoria: 'Renda', contaOrigem: 'Itaú', tipo: 'Receita', extra: true })
    const next = findNextIncome([t, gasto], '2026-12-02')!
    expect(next.date).toBe('2026-12-07')
    const free = freeToSpend([], [t, gasto], [], '2026-12-02', 30_000)!
    expect(free.windowEnd).toBe('2026-12-06')
    expect(findNextIncome([t], '2026-12-08')!.date).toBe('2027-01-08')
  })

  it('o saldo da divisão pode cair no dia útil', () => {
    const split = newSplit({ kind: 'pct', pct: 40 }, 20, util5)
    expect(split.balanceNextMonth).toBe(true)
    const rows = apply([], { insert: generateIncome(template(), total, split, '2026-11', fixed5, 'g') })
    const bal = rows.find((t) => incomePart(t) === 'saldo')!
    expect(bal.data).toBe('2026-12-07')
    expect(currentIncome(rows, '2026-11-10')!.split!.balance).toEqual(util5)
  })

  it('vai e volta no backup (web.linhas), sem mudar o que o Android lê', () => {
    const [t] = apply([], { insert: generateIncome(template(), total, null, '2026-12', util5, 'g') })
    const s = emptySnapshot(0)
    s.transacoes = [{ ...t, rev: 1 }]
    const json = encodeBackup(s, 0)
    const root = JSON.parse(json)
    expect(root.transacoes[0].diaRecorrencia).toBe(7)
    expect(root.web.linhas['1'].diaUtil).toBe(5)
    const back = decodeBackup(json, 'b.json', 0).snapshot
    expect(back.transacoes[0].diaUtil).toBe(5)
    expect(occurrenceFor(back.transacoes[0], '2027-01')!.data).toBe('2027-01-08')
  })

  it('mudar a data à mão em "esta e as próximas" volta para dia fixo', async () => {
    const { editFrom } = await import('../src/domain/series')
    const [t] = apply([], { insert: generateIncome(template(), total, null, '2026-12', util5, 'g') })
    const edit = editFrom(t, '2027-01', { data: '2027-01-15', valorCentavos: total, descricao: 'Salário', categoria: 'Salário', contaOrigem: 'Itaú' })
    expect(edit.insert!.diaUtil).toBeNull()
    expect(occurrenceFor({ ...edit.insert!, id: 2 }, '2027-02')!.data).toBe('2027-02-15')
    const same = editFrom(t, '2027-01', { data: '2027-01-08', valorCentavos: 600_000, descricao: 'Salário', categoria: 'Salário', contaOrigem: 'Itaú' })
    expect(same.insert!.diaUtil).toBe(5)
  })
})

describe('comando saveIncome', () => {
  it('cria a renda do zero no próximo 5º dia útil', () => {
    const d = new Draft(emptySnapshot(0), 0)
    saveIncome(d, { totalCents: 450_000, pay: { kind: 'util', n: 5 }, split: null, conta: 'Nubank', today: '2026-12-02' })
    expect(d.s.transacoes).toHaveLength(1)
    expect(d.s.transacoes[0]).toMatchObject({ data: '2026-12-07', diaUtil: 5, rendaPrincipal: true, contaOrigem: 'Nubank', valorCentavos: 450_000 })
    expect(d.s.meta.contasBancarias).toEqual(['Nubank'])
  })

  it('depois do dia, começa no mês seguinte', () => {
    const d = new Draft(emptySnapshot(0), 0)
    saveIncome(d, { totalCents: 450_000, pay: { kind: 'util', n: 5 }, split: null, conta: 'Nubank', today: '2026-12-09' })
    expect(d.s.transacoes[0].data).toBe('2027-01-08')
  })

  it('troca dia fixo por dia útil sem mexer no que já caiu', () => {
    const s = emptySnapshot(0)
    s.transacoes = [{ ...template({ data: '2026-10-05', rendaPrincipal: true, diaRecorrencia: 5 }), rev: 1 }]
    const d = new Draft(s, 0)
    saveIncome(d, { totalCents: total, pay: { kind: 'util', n: 5 }, split: null, conta: 'Itaú', today: '2026-11-20' })
    const rows = d.s.transacoes
    // Outubro e novembro (dia 5) ficam; dezembro em diante no 5º dia útil.
    expect(competenceReceipts(rows, '2026-11').map((t) => t.data)).toEqual(['2026-11-05'])
    expect(competenceReceipts(rows, '2026-12').map((t) => t.data)).toEqual(['2026-12-07'])
    expect(competenceReceipts(rows, '2027-01').map((t) => t.data)).toEqual([ymAtDay('2027-01', 8)])
  })

  it('recusa valor zero e dia útil fora da faixa', () => {
    const d = new Draft(emptySnapshot(0), 0)
    expect(() => saveIncome(d, { totalCents: 0, pay: fixed5, split: null, conta: 'Nubank', today: '2026-12-02' })).toThrow()
    expect(() => saveIncome(d, { totalCents: 100, pay: { kind: 'util', n: 15 }, split: null, conta: 'Nubank', today: '2026-12-02' })).toThrow()
  })
})
