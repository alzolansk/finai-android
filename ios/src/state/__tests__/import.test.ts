/// <reference types="jest" />
/// <reference types="node" />
/**
 * Fase 11: as faturas de `samples/` (CSV, XLSX, OFX) importam as mesmas 6 linhas (R$ 383,55) pela
 * revisão do iPhone, gravadas no SQLite; reimportar marca tudo como já importado; o extrato OFX
 * entra como movimentos da conta; desfazer volta tudo.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { initialSetup, saveCard } from '@data/commands'
import { newId, type Draft } from '@data/draft'
import { readFinancialBytes, type Extractors } from '@domain/importer/read'
import { invoiceView } from '@domain/queries'

import { openNodeDb } from '@/data/__tests__/node-sqlite'
import { SqliteStore } from '@/data/store'
import { blocker, changeCard, importCommand, startReview, summarize, switchDestino, toggleItem, type FileRead } from '../import-model'

const TODAY = '2026-04-01'
const SAMPLES = join(__dirname, '..', '..', '..', '..', 'samples')
const NONE: Extractors = { pdf: () => Promise.reject(new Error('sem pdf')), image: () => Promise.reject(new Error('sem foto')) }

async function readSample(name: string): Promise<FileRead> {
  const r = await readFinancialBytes({ name, bytes: new Uint8Array(readFileSync(join(SAMPLES, name))) }, TODAY, NONE, '')
  if (r.kind !== 'fatura') throw new Error('não leu')
  return r
}

async function seeded() {
  const store = await SqliteStore.open(openNodeDb(), 'pessoal')
  await store.commit({
    id: newId(), tipo: 'cadastro_inicial', origem: 'tela', resumo: 'Cadastro inicial',
    run: (d: Draft) => {
      initialSetup(d, { conta: 'Inter', saldoCentavos: 200_000, rendaCentavos: 500_000, proximoRecebimento: '2026-04-05', today: TODAY })
      saveCard(d, { nome: 'Nubank', diaFechamento: 3, diaVencimento: 10, final: null })
    },
  }, 1)
  return store
}

async function confirm(store: SqliteStore, review: ReturnType<typeof startReview>) {
  const ids = { importacaoId: newId(), acaoId: newId() }
  await store.commit({ id: ids.acaoId, tipo: 'importar', origem: 'importacao', resumo: 'importar', run: importCommand(review, ids, TODAY) }, 1)
  return ids.acaoId
}

describe.each(['fatura-exemplo.csv', 'fatura-exemplo.xlsx', 'fatura-exemplo.ofx'])('%s', (name) => {
  it('6 linhas, R$ 383,55 na fatura Nubank; reimportar: 0 novos, 6 já estavam no app', async () => {
    const store = await seeded()
    const review = startReview(await readSample(name), name, store.snapshot, TODAY)
    expect(review.destino).toBe('fatura')
    expect(review.cartao).toBe('Nubank')
    expect(blocker(review, TODAY)).toBeNull()
    expect(summarize(review)).toMatchObject({ novos: 6, jaEstavam: 0, marcadas: 6, liquido: 38355, frase: '6 novos' })
    await confirm(store, review)
    const fatura = store.snapshot.faturas.find((f) => f.referencia === 'Nubank')!
    expect(invoiceView(store.snapshot, fatura.id)!.totalCents).toBe(38355)

    for (const other of ['fatura-exemplo.csv', 'fatura-exemplo.ofx']) {
      const again = startReview(await readSample(other), other, store.snapshot, TODAY)
      expect(summarize(again)).toMatchObject({ novos: 0, jaEstavam: 6, marcadas: 0, frase: '0 novos, 6 já estavam no app' })
      expect(blocker(again, TODAY)).toBe('Marque pelo menos uma linha.')
    }
  })
})

it('extrato OFX de conta: entra na conta Inter, a fatura paga vem desmarcada e desfazer volta', async () => {
  const store = await seeded()
  const review = startReview(await readSample('extrato-exemplo.ofx'), 'extrato-exemplo.ofx', store.snapshot, TODAY)
  expect(review.destino).toBe('extrato')
  expect(review.conta).toBe('Inter')
  expect(summarize(review).marcadas).toBe(4)
  const before = store.snapshot.transacoes.length
  const acaoId = await confirm(store, review)
  expect(store.snapshot.transacoes.length).toBe(before + 4)
  expect(store.snapshot.importacoes[0]).toMatchObject({ destino: 'extrato', cartao: 'Inter' })
  await store.undo(acaoId)
  expect(store.snapshot.transacoes.length).toBe(before)
})

it('trocar fatura ↔ extrato refaz a análise; desmarcar e trocar o cartão mantêm o que a pessoa escolheu', async () => {
  const store = await seeded()
  let review = startReview(await readSample('fatura-exemplo.csv'), 'fatura-exemplo.csv', store.snapshot, TODAY)
  review = toggleItem(review, review.itens[3].id)
  review = changeCard(review, 'Outro', store.snapshot)
  expect(review.itens[3].selected).toBe(false)
  expect(summarize(review).liquido).toBe(38355 - 2345)
  const extrato = switchDestino(review, 'extrato', store.snapshot)
  expect(extrato.itens.find((i) => i.entry.amountCents < 0)!.categoria).toBe('Renda')
  expect(blocker({ ...review, vencimento: '31/02/2026' }, TODAY)).toMatch(/vencimento/)
})
