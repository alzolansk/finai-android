/**
 * Fase 9 do iOS: o Intelligence. Respostas em cartão (livre, registro com Confirmar, compra
 * parcelada, metas, gastos que subiram), o aviso aos 80% de uma categoria (o acompanhamento de
 * categoria do Android) e o roteador dos cinco provedores (porta do `AiRouter`).
 */
import { describe, expect, it } from 'vitest'
import { Agent } from '../src/agent/agent'
import { classifyAuthorization, interpretLocal, type ScreenContext } from '../src/agent/interpret'
import { ProviderError, routedProvider, type ChatProvider } from '../src/agent/provider'
import type { Card } from '../src/agent/tools'
import { addEntry, saveCard, saveLimit } from '../src/data/commands'
import { newId, type Store } from '../src/data/store'
import { inboxItems, monthLimits } from '../src/domain/home'
import { overview } from '../src/domain/queries'
import { CATEGORIAS } from '../src/domain/types'
import { resolveInvoice } from '../src/domain/wallet'
import { metWatches, spendingIncrease } from '../src/domain/watches'
import { freshStore, seed } from './helpers'

const TODAY = '2026-03-20'
const ctx = (patch: Partial<ScreenContext> = {}): ScreenContext => ({ tela: 'intelligence', faturaId: null, dia: null, mes: null, ...patch })
const vocab = { categorias: CATEGORIAS, contas: ['Nubank'], cartoes: ['Lume'], metas: ['Reserva'] }

async function setup(options = { confirmarLancamentos: true }): Promise<{ store: Store; agent: Agent }> {
  const store = await freshStore()
  await seed(store)
  return { store, agent: new Agent(store, async () => null, options) }
}

async function withCard(store: Store) {
  await store.commit({ id: newId(), tipo: 'cartao', origem: 'tela', resumo: 'cartão', run: (d) => saveCard(d, { nome: 'Lume', diaFechamento: 25, diaVencimento: 3 }) })
}

const cardOf = <K extends Card['kind']>(card: Card | undefined, kind: K) => {
  expect(card?.kind).toBe(kind)
  return card as Extract<Card, { kind: K }>
}

describe('intérprete local: os pedidos do design', () => {
  it('reconhece cada sugestão da tela vazia', () => {
    expect(interpretLocal('Quanto posso gastar até o próximo salário?', ctx(), vocab, TODAY).tool).toBe('livre')
    expect(interpretLocal('Registre 45 reais de Uber no meu cartão', ctx(), vocab, TODAY)).toMatchObject({ tool: 'comprar_cartao', args: { valorCentavos: 4500 } })
    expect(interpretLocal('Posso comprar um produto de R$ 2.000 em 10 parcelas?', ctx(), vocab, TODAY)).toMatchObject({ tool: 'quando_posso_comprar', args: { valorCentavos: 200000, parcelas: 10 } })
    expect(interpretLocal('Como estão meus objetivos financeiros?', ctx(), vocab, TODAY).tool).toBe('metas')
    expect(interpretLocal('Quais gastos aumentaram neste mês?', ctx(), vocab, TODAY).tool).toBe('gastos_que_subiram')
    expect(interpretLocal('Avisar aos 80% de Alimentação', ctx(), vocab, TODAY)).toEqual({ tool: 'avisar_categoria', args: { categoria: 'Alimentação', porcento: 80, valorCentavos: null } })
    expect(interpretLocal('me avise quando lazer passar de 400', ctx(), vocab, TODAY)).toEqual({ tool: 'avisar_categoria', args: { categoria: 'Lazer', porcento: null, valorCentavos: 40000 } })
    expect(classifyAuthorization('Registre 45 reais de Uber no meu cartão')).toBe('explicito')
  })
})

describe('registro com Confirmar, Editar e Cancelar', () => {
  it('o gasto pedido vira proposta com o efeito no livre; só grava no sim', async () => {
    const { store, agent } = await setup()
    const antes = overview(store.snapshot, TODAY)
    const seq = store.snapshot.meta.seq
    const m = await agent.send('gastei 35,90 na farmácia', ctx(), TODAY)
    const card = cardOf(m.reply!.card, 'registro')
    expect(card).toMatchObject({ tipo: 'Gasto', valorCentavos: 3590, descricao: 'Farmácia', categoria: 'Saúde', conta: 'Nubank', noCartao: false, data: TODAY })
    expect(card.efeito).toContain(`O livre cai de R$`)
    expect(m.reply!.proposal?.estado).toBe('pendente')
    expect(store.snapshot.meta.seq).toBe(seq)

    const ok = await agent.send('sim', ctx(), TODAY)
    expect(ok.texto).toContain('Registrado')
    expect(overview(store.snapshot, TODAY).free!.freeCents).toBe(antes.free!.freeCents - 3590)
    // Confirmar de novo (duplo toque) não grava outra vez.
    expect((await agent.confirm(m.reply!.proposal!.id, null, ctx(), TODAY)).texto).toContain('já foi aplicada')
    expect(store.snapshot.transacoes.filter((t) => t.origem === 'agente')).toHaveLength(1)

    // Desfazer pela resposta volta o livre.
    await agent.undo(ok.reply!.acaoId!, ctx(), TODAY)
    expect(overview(store.snapshot, TODAY).free!.freeCents).toBe(antes.free!.freeCents)
  })

  it('cancelar não grava nada', async () => {
    const { store, agent } = await setup()
    const seq = store.snapshot.meta.seq
    const m = await agent.send('gastei 120 no mercado', ctx(), TODAY)
    agent.cancel(m.reply!.proposal!.id)
    expect(store.snapshot.meta.seq).toBe(seq)
    expect(agent.messages.find((x) => x.id === m.id)!.reply!.proposal!.estado).toBe('cancelada')
  })

  it('no cartão, a fatura sai do fechamento (o caminho do formulário) e o livre não muda antes do vencimento', async () => {
    const { store, agent } = await setup()
    await withCard(store)
    const m = await agent.send('Registre 45 reais de Uber no meu cartão', ctx(), TODAY)
    const card = cardOf(m.reply!.card, 'registro')
    const due = resolveInvoice(store.snapshot, 'Lume', TODAY, 0)!.vencimento
    expect(card).toMatchObject({ noCartao: true, conta: 'Lume', valorCentavos: 4500, categoria: 'Transporte' })
    expect(card.efeito).toContain('Entra na fatura que vence em 03/04/2026')
    expect(due).toBe('2026-04-03')
    await agent.confirm(m.reply!.proposal!.id, null, ctx(), TODAY)
    const item = store.snapshot.transacoes.find((t) => t.descricao === 'Uber' && t.faturaId != null)!
    expect(store.snapshot.faturas.find((f) => f.id === item.faturaId)!.vencimento).toBe('2026-04-03')
  })

  it('sem confirmarLancamentos (o web), o pedido explícito continua gravando direto', async () => {
    const { store, agent } = await setup({ confirmarLancamentos: false })
    const m = await agent.send('gastei 35,90 na farmácia', ctx(), TODAY)
    expect(m.reply!.proposal).toBeUndefined()
    expect(store.snapshot.transacoes.some((t) => t.descricao === 'Farmácia')).toBe(true)
  })
})

describe('cartões de resposta', () => {
  it('livre: número, dia mais apertado, margem e a estimativa à parte', async () => {
    const { store, agent } = await setup()
    const f = overview(store.snapshot, TODAY).free!
    const card = cardOf((await agent.send('Quanto posso gastar até o próximo salário?', ctx(), TODAY)).reply!.card, 'livre')
    expect(card).toMatchObject({ freeCents: f.freeCents, windowEnd: f.windowEnd, marginCents: 30000, lowest: { date: f.lowest.date, cents: f.lowest.cents } })
    expect(card.freeCents).toBe(card.lowest.cents - card.marginCents)
  })

  it('compra parcelada: mesma simulação do "Posso comprar?", nada gravado', async () => {
    const { store, agent } = await setup()
    await withCard(store)
    const seq = store.snapshot.meta.seq
    const m = await agent.send('Posso comprar um produto de R$ 2.000 em 10 parcelas?', ctx(), TODAY)
    const card = cardOf(m.reply!.card, 'compra')
    expect(card).toMatchObject({ parcelas: 10, parcelaCentavos: 20000, cartao: 'Lume', firstDue: '2026-04-03', valorCentavos: 200000 })
    expect(card.meses).toHaveLength(7)
    expect(['Confortável', 'Apertado', 'Não recomendado']).toContain(card.verdict)
    expect(card.reasons.length).toBeGreaterThan(0)
    expect(m.texto.startsWith(card.verdict)).toBe(true)
    expect(store.snapshot.meta.seq).toBe(seq)
  })

  it('metas: o selo de Planejar', async () => {
    const { agent } = await setup()
    const card = cardOf((await agent.send('Como estão meus objetivos financeiros?', ctx(), TODAY)).reply!.card, 'metas')
    expect(card.metas).toHaveLength(1)
    // A Reserva nunca recebeu aporte: o ritmo diz isso, não "Em dia".
    expect(card.metas[0]).toMatchObject({ nome: 'Reserva', seal: 'Sem aporte recente', tone: 'warn', progress: 0 })
    expect(card.metas[0].linha).toContain('por mês')
  })

  it('gastos que subiram: mês contra mês até o mesmo dia, e o aviso oferecido', async () => {
    const { store, agent } = await setup()
    await store.commit({ id: newId(), tipo: 'x', origem: 'tela', resumo: 'x', run: (d) => {
      addEntry(d, { tipo: 'Gasto', data: '2026-02-11', descricao: 'Feira', valorCentavos: 5000, categoria: 'Alimentação', conta: 'Nubank' })
      // Depois do dia 20 de fevereiro: fica fora da comparação.
      addEntry(d, { tipo: 'Gasto', data: '2026-02-25', descricao: 'Feira grande', valorCentavos: 90000, categoria: 'Alimentação', conta: 'Nubank' })
      saveLimit(d, 'Alimentação', '2026-03', 50000)
    } })
    const inc = spendingIncrease(store.snapshot, TODAY)
    expect(inc.top).toMatchObject({ categoria: 'Alimentação', beforeCents: 5000, nowCents: 20000, diffCents: 15000 })
    const m = await agent.send('Quais gastos aumentaram neste mês?', ctx(), TODAY)
    const card = cardOf(m.reply!.card, 'subiram')
    expect(card.linhas[0]).toMatchObject({ categoria: 'Alimentação', percent: 300 })
    expect(card.aviso).toEqual({ categoria: 'Alimentação', limiteCentavos: 50000, avisoCentavos: 40000, ativo: false })
    expect(m.reply!.nota).toContain('dias 1 a 20')
  })
})

describe('gastos que subiram no começo do mês', () => {
  it('antes do dia 7 compara o mês que acabou, inteiro, com o anterior', async () => {
    const { store, agent } = await setup()
    const inc = spendingIncrease(store.snapshot, '2026-03-03')
    expect(inc).toMatchObject({ fechado: true, month: '2026-02', previous: '2026-01', day: 28 })
    expect(inc.top).toMatchObject({ categoria: 'Moradia', beforeCents: 0, nowCents: 10000 })
    const m = await agent.send('Quais gastos aumentaram neste mês?', ctx(), '2026-03-03')
    expect(m.texto).toContain('comparei fevereiro inteiro com janeiro')
    expect(cardOf(m.reply!.card, 'subiram').fechado).toBe(true)
  })
})

describe('avisar aos 80% de uma categoria', () => {
  it('cria o acompanhamento de categoria do Android e ele aparece em "Para você saber" quando passa', async () => {
    const { store, agent } = await setup()
    await store.commit({ id: newId(), tipo: 'x', origem: 'tela', resumo: 'x', run: (d) => saveLimit(d, 'Alimentação', '2026-03', 30000) })
    const m = await agent.send('#ferramenta avisar_categoria {"categoria":"Alimentação","porcento":80}', ctx(), TODAY, undefined, 'Avisar aos 80% de Alimentação')
    expect(m.texto).toContain('Aviso criado')
    const w = store.snapshot.acompanhamentos[0]
    expect(w).toMatchObject({ tipo: 'categoria', alvo: 'Alimentação', valorCentavos: 24000, estado: 'ativo' })
    expect(metWatches(store.snapshot, TODAY)).toHaveLength(0)
    // Um segundo pedido não duplica.
    expect((await agent.send('#ferramenta avisar_categoria {"categoria":"Alimentação","porcento":80}', ctx(), TODAY)).texto).toContain('Já existe um aviso')

    await store.commit({ id: newId(), tipo: 'x', origem: 'tela', resumo: 'x', run: (d) => addEntry(d, { tipo: 'Gasto', data: TODAY, descricao: 'Padaria', valorCentavos: 5000, categoria: 'Alimentação', conta: 'Nubank' }) })
    const met = metWatches(store.snapshot, TODAY)
    expect(met[0]).toMatchObject({ met: true, key: 'atendido:2026-03' })
    const items = inboxItems(store.snapshot, TODAY, { free: overview(store.snapshot, TODAY).free, limits: monthLimits(store.snapshot, TODAY), coach: null, closing: null, watches: met })
    expect(items.find((i) => i.kind === 'acompanhamento')).toMatchObject({ id: `acomp-${w.id}-atendido:2026-03`, title: 'Alimentação passou de R$ 240' })

    // Desfazer pelo chat tira o aviso.
    await agent.undo(m.reply!.acaoId!, ctx(), TODAY)
    expect(store.snapshot.acompanhamentos).toHaveLength(0)
  })

  it('sem limite, não inventa os 80%: pede o limite', async () => {
    const { store, agent } = await setup()
    const m = await agent.send('Avisar aos 80% de Lazer', ctx(), TODAY)
    expect(m.texto).toContain('Lazer não tem limite')
    expect(store.snapshot.acompanhamentos).toHaveLength(0)
  })

  it('pergunta não cria: oferece o botão', async () => {
    const { store, agent } = await setup()
    await store.commit({ id: newId(), tipo: 'x', origem: 'tela', resumo: 'x', run: (d) => saveLimit(d, 'Alimentação', '2026-03', 30000) })
    const m = await agent.send('pode me avisar aos 80% de alimentação?', ctx(), TODAY)
    expect(m.reply!.opcoes?.[0].rotulo).toBe('Criar o aviso')
    expect(store.snapshot.acompanhamentos).toHaveLength(0)
  })
})

describe('roteador dos provedores (AiRouter)', () => {
  const ok = (nome: string, answer: string): ChatProvider => ({ nome, complete: async () => answer })
  const fail = (nome: string, kind: 'cota' | 'chave'): ChatProvider => ({ nome, complete: async () => { throw new ProviderError(kind === 'cota' ? 'limite' : 'recusou a chave', kind) } })

  it('pula o que falhou, marca a cota esgotada e usa o próximo', async () => {
    const exhausted = new Set<string>()
    const r = routedProvider([{ id: 'gemini', provider: fail('Gemini', 'cota') }, { id: 'groq', provider: ok('Groq', 'oi') }], {
      isExhausted: (id) => exhausted.has(id), markExhausted: (id) => exhausted.add(id),
    })!
    expect(await r.complete([])).toBe('oi')
    expect(r.nome).toBe('Groq')
    expect(exhausted.has('gemini')).toBe(true)
  })

  it('sem resposta no limite, desiste sem tentar os outros', async () => {
    let tried = false
    const hang: ChatProvider = { nome: 'Gemini', complete: (_t, signal) => new Promise((_, reject) => signal?.addEventListener('abort', () => reject(new Error('abort')))) }
    const r = routedProvider([{ id: 'gemini', provider: hang }, { id: 'groq', provider: { nome: 'Groq', complete: async () => { tried = true; return 'x' } } }], { timeoutMs: 20 })!
    await expect(r.complete([])).rejects.toThrow('não respondeu em 0 segundos')
    expect(tried).toBe(false)
  })

  it('todos falham: mostra o motivo mais útil (chave recusada antes de cota)', async () => {
    const r = routedProvider([{ id: 'gemini', provider: fail('Gemini', 'cota') }, { id: 'groq', provider: fail('Groq', 'chave') }])!
    await expect(r.complete([])).rejects.toThrow('Groq: recusou a chave')
  })

  it('com o modelo respondendo, o cartão continua vindo do motor', async () => {
    const store = await freshStore()
    await seed(store)
    const provider = routedProvider([{ id: 'groq', provider: ok('Groq', '{"ferramenta":"metas","args":{}}') }])!
    const agent = new Agent(store, async () => provider, { confirmarLancamentos: true })
    const m = await agent.send('e aí, como vão as coisas que estou juntando?', ctx(), TODAY)
    expect(m.via).toBe('provedor')
    expect(m.reply!.card?.kind).toBe('metas')
  })
})
