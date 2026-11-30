import { describe, expect, it } from 'vitest'
import { analyzeImport, netSelected } from '../src/domain/importer/analyze'
import { findAmounts, parseAmountCents, parseStatementText, parseSpreadsheet, readCsv } from '../src/domain/importer/parse'
import { byCategory, invoiceView } from '../src/domain/queries'
import { confirmImport, csvText, freshStore, parseCsv, parseXlsx, REF } from './helpers'

describe('fatura de exemplo do Android (samples/)', () => {
  it('seis linhas, R$ 383,55 líquidos, com o estorno de R$ 89,90', () => {
    const p = parseCsv()
    expect(p.entries).toHaveLength(6)
    expect(p.entries.reduce((a, e) => a + e.amountCents, 0)).toBe(38355)
    expect(p.entries.find((e) => e.description.startsWith('ESTORNO'))!.amountCents).toBe(-8990)
    expect(p.entries[2]).toMatchObject({ description: 'MAGAZINE LUIZA', installment: { current: 3, total: 10 }, date: '2026-03-15' })
  })

  it('XLSX lê exatamente o mesmo conteúdo', () => {
    const a = parseCsv().entries.map((e) => [e.date, e.description, e.amountCents])
    const b = parseXlsx().entries.map((e) => [e.date, e.description, e.amountCents])
    expect(b).toEqual(a)
  })

  it('texto de PDF/OCR com as mesmas linhas dá o mesmo total', () => {
    const lines = [
      'FATURA NUBANK', 'Vencimento: 10/04/2026', '12/03 SUPERMERCADO EXTRA LOJA 2233 189,90', '14/03 NETFLIX.COM 55,90',
      '15/03 MAGAZINE LUIZA PARC 03/10 129,90', '16/03 UBER *TRIP SAO PAULO 23,45', '18/03 ESTORNO COMPRA DUPLICADA 89,90-',
      '20/03 ZZ COMERCIO 4477 SAO PAULO 74,30', 'Total da fatura 383,55',
    ]
    const p = parseStatementText(lines, REF)
    expect(p.entries).toHaveLength(6)
    expect(p.entries.reduce((a, e) => a + e.amountCents, 0)).toBe(38355)
  })

  it('confirma, e Transporte daquela fatura é R$ 23,45 na linha da Uber', async () => {
    const store = await freshStore()
    const { saved } = await confirmImport(store, parseCsv(), 'fatura-exemplo.csv', 'CSV')
    const v = invoiceView(store.snapshot, saved.fatura.id)!
    expect(v.totalCents).toBe(38355)
    expect(v.conta!.valorCentavos).toBe(38355)
    expect(v.conta!.vencimento).toBe('2026-04-10')
    const transporte = v.itens.filter((t) => t.categoria === 'Transporte')
    expect(transporte.map((t) => [t.descricao, t.valorCentavos])).toEqual([['UBER *TRIP SAO PAULO', 2345]])
    expect(byCategory(v.itens).find((c) => c.categoria === 'Estornos')!.cents).toBe(-8990)
  })

  it('base limpa com a Uber desmarcada: R$ 360,10 e transporte zero', async () => {
    const store = await freshStore()
    const { itens, saved } = await confirmImport(store, parseCsv(), 'fatura-exemplo.csv', 'CSV',
      (items) => items.map((i) => (i.entry.description.startsWith('UBER') ? { ...i, selected: false } : i)))
    expect(netSelected(itens)).toBe(36010)
    const v = invoiceView(store.snapshot, saved.fatura.id)!
    expect(v.totalCents).toBe(36010)
    expect(v.itens.filter((t) => t.categoria === 'Transporte')).toEqual([])
  })

  it('trocar o valor no CSV muda o total e a consulta: os resultados vêm dos dados', async () => {
    const store = await freshStore()
    const { saved } = await confirmImport(store, parseCsv(csvText().replace('23,45', '41,10')), 'fatura-alterada.csv', 'CSV')
    const v = invoiceView(store.snapshot, saved.fatura.id)!
    expect(v.totalCents).toBe(38355 - 2345 + 4110)
    expect(v.itens.filter((t) => t.categoria === 'Transporte').reduce((a, t) => a + t.valorCentavos, 0)).toBe(4110)
  })

  it('reimportar o mesmo conteúdo em outro formato não duplica nada', async () => {
    const store = await freshStore()
    await confirmImport(store, parseCsv(), 'fatura-exemplo.csv', 'CSV')
    const again = analyzeImport(parseXlsx(), store.snapshot.transacoes, store.snapshot.regras, 'Nubank')
    expect(again.every((i) => i.alreadyImported && !i.selected)).toBe(true)
    expect(netSelected(again)).toBe(0)
    expect(store.snapshot.transacoes.filter((t) => t.faturaId != null)).toHaveLength(6)
  })

  it('duas compras idênticas no mesmo arquivo são duas compras, e a reimportação reconhece as duas', async () => {
    const store = await freshStore()
    const text = 'Data;Descricao;Valor\n10/03/2026;PADARIA CENTRAL;12,50\n10/03/2026;PADARIA CENTRAL;12,50\n'
    const parse = parseSpreadsheet(readCsv(text), REF)
    const { itens, saved } = await confirmImport(store, parse, 'duas.csv', 'CSV')
    expect(itens.map((i) => i.selected)).toEqual([true, true])
    expect(itens[0].lineKey).not.toBe(itens[1].lineKey)
    expect(invoiceView(store.snapshot, saved.fatura.id)!.totalCents).toBe(2500)
    const again = analyzeImport(parse, store.snapshot.transacoes, [], 'Nubank')
    expect(again.map((i) => i.alreadyImported)).toEqual([true, true])
  })

  it('uma terceira compra idêntica, nova, continua entrando', async () => {
    const store = await freshStore()
    const line = '10/03/2026;PADARIA CENTRAL;12,50\n'
    await confirmImport(store, parseSpreadsheet(readCsv('Data;Descricao;Valor\n' + line + line), REF), 'duas.csv', 'CSV')
    const three = parseSpreadsheet(readCsv('Data;Descricao;Valor\n' + line + line + line), REF)
    expect(analyzeImport(three, store.snapshot.transacoes, [], 'Nubank').map((i) => i.alreadyImported)).toEqual([true, true, false])
  })

  it('importar na fatura que já existe soma nela em vez de criar outra, e desfazer volta o total', async () => {
    const store = await freshStore()
    const first = await confirmImport(store, parseSpreadsheet(readCsv('Data;Descricao;Valor\n01/03/2026;LIVRARIA;50,00\n'), REF), 'a.csv', 'CSV')
    const second = await confirmImport(store, parseCsv(), 'fatura-exemplo.csv', 'CSV')
    expect(second.saved.fatura.id).toBe(first.saved.fatura.id)
    expect(store.snapshot.faturas).toHaveLength(1)
    expect(store.snapshot.contas[0].valorCentavos).toBe(5000 + 38355)
    await store.undo(second.acaoId)
    expect(store.snapshot.contas[0].valorCentavos).toBe(5000)
    expect(store.snapshot.importacoes).toHaveLength(1)
    await store.undo(first.acaoId)
    expect(store.snapshot.faturas).toHaveLength(0)
    expect(store.snapshot.contas).toHaveLength(0)
  })

  it('regra de categoria guardada vale na importação seguinte', async () => {
    const store = await freshStore()
    await confirmImport(store, parseCsv(), 'fatura-exemplo.csv', 'CSV',
      (items) => items.map((i) => (i.entry.description.startsWith('ZZ') ? { ...i, categoria: 'Lazer', categorySource: 'usuario', remember: true } : i)))
    expect(store.snapshot.regras).toEqual([expect.objectContaining({ id: 'zz comercio sao paulo', categoria: 'Lazer' })])
    const next = parseSpreadsheet(readCsv('Data;Descricao;Valor\n02/04/2026;ZZ COMERCIO 4477 SAO PAULO;10,00\n'), REF)
    expect(analyzeImport(next, store.snapshot.transacoes, store.snapshot.regras, 'Nubank')[0]).toMatchObject({ categoria: 'Lazer', categorySource: 'aprendida' })
  })
})

describe('formatos', () => {
  it('valores brasileiros com sinal', () => {
    expect(parseAmountCents('189,90')).toBe(18990)
    expect(parseAmountCents('89,90-')).toBe(-8990)
    expect(parseAmountCents('(10,00)')).toBe(-1000)
    expect(parseAmountCents('R$ 1.234,56')).toBe(123456)
    expect(parseAmountCents('1.234')).toBe(123400)
    expect(parseAmountCents('12.5')).toBe(1250)
    expect(parseAmountCents('abc')).toBeNull()
    expect(findAmounts('COMPRA 4477 SP 74,30').map((a) => a.cents)).toEqual([7430])
  })

  it('CSV com vírgula, aspas e colunas de débito/crédito', () => {
    const rows = readCsv('date,description,debito,credito\n2026-03-01,"LOJA, A",10.00,\n2026-03-02,ESTORNO LOJA,,5.00\n')
    const p = parseSpreadsheet(rows, REF)
    expect(p.entries.map((e) => [e.date, e.description, e.amountCents])).toEqual([['2026-03-01', 'LOJA, A', 1000], ['2026-03-02', 'ESTORNO LOJA', -500]])
  })

  it('cabeçalho desconhecido: com o mapeamento do usuário lê as colunas indicadas', () => {
    const rows = readCsv('quando;o que;quanto;saldo\n05/03/2026;PADARIA;12,00;900,00\n')
    expect(parseSpreadsheet(rows, REF, { date: 0, description: 1, amount: 2 }).entries.map((e) => e.amountCents)).toEqual([1200])
  })
})
