/// <reference types="jest" />
/// <reference types="node" />
/**
 * Fase 9 no SQLite: o agente compartilhado sobre o armazenamento do iPhone. As cinco sugestões da
 * tela vazia respondem em cartão sem gravar; o registro só grava no Confirmar e continua lá depois
 * de reabrir a base; o Desfazer pelo chat volta; a conversa sobrevive a fechar o app; o aviso aos
 * 80% vira o acompanhamento de categoria do Android e vai e volta no backup.
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { Agent } from '@agent/agent'
import type { ScreenContext } from '@agent/interpret'
import { addEntry, initialSetup, saveCard, saveGoal, saveLimit } from '@data/commands'
import { newId, type Draft } from '@data/draft'
import { decodeBackup, encodeBackup } from '@domain/backup'
import { overview } from '@domain/queries'

import { SqliteStore } from '../store'
import { openNodeDb } from './node-sqlite'

const TODAY = '2026-03-20'
const ctx: ScreenContext = { tela: 'intelligence', faturaId: null, dia: null, mes: null }
let dir: string
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'finai-ia-')) })
afterEach(() => rmSync(dir, { recursive: true, force: true }))

async function seeded(file: string) {
  const store = await SqliteStore.open(openNodeDb(file), 'pessoal')
  await store.commit({
    id: newId(), tipo: 'cadastro_inicial', origem: 'tela', resumo: 'Cadastro inicial',
    run: (d: Draft) => {
      initialSetup(d, { conta: 'Nubank', saldoCentavos: 400_000, rendaCentavos: 500_000, proximoRecebimento: '2026-04-05', today: TODAY })
      saveCard(d, { nome: 'Lume', diaFechamento: 25, diaVencimento: 3, final: null })
      saveGoal(d, { nome: 'Viagem', valorAlvoCentavos: 600_000, prazo: '2026-12-01' })
      saveLimit(d, 'Transporte', '2026-03', 20_000)
      addEntry(d, { tipo: 'Gasto', data: '2026-03-10', descricao: 'Uber', valorCentavos: 3_000, categoria: 'Transporte', conta: 'Nubank' })
    },
  }, 1)
  return store
}

const agentOn = (store: SqliteStore) => new Agent(store, async () => null, { confirmarLancamentos: true })

describe('Intelligence sobre o SQLite', () => {
  it('as cinco sugestões respondem em cartão; só o registro propõe gravar', async () => {
    const store = await seeded(join(dir, 'a.db'))
    const agent = agentOn(store)
    const seq = store.snapshot.meta.seq
    const kinds = []
    for (const q of ['Quanto posso gastar até o próximo salário?', 'Registre 45 reais de Uber no meu cartão', 'Posso comprar um produto de R$ 2.000 em 10 parcelas?', 'Como estão meus objetivos financeiros?', 'Quais gastos aumentaram neste mês?']) {
      kinds.push((await agent.send(q, ctx, TODAY)).reply?.card?.kind)
    }
    expect(kinds).toEqual(['livre', 'registro', 'compra', 'metas', 'subiram'])
    expect(store.snapshot.meta.seq).toBe(seq)
    await store.close()
  })

  it('Confirmar grava, reabrir mostra, Desfazer pelo chat volta; a conversa fica na base', async () => {
    const file = join(dir, 'b.db')
    let store = await seeded(file)
    let agent = agentOn(store)
    const antes = overview(store.snapshot, TODAY).free!.freeCents
    const m = await agent.send('gastei 80 no mercado', ctx, TODAY)
    expect(m.reply!.card).toMatchObject({ kind: 'registro', valorCentavos: 8000, conta: 'Nubank' })
    const ok = await agent.confirm(m.reply!.proposal!.id, null, ctx, TODAY)
    expect(overview(store.snapshot, TODAY).free!.freeCents).toBe(antes - 8000)
    await store.close()

    store = await SqliteStore.open(openNodeDb(file), 'pessoal')
    agent = agentOn(store)
    await agent.load()
    expect(agent.messages.map((x) => x.papel)).toEqual(['usuario', 'agente', 'agente'])
    expect(store.snapshot.transacoes.some((t) => t.origem === 'agente' && t.valorCentavos === 8000)).toBe(true)
    await agent.undo(ok.reply!.acaoId!, ctx, TODAY)
    expect(overview(store.snapshot, TODAY).free!.freeCents).toBe(antes)
    await store.close()
  })

  it('o aviso aos 80% vai e volta no backup como o acompanhamento de categoria do Android', async () => {
    const store = await seeded(join(dir, 'c.db'))
    const agent = agentOn(store)
    await agent.send('Avisar aos 80% de Transporte', ctx, TODAY)
    expect(store.snapshot.acompanhamentos).toMatchObject([{ tipo: 'categoria', alvo: 'Transporte', valorCentavos: 16_000, estado: 'ativo' }])
    const back = decodeBackup(encodeBackup(store.snapshot, Date.now()), 'b.json', Date.now())
    expect(back.snapshot.acompanhamentos).toMatchObject([{ tipo: 'categoria', alvo: 'Transporte', valorCentavos: 16_000 }])
    await store.close()
  })
})
