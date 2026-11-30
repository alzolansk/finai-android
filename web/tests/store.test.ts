import { describe, expect, it } from 'vitest'
import { addCardPurchase, addEntry, contribute, editEntry, payBill } from '../src/data/commands'
import { ConflictError, Store, newId } from '../src/data/store'
import { BackupError, decodeBackup, encodeBackup, inferZone, msToCivil } from '../src/domain/backup'
import { overview } from '../src/domain/queries'
import { freshStore, seed } from './helpers'

const TODAY = '2026-03-20'
const gasto = (valor: number, descricao = 'Padaria') => ({ tipo: 'Gasto' as const, data: TODAY, descricao, valorCentavos: valor, categoria: 'Alimentação', conta: 'Nubank' })

describe('gravação atômica, idempotente e com desfazer', () => {
  it('a mesma ação reenviada (duplo clique) grava uma vez só', async () => {
    const store = await freshStore()
    await seed(store)
    const id = newId()
    const spec = { id, tipo: 'lancar', origem: 'tela' as const, resumo: 'Padaria', run: (d: Parameters<typeof addEntry>[0]) => addEntry(d, gasto(1500)) }
    const [a, b] = await Promise.all([store.commit(spec), store.commit(spec)])
    expect([a.applied, b.applied].sort()).toEqual([false, true])
    expect(store.snapshot.transacoes.filter((t) => t.descricao === 'Padaria')).toHaveLength(1)
  })

  it('se o comando falha no meio, nada da ação fica gravado', async () => {
    const store = await freshStore()
    await seed(store)
    const before = store.snapshot.transacoes.length
    await expect(store.commit({
      id: newId(), tipo: 'x', origem: 'tela', resumo: 'x',
      run: (d) => {
        addEntry(d, gasto(1500))
        addEntry(d, gasto(0)) // inválido
      },
    })).rejects.toThrow('maior que zero')
    await store.reload()
    expect(store.snapshot.transacoes).toHaveLength(before)
    expect(store.snapshot.acoes.filter((a) => a.tipo === 'x')).toHaveLength(0)
  })

  it('desfazer devolve saldo, livre, meta e fatura ao estado de antes', async () => {
    const store = await freshStore()
    await seed(store)
    const antes = overview(store.snapshot, TODAY)
    const goal = store.snapshot.objetivos[0]
    const a = await store.commit({ id: newId(), tipo: 'lancar', origem: 'tela', resumo: 'gasto', run: (d) => addEntry(d, gasto(4590)) })
    const b = await store.commit({ id: newId(), tipo: 'guardar', origem: 'tela', resumo: 'aporte', run: (d) => contribute(d, goal.id, 30_000, 'Nubank', TODAY) })
    const c = await store.commit({
      id: newId(), tipo: 'cartao', origem: 'tela', resumo: 'compra',
      run: (d) => addCardPurchase(d, { data: TODAY, descricao: 'Tênis', valorCentavos: 30_001, categoria: 'Compras', cartao: 'Nubank Crédito', primeiroVencimento: '2026-04-10', parcelas: 3 }),
    })
    const depois = overview(store.snapshot, TODAY)
    expect(depois.accountCents).toBe(antes.accountCents - 4590 - 30_000)
    expect(store.snapshot.objetivos[0].valorGuardadoCentavos).toBe(30_000)
    expect(store.snapshot.faturas).toHaveLength(3)
    expect(store.snapshot.contas.map((x) => x.valorCentavos)).toEqual([10_001, 10_000, 10_000])
    for (const x of [c, b, a]) await store.undo(x.acao.id)
    const fim = overview(store.snapshot, TODAY)
    expect(fim.accountCents).toBe(antes.accountCents)
    expect(fim.free?.freeCents).toBe(antes.free?.freeCents)
    expect(store.snapshot.objetivos[0].valorGuardadoCentavos).toBe(0)
    expect(store.snapshot.faturas).toHaveLength(0)
    expect(store.snapshot.contas).toHaveLength(0)
    // Desfazer de novo não faz nada.
    await store.undo(a.acao.id)
    expect(overview(store.snapshot, TODAY).accountCents).toBe(antes.accountCents)
  })

  it('desfazer recusa quando o registro foi alterado depois, em vez de apagar a alteração', async () => {
    const store = await freshStore()
    await seed(store)
    const a = await store.commit({ id: newId(), tipo: 'lancar', origem: 'tela', resumo: 'gasto', run: (d) => addEntry(d, gasto(4590)) })
    const t = a.result!
    await store.commit({
      id: newId(), tipo: 'editar', origem: 'tela', resumo: 'editar',
      run: (d) => editEntry(d, { id: t.id, change: { data: TODAY, valorCentavos: 5000, descricao: t.descricao, categoria: t.categoria, contaOrigem: t.contaOrigem } }),
    })
    await expect(store.undo(a.acao.id)).rejects.toBeInstanceOf(ConflictError)
    expect(store.snapshot.transacoes.find((x) => x.id === t.id)!.valorCentavos).toBe(5000)
  })

  it('fatura paga bloqueia desfazer a compra que está nela', async () => {
    const store = await freshStore()
    await seed(store)
    const c = await store.commit({
      id: newId(), tipo: 'cartao', origem: 'tela', resumo: 'compra',
      run: (d) => addCardPurchase(d, { data: TODAY, descricao: 'Livro', valorCentavos: 8000, categoria: 'Lazer', cartao: 'Nubank Crédito', primeiroVencimento: '2026-04-10', parcelas: 1 }),
    })
    await store.commit({ id: newId(), tipo: 'pagar', origem: 'tela', resumo: 'pagar', run: (d) => payBill(d, c.result![0].conta.id, TODAY) })
    await expect(store.undo(c.acao.id)).rejects.toThrow('já foi marcada como paga')
  })

  it('duas abas: a gravação de uma enxerga a da outra, e a proposta velha é recusada', async () => {
    const a = await freshStore()
    await seed(a)
    const b = new Store()
    await b.open('pessoal')
    const t = a.snapshot.transacoes.find((x) => x.descricao === 'Mercado Central')!
    // A aba B edita o registro; a aba A ainda tem a versão antiga na memória.
    await b.commit({ id: newId(), tipo: 'editar', origem: 'tela', resumo: 'b', run: (d) => editEntry(d, { id: t.id, rev: t.rev, change: { data: t.data, valorCentavos: 25_000, descricao: t.descricao, categoria: t.categoria, contaOrigem: t.contaOrigem } }) })
    await expect(a.commit({
      id: newId(), tipo: 'editar', origem: 'tela', resumo: 'a',
      run: (d) => editEntry(d, { id: t.id, rev: t.rev, change: { data: t.data, valorCentavos: 99_000, descricao: t.descricao, categoria: t.categoria, contaOrigem: t.contaOrigem } }),
    })).rejects.toBeInstanceOf(ConflictError)
    // Um lançamento novo pela aba A não perde o que a B gravou.
    await a.commit({ id: newId(), tipo: 'lancar', origem: 'tela', resumo: 'a2', run: (d) => addEntry(d, gasto(1000, 'Café')) })
    await b.reload()
    expect(b.snapshot.transacoes.find((x) => x.id === t.id)!.valorCentavos).toBe(25_000)
    expect(b.snapshot.transacoes.some((x) => x.descricao === 'Café')).toBe(true)
    b.close()
  })

  it('persiste: fechar e reabrir encontra o mesmo estado', async () => {
    const store = await freshStore()
    await seed(store)
    await store.commit({ id: newId(), tipo: 'lancar', origem: 'tela', resumo: 'gasto', run: (d) => addEntry(d, gasto(4590)) })
    const antes = JSON.stringify(store.snapshot)
    store.close()
    await store.open('pessoal')
    expect(JSON.stringify(store.snapshot)).toBe(antes)
  })

  it('base pessoal e demonstração não se misturam', async () => {
    const store = await freshStore()
    await seed(store)
    const n = store.snapshot.transacoes.length
    await store.open('demo')
    expect(store.isEmpty).toBe(true)
    await store.open('pessoal')
    expect(store.snapshot.transacoes).toHaveLength(n)
  })
})

describe('backup', () => {
  it('exportar e restaurar preserva registros, centavos, datas e origens de importação', async () => {
    const store = await freshStore()
    await seed(store)
    await store.commit({
      id: newId(), tipo: 'cartao', origem: 'tela', resumo: 'compra',
      run: (d) => addCardPurchase(d, { data: TODAY, descricao: 'Livro', valorCentavos: 8001, categoria: 'Lazer', cartao: 'Nubank Crédito', primeiroVencimento: '2026-04-10', parcelas: 2 }),
    })
    const text = encodeBackup(store.snapshot, 1_800_000_000_000)
    expect(text).not.toMatch(/chave|apiKey|Bearer/i)
    const back = decodeBackup(text, 'web.json', 0)
    const strip = (rows: { rev: number }[]) => rows.map(({ rev: _rev, ...r }) => r)
    for (const name of ['transacoes', 'contas', 'faturas', 'objetivos'] as const) {
      expect(strip(back.snapshot[name])).toEqual(strip(store.snapshot[name]))
    }
    expect(overview(back.snapshot, TODAY).accountCents).toBe(overview(store.snapshot, TODAY).accountCents)
    expect(back.summary.deWeb).toBe(true)
  })

  it('arquivo inválido é recusado antes de qualquer gravação, com o motivo', () => {
    const base = { format: 'finai-backup', schemaVersion: 22, exportedAt: 1, transacoes: [] as unknown[] }
    expect(() => decodeBackup('não é json', 'x', 0)).toThrow('não é um backup do FinAI')
    expect(() => decodeBackup(JSON.stringify({ format: 'outro' }), 'x', 0)).toThrow(BackupError)
    expect(() => decodeBackup(JSON.stringify({ ...base, schemaVersion: 23 }), 'x', 0)).toThrow('versão mais nova')
    expect(() => decodeBackup(JSON.stringify({ ...base, transacoes: [{ id: 1, data: 1, descricao: 'a', valorCentavos: 10.5, categoria: 'x' }] }), 'x', 0)).toThrow('não é um número inteiro')
    expect(() => decodeBackup(JSON.stringify({ ...base, transacoes: 'x' }), 'x', 0)).toThrow('não é uma lista')
    const dup = { id: 1, data: 1_700_000_000_000, descricao: 'a', valorCentavos: 10, categoria: 'x' }
    expect(() => decodeBackup(JSON.stringify({ ...base, transacoes: [dup, dup] }), 'x', 0)).toThrow('duas vezes')
  })

  it('backup de versão antiga abre com os padrões dos campos que não existiam', () => {
    const old = { format: 'finai-backup', schemaVersion: 9, exportedAt: 1, transacoes: [{ id: 7, data: Date.UTC(2026, 2, 10, 3), descricao: 'Antigo', valorCentavos: 1234, categoria: 'Outros' }] }
    const { snapshot } = decodeBackup(JSON.stringify(old), 'antigo.json', 0)
    expect(snapshot.transacoes[0]).toMatchObject({ id: 7, tipo: 'Gasto', origem: 'manual', excecoes: '', competenciaDeslocamento: 0, faturaId: null, valorCentavos: 1234 })
  })

  it('datas: usa o fuso em que o aparelho gravou, mesmo num navegador de outro fuso', () => {
    // Meia-noite em UTC+05:30 = 18:30 UTC do dia anterior.
    const samples = [Date.UTC(2026, 2, 9, 18, 30), Date.UTC(2026, 2, 14, 18, 30), Date.UTC(2026, 5, 30, 18, 30)]
    const zone = inferZone(samples)
    expect(zone).toEqual({ kind: 'offset', ms: 5.5 * 3_600_000 })
    expect(samples.map((ms) => msToCivil(ms, zone))).toEqual(['2026-03-10', '2026-03-15', '2026-07-01'])
    // Uma data gravada no horário de verão (uma hora de diferença) continua no dia certo.
    const br = { kind: 'offset' as const, ms: -3 * 3_600_000 }
    expect(msToCivil(Date.UTC(2018, 11, 25, 2), br)).toBe('2018-12-25')
    // Um evento com hora (pagamento às 22h40 locais) cai no dia local.
    expect(msToCivil(Date.UTC(2026, 2, 11, 2, 0), br, false)).toBe('2026-03-10')
  })
})
