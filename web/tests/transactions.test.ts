/**
 * Fase 6 do iOS: lançar e Transações. A lista (filtros, totais, série por mês), a categoria
 * aprendida, mudar categoria com alcance, série com fim e o critério da fase: cada tipo de
 * lançamento aparece certo no Início, em Transações e no Fluxo, e o desfazer volta os três.
 */
import { describe, expect, it } from 'vitest'
import { addBill, addCardPurchase, addEntry, deleteEntry, learnCategory, recategorize, saveCard } from '../src/data/commands'
import { Draft, newId, planUndo, preview, runAction, type ActionSpec } from '../src/data/draft'
import { freeToSpend, monthMovements } from '../src/domain/cashflow'
import { homeWeek, periodFlow } from '../src/domain/home'
import { EMPTY_FILTER, activeFilters, entryKind, listTransactions, occurrence, suggestCategory, type TxFilter } from '../src/domain/transactions'
import { emptySnapshot, novaTransacao, type Snapshot } from '../src/domain/types'
import { engine } from '../src/domain/wallet'

const TODAY = '2026-04-15'

function base(): Snapshot {
  const d = new Draft(emptySnapshot(0), 0)
  d.s.meta.contasBancarias = ['Nubank', 'Itaú']
  d.put('transacoes', novaTransacao({ data: '2026-01-05', descricao: 'Salário', valorCentavos: 500_000, categoria: 'Renda', contaOrigem: 'Nubank', tipo: 'Receita', recorrente: true, rendaPrincipal: true, diaRecorrencia: 5 }))
  d.put('transacoes', novaTransacao({ data: '2026-03-10', descricao: 'Internet', valorCentavos: 10_000, categoria: 'Moradia', contaOrigem: 'Nubank', recorrente: true }))
  addEntry(d, { tipo: 'Gasto', data: '2026-04-12', descricao: 'Mercado Central', valorCentavos: 20_000, categoria: 'Alimentação', conta: 'Nubank' })
  addEntry(d, { tipo: 'Transferencia', data: '2026-04-13', descricao: 'Para o Itaú', valorCentavos: 50_000, categoria: 'Transferência', conta: 'Nubank', contaDestino: 'Itaú' })
  saveCard(d, { nome: 'Roxinho', diaFechamento: 5, diaVencimento: 12, final: null })
  addCardPurchase(d, { data: '2026-04-14', descricao: 'Livraria', valorCentavos: 9_000, categoria: 'Educação', cartao: 'Roxinho', parcelas: 1 })
  return d.s
}

const run = <R,>(s: Snapshot, fn: (d: Draft) => R, id = newId()) =>
  runAction(s, { id, tipo: 't', resumo: 't', origem: 'tela', run: fn } as ActionSpec<R>, new Date(2026, 3, 15, 12).getTime())

const list = (s: Snapshot, f: Partial<TxFilter> = {}) => listTransactions(s, { ...EMPTY_FILTER, ...f }, TODAY)
const names = (s: Snapshot, f: Partial<TxFilter> = {}) => list(s, f).days.flatMap((d) => d.rows.map((r) => r.t.descricao))

describe('lista de Transações', () => {
  it('este mês: avulsos pela data, série no mês até hoje, item de cartão pela compra; grupos por dia', () => {
    const s = base()
    const l = list(s)
    expect(l.days.map((d) => [d.date, d.rows.map((r) => r.t.descricao)])).toEqual([
      ['2026-04-14', ['Livraria']], ['2026-04-13', ['Para o Itaú']], ['2026-04-12', ['Mercado Central']],
      ['2026-04-10', ['Internet']], ['2026-04-05', ['Salário']],
    ])
    expect(l.days.find((d) => d.date === '2026-04-10')!.rows[0]).toMatchObject({ series: true, month: '2026-04', key: '2:2026-04' })
    expect(l.days[0].rows[0].card).toBe(true)
    // Transferência entre contas não soma; gasto no cartão soma pela compra.
    expect([l.inCents, l.outCents]).toEqual([500_000, 20_000 + 10_000 + 9_000])
  })

  it('3 meses: a série aparece uma vez em cada mês', () => {
    expect(names(base(), { periodo: '3 meses', query: 'internet' })).toEqual(['Internet', 'Internet'])
    expect(names(base(), { periodo: '3 meses', query: 'salario' })).toEqual(['Salário', 'Salário', 'Salário'])
  })

  it('filtros por tipo, conta (inclui destino e cartão), categoria e busca sem acento', () => {
    const s = base()
    expect(names(s, { tipo: 'Saídas' })).toEqual(['Livraria', 'Mercado Central', 'Internet'])
    expect(names(s, { tipo: 'Transferências' })).toEqual(['Para o Itaú'])
    expect(names(s, { conta: 'Itaú' })).toEqual(['Para o Itaú'])
    expect(names(s, { conta: 'Roxinho' })).toEqual(['Livraria'])
    expect(names(s, { categoria: 'Alimentação' })).toEqual(['Mercado Central'])
    expect(names(s, { query: 'MERCADO' })).toEqual(['Mercado Central'])
    expect(activeFilters({ ...EMPTY_FILTER, conta: 'Itaú', periodo: 'Tudo', query: 'x' })).toBe(2)
  })

  it('detalhe: a ocorrência do mês e o tipo em palavras', () => {
    const s = base()
    expect(occurrence(s, 2, '2026-04')?.data).toBe('2026-04-10')
    expect(entryKind(occurrence(s, 2, '2026-04')!)).toBe('Gasto todo mês')
    expect(entryKind(s.transacoes.find((t) => t.descricao === 'Livraria')!)).toBe('Compra no cartão')
  })
})

describe('categoria', () => {
  it('a regra que você ensinou vem antes da lista conhecida', () => {
    const s = base()
    expect(suggestCategory(s, 'Uber *Trip')).toEqual({ categoria: 'Transporte', fonte: 'regra' })
    const after = run(s, (d) => learnCategory(d, 'Uber *Trip', 'Lazer')).snapshot
    expect(suggestCategory(after, 'UBER TRIP')).toEqual({ categoria: 'Lazer', fonte: 'aprendida' })
    expect(suggestCategory(after, '')).toBeNull()
  })

  it('mudar categoria: avulso, só este mês da série, e aprendendo para os parecidos', () => {
    let s = base()
    const mercado = s.transacoes.find((t) => t.descricao === 'Mercado Central')!
    s = run(s, (d) => recategorize(d, { id: mercado.id, rev: mercado.rev, categoria: 'Compras', aprender: true })).snapshot
    expect(s.transacoes.find((t) => t.id === mercado.id)!.categoria).toBe('Compras')
    expect(suggestCategory(s, 'Mercado Central')?.categoria).toBe('Compras')
    // Série, só abril: março continua Moradia.
    s = run(s, (d) => recategorize(d, { id: 2, month: '2026-04', scope: 'so_esta', categoria: 'Serviços', aprender: false })).snapshot
    expect(occurrence(s, 2, '2026-04')!.categoria).toBe('Serviços')
    expect(occurrence(s, 2, '2026-03')!.categoria).toBe('Moradia')
    expect(occurrence(s, 2, '2026-04')!.data).toBe('2026-04-10')
    // Item de cartão também.
    const livro = s.transacoes.find((t) => t.descricao === 'Livraria')!
    s = run(s, (d) => recategorize(d, { id: livro.id, categoria: 'Lazer', aprender: false })).snapshot
    expect(s.transacoes.find((t) => t.id === livro.id)!.categoria).toBe('Lazer')
    // Série sem dizer o alcance é recusada.
    expect(() => run(s, (d) => recategorize(d, { id: 2, month: '2026-04', categoria: 'Outros', aprender: false }))).toThrow('só para esta ocorrência')
  })
})

describe('repetir por alguns meses', () => {
  it('série com fim só aparece até o último mês', () => {
    const s = run(base(), (d) => addEntry(d, {
      tipo: 'Gasto', data: '2026-04-15', descricao: 'Curso', valorCentavos: 30_000, categoria: 'Educação', conta: 'Nubank', recorrente: true, recorrenteAte: '2026-06',
    })).snapshot
    const v = engine(s)
    const months = monthMovements(...v, TODAY, 4).filter((m) => m.descricao === 'Curso').map((m) => m.date)
    expect(months).toEqual(['2026-04-15', '2026-05-15', '2026-06-15'])
    expect(() => run(base(), (d) => addEntry(d, { tipo: 'Gasto', data: '2026-04-15', descricao: 'X', valorCentavos: 1, categoria: 'Outros', conta: 'Nubank', recorrente: true, recorrenteAte: '2026-03' }))).toThrow('terminar depois')
  })
})

describe('cada tipo aparece no Início, em Transações e no Fluxo, e o desfazer volta os três', () => {
  const views = (s: Snapshot) => JSON.stringify({
    lista: list(s, { periodo: 'Tudo' }),
    fluxo: monthMovements(...engine(s), TODAY, 3).map((m) => [m.date, m.descricao, m.cents]),
    semana: homeWeek(s, TODAY).map((m) => [m.date, m.descricao, m.cents]),
    mes: periodFlow(s, 'Mês', TODAY),
    livre: freeToSpend(...engine(s), TODAY, s.meta.margemCentavos)?.freeCents,
  })

  const cases: { nome: string; run: (d: Draft) => unknown; lista: string | null; fluxo: [string, number] | null }[] = [
    { nome: 'saída', run: (d) => addEntry(d, { tipo: 'Gasto', data: '2026-04-15', descricao: 'Farmácia', valorCentavos: 3_590, categoria: 'Saúde', conta: 'Nubank' }), lista: 'Farmácia', fluxo: ['Farmácia', -3_590] },
    { nome: 'entrada', run: (d) => addEntry(d, { tipo: 'Receita', data: '2026-04-15', descricao: 'Freela', valorCentavos: 80_000, categoria: 'Renda', conta: 'Nubank' }), lista: 'Freela', fluxo: ['Freela', 80_000] },
    { nome: 'transferência', run: (d) => addEntry(d, { tipo: 'Transferencia', data: '2026-04-15', descricao: 'Para o Itaú', valorCentavos: 1_000, categoria: 'Transferência', conta: 'Nubank', contaDestino: 'Itaú' }), lista: 'Para o Itaú', fluxo: null },
    { nome: 'série todo mês', run: (d) => addEntry(d, { tipo: 'Gasto', data: '2026-04-18', descricao: 'Academia', valorCentavos: 9_990, categoria: 'Saúde', conta: 'Nubank', recorrente: true }), lista: null, fluxo: ['Academia', -9_990] },
    { nome: 'cartão em 13x', run: (d) => addCardPurchase(d, { data: '2026-04-15', descricao: 'Geladeira', valorCentavos: 390_000, categoria: 'Compras', cartao: 'Roxinho', parcelas: 13 }), lista: 'Geladeira · parcela 1/13', fluxo: null },
    { nome: 'cartão em 24x', run: (d) => addCardPurchase(d, { data: '2026-04-15', descricao: 'Notebook', valorCentavos: 600_000, categoria: 'Compras', cartao: 'Roxinho', parcelas: 24 }), lista: 'Notebook · parcela 1/24', fluxo: null },
    { nome: 'conta a pagar', run: (d) => addBill(d, { nome: 'Dentista', valorCentavos: 25_000, vencimento: '2026-04-20', tipo: 'a_pagar' }), lista: null, fluxo: ['Dentista', -25_000] },
  ]

  for (const c of cases) {
    it(c.nome, () => {
      const s = base()
      const before = views(s)
      const done = run(s, c.run)
      const after = done.snapshot
      if (c.lista) expect(names(after, { periodo: 'Tudo' })).toContain(c.lista)
      if (c.fluxo) expect(monthMovements(...engine(after), TODAY, 2).some((m) => m.descricao === c.fluxo![0] && m.cents === c.fluxo![1])).toBe(true)
      expect(views(after)).not.toBe(before)
      const undone = planUndo(after, done.acao.id, 2)!.snapshot
      expect(views(undone)).toBe(before)
    })
  }

  it('cartão: 13 e 24 parcelas, cada uma numa fatura, e a soma fecha no centavo', () => {
    const s = run(base(), (d) => addCardPurchase(d, { data: '2026-04-15', descricao: 'Notebook', valorCentavos: 600_001, categoria: 'Compras', cartao: 'Roxinho', parcelas: 24 })).snapshot
    const itens = s.transacoes.filter((t) => t.descricao.startsWith('Notebook'))
    expect(itens).toHaveLength(24)
    expect(itens.reduce((a, t) => a + t.valorCentavos, 0)).toBe(600_001)
    expect(new Set(itens.map((t) => t.faturaId)).size).toBe(24)
    // Na lista, uma linha só, com o total, abrindo a parcela 1.
    const rows = list(s, { query: 'notebook' }).days.flatMap((d) => d.rows)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ key: expect.stringMatching(/^compra:/), cents: -600_001 })
    expect(rows[0].compra).toMatchObject({ parcelas: 24, totalCents: 600_001 })
    expect(rows[0].compra!.ids).toHaveLength(24)
    expect(rows[0].t.parcelaNumero).toBe(1)
    expect(list(s, { query: 'notebook' }).outCents).toBe(600_001)
  })

  it('excluir: o efeito no livre vem da prévia, sem gravar', () => {
    const s = run(base(), (d) => addEntry(d, { tipo: 'Gasto', data: '2026-04-20', descricao: 'Show', valorCentavos: 40_000, categoria: 'Lazer', conta: 'Nubank' })).snapshot
    const show = s.transacoes.find((t) => t.descricao === 'Show')!
    const free = (x: Snapshot) => freeToSpend(...engine(x), TODAY, x.meta.margemCentavos)!.freeCents
    const after = preview(s, 0, (d) => deleteEntry(d, { id: show.id, rev: show.rev }))
    expect(free(after) - free(s)).toBe(40_000)
    expect(s.transacoes.some((t) => t.id === show.id)).toBe(true)
  })
})

describe('compra parcelada no detalhe', () => {
  it('a regra aprendida numa parcela vale para o lugar, sem o número da parcela', () => {
    const s = run(base(), (d) => {
      addCardPurchase(d, { data: '2026-04-15', descricao: 'Loja Bacana', valorCentavos: 30_000, categoria: 'Outros', cartao: 'Roxinho', parcelas: 3 })
      learnCategory(d, 'Loja Bacana · parcela 2/3', 'Compras')
    }).snapshot
    expect(suggestCategory(s, 'LOJA BACANA')?.categoria).toBe('Compras')
  })
})
