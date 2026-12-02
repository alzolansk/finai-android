/// <reference types="jest" />
/// <reference types="node" />
/**
 * Fase 13: o que chega do Apple Watch é validado (valor, categoria, data) e entra num comando só,
 * na conta principal, com um desfazer para todos.
 */
import { initialSetup } from '@data/commands'
import { newId, type Draft } from '@data/draft'

import { SqliteStore } from '../store'
import { openNodeDb } from './node-sqlite'

jest.mock('expo', () => ({ requireOptionalNativeModule: () => null }))
// eslint-disable-next-line import/first
import { parseWatchEntries, watchCommand } from '../ecosystem'

const TODAY = '2026-12-02'

it('descarta o que não presta e grava o resto na conta principal, com desfazer', async () => {
  const raw = [
    JSON.stringify({ lancamento: { valorCentavos: 3590, categoria: 'Alimentação', data: TODAY } }),
    JSON.stringify({ lancamento: { valorCentavos: 1200, categoria: 'Inexistente', data: '2099-01-01', descricao: 'Café' } }),
    JSON.stringify({ lancamento: { valorCentavos: -5 } }),
    'não é json',
  ]
  const entries = parseWatchEntries(raw, TODAY)
  expect(entries).toEqual([
    { valorCentavos: 3590, categoria: 'Alimentação', data: TODAY, descricao: 'Alimentação' },
    { valorCentavos: 1200, categoria: 'Outros', data: TODAY, descricao: 'Café' },
  ])
  const store = await SqliteStore.open(openNodeDb(), 'pessoal')
  await store.commit({
    id: newId(), tipo: 'cadastro_inicial', origem: 'tela', resumo: 'Cadastro inicial',
    run: (d: Draft) => initialSetup(d, { conta: 'Inter', saldoCentavos: 100_000, rendaCentavos: 500_000, proximoRecebimento: '2026-12-05', today: TODAY }),
  }, 1)
  const before = store.snapshot.transacoes.length
  const cmd = watchCommand(entries, store.snapshot, TODAY)
  expect(cmd.resumo).toBe('Do relógio: 2 lançamentos')
  const id = newId()
  await store.commit({ id, origem: 'tela', ...cmd }, 1)
  const novas = store.snapshot.transacoes.filter((t) => t.origem === 'relogio')
  expect(novas.map((t) => [t.valorCentavos, t.contaOrigem, t.tipo])).toEqual([[3590, 'Inter', 'Gasto'], [1200, 'Inter', 'Gasto']])
  await store.undo(id)
  expect(store.snapshot.transacoes.length).toBe(before)
})
