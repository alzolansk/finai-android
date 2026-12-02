import { describe, expect, it } from 'vitest'
import { addBill, payBill, payDebtInstallment, saveDebt, saveGoal } from '../src/data/commands'
import { newId } from '../src/data/store'
import { freeToSpend } from '../src/domain/cashflow'
import { homeWeek, overdueCommitments } from '../src/domain/home'
import { engine } from '../src/domain/wallet'
import { freshStore, seed } from './helpers'

const TODAY = '2026-03-20'
const run = <R,>(store: Awaited<ReturnType<typeof freshStore>>, fn: Parameters<typeof store.commit<R>>[0]['run']) =>
  store.commit({ id: newId(), tipo: 't', origem: 'tela', resumo: 't', run: fn })

describe('contas e parcelas atrasadas', () => {
  it('aparecem para pagar; pagar no vencimento tira da lista e devolve o livre', async () => {
    const store = await freshStore()
    await seed(store)
    await run(store, (d) => addBill(d, { nome: 'Luz', valorCentavos: 18_000, vencimento: '2026-03-10', tipo: 'a_pagar' }))
    await run(store, (d) => addBill(d, { nome: 'Aluguel futuro', valorCentavos: 90_000, vencimento: '2026-03-25', tipo: 'a_pagar' }))
    await run(store, (d) => saveDebt(d, { nome: 'Empréstimo', parcelada: true, valorCentavos: 50_000, total: 10, pagas: 2, proximoVencimento: '2026-03-05', taxaBasisPoints: 0 } as never))
    const s = store.snapshot
    const late = overdueCommitments(s, TODAY)
    expect(late.map((m) => [m.descricao, m.date, m.source?.kind])).toEqual([
      ['Empréstimo', '2026-03-05', 'parcela'],
      ['Luz', '2026-03-10', 'conta'],
    ])
    // O "Próximos compromissos" só olha de hoje em diante: era por isso que o atrasado sumia.
    expect(homeWeek(s, TODAY).some((m) => m.descricao === 'Luz')).toBe(false)

    const luz = s.contas.find((c) => c.nome === 'Luz')!
    await run(store, (d) => payBill(d, luz.id, '2026-03-10', luz.rev, 'Nubank'))
    const debt = store.snapshot.dividas[0]
    await run(store, (d) => payDebtInstallment(d, debt.id, 'Nubank', '2026-03-05', debt.rev))
    const after = store.snapshot
    expect(overdueCommitments(after, TODAY)).toEqual([])
    expect(after.contas.find((c) => c.nome === 'Luz')).toMatchObject({ status: 'pago', pagoDia: '2026-03-10', pagoCom: 'Nubank' })
    expect(freeToSpend(...engine(after), TODAY, after.meta.margemCentavos)).not.toBeNull()
  })
})

describe('corrigir o valor guardado da meta', () => {
  it('de 3.300 para 1.980 sem criar movimento nem mudar o saldo das contas', async () => {
    const store = await freshStore()
    await seed(store)
    const g = (await run(store, (d) => saveGoal(d, { nome: 'Reserva', valorAlvoCentavos: 0, prazo: '2026-12-31', continua: true, guardadoCentavos: 330_000 }))).result!
    expect(g.valorGuardadoCentavos).toBe(330_000)
    const before = store.snapshot
    const freeBefore = freeToSpend(...engine(before), TODAY, before.meta.margemCentavos)
    const edited = (await run(store, (d) => saveGoal(d, { id: g.id, rev: store.snapshot.objetivos.find((o) => o.id === g.id)!.rev, nome: 'Reserva', valorAlvoCentavos: 0, prazo: '2026-12-31', continua: true, guardadoCentavos: 198_000 }))).result!
    expect(edited.valorGuardadoCentavos).toBe(198_000)
    expect(store.snapshot.transacoes.length).toBe(before.transacoes.length)
    expect(freeToSpend(...engine(store.snapshot), TODAY, store.snapshot.meta.margemCentavos)?.freeCents).toBe(freeBefore?.freeCents)
  })

  it('meta com valor: corrigir abaixo do alvo reabre; sem o campo, o guardado fica', async () => {
    const store = await freshStore()
    const g = (await run(store, (d) => saveGoal(d, { nome: 'Viagem', valorAlvoCentavos: 100_000, prazo: '2026-12-31', guardadoCentavos: 100_000 }))).result!
    expect(g.concluidoEm).not.toBeNull()
    const lower = (await run(store, (d) => saveGoal(d, { id: g.id, rev: store.snapshot.objetivos.find((o) => o.id === g.id)!.rev, nome: 'Viagem', valorAlvoCentavos: 100_000, prazo: '2026-12-31', guardadoCentavos: 40_000 }))).result!
    expect(lower).toMatchObject({ valorGuardadoCentavos: 40_000, concluidoEm: null })
    const same = (await run(store, (d) => saveGoal(d, { id: g.id, rev: store.snapshot.objetivos.find((o) => o.id === g.id)!.rev, nome: 'Viagem 2', valorAlvoCentavos: 100_000, prazo: '2026-12-31' }))).result!
    expect(same.valorGuardadoCentavos).toBe(40_000)
    await expect(run(store, (d) => saveGoal(d, { nome: 'X', valorAlvoCentavos: 1, prazo: '2026-12-31', guardadoCentavos: -1 }))).rejects.toThrow(/guardado/)
  })
})
