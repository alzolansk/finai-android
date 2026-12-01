/// <reference types="jest" />
/**
 * O "+" refeito: a barra de parcelas (devagar de uma em uma, rápido pelas quantidades comuns),
 * a forma da bolha e a frase que vira os mesmos campos (e a mesma gravação) do formulário.
 */
import { addEntry, initialSetup, saveCard } from '@data/commands'
import { preview, type Draft } from '@data/draft'
import { emptySnapshot, TIPO, type Snapshot } from '@domain/types'

import { blobPath, blobRadius } from '@/components/blob'
import { dragParcel, flingParcel, nearestPreset, parcelAtX, PARCEL_MAX, SLOW_DRAG, xOfParcel } from '@/components/parcel-scale'
import { categoriesByRecentUse, entryRun, fieldsFromPhrase, saveVerb, type EntryFields } from '@/state/entry'

const TODAY = '2026-03-20'

describe('barra de parcelas', () => {
  const W = 230
  it('vai de 1 a 24 no trilho', () => {
    expect(parcelAtX(0, W)).toBe(1)
    expect(parcelAtX(W, W)).toBe(PARCEL_MAX)
    expect(parcelAtX(-30, W)).toBe(1)
    expect(xOfParcel(24, W)).toBe(W)
    expect(Math.round(parcelAtX(xOfParcel(7, W), W))).toBe(7)
  })
  it('devagar anda de uma em uma', () => {
    const slow = SLOW_DRAG / 2
    expect([2, 3, 4, 5].map((n) => dragParcel(xOfParcel(n, W) + 1, W, slow))).toEqual([2, 3, 4, 5])
  })
  it('rápido pula para a quantidade comum mais perto', () => {
    const fast = SLOW_DRAG * 2
    expect(dragParcel(xOfParcel(5, W), W, fast)).toBe(6)
    expect(dragParcel(xOfParcel(11.4, W), W, -fast)).toBe(12)
    expect(dragParcel(xOfParcel(2, W), W, fast)).toBe(1)
    expect(nearestPreset(15.2)).toBe(18)
  })
  it('arremesso segue até a próxima quantidade comum no sentido do gesto', () => {
    expect(flingParcel(4, xOfParcel(4, W), W, 300)).toBe(4)
    expect(flingParcel(4, xOfParcel(4, W), W, 1000)).toBe(6)
    expect(flingParcel(6, xOfParcel(6, W), W, 4000)).toBeGreaterThanOrEqual(10)
    expect(flingParcel(12, xOfParcel(12, W), W, -1000)).toBe(10)
    expect(flingParcel(24, xOfParcel(24, W), W, 2000)).toBe(24)
    expect(flingParcel(1, 0, W, -2000)).toBe(1)
  })
})

describe('bolha', () => {
  it('é um contorno fechado que muda com o tempo e não se desfaz', () => {
    const a = blobPath(100, 100, 80, 0, 0.08)
    const b = blobPath(100, 100, 80, 1.3, 0.08)
    expect(a.startsWith('M')).toBe(true)
    expect(a.endsWith('Z')).toBe(true)
    expect(a).not.toBe(b)
    for (let i = 0; i < 9; i++) for (const t of [0, 2, 7.5]) {
      const r = blobRadius(i, t, 0.12)
      expect(r).toBeGreaterThan(0.85)
      expect(r).toBeLessThan(1.15)
    }
  })
})

function seeded(): Snapshot {
  let s = emptySnapshot(1)
  s = preview(s, 1, (d: Draft) => {
    initialSetup(d, { conta: 'Nubank', saldoCentavos: 200_000, rendaCentavos: 500_000, proximoRecebimento: '2026-04-05', today: TODAY })
    saveCard(d, { nome: 'Roxinho', diaFechamento: 5, diaVencimento: 12, final: null })
  })
  return s
}

const accounts = { contas: ['Nubank', 'Inter'], cartoes: ['Roxinho'] }
const base: EntryFields = {
  kind: 'Saída', cents: 0, descricao: '', categoria: 'Alimentação', pagoCom: 'Nubank', destino: 'Inter',
  parcelas: 1, data: TODAY, repeat: 'Uma vez', months: 3, later: false,
}

describe('frase → lançamento', () => {
  it('gasto no pix com categoria pelo nome', () => {
    const { fields, missing } = fieldsFromPhrase(seeded(), '35,90 de farmácia hoje no pix', base, accounts, TODAY)
    expect(fields).toMatchObject({ kind: 'Saída', cents: 3590, pagoCom: 'Nubank', parcelas: 1, data: TODAY, later: false })
    expect(missing).toEqual([])
    expect(entryRun(fields, accounts)).not.toBeNull()
  })
  it('compra parcelada no cartão grava como compra de cartão', () => {
    const s = seeded()
    const { fields } = fieldsFromPhrase(s, 'tênis 600 em 6x no Roxinho', base, accounts, TODAY)
    expect(fields).toMatchObject({ kind: 'Saída', cents: 60_000, pagoCom: 'Roxinho', parcelas: 6, categoria: 'Outros' })
    expect(saveVerb(fields, accounts, false)).toBe('Salvar compra em 6x')
    const after = preview(s, 2, entryRun(fields, accounts)!)
    const parcels = after.transacoes.filter((t) => t.faturaId != null)
    expect(parcels).toHaveLength(6)
    expect(parcels.reduce((sum, t) => sum + t.valorCentavos, 0)).toBe(60_000)
  })
  it('entrada, transferência com destino e conta futura', () => {
    expect(fieldsFromPhrase(seeded(), 'recebi 1200 de freela', base, accounts, TODAY).fields).toMatchObject({ kind: 'Entrada', cents: 120_000 })
    const t = fieldsFromPhrase(seeded(), 'transferi 200 do Inter para o Nubank', base, accounts, TODAY).fields
    expect(t).toMatchObject({ kind: 'Transferência', pagoCom: 'Inter', destino: 'Nubank' })
    const bill = fieldsFromPhrase(seeded(), 'conta de luz 180 dia 28 todo mês', base, accounts, TODAY).fields
    expect(bill).toMatchObject({ later: true, repeat: 'Todo mês', data: '2026-03-28' })
    expect(saveVerb(bill, accounts, false)).toBe('Salvar conta a pagar')
  })
  it('sem valor não grava e diz o que falta', () => {
    const { fields, missing } = fieldsFromPhrase(seeded(), 'almoço no shopping', base, accounts, TODAY)
    expect(missing).toEqual(['o valor'])
    expect(entryRun(fields, accounts)).toBeNull()
  })
})

describe('categorias na faixa', () => {
  it('as usadas por último vêm primeiro', () => {
    const s = preview(seeded(), 2, (d: Draft) => {
      addEntry(d, { tipo: TIPO.Gasto, data: '2026-03-19', descricao: 'Farmácia', valorCentavos: 100, categoria: 'Saúde', conta: 'Nubank', contaDestino: null, recorrente: false, recorrenteAte: null })
    })
    expect(categoriesByRecentUse(s)[0]).toBe('Saúde')
  })
})
