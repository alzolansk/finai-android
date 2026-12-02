/// <reference types="jest" />
/**
 * Fase 12: o modelo do aparelho entra no roteador como mais um provedor. Recebe o mesmo prompt
 * mínimo (system vira as instruções da sessão), recusa pedido longo demais para a janela dele e,
 * quando falha, o roteador passa para a nuvem sem trocar de modelo.
 */
import { buildPrompt, routedProvider, type ChatProvider } from '@agent/provider'

import { APPLE_NAME, makeAppleProvider } from '../apple-ai'

jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(async () => null), setItem: jest.fn(async () => undefined) }))
jest.mock('expo', () => ({ requireOptionalNativeModule: () => null }))

const vocab = { categorias: ['Alimentação'], contas: ['Inter'], cartoes: ['Nubank'], metas: ['Reserva'] }

it('separa instruções e pedido e devolve a linha JSON do modelo', async () => {
  const seen: string[][] = []
  const p = makeAppleProvider(async (i, q) => {
    seen.push([i, q])
    return '{"ferramenta": "livre", "args": {}}'
  })
  const turns = buildPrompt('quanto posso gastar?', { tela: 'intelligence', faturaId: null, dia: null, mes: null }, vocab as never, [], '2026-12-02')
  expect(await p.complete(turns)).toContain('livre')
  expect(seen[0][0]).toContain('intérprete do FinAI')
  expect(seen[0][1]).toContain('quanto posso gastar?')
  expect(seen[0][1]).not.toMatch(/R\$\s?\d/)
})

it('pedido longo demais ou falha do aparelho: o roteador usa o próximo provedor', async () => {
  const cloud: ChatProvider = { nome: 'Groq', complete: async () => 'nuvem' }
  const longo = makeAppleProvider(async () => 'aparelho', 10)
  expect(await routedProvider([{ id: 'apple', provider: longo }, { id: 'groq', provider: cloud }])!.complete([{ role: 'user', content: 'x'.repeat(50) }])).toBe('nuvem')
  const falha = makeAppleProvider(async () => { throw new Error('guardrail') })
  const r = routedProvider([{ id: 'apple', provider: falha }, { id: 'groq', provider: cloud }])!
  expect(await r.complete([{ role: 'user', content: 'oi' }])).toBe('nuvem')
  const so = routedProvider([{ id: 'apple', provider: falha }])!
  await expect(so.complete([{ role: 'user', content: 'oi' }])).rejects.toThrow(`${APPLE_NAME}: guardrail`)
})
