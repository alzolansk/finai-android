/// <reference types="jest" />
/// <reference types="node" />
/**
 * Fase 6 no SQLite: cada tipo de lançamento gravado aparece em Transações e no Fluxo depois de
 * fechar e reabrir a base, e o desfazer volta tudo (também depois de reabrir).
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { parseEntryPhrase } from '@agent/interpret'
import { addBill, addCardPurchase, addEntry, initialSetup, recategorize, saveCard } from '@data/commands'
import { newId, type Draft } from '@data/draft'
import { monthMovements } from '@domain/cashflow'
import { EMPTY_FILTER, listTransactions, suggestCategory } from '@domain/transactions'
import { CATEGORIAS, type Snapshot } from '@domain/types'
import { engine } from '@domain/wallet'

import { SqliteStore } from '../store'
import { openNodeDb } from './node-sqlite'

const TODAY = '2026-03-20'
let dir: string
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'finai-tx-')) })
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const views = (s: Snapshot) => JSON.stringify({
  lista: listTransactions(s, { ...EMPTY_FILTER, periodo: 'Tudo' }, TODAY),
  fluxo: monthMovements(...engine(s), TODAY, 3).map((m) => [m.date, m.descricao, m.cents]),
})

async function seeded(file: string) {
  const store = await SqliteStore.open(openNodeDb(file), 'pessoal')
  await store.commit({
    id: newId(), tipo: 'cadastro_inicial', origem: 'tela', resumo: 'Cadastro inicial',
    run: (d: Draft) => {
      initialSetup(d, { conta: 'Nubank', saldoCentavos: 200_000, rendaCentavos: 500_000, proximoRecebimento: '2026-04-05', today: TODAY })
      saveCard(d, { nome: 'Roxinho', diaFechamento: 5, diaVencimento: 12, final: null })
    },
  }, 1)
  return store
}

const kinds: [string, (d: Draft) => unknown][] = [
  ['saída', (d) => addEntry(d, { tipo: 'Gasto', data: TODAY, descricao: 'Farmácia', valorCentavos: 3_590, categoria: 'Saúde', conta: 'Nubank' })],
  ['entrada', (d) => addEntry(d, { tipo: 'Receita', data: TODAY, descricao: 'Freela', valorCentavos: 80_000, categoria: 'Renda', conta: 'Nubank' })],
  ['série por 3 meses', (d) => addEntry(d, { tipo: 'Gasto', data: TODAY, descricao: 'Curso', valorCentavos: 9_000, categoria: 'Educação', conta: 'Nubank', recorrente: true, recorrenteAte: '2026-05' })],
  ['cartão em 24x', (d) => addCardPurchase(d, { data: TODAY, descricao: 'Notebook', valorCentavos: 600_000, categoria: 'Compras', cartao: 'Roxinho', parcelas: 24 })],
  ['conta a pagar', (d) => addBill(d, { nome: 'Dentista', valorCentavos: 25_000, vencimento: '2026-03-25', tipo: 'a_pagar' })],
]

describe('lançar e desfazer no SQLite', () => {
  it.each(kinds)('%s: grava, sobrevive a reabrir e o desfazer volta', async (_nome, run) => {
    const file = join(dir, 'finai-pessoal.db')
    const a = await seeded(file)
    const before = views(a.snapshot)
    const { acao } = await a.commit({ id: newId(), tipo: 't', origem: 'tela', resumo: 't', run }, 2)
    const after = views(a.snapshot)
    expect(after).not.toBe(before)
    await a.close()
    const b = await SqliteStore.open(openNodeDb(file), 'pessoal')
    expect(views(b.snapshot)).toBe(after)
    await b.undo(acao.id, 3)
    expect(views(b.snapshot)).toBe(before)
    await b.close()
  })

  it('a frase preenche os campos, e a regra ensinada vale no próximo lançamento', async () => {
    const p = parseEntryPhrase('35,90 de farmácia ontem no nubank', { categorias: CATEGORIAS, contas: ['Nubank'], cartoes: ['Roxinho'], metas: [] }, TODAY)
    expect(p).toMatchObject({ tipo: 'Gasto', valorCentavos: 3_590, conta: 'Nubank', data: '2026-03-19', noCartao: false })
    const card = parseEntryPhrase('geladeira 3.900 em 13x no roxinho', { categorias: CATEGORIAS, contas: ['Nubank'], cartoes: ['Roxinho'], metas: [] }, TODAY)
    expect(card).toMatchObject({ cartao: 'Roxinho', noCartao: true, parcelas: 13, valorCentavos: 390_000 })

    const a = await seeded(join(dir, 'finai-pessoal.db'))
    const { result } = await a.commit({ id: newId(), tipo: 't', origem: 'tela', resumo: 't', run: (d: Draft) => addEntry(d, { tipo: 'Gasto', data: TODAY, descricao: 'Padaria Pão Bom', valorCentavos: 1_500, categoria: 'Outros', conta: 'Nubank' }) }, 2)
    const t = result as { id: number; rev: number }
    await a.commit({ id: newId(), tipo: 't', origem: 'tela', resumo: 't', run: (d: Draft) => recategorize(d, { id: t.id, rev: a.snapshot.transacoes.find((x) => x.id === t.id)!.rev, categoria: 'Alimentação', aprender: true }) }, 3)
    expect(suggestCategory(a.snapshot, 'PADARIA PAO BOM')).toEqual({ categoria: 'Alimentação', fonte: 'aprendida' })
    await a.close()
  })
})
