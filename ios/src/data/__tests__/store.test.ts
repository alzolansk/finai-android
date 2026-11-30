/// <reference types="jest" />
/// <reference types="node" />
/**
 * A camada SQLite do iOS: migração, gravação atômica e idempotente, desfazer, e a ponte com o
 * Android (o backup gerado pelo Kotlin, em `web/tests/golden/`, gravado e relido daqui precisa
 * dar o mesmo livre até o centavo).
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { addEntry, initialSetup } from '@data/commands'
import { ConflictError, newId, type Draft } from '@data/draft'
import { demoSnapshot } from '@data/demo'
import { decodeBackup, encodeBackup } from '@domain/backup'
import { freeToSpend } from '@domain/cashflow'

import { IncompatibleDataError, SCHEMA_VERSION } from '../schema'
import { SqliteStore } from '../store'
import { openNodeDb } from './node-sqlite'

const goldenDir = join(__dirname, '../../../../web/tests/golden')
const goldens = readdirSync(goldenDir).filter((f) => f.endsWith('.json')).map((f) => ({ file: f, g: JSON.parse(readFileSync(join(goldenDir, f), 'utf8')) }))

const TODAY = '2026-03-20'
const gasto = (valor: number, descricao = 'Padaria') => ({ tipo: 'Gasto' as const, data: TODAY, descricao, valorCentavos: valor, categoria: 'Alimentação', conta: 'Nubank' })

let dir: string
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'finai-ios-')) })
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const fileDb = () => openNodeDb(join(dir, 'finai-pessoal.db'))

async function seeded() {
  const store = await SqliteStore.open(openNodeDb(), 'pessoal')
  await store.commit({
    id: newId(), tipo: 'cadastro_inicial', origem: 'tela', resumo: 'Cadastro inicial',
    run: (d: Draft) => initialSetup(d, { conta: 'Nubank', saldoCentavos: 200_000, rendaCentavos: 500_000, proximoRecebimento: '2026-04-05', today: TODAY }),
  }, 1)
  return store
}

describe('migração', () => {
  it('cria o esquema numa base nova e não refaz ao reabrir', async () => {
    const a = await SqliteStore.open(fileDb(), 'pessoal')
    const [{ user_version }] = await a.db.all<{ user_version: number }>('PRAGMA user_version')
    expect(user_version).toBe(SCHEMA_VERSION)
    expect(a.isEmpty).toBe(true)
    await a.close()
    const b = await SqliteStore.open(fileDb(), 'pessoal')
    expect(b.isEmpty).toBe(true)
    await b.close()
  })

  it('recusa abrir um banco de uma versão mais nova do app', async () => {
    const db = fileDb()
    await db.exec(`PRAGMA user_version = ${SCHEMA_VERSION + 1}`)
    await expect(SqliteStore.open(db, 'pessoal')).rejects.toBeInstanceOf(IncompatibleDataError)
    const [{ user_version }] = await db.all<{ user_version: number }>('PRAGMA user_version')
    expect(user_version).toBe(SCHEMA_VERSION + 1)
    await db.close()
  })
})

describe('backup do Android gravado no SQLite (cenários do Kotlin)', () => {
  it('há cenários', () => expect(goldens.length).toBeGreaterThanOrEqual(6))

  for (const { file, g } of goldens) {
    it(`${g.name}: mesmo livre depois de gravar, fechar e reabrir`, async () => {
      const { snapshot } = decodeBackup(g.backup, file, 0)
      const first = await SqliteStore.open(fileDb(), 'pessoal')
      await first.replaceAll(snapshot)
      await first.close()

      const store = await SqliteStore.open(fileDb(), 'pessoal')
      const s = store.snapshot
      expect(s).toEqual(snapshot)
      const f = freeToSpend(s.contas, s.transacoes, s.dividas, g.today, g.marginCents)
      if (g.expected.free === null) expect(f).toBeNull()
      else {
        expect(f!.freeCents).toBe(g.expected.free.freeCents)
        expect(f!.lowest).toEqual({ date: g.expected.free.lowestDate, cents: g.expected.free.lowestCents })
        expect(f!.windowEnd).toBe(g.expected.free.windowEnd)
      }
      await store.close()
    })

    it(`${g.name}: exportar e reimportar devolve o mesmo estado`, async () => {
      const { snapshot } = decodeBackup(g.backup, file, 0)
      const a = await SqliteStore.open(openNodeDb(), 'pessoal')
      await a.replaceAll(snapshot)
      const again = decodeBackup(encodeBackup(a.snapshot, 1), 'reimportado.json', 2).snapshot
      const b = await SqliteStore.open(openNodeDb(), 'pessoal')
      await b.replaceAll(again)
      for (const name of ['transacoes', 'contas', 'faturas', 'objetivos', 'dividas', 'orcamentos', 'assinaturas', 'memoria'] as const) {
        expect(b.snapshot[name]).toEqual(a.snapshot[name])
      }
      expect(b.snapshot.meta.margemCentavos).toBe(a.snapshot.meta.margemCentavos)
      const fa = freeToSpend(a.snapshot.contas, a.snapshot.transacoes, a.snapshot.dividas, g.today, g.marginCents)
      const fb = freeToSpend(b.snapshot.contas, b.snapshot.transacoes, b.snapshot.dividas, g.today, g.marginCents)
      expect(fb?.freeCents ?? null).toBe(fa?.freeCents ?? null)
    })
  }
})

describe('gravação atômica, idempotente e com desfazer', () => {
  it('o cadastro inicial calcula o livre e sobrevive a reabrir', async () => {
    const a = await SqliteStore.open(fileDb(), 'pessoal')
    await a.commit({
      id: newId(), tipo: 'cadastro_inicial', origem: 'tela', resumo: 'Cadastro inicial',
      run: (d) => initialSetup(d, { conta: 'Nubank', saldoCentavos: 200_000, rendaCentavos: 500_000, proximoRecebimento: '2026-04-05', margemCentavos: 50_000, today: TODAY,
        contas: [{ nome: 'Luz', valorCentavos: 18_000, dia: 25 }] }),
    })
    await a.close()
    const b = await SqliteStore.open(fileDb(), 'pessoal')
    const s = b.snapshot
    expect(s.meta.margemCentavos).toBe(50_000)
    expect(s.meta.contasBancarias).toEqual(['Nubank'])
    const f = freeToSpend(s.contas, s.transacoes, s.dividas, TODAY, s.meta.margemCentavos)
    expect(f!.freeCents).toBe(200_000 - 18_000 - 50_000)
    await b.close()
  })

  it('a mesma ação reenviada (duplo toque) grava uma vez só', async () => {
    const store = await seeded()
    const spec = { id: newId(), tipo: 'lancar', origem: 'tela' as const, resumo: 'Padaria', run: (d: Draft) => addEntry(d, gasto(1500)) }
    const [a, b] = await Promise.all([store.commit(spec), store.commit(spec)])
    expect([a.applied, b.applied].sort()).toEqual([false, true])
    expect(store.snapshot.transacoes.filter((t) => t.descricao === 'Padaria')).toHaveLength(1)
  })

  it('se o comando falha no meio, nada da ação fica gravado', async () => {
    const store = await seeded()
    const before = store.snapshot.transacoes.length
    const seq = store.snapshot.meta.seq
    await expect(store.commit({
      id: newId(), tipo: 'x', origem: 'tela', resumo: 'x',
      run: (d) => {
        addEntry(d, gasto(1500))
        addEntry(d, gasto(0))
      },
    })).rejects.toThrow('maior que zero')
    await store.reload()
    expect(store.snapshot.transacoes).toHaveLength(before)
    expect(store.snapshot.meta.seq).toBe(seq)
    expect(store.snapshot.acoes.filter((a) => a.tipo === 'x')).toHaveLength(0)
  })

  it('desfazer devolve o estado de antes, e desfazer de novo não muda nada', async () => {
    const store = await seeded()
    const before = store.snapshot.transacoes
    const { acao } = await store.commit({ id: newId(), tipo: 'lancar', origem: 'tela', resumo: 'Padaria', run: (d) => addEntry(d, gasto(1500)) })
    expect(store.snapshot.transacoes).toHaveLength(before.length + 1)
    const done = await store.undo(acao.id)
    expect(done.desfeitaEm).not.toBeNull()
    expect(store.snapshot.transacoes).toEqual(before)
    await store.undo(acao.id)
    expect(store.snapshot.transacoes).toEqual(before)
  })

  it('desfazer recusa se o registro mudou depois da ação', async () => {
    const store = await seeded()
    const { acao, result } = await store.commit({ id: newId(), tipo: 'lancar', origem: 'tela', resumo: 'Padaria', run: (d) => addEntry(d, gasto(1500)) })
    await store.commit({ id: newId(), tipo: 'editar', origem: 'tela', resumo: 'x', run: (d) => d.put('transacoes', { ...d.get('transacoes', result!.id)!, descricao: 'Pão' }) })
    await expect(store.undo(acao.id)).rejects.toBeInstanceOf(ConflictError)
    expect(store.snapshot.transacoes.find((t) => t.id === result!.id)?.descricao).toBe('Pão')
  })

  it('o desfazer da ação de cadastro esvazia a base de novo', async () => {
    const store = await seeded()
    await store.undo(store.snapshot.acoes[0].id)
    expect(store.isEmpty).toBe(true)
  })

  it('a demonstração (comandos compartilhados) grava e relê igual', async () => {
    const demo = demoSnapshot(TODAY, 1)
    const store = await SqliteStore.open(openNodeDb(), 'demo')
    await store.replaceAll(demo)
    expect(store.snapshot).toEqual(demo)
  })
})
