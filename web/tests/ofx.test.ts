import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { importStatement } from '../src/data/commands'
import { newId } from '../src/data/store'
import { analyzeStatement, contentKey, statementEffect } from '../src/domain/importer/analyze'
import { isOfx, ofxAmountCents, ofxDate, parseOfx } from '../src/domain/importer/ofx'
import { decodeText, readFinancialBytes, type Extractors } from '../src/domain/importer/read'
import { freshStore, parseCsv, REF, SAMPLES } from './helpers'

const bytes = (name: string) => new Uint8Array(readFileSync(join(SAMPLES, name)))
const NONE: Extractors = {
  pdf: () => Promise.reject(new Error('sem pdf')),
  image: () => Promise.reject(new Error('sem ocr')),
}

describe('OFX', () => {
  it('fatura de cartão em SGML: as mesmas 6 linhas e R$ 383,55 do CSV', async () => {
    const r = await readFinancialBytes({ name: 'fatura-exemplo.ofx', bytes: bytes('fatura-exemplo.ofx') }, REF, NONE, '')
    if (r.kind !== 'fatura') throw new Error('não leu')
    expect(r.format).toBe('OFX')
    expect(r.destino).toBe('fatura')
    expect(r.origem).toBe('Nubank final 4321')
    expect(r.parse.entries).toHaveLength(6)
    expect(r.parse.ignoredLines).toBe(1)
    expect(r.parse.entries.reduce((a, e) => a + e.amountCents, 0)).toBe(38355)
    const csv = parseCsv().entries.map((e) => [e.date, e.amountCents])
    expect(r.parse.entries.map((e) => [e.date, e.amountCents])).toEqual(csv)
    expect(r.parse.entries[2]).toMatchObject({ description: 'MAGAZINE LUIZA', installment: { current: 3, total: 10 } })
  })

  it('extrato de conta em XML: entrada negativa, saída positiva, entidades e vírgula decimal', () => {
    const st = parseOfx(decodeText(bytes('extrato-exemplo.ofx')))
    expect(st.tipo).toBe('conta')
    expect(st.final).toBe('6789')
    expect(st.saldo).toEqual({ cents: 170668, data: '2026-03-31' })
    expect(st.parse.entries.map((e) => [e.date, e.description, e.amountCents])).toEqual([
      ['2026-03-05', 'Pix recebido - Joana Souza', -35000],
      ['2026-03-07', 'SUPERMERCADO EXTRA LOJA 2233', 14237],
      ['2026-03-10', 'VIVO FIBRA INTERNET', 9990],
      ['2026-03-10', 'Pagamento fatura cartao Nubank', 38355],
      ['2026-03-21', 'Pix enviado - Padaria Pao Quente & Cia', 1850],
    ])
  })

  it('reconhece o cabeçalho e lê datas e valores do OFX', () => {
    expect(isOfx('OFXHEADER:100\nDATA:OFXSGML')).toBe(true)
    expect(isOfx('<?xml version="1.0"?>\n<?OFX OFXHEADER="200"?>')).toBe(true)
    expect(isOfx('Data;Descricao;Valor')).toBe(false)
    expect(ofxDate('20260229')).toBeNull()
    expect(ofxDate('20240229120000[-3:BRT]')).toBe('2024-02-29')
    expect(ofxAmountCents('-1.234,56')).toBe(-123456)
    expect(ofxAmountCents('1234.5')).toBe(123450)
    expect(ofxAmountCents('+77')).toBe(7700)
    expect(ofxAmountCents('abc')).toBeNull()
  })

  it('Windows-1252 sem quebrar os acentos', () => {
    expect(decodeText(new Uint8Array([0x50, 0xe3, 0x6f, 0x20, 0x80]))).toBe('Pão €')
    expect(decodeText(new TextEncoder().encode('Pão €'))).toBe('Pão €')
  })

  it('extrato entra como movimentos da conta; fatura do cartão vem desmarcada; reimportar não duplica', async () => {
    const store = await freshStore()
    const st = parseOfx(decodeText(bytes('extrato-exemplo.ofx')))
    const s = store.snapshot
    const itens = analyzeStatement(st.parse, s.transacoes, s.regras)
    expect(itens.map((i) => i.selected)).toEqual([true, true, true, false, true])
    expect(itens[0].categoria).toBe('Renda')
    expect(statementEffect(itens)).toBe(35000 - 14237 - 9990 - 1850)
    const acaoId = newId()
    await store.commit({
      id: acaoId, tipo: 'importar_extrato', origem: 'importacao', resumo: 'extrato',
      run: (d) => importStatement(d, { importacaoId: newId(), acaoId, arquivo: 'extrato-exemplo.ofx', formato: 'OFX', conteudoChave: contentKey(st.parse.entries), conta: 'Inter', itens }),
    })
    const after = store.snapshot
    const novas = after.transacoes.filter((t) => t.origem === 'importado')
    expect(novas).toHaveLength(4)
    expect(novas.find((t) => t.tipo === 'Receita')).toMatchObject({ valorCentavos: 35000, contaOrigem: 'Inter', extra: true })
    expect(after.importacoes[0]).toMatchObject({ destino: 'extrato', cartao: 'Inter', vencimento: '2026-03-21', linhas: 4 })
    expect(after.meta.contasBancarias).toContain('Inter')

    const again = analyzeStatement(st.parse, after.transacoes, after.regras)
    expect(again.filter((i) => i.selected)).toHaveLength(0)
    expect(again.filter((i) => i.alreadyImported)).toHaveLength(4)

    await store.undo(acaoId)
    expect(store.snapshot.transacoes.filter((t) => t.origem === 'importado')).toHaveLength(0)
  })
})
