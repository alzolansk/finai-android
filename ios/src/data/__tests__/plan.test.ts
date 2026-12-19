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
import { freeToSpend, monthLows, project } from '@domain/cashflow'
import { addDays } from '@domain/civil'
import { calendarMonths, periodSummaries, salaryCycles } from '@domain/cycles'
import { flowCalendar, flowProjection, incomeCommitment, purchaseAdvice, simulatePurchase, wishlistPlan, type Desejo } from '@domain/plan'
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

  it('ciclo e mês do cadastro inicial: o saldo inicial não é receita; o conselho não grava', async () => {
    const a = await seeded(join(dir, 'finai-pessoal.db'))
    const before = JSON.stringify(a.snapshot)
    // Antes do primeiro salário (05/04), o ciclo de hoje vai até a véspera dele.
    const [first, second] = periodSummaries(a.snapshot, TODAY, salaryCycles(a.snapshot, TODAY, 0, 1))
    expect([first.period.from, first.period.to, first.period.income]).toEqual([TODAY, '2026-04-04', null])
    expect(first.adjustCents).toBe(200_000)
    expect(first.incomeCents).toBe(0)
    expect(second.period.income?.cents).toBe(500_000)
    expect(second.incomeCents).toBe(500_000)
    expect(second.openingCents).toBe(first.closingCents)
    const [march] = periodSummaries(a.snapshot, TODAY, calendarMonths(TODAY, 0, 0))
    expect(march.incomeCents).toBe(0)
    const advice = purchaseAdvice(a.snapshot, TODAY, { valorCentavos: 50_000, data: TODAY, cartao: null, parcelas: 1, categoria: 'Compras' })
    expect(advice.level).toBe('Confortável')
    expect(JSON.stringify(a.snapshot)).toBe(before)
    await a.close()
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
    const advice = purchaseAdvice(s, g.today, { valorCentavos: 100_000, data: g.today, cartao: null, parcelas: 1, categoria: 'Compras' })
    expect(['Confortável', 'Apertado', 'Não recomendado']).toContain(advice.level)
    // Um nível nunca é mais otimista que o fluxo lançado.
    if (sim.verdict === 'Não cabe') expect(advice.level).toBe('Não recomendado')
  })

  it.each(goldens.map((g) => [g.name, g]))('%s: ciclos e meses fecham com o calendário', (_n, g) => {
    const { snapshot: s } = decodeBackup(g.backup, 'g.json', 0)
    for (const periods of [salaryCycles(s, g.today, 2, 3), calendarMonths(g.today, 2, 3)]) {
      const sums = periodSummaries(s, g.today, periods)
      sums.forEach((x, i) => {
        expect(x.closingCents).toBe(x.openingCents + x.incomeCents + x.adjustCents - x.billsCents - x.spentCents - x.goalsRegisteredCents)
        if (i > 0 && sums[i - 1].period.to === addDays(x.period.from, -1)) expect(x.openingCents).toBe(sums[i - 1].closingCents)
        const day = flowCalendar(s, g.today, x.period.to.slice(0, 7)).days.find((d) => d.date === x.period.to)!
        if (day.balanceCents != null) expect(day.balanceCents).toBe(x.closingCents)
        if (x.period.status !== 'passado') expect(x.availableCents).toBeGreaterThanOrEqual(0)
      })
    }
  })

  it.each(goldens.map((g) => [g.name, g]))('%s: o livre do ciclo de hoje é o do Início e as metas somam o valor mensal', (_n, g) => {
    const { snapshot: s } = decodeBackup(g.backup, 'g.json', 0)
    const cycles = salaryCycles(s, g.today, 2, 5)
    if (!cycles.length) return
    const sums = periodSummaries(s, g.today, cycles)
    const cur = sums.find((x) => x.period.status === 'atual')!
    const free = freeToSpend(...engine(s), g.today, s.meta.margemCentavos)
    if (free && !free.shortfall && cur.period.to === free.windowEnd) expect(Math.max(0, cur.freeCents!)).toBe(free.freeCents)
    // Em cada mês do meio da lista (todos os recebimentos dele estão na lista), a soma das partes é o valor mensal.
    const refs = [...new Set(sums.map((x) => x.period.income?.ref).filter((m): m is string => !!m))].sort()
    for (const m of refs.slice(1, -1)) {
      const inMonth = sums.filter((x) => x.period.income?.ref === m && x.period.status !== 'passado')
      if (!inMonth.length) continue
      const byGoal = new Map<number, { ask: number; monthly: number }>()
      for (const x of inMonth) for (const share of x.goals) {
        const cur = byGoal.get(share.id) ?? { ask: 0, monthly: share.monthlyCents }
        byGoal.set(share.id, { ask: cur.ask + share.askCents, monthly: share.monthlyCents })
      }
      for (const { ask, monthly } of byGoal.values()) if (ask > 0) expect(ask).toBe(monthly)
    }
  })
})
