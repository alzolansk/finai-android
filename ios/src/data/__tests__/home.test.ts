/// <reference types="jest" />
/// <reference types="node" />
/**
 * Início (Fase 5): os números do Início saem dos backups do Android sem erro, e a dispensa de um
 * aviso, gravada no SQLite, sobrevive a fechar e reabrir e vai no backup no formato do Android.
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { addBill, payBill } from '@data/commands'
import { newId, type Draft } from '@data/draft'
import { demoSnapshot } from '@data/demo'
import { decodeBackup, encodeBackup } from '@domain/backup'
import { freeToSpend } from '@domain/cashflow'
import { avisosOf, dismissInbox, inboxItems, monthLimits, periodFlow, visibleInbox, withAvisos, HOME_PERIODS } from '@domain/home'
import { cardInvoices, engine, wallet } from '@domain/wallet'

import { computeHome } from '../../state/home-model'
import { SqliteStore } from '../store'
import { openNodeDb } from './node-sqlite'

const goldenDir = join(__dirname, '../../../../web/tests/golden')
const goldens = readdirSync(goldenDir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(goldenDir, f), 'utf8')))
const TODAY = '2026-03-20'

const cardsOf = (s: ReturnType<typeof demoSnapshot>, today: string) => wallet(s).cartoes.map((c) => ({ nome: c.nome, invoices: cardInvoices(s, c.nome, today) }))

describe('Início com os dados de verdade', () => {
  it.each(goldens.map((g) => [g.name, g]))('%s: livre igual ao do Android e o resto calcula', (_name, g) => {
    const { snapshot: s } = decodeBackup(g.backup, 'g.json', 0)
    const free = freeToSpend(...engine(s), g.today, g.marginCents)
    expect(free?.freeCents ?? null).toBe(g.expected.free?.freeCents ?? null)
    const home = computeHome(s, g.today, free, cardsOf(s, g.today))
    if (free) expect(home.balances?.lowest).toEqual(free.lowest)
    for (const p of HOME_PERIODS) expect(Number.isSafeInteger(periodFlow(s, p, g.today).leftCents)).toBe(true)
  })

  it('a demonstração tem o que mostrar', () => {
    const s = demoSnapshot(TODAY, 0)
    const free = freeToSpend(...engine(s), TODAY, s.meta.margemCentavos)
    const home = computeHome(s, TODAY, free, cardsOf(s, TODAY))
    expect(home.balances).not.toBeNull()
    expect(periodFlow(s, 'Mês', TODAY).bars.length).toBeGreaterThan(3)
  })

  it('conta que venceu e não foi paga aparece em "Em atraso" no Início, e paga no vencimento sai', async () => {
    const store = await SqliteStore.open(openNodeDb(), 'pessoal')
    await store.replaceAll(demoSnapshot(TODAY, 0))
    await store.commit({ id: newId(), tipo: 't', origem: 'tela', resumo: 't', run: (d: Draft) => addBill(d, { nome: 'Luz atrasada', valorCentavos: 18_000, vencimento: '2026-03-12', tipo: 'a_pagar' }) }, 1)
    const s = store.snapshot
    const home = computeHome(s, TODAY, freeToSpend(...engine(s), TODAY, s.meta.margemCentavos), cardsOf(s, TODAY))
    const late = home.overdue.find((m) => m.descricao === 'Luz atrasada')!
    expect(late.status).toBe('Atrasado')
    const conta = s.contas.find((c) => c.nome === 'Luz atrasada')!
    await store.commit({ id: newId(), tipo: 't', origem: 'tela', resumo: 't', run: (d: Draft) => payBill(d, conta.id, '2026-03-12', conta.rev, 'Nubank') }, 1)
    const after = store.snapshot
    expect(computeHome(after, TODAY, freeToSpend(...engine(after), TODAY, after.meta.margemCentavos), cardsOf(after, TODAY)).overdue.some((m) => m.descricao === 'Luz atrasada')).toBe(false)
  })
})

describe('dispensa no SQLite', () => {
  let dir: string
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'finai-home-')) })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('dispensado não volta depois de reabrir, e o backup leva no formato do Android', async () => {
    const file = join(dir, 'finai-pessoal.db')
    const a = await SqliteStore.open(openNodeDb(file), 'pessoal')
    await a.commit({ id: newId(), tipo: 'conta', origem: 'tela', resumo: 'Luz', run: (d: Draft) => addBill(d, { nome: 'Luz', valorCentavos: 15_000, vencimento: '2026-03-22', tipo: 'a_pagar' }) }, 1)
    const input = (s: typeof a.snapshot) => ({ free: null, limits: monthLimits(s, TODAY), coach: null, closing: null })
    const luz = inboxItems(a.snapshot, TODAY, input(a.snapshot)).find((i) => i.kind === 'conta')!
    await a.updateMeta({ preservado: withAvisos(a.snapshot, dismissInbox(avisosOf(a.snapshot), luz, TODAY)) })
    await a.close()

    const b = await SqliteStore.open(openNodeDb(file), 'pessoal')
    expect(visibleInbox(inboxItems(b.snapshot, TODAY, input(b.snapshot)), avisosOf(b.snapshot), TODAY).find((i) => i.id === luz.id)).toBeUndefined()
    const json = JSON.parse(encodeBackup(b.snapshot, 0))
    expect(json.avisos).toEqual([expect.objectContaining({ id: luz.id, estado: 'dispensado', tipo: 'conta:0', valorRef: 15_000 })])
    await b.close()
  })
})
