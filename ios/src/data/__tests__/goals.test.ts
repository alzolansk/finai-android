/// <reference types="jest" />
/// <reference types="node" />
/**
 * Fase 8 no SQLite: meta com itens, aporte, limite, assinatura e dívida gravados, reabertos e
 * desfeitos; o modelo de Planejar › Metas dá o mesmo selo, o mesmo fim previsto e o mesmo total
 * em parcelas depois de reabrir a base.
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { contribute, initialSetup, payDebtInstallment, saveDebt, saveGoal, saveLimit, saveSubscription } from '@data/commands'
import { newId, type Draft } from '@data/draft'
import { budgetMonth, subscriptionLines } from '@domain/budget'
import { freeToSpend } from '@domain/cashflow'
import { engine } from '@domain/wallet'

import { computeGoals } from '@/state/goals-model'

import { SqliteStore } from '../store'
import { openNodeDb } from './node-sqlite'

const TODAY = '2026-03-20'
let dir: string
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'finai-goals-')) })
afterEach(() => rmSync(dir, { recursive: true, force: true }))

let seq = 1
const run = (store: SqliteStore, tipo: string, fn: (d: Draft) => unknown) =>
  store.commit({ id: newId(), tipo, origem: 'tela', resumo: tipo, run: fn }, seq++)

async function seeded(file: string) {
  const store = await SqliteStore.open(openNodeDb(file), 'pessoal')
  await run(store, 'cadastro_inicial', (d) => initialSetup(d, { conta: 'Nubank', saldoCentavos: 300_000, rendaCentavos: 500_000, proximoRecebimento: '2026-04-05', today: TODAY }))
  return store
}

describe('Orçamento e Metas no SQLite', () => {
  it('grava, reabre com os mesmos números e desfaz', async () => {
    const file = join(dir, 'finai-pessoal.db')
    const a = await seeded(file)
    await run(a, 'nova_meta', (d) => saveGoal(d, {
      nome: 'Viagem', valorAlvoCentavos: 600_000, prazo: '2026-09-30',
      itens: [{ id: 'p', nome: 'Passagens', valorCentavos: 400_000, feito: false }, { id: 'h', nome: 'Hotel', valorCentavos: 200_000, feito: false }],
    }))
    await run(a, 'reserva', (d) => saveGoal(d, { nome: 'Reserva', valorAlvoCentavos: 0, prazo: '2027-12-31', continua: true, aporteMensalCentavos: 10_000 }))
    const viagem = a.snapshot.objetivos.find((o) => o.nome === 'Viagem')!
    const free0 = freeToSpend(...engine(a.snapshot), TODAY, 30_000)!.freeCents
    await run(a, 'aporte', (d) => contribute(d, viagem.id, 100_000, 'Nubank', TODAY))
    // Guardar sai do livre (é dinheiro que não está mais para gastar).
    expect(freeToSpend(...engine(a.snapshot), TODAY, 30_000)!.freeCents).toBe(free0 - 100_000)
    await run(a, 'limite', (d) => saveLimit(d, 'Alimentação', '2026-03', 80_000))
    await run(a, 'assinatura', (d) => saveSubscription(d, { nome: 'Netflix', valorCentavos: 5_590 }))
    await run(a, 'divida', (d) => saveDebt(d, { nome: 'Celular', parcelada: true, valorCentavos: 19_000, total: 12, pagas: 6, proximoVencimento: '2026-03-25', taxaBasisPoints: 400 }))
    const before = computeGoals(a.snapshot, TODAY, freeToSpend(...engine(a.snapshot), TODAY, 30_000))
    expect(before.active.map((g) => [g.goal.nome, g.seal])).toEqual([['Viagem', 'Em dia'], ['Reserva', 'Contínua']])
    expect(before.active[0].items).toMatchObject({ totalCents: 600_000, feitos: 0 })
    expect(before.debts.ordered[0].end).toEqual({ date: '2026-08-25', kind: 'contrato' })
    expect(before.overview).toMatchObject({ openCents: 114_000, monthCents: 19_000, freeFrom: '2026-09' })
    await a.close()

    const b = await SqliteStore.open(openNodeDb(file), 'pessoal')
    const after = computeGoals(b.snapshot, TODAY, freeToSpend(...engine(b.snapshot), TODAY, 30_000))
    expect(after.active.map((g) => [g.goal.nome, g.seal, g.askCents])).toEqual(before.active.map((g) => [g.goal.nome, g.seal, g.askCents]))
    expect(after.active[0].goal.itens).toEqual(before.active[0].goal.itens)
    expect(after.debts).toEqual(before.debts)
    expect(budgetMonth(b.snapshot, TODAY).limitTotalCents).toBe(80_000)
    expect(subscriptionLines(b.snapshot, TODAY)[0].anualCents).toBe(67_080)

    // Registrar a parcela e desfazer volta a dívida como estava.
    const debt = b.snapshot.dividas[0]
    const paid = await run(b, 'pagar_parcela', (d) => payDebtInstallment(d, debt.id, 'Nubank', TODAY, debt.rev))
    expect(b.snapshot.dividas[0].parcelasRestantes).toBe(5)
    await b.undo(paid.acao!.id)
    // O desfazer é uma gravação nova: só a versão (`rev`) anda.
    expect({ ...b.snapshot.dividas[0], rev: 0 }).toEqual({ ...debt, rev: 0 })
    await b.close()
  })
})
