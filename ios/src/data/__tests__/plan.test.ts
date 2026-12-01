/// <reference types="jest" />
/// <reference types="node" />
/**
 * Fase 7 no SQLite: simular não grava nada; a compra lançada pelo "Fiz a compra" dá, depois de
 * reabrir a base, o mesmo menor saldo de cada mês que a simulação mostrou; a lista de desejos
 * sobrevive a fechar e reabrir.
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { addCardPurchase, initialSetup, saveCard } from '@data/commands'
import { newId, type Draft } from '@data/draft'
import { decodeBackup } from '@domain/backup'
import { monthLows, project } from '@domain/cashflow'
import { flowCalendar, flowProjection, incomeCommitment, simulatePurchase, wishlistPlan, type Desejo } from '@domain/plan'
import { engine } from '@domain/wallet'

import { SqliteStore } from '../store'
import { openNodeDb } from './node-sqlite'

const TODAY = '2026-03-20'
let dir: string
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'finai-plan-')) })
afterEach(() => rmSync(dir, { recursive: true, force: true }))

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

describe('simulador e lista de desejos no SQLite', () => {
  it('simular não grava; lançar a compra dá os números que a simulação mostrou', async () => {
    const file = join(dir, 'finai-pessoal.db')
    const a = await seeded(file)
    const before = JSON.stringify(a.snapshot)
    const sim = simulatePurchase(a.snapshot, TODAY, { valorCentavos: 390_000, data: TODAY, cartao: 'Roxinho', parcelas: 3 }, 'Geladeira')
    expect(JSON.stringify(a.snapshot)).toBe(before)
    expect(sim.schedule.payments.map((p) => p.date)).toEqual(['2026-04-12', '2026-05-12', '2026-06-12'])

    await a.commit({ id: newId(), tipo: 'compra_cartao', origem: 'tela', resumo: 'Geladeira', run: (d: Draft) =>
      addCardPurchase(d, { data: TODAY, descricao: 'Geladeira', valorCentavos: 390_000, categoria: 'Casa', cartao: 'Roxinho', parcelas: 3 }) }, 2)
    await a.close()
    const b = await SqliteStore.open(openNodeDb(file), 'pessoal')
    const lows = monthLows(project(...engine(b.snapshot), TODAY, sim.horizonEnd)).map((m) => m.low.cents)
    expect(sim.months.map((m) => m.withCents)).toEqual(lows)
    await b.close()
  })

  it('a lista de desejos fica no espaço e volta ao reabrir', async () => {
    const file = join(dir, 'finai-pessoal.db')
    const a = await seeded(file)
    const list: Desejo[] = [{ id: 'x', nome: 'Bicicleta', valorCentavos: 50_000 }]
    await a.kvSet('desejos', list)
    await a.close()
    const b = await SqliteStore.open(openNodeDb(file), 'pessoal')
    const back = await b.kvGet<Desejo[]>('desejos')
    expect(back).toEqual(list)
    expect(wishlistPlan(b.snapshot, TODAY, back!).linhas[0].quando).toBe(TODAY)
    await b.close()
  })
})

describe('Planejar com os backups do Android', () => {
  const goldenDir = join(__dirname, '../../../../web/tests/golden')
  const goldens = readdirSync(goldenDir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(goldenDir, f), 'utf8')))
  it.each(goldens.map((g) => [g.name, g]))('%s: Fluxo, comprometimento e simulador calculam', (_n, g) => {
    const { snapshot: s } = decodeBackup(g.backup, 'g.json', 0)
    const p = flowProjection(s, g.today)
    expect(p.series[0].date).toBe(g.today)
    expect(flowCalendar(s, g.today, g.today.slice(0, 7)).days.length).toBeGreaterThan(27)
    const c = incomeCommitment(s, g.today.slice(0, 7), g.today)
    expect(c.ratio == null || Number.isFinite(c.ratio)).toBe(true)
    const sim = simulatePurchase(s, g.today, { valorCentavos: 100_000, data: g.today, cartao: null, parcelas: 1 })
    expect(['Cabe', 'Apertado', 'Não cabe']).toContain(sim.verdict)
  })
})
