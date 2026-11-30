/**
 * Compara o motor da web com o do Android. Os arquivos em tests/golden são gerados pelo teste
 * Kotlin `WebGoldenScenariosTest` (backup real + números calculados lá). Aqui o mesmo backup é
 * importado pelo caminho normal e cada número precisa bater até o centavo.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { decodeBackup } from '../src/domain/backup'
import {
  accountBalanceToday, balanceByAccount, findNextIncome, freeToSpend, monthLows, paymentWindow, project, variableProvision,
} from '../src/domain/cashflow'

const dir = join(__dirname, 'golden')
const files = readdirSync(dir).filter((f) => f.endsWith('.json'))

describe('paridade com o Android (cenários de referência)', () => {
  it('há cenários gerados pelo Android', () => expect(files.length).toBeGreaterThanOrEqual(6))

  for (const file of files) {
    const g = JSON.parse(readFileSync(join(dir, file), 'utf8'))
    const e = g.expected
    describe(g.name, () => {
      const { snapshot: s, summary } = decodeBackup(g.backup, file, 0)
      const today: string = g.today

      it('lê o backup sem avisos de relação quebrada', () => {
        expect(summary.schemaVersion).toBe(22)
        expect(summary.avisos.filter((a) => !a.startsWith('As datas'))).toEqual([])
      })
      it('saldo em conta', () => expect(accountBalanceToday(s.contas, s.transacoes, s.dividas, today)).toBe(e.accountCents))
      it('saldo por conta', () => {
        const split = balanceByAccount(s.contas, s.transacoes, s.dividas, today, g.accounts)
        expect(split.main).toBe(e.mainAccount)
        expect(split.shares).toEqual(e.byAccount)
        expect(split.shares.reduce((a, x) => a + x.cents, 0)).toBe(e.accountCents)
      })
      it('próxima renda', () => {
        const n = findNextIncome(s.transacoes, today)
        if (e.nextIncome === null) return expect(n).toBeNull()
        expect({ date: n!.date, cents: n!.cents, estimated: n!.estimated, part: n!.part }).toEqual(e.nextIncome)
      })
      it('livre, dia mais apertado, falta e série diária', () => {
        const f = freeToSpend(s.contas, s.transacoes, s.dividas, today, g.marginCents)
        if (e.free === null) return expect(f).toBeNull()
        expect(f!.freeCents).toBe(e.free.freeCents)
        expect(f!.perDayCents).toBe(e.free.perDayCents)
        expect(f!.days).toBe(e.free.days)
        expect(f!.windowEnd).toBe(e.free.windowEnd)
        expect(f!.lowest).toEqual({ date: e.free.lowestDate, cents: e.free.lowestCents })
        expect(f!.insideMargin).toBe(e.free.insideMargin)
        expect(f!.shortfall?.cents ?? null).toBe(e.free.shortfallCents)
        expect(f!.shortfall?.date ?? null).toBe(e.free.shortfallDate)
        expect(f!.series.map((d) => [d.date, d.cents])).toEqual(e.free.series)
        expect(f!.movements.map((m) => [m.date, m.cents, m.descricao, m.balanceAfterCents])).toEqual(e.free.movements)
      })
      it('projeção de 120 dias e pior saldo de cada mês', () => {
        const p = project(s.contas, s.transacoes, s.dividas, today, g.projectionEnd)
        expect(p.end).toBe(e.projection.end)
        expect(p.lowest).toEqual({ date: e.projection.lowestDate, cents: e.projection.lowestCents })
        expect(p.series.map((d) => [d.date, d.cents])).toEqual(e.projection.series)
        expect(monthLows(p).map((m) => [m.month, m.low.date, m.low.cents])).toEqual(e.projection.monthLows)
      })
      it('estimativa do dia a dia fica à parte e bate', () => {
        const provision = variableProvision(s.contas, s.transacoes, s.dividas, today)
        expect(provision).toEqual(e.provision)
        const p = project(s.contas, s.transacoes, s.dividas, today, g.projectionEnd, [], provision)
        expect(p.lowest).toEqual({ date: e.projectionWithProvision.lowestDate, cents: e.projectionWithProvision.lowestCents })
        expect(p.series[p.series.length - 1].cents).toBe(e.projectionWithProvision.lastCents)
      })
      it('primeira data viável de uma compra', () => {
        const w = paymentWindow(project(s.contas, s.transacoes, s.dividas, today, g.projectionEnd), e.paymentWindow.amountCents, g.marginCents)
        expect(w.firstViable).toBe(e.paymentWindow.firstViable)
        expect(w.firstWithMargin).toBe(e.paymentWindow.firstWithMargin)
        expect(w.lowestAfter?.cents ?? null).toBe(e.paymentWindow.lowestAfterCents)
      })
    })
  }
})
