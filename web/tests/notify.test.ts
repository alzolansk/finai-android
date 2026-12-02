/** Fase 10 do iOS: plano de notificações locais, CSV e valores por extenso. */
import { describe, expect, it } from 'vitest'
import { Draft } from '../src/data/draft'
import { addBill, addCardPurchase, saveCard, saveLimit } from '../src/data/commands'
import { csvAmount, transactionsCsv } from '../src/domain/csv'
import { brlSpoken, numberInWords } from '../src/domain/money'
import { DEFAULT_NOTIFY_PREFS, MAX_NON_DUE_PER_DAY, planNotifications, QUIET_END, QUIET_START } from '../src/domain/notify'
import { emptySnapshot, novaTransacao, type Snapshot } from '../src/domain/types'

const TODAY = '2026-12-02' // quarta

function base(): Snapshot {
  const d = new Draft(emptySnapshot(0), 0)
  d.s.meta.contasBancarias = ['Nubank']
  d.put('transacoes', novaTransacao({ data: '2026-11-25', descricao: 'Saldo', valorCentavos: 300_000, categoria: 'Renda', contaOrigem: 'Nubank', tipo: 'Receita', extra: true }))
  d.put('transacoes', novaTransacao({ data: '2026-12-07', descricao: 'Salário', valorCentavos: 500_000, categoria: 'Renda', contaOrigem: 'Nubank', tipo: 'Receita', recorrente: true, rendaPrincipal: true, diaRecorrencia: 7 }))
  addBill(d, { nome: 'Luz', valorCentavos: 18_000, vencimento: '2026-12-04', tipo: 'a_pagar' })
  addBill(d, { nome: 'Internet', valorCentavos: 10_000, vencimento: '2026-12-04', tipo: 'a_pagar' })
  addBill(d, { nome: 'Aluguel', valorCentavos: 150_000, vencimento: '2026-12-08', tipo: 'a_pagar' })
  return d.s
}

describe('plano de notificações', () => {
  const at = (h: number, m = 0) => h * 60 + m

  it('vencimentos do mesmo dia viram uma notificação, na véspera e no dia, com o livre', () => {
    const plan = planNotifications(base(), { today: TODAY, nowMinutes: at(8), prefs: DEFAULT_NOTIFY_PREFS })
    const due = plan.filter((n) => n.kind === 'vencimento')
    const dec4 = due.filter((n) => n.event === 'vence-2026-12-04')
    expect(dec4.map((n) => [n.date, n.minutes])).toEqual([['2026-12-03', at(19)], ['2026-12-04', at(9)]])
    expect(dec4[0].title).toBe('2 contas vencem amanhã')
    expect(dec4[0].body).toContain('R$ 280 a pagar')
    expect(dec4[0].body).toContain('Internet e Luz')
    expect(dec4[0].body).toMatch(/Livre até 06\/12: R\$/)
    expect(due.find((n) => n.event === 'vence-2026-12-08' && n.subtitle === 'Vence hoje')!.title).toBe('Aluguel é hoje')
  })

  it('tudo das 9h às 21h, só no futuro, e no máximo 2 por dia fora de vencimento', () => {
    const s = base()
    const d = new Draft(s, 0)
    for (const c of ['Lazer', 'Compras', 'Transporte']) {
      saveLimit(d, c, '2026-12', 1_000)
      d.put('transacoes', novaTransacao({ data: '2026-12-01', descricao: `x ${c}`, valorCentavos: 5_000, categoria: c, contaOrigem: 'Nubank' }))
    }
    const plan = planNotifications(d.s, { today: TODAY, nowMinutes: at(15), prefs: DEFAULT_NOTIFY_PREFS })
    for (const n of plan) {
      expect(n.minutes).toBeGreaterThanOrEqual(QUIET_START)
      expect(n.minutes).toBeLessThanOrEqual(QUIET_END)
      expect(n.date > TODAY || n.minutes > at(15)).toBe(true)
    }
    const perDay = new Map<string, number>()
    for (const n of plan.filter((x) => x.kind !== 'vencimento')) perDay.set(n.date, (perDay.get(n.date) ?? 0) + 1)
    for (const v of perDay.values()) expect(v).toBeLessThanOrEqual(MAX_NON_DUE_PER_DAY)
    // Às 15h o próximo horário de aviso fora do padrão (2h depois) é 18h30 de hoje.
    const alerts = plan.filter((n) => n.kind === 'fora_do_padrao')
    expect(alerts.length).toBe(2)
    expect(alerts.every((n) => n.date === TODAY && n.minutes === at(18, 30))).toBe(true)
    expect(alerts[0].title).toMatch(/passou do combinado/)
  })

  it('um aviso por evento por dia: o que já foi entregue hoje não volta', () => {
    const s = base()
    const first = planNotifications(s, { today: '2026-12-03', nowMinutes: at(8), prefs: DEFAULT_NOTIFY_PREFS })
    const n = first.find((x) => x.event === 'vence-2026-12-04' && x.date === '2026-12-03')!
    const again = planNotifications(s, { today: '2026-12-03', nowMinutes: at(8), prefs: DEFAULT_NOTIFY_PREFS, sent: { [n.event]: '2026-12-03' } })
    expect(again.some((x) => x.id === n.id)).toBe(false)
    // No dia seguinte o mesmo evento avisa de novo ("vence hoje").
    expect(again.some((x) => x.event === n.event && x.date === '2026-12-04')).toBe(true)
  })

  it('resumo de domingo às 18h com a semana que vem e o livre', () => {
    const plan = planNotifications(base(), { today: TODAY, nowMinutes: at(10), prefs: DEFAULT_NOTIFY_PREFS })
    const r = plan.find((n) => n.kind === 'resumo')!
    expect([r.date, r.minutes]).toEqual(['2026-12-06', at(18)])
    expect(r.body).toContain('Na semana que vem: 1 compromisso somando R$ 1.500 (Aluguel).')
    expect(r.body).toMatch(/Livre até 06\/12/)
  })

  it('fatura fechada no dia seguinte ao fechamento', () => {
    const d = new Draft(base(), 0)
    saveCard(d, { nome: 'Nubank Cartão', diaFechamento: 3, diaVencimento: 10, final: null })
    addCardPurchase(d, { descricao: 'Mercado', valorCentavos: 25_000, categoria: 'Alimentação', cartao: 'Nubank Cartão', data: '2026-12-01', parcelas: 1 })
    const plan = planNotifications(d.s, { today: TODAY, nowMinutes: at(10), prefs: DEFAULT_NOTIFY_PREFS })
    const f = plan.find((n) => n.kind === 'fatura')!
    expect([f.date, f.minutes]).toEqual(['2026-12-04', at(10)])
    expect(f.title).toBe('A fatura do Nubank Cartão fechou')
    expect(f.body).toContain('R$ 250, vence em 10/12')
  })

  it('com valores ocultos não sai nenhum R$', () => {
    const plan = planNotifications(base(), { today: TODAY, nowMinutes: at(8), prefs: { ...DEFAULT_NOTIFY_PREFS, ocultarValores: true } })
    expect(plan.length).toBeGreaterThan(0)
    for (const n of plan) expect(`${n.title} ${n.body}`).not.toContain('R$')
  })

  it('cada tipo desliga sozinho', () => {
    const plan = planNotifications(base(), { today: TODAY, nowMinutes: at(8), prefs: { ...DEFAULT_NOTIFY_PREFS, vencimento: false, resumo: false } })
    expect(plan.some((n) => n.kind === 'vencimento' || n.kind === 'resumo')).toBe(false)
  })

  it('conta atrasada vira um aviso só', () => {
    const d = new Draft(base(), 0)
    addBill(d, { nome: 'Água', valorCentavos: 9_000, vencimento: '2026-11-28', tipo: 'a_pagar' })
    const plan = planNotifications(d.s, { today: TODAY, nowMinutes: at(12), prefs: DEFAULT_NOTIFY_PREFS })
    const late = plan.filter((n) => n.subtitle === 'Atrasada')
    expect(late).toHaveLength(1)
    expect(late[0]).toMatchObject({ date: '2026-12-03', minutes: at(9), title: 'Água ficou para trás' })
  })
})

describe('CSV', () => {
  it('ponto e vírgula, vírgula decimal, BOM e proteção contra fórmula', () => {
    const s = base()
    s.transacoes.push(novaTransacao({ id: 99, data: '2026-12-01', descricao: '=HYPERLINK("x")', valorCentavos: 1_234, categoria: 'Outros', contaOrigem: 'Nubank', rev: 1 }))
    const csv = transactionsCsv(s)
    expect(csv.startsWith('﻿Data;Descrição;Categoria;Tipo;Valor')).toBe(true)
    const lines = csv.trim().split('\r\n')
    expect(lines).toHaveLength(4)
    expect(lines[1]).toBe('25/11/2026;Saldo;Renda;Entrada;3000,00;Nubank;;;;')
    expect(lines[2]).toBe('01/12/2026;"\'=HYPERLINK(""x"")";Outros;Saída;-12,34;Nubank;;;;')
    expect(lines[3]).toContain('todo mês (dia 7)')
    expect(csvAmount(-5)).toBe('-0,05')
  })
})

describe('por extenso', () => {
  it('números', () => {
    expect(numberInWords(0)).toBe('zero')
    expect(numberInWords(100)).toBe('cem')
    expect(numberInWords(101)).toBe('cento e um')
    expect(numberInWords(1000)).toBe('mil')
    expect(numberInWords(1100)).toBe('mil e cem')
    expect(numberInWords(1234)).toBe('mil duzentos e trinta e quatro')
    expect(numberInWords(2020)).toBe('dois mil e vinte')
    expect(numberInWords(1_000_000)).toBe('um milhão')
    expect(numberInWords(2_500_017)).toBe('dois milhões quinhentos mil e dezessete')
  })
  it('reais', () => {
    expect(brlSpoken(123_456)).toBe('mil duzentos e trinta e quatro reais e cinquenta e seis centavos')
    expect(brlSpoken(100)).toBe('um real')
    expect(brlSpoken(1)).toBe('um centavo')
    expect(brlSpoken(0)).toBe('zero reais')
    expect(brlSpoken(-30_000)).toBe('menos trezentos reais')
    expect(brlSpoken(100_000_000)).toBe('um milhão de reais')
  })
})
