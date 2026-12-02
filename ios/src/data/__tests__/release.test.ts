/// <reference types="jest" />
/// <reference types="node" />
/**
 * Fase 14 (1.0): desempenho com 2 anos de dados, app sem dados, backup estragado e troca de
 * iPhone (backup → aparelho novo com o mesmo livre).
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { BackupError, decodeBackup, encodeBackup } from '@domain/backup'
import { freeToSpend } from '@domain/cashflow'
import { addDays, type ISODate } from '@domain/civil'
import { EMPTY_FILTER, listTransactions } from '@domain/transactions'
import { CATEGORIAS, emptySnapshot, novaTransacao, type Snapshot, type Transacao } from '@domain/types'
import { engine } from '@domain/wallet'

import { computeFinance } from '../../state/finance'
import { buildGlance } from '../../state/glance'
import { computeGoals } from '../../state/goals-model'
import { computeHome } from '../../state/home-model'
import { SqliteStore } from '../store'
import { openNodeDb } from './node-sqlite'

jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(async () => null), setItem: jest.fn(async () => undefined) }))

const TODAY = '2026-12-02'
let dir: string
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'finai-rel-')) })
afterEach(() => rmSync(dir, { recursive: true, force: true }))

/** Dois anos de uso: salário mensal, contas fixas, 5 gastos por dia e compras parceladas no cartão. */
function twoYears(): Snapshot {
  const s = emptySnapshot(0)
  s.meta.contasBancarias = ['Inter', 'Dinheiro']
  const t: Transacao[] = []
  let id = 1
  const push = (p: Parameters<typeof novaTransacao>[0]) => t.push({ ...novaTransacao(p), id: id++, rev: 1 })
  const start: ISODate = addDays(TODAY, -730)
  push({ data: start, descricao: 'Saldo inicial', valorCentavos: 300_000, categoria: 'Renda', contaOrigem: 'Inter', tipo: 'Receita', extra: true })
  push({ data: '2024-12-05', descricao: 'Salário', valorCentavos: 650_000, categoria: 'Renda', contaOrigem: 'Inter', tipo: 'Receita', recorrente: true, rendaPrincipal: true, diaRecorrencia: 5 })
  push({ data: '2024-12-10', descricao: 'Aluguel', valorCentavos: 180_000, categoria: 'Moradia', contaOrigem: 'Inter', recorrente: true, diaRecorrencia: 10 })
  push({ data: '2024-12-15', descricao: 'Internet', valorCentavos: 9_990, categoria: 'Moradia', contaOrigem: 'Inter', recorrente: true, diaRecorrencia: 15 })
  const places = ['Mercado Central', 'Padaria', 'Uber', 'Farmácia', 'Cinema', 'Posto Shell', 'iFood']
  for (let d = 0; d < 730; d++) {
    const day = addDays(start, d)
    for (let k = 0; k < 5; k++) {
      push({ data: day, descricao: places[(d + k) % places.length], valorCentavos: 900 + ((d * 7 + k * 13) % 60) * 100, categoria: CATEGORIAS[(d + k) % 9], contaOrigem: k === 4 ? 'Dinheiro' : 'Inter' })
    }
  }
  s.transacoes = t
  s.meta.seq = id + 10
  return s
}

const time = <T,>(fn: () => T): [T, number] => {
  const t0 = performance.now()
  const r = fn()
  return [r, performance.now() - t0]
}

it('2 anos de dados: abre do SQLite e calcula as telas dentro do orçamento de tempo', async () => {
  const big = twoYears()
  expect(big.transacoes.length).toBeGreaterThan(3600)
  const file = join(dir, 'grande.db')
  const first = await SqliteStore.open(openNodeDb(file), 'pessoal')
  await first.replaceAll(big)
  await first.close()

  const t0 = performance.now()
  const store = await SqliteStore.open(openNodeDb(file), 'pessoal')
  const openMs = performance.now() - t0
  const s = store.snapshot
  expect(s.transacoes.length).toBe(big.transacoes.length)

  const [fin, financeMs] = time(() => computeFinance(s, TODAY))
  const [, homeMs] = time(() => computeHome(s, TODAY, fin.free, fin.cards))
  const [, goalsMs] = time(() => computeGoals(s, TODAY, fin.free))
  const [list, listMs] = time(() => listTransactions(s, { ...EMPTY_FILTER, periodo: 'Tudo' }, TODAY))
  const [, glanceMs] = time(() => buildGlance(s, TODAY, false))
  expect(fin.free).not.toBeNull()
  expect(list.count).toBeGreaterThan(3600)
  const report = { openMs, financeMs, homeMs, goalsMs, listMs, glanceMs }
  // Folga larga para a máquina do CI; no iPhone o Hermes é mais lento que o Node, mas a ordem de grandeza vale.
  expect(openMs).toBeLessThan(4000)
  expect(financeMs + homeMs + goalsMs + glanceMs).toBeLessThan(4000)
  expect(listMs).toBeLessThan(2000)
  process.stdout.write(`desempenho (ms): ${JSON.stringify(Object.fromEntries(Object.entries(report).map(([k, v]) => [k, Math.round(v)])))}\n`)
  await store.close()
})

it('app sem dados: nenhuma tela quebra', () => {
  const s = emptySnapshot(0)
  const fin = computeFinance(s, TODAY)
  expect(() => computeHome(s, TODAY, fin.free, fin.cards)).not.toThrow()
  expect(() => computeGoals(s, TODAY, fin.free)).not.toThrow()
  expect(buildGlance(s, TODAY, false)).toMatchObject({ livre: null, proximas: [], meta: null })
})

it('backup estragado ou cortado: erro claro e a base continua como estava', async () => {
  const store = await SqliteStore.open(openNodeDb(join(dir, 'b.db')), 'pessoal')
  await store.replaceAll(twoYears())
  const before = store.snapshot.transacoes.length
  const good = encodeBackup(store.snapshot, 0)
  for (const bad of [good.slice(0, good.length / 2), '{"format":"outro"}', 'lixo', '']) {
    expect(() => decodeBackup(bad, 'ruim.json', 0)).toThrow(BackupError)
  }
  expect(store.snapshot.transacoes.length).toBe(before)
  await store.close()
})

it('troca de iPhone: o backup no aparelho novo dá o mesmo livre', async () => {
  const old = await SqliteStore.open(openNodeDb(join(dir, 'velho.db')), 'pessoal')
  await old.replaceAll(twoYears())
  const text = encodeBackup(old.snapshot, Date.now())
  const novo = await SqliteStore.open(openNodeDb(join(dir, 'novo.db')), 'pessoal')
  expect(novo.isEmpty).toBe(true)
  await novo.replaceAll(decodeBackup(text, 'finai-backup.json', Date.now()).snapshot)
  const a = freeToSpend(...engine(old.snapshot), TODAY, old.snapshot.meta.margemCentavos)
  const b = freeToSpend(...engine(novo.snapshot), TODAY, novo.snapshot.meta.margemCentavos)
  expect(b?.freeCents).toBe(a?.freeCents)
  expect(novo.snapshot.transacoes.length).toBe(old.snapshot.transacoes.length)
  await old.close()
  await novo.close()
})
