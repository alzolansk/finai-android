/**
 * Carteira (Fase 4 do iOS): contas com tipo, cartões com fechamento, a fatura de cada compra e o
 * que entra no livre. Com os backups do Android (golden) nada muda: as contas e os cartões
 * aparecem derivados e o livre é o mesmo até o centavo.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  addCardPurchase, addEntry, deleteAccount, deleteCard, payBill, saveAccount, saveCard,
} from '../src/data/commands'
import { Draft, planUndo, preview, runAction, newId } from '../src/data/draft'
import { bankAccountsOf, decodeBackup, encodeBackup } from '../src/domain/backup'
import { accountBalanceToday, balanceByAccount, freeToSpend } from '../src/domain/cashflow'
import { cardsOf, nextInvoiceDue, overview } from '../src/domain/queries'
import { emptySnapshot, novaTransacao, type Snapshot } from '../src/domain/types'
import {
  accountMovements, cardInstallments, cardInvoices, cycleFor, engine, resolveInvoice, spendable, wallet, walletBalances,
} from '../src/domain/wallet'

const TODAY = '2026-03-20'
const goldenDir = join(__dirname, 'golden')
const goldens = readdirSync(goldenDir).filter((f) => f.endsWith('.json')).map((f) => ({ file: f, g: JSON.parse(readFileSync(join(goldenDir, f), 'utf8')) }))

/** Salário no dia 5, R$ 2.000 em conta e a margem padrão. */
function base(): Snapshot {
  const d = new Draft(emptySnapshot(0), 0)
  d.s.meta.contasBancarias = ['Nubank']
  d.put('transacoes', novaTransacao({ data: '2026-01-05', descricao: 'Salário', valorCentavos: 500_000, categoria: 'Renda', contaOrigem: 'Nubank', tipo: 'Receita', recorrente: true, rendaPrincipal: true, diaRecorrencia: 5 }))
  d.put('transacoes', novaTransacao({ data: '2026-03-01', descricao: 'Saldo', valorCentavos: 200_000, categoria: 'Renda', contaOrigem: 'Nubank', tipo: 'Receita', extra: true }))
  return d.s
}

function run<R>(s: Snapshot, fn: (d: Draft) => R) {
  return runAction(s, { id: newId(), tipo: 't', resumo: 't', origem: 'tela', run: fn }, new Date(2026, 2, 20, 12).getTime())
}

const free = (s: Snapshot) => freeToSpend(...engine(s), TODAY, s.meta.margemCentavos)!.freeCents

describe('ciclo do cartão pelo fechamento', () => {
  it('compra até o fechamento entra na fatura que fecha nele; depois, na seguinte', () => {
    expect(cycleFor(5, 12, '2026-03-05')).toEqual({ fechamento: '2026-03-05', vencimento: '2026-03-12' })
    expect(cycleFor(5, 12, '2026-03-06')).toEqual({ fechamento: '2026-04-05', vencimento: '2026-04-12' })
    // Fecha no fim do mês e vence no começo do seguinte.
    expect(cycleFor(25, 5, '2026-03-20')).toEqual({ fechamento: '2026-03-25', vencimento: '2026-04-05' })
    expect(cycleFor(25, 5, '2026-03-26')).toEqual({ fechamento: '2026-04-25', vencimento: '2026-05-05' })
    // Dia 30 em fevereiro vira o último dia; parcelas andam um ciclo por vez.
    expect(cycleFor(30, 7, '2026-02-10')).toEqual({ fechamento: '2026-02-28', vencimento: '2026-03-07' })
    expect(cycleFor(5, 12, '2026-03-06', 2)).toEqual({ fechamento: '2026-06-05', vencimento: '2026-06-12' })
  })

  it('compra feita depois do fechamento cai na fatura seguinte, com as parcelas nas próximas', () => {
    const s = base()
    run(s, (d) => saveCard(d, { nome: 'Nubank Crédito', diaFechamento: 5, diaVencimento: 12 }))
    run(s, (d) => addCardPurchase(d, { data: '2026-03-04', descricao: 'Antes', valorCentavos: 10_000, categoria: 'Compras', cartao: 'Nubank Crédito', parcelas: 1 }))
    run(s, (d) => addCardPurchase(d, { data: '2026-03-06', descricao: 'Depois', valorCentavos: 30_000, categoria: 'Compras', cartao: 'Nubank Crédito', parcelas: 3 }))
    const dues = s.faturas.map((f) => [f.vencimento, f.fechamento]).sort()
    expect(dues).toEqual([['2026-03-12', '2026-03-05'], ['2026-04-12', '2026-04-05'], ['2026-05-12', '2026-05-05'], ['2026-06-12', '2026-06-05']])
    const depois = s.transacoes.filter((t) => t.descricao.startsWith('Depois')).map((t) => s.faturas.find((f) => f.id === t.faturaId)!.vencimento)
    expect(depois).toEqual(['2026-04-12', '2026-05-12', '2026-06-12'])
    expect(nextInvoiceDue(s, 'nubank crédito', '2026-03-06')).toBe('2026-04-12')
  })

  it('fatura já paga não recebe compra: vai para a próxima', () => {
    const s = base()
    run(s, (d) => saveCard(d, { nome: 'Inter', diaFechamento: 10, diaVencimento: 17 }))
    const [first] = run(s, (d) => addCardPurchase(d, { data: '2026-03-01', descricao: 'A', valorCentavos: 5_000, categoria: 'Compras', cartao: 'Inter', parcelas: 1 })).result
    run(s, (d) => payBill(d, first.conta.id, '2026-03-02'))
    expect(resolveInvoice(s, 'Inter', '2026-03-03')).toEqual({ fechamento: '2026-04-10', vencimento: '2026-04-17', certa: true })
  })

  it('sem dias no cartão nem vencimento informado, pede o vencimento', () => {
    const s = base()
    expect(() => run(s, (d) => addCardPurchase(d, { data: TODAY, descricao: 'X', valorCentavos: 100, categoria: 'Compras', cartao: 'Novo', parcelas: 1 })))
      .toThrow('fechamento')
  })

  it('faturas do cartão: paga, fechada, aberta (mesmo sem compra) e futura; parcelas restantes', () => {
    const s = base()
    run(s, (d) => saveCard(d, { nome: 'C6', diaFechamento: 5, diaVencimento: 12, final: '1234' }))
    const [jan] = run(s, (d) => addCardPurchase(d, { data: '2026-01-10', descricao: 'Jan', valorCentavos: 1_000, categoria: 'Compras', cartao: 'C6', parcelas: 1 })).result
    run(s, (d) => payBill(d, jan.conta.id, '2026-02-12'))
    run(s, (d) => addCardPurchase(d, { data: '2026-03-02', descricao: 'Mar', valorCentavos: 2_000, categoria: 'Compras', cartao: 'C6', parcelas: 1 }))
    run(s, (d) => addCardPurchase(d, { data: '2026-01-20', descricao: 'TV', valorCentavos: 120_000, categoria: 'Compras', cartao: 'C6', parcelas: 6 }))
    const list = cardInvoices(s, 'C6', TODAY)
    const view = list.map((i) => [i.vencimento, i.status, i.totalCents])
    expect(view).toEqual([
      ['2026-02-12', 'paga', 1_000],
      ['2026-03-12', 'fechada', 20_000 + 2_000],
      ['2026-04-12', 'aberta', 20_000],
      ['2026-05-12', 'futura', 20_000],
      ['2026-06-12', 'futura', 20_000],
      ['2026-07-12', 'futura', 20_000],
      ['2026-08-12', 'futura', 20_000],
    ])
    expect(list[1].atrasada).toBe(true)
    const [tv] = cardInstallments(s, 'C6')
    expect(tv).toMatchObject({ descricao: 'TV', parcelas: 6, pagas: 0, restanteCents: 120_000, ultimoVencimento: '2026-08-12' })

    // Paga antes de fechar: a aberta passa a ser a seguinte, onde uma compra de hoje entraria.
    const s3 = base()
    run(s3, (d) => saveCard(d, { nome: 'Nu', diaFechamento: 5, diaVencimento: 12 }))
    const [cur] = run(s3, (d) => addCardPurchase(d, { data: TODAY, descricao: 'A', valorCentavos: 1_000, categoria: 'Compras', cartao: 'Nu', parcelas: 1 })).result
    run(s3, (d) => payBill(d, cur.conta.id, TODAY))
    expect(cardInvoices(s3, 'Nu', TODAY).map((i) => [i.vencimento, i.status])).toEqual([['2026-04-12', 'paga'], ['2026-05-12', 'aberta']])

    // Sem compra no ciclo atual, a fatura aberta aparece vazia.
    const s2 = base()
    run(s2, (d) => saveCard(d, { nome: 'Vazio', diaFechamento: 28, diaVencimento: 8 }))
    expect(cardInvoices(s2, 'Vazio', TODAY)).toEqual([expect.objectContaining({ fatura: null, status: 'aberta', vencimento: '2026-04-08', totalCents: 0 })])
  })
})

describe('contas e cartões derivados (backup do Android)', () => {
  for (const { file, g } of goldens) {
    it(`${g.name}: abre com as contas e cartões que tinha, e os números de sempre`, () => {
      const { snapshot: s } = decodeBackup(g.backup, file, 0)
      const w = wallet(s)
      expect(w.contas.every((c) => c.id === 0 && (c.tipo === 'corrente' || c.tipo === 'dinheiro'))).toBe(true)
      for (const name of bankAccountsOf(s.transacoes)) expect(w.contas.map((c) => c.nome.toLowerCase())).toContain(name.toLowerCase())
      expect(cardsOf(s).map((c) => c.toLowerCase()).sort()).toEqual([...new Set(s.faturas.map((f) => f.referencia.trim().toLowerCase()))].sort())
      const v = spendable(s)
      expect(v.transacoes).toBe(s.transacoes)
      expect(walletBalances(s, g.today).noLivreCents).toBe(accountBalanceToday(s.contas, s.transacoes, s.dividas, g.today))
      const f = freeToSpend(...engine(s), g.today, g.marginCents)
      expect(f?.freeCents ?? null).toBe(g.expected.free?.freeCents ?? null)
    })
  }
})

describe('fora do livre: investimento e vale-refeição', () => {
  it('aporte no investimento sai do livre e do saldo em conta; resgate volta', () => {
    const s = base()
    const before = free(s)
    run(s, (d) => saveAccount(d, { nome: 'Reserva', tipo: 'investimento', rendimentoAnualBasisPoints: 1_050 }, TODAY))
    run(s, (d) => addEntry(d, { tipo: 'Transferencia', data: TODAY, descricao: 'Aporte', valorCentavos: 50_000, categoria: '', conta: 'Nubank', contaDestino: 'Reserva' }))
    expect(free(s)).toBe(before - 50_000)
    const w = walletBalances(s, TODAY)
    expect(w.reservaCents).toBe(50_000)
    expect(w.noLivreCents).toBe(1_650_000) // três salários + R$ 2.000 − o aporte
    expect(w.noLivreCents).toBe(accountBalanceToday(...engine(s), TODAY))
    expect(w.principal).toBe('Nubank')
    run(s, (d) => addEntry(d, { tipo: 'Transferencia', data: TODAY, descricao: 'Resgate', valorCentavos: 20_000, categoria: '', conta: 'Reserva', contaDestino: 'Nubank' }))
    expect(free(s)).toBe(before - 30_000)
    expect(walletBalances(s, TODAY).reservaCents).toBe(30_000)
  })

  it('a mesma transferência para uma conta corrente não muda o livre', () => {
    const s = base()
    const before = free(s)
    run(s, (d) => addEntry(d, { tipo: 'Transferencia', data: TODAY, descricao: 'Para o Itaú', valorCentavos: 50_000, categoria: '', conta: 'Nubank', contaDestino: 'Itaú' }))
    expect(free(s)).toBe(before)
  })

  it('vale-refeição: só paga as categorias permitidas, recarrega todo mês e fica fora do livre', () => {
    const s = base()
    const before = free(s)
    run(s, (d) => saveAccount(d, { nome: 'VR', tipo: 'vale_refeicao', diaRecarga: 1, valorRecargaCentavos: 80_000 }, TODAY))
    const vr = s.contasBancarias.find((c) => c.nome === 'VR')!
    expect(vr.categoriasPermitidas).toEqual(['Alimentação'])
    const recarga = s.transacoes.find((t) => t.id === vr.recargaId)!
    expect(recarga).toMatchObject({ data: '2026-04-01', recorrente: true, extra: true, contaOrigem: 'VR', tipo: 'Receita' })
    expect(() => run(s, (d) => addEntry(d, { tipo: 'Gasto', data: TODAY, descricao: 'Cinema', valorCentavos: 3_000, categoria: 'Lazer', conta: 'VR' }))).toThrow('vale-refeição')
    run(s, (d) => addEntry(d, { tipo: 'Gasto', data: TODAY, descricao: 'Almoço', valorCentavos: 3_000, categoria: 'Alimentação', conta: 'VR' }))
    expect(free(s)).toBe(before)
    expect(walletBalances(s, TODAY).valeCents).toBe(-3_000)
    expect(walletBalances(s, '2026-04-02').valeCents).toBe(77_000)
    // Deixar de ser vale encerra a recarga a partir da próxima data.
    run(s, (d) => saveAccount(d, { nomeAtual: 'VR', rev: vr.rev, nome: 'VR', tipo: 'corrente' }, TODAY))
    expect(s.transacoes.find((t) => t.id === vr.recargaId)).toBeUndefined()
  })

  it('pagar fatura com uma conta grava de onde saiu; investimento não paga fatura', () => {
    const s = base()
    run(s, (d) => saveAccount(d, { nome: 'Itaú', tipo: 'corrente' }, TODAY))
    run(s, (d) => saveAccount(d, { nome: 'Reserva', tipo: 'investimento' }, TODAY))
    run(s, (d) => saveCard(d, { nome: 'Nu', diaFechamento: 5, diaVencimento: 12 }))
    const [inv] = run(s, (d) => addCardPurchase(d, { data: '2026-03-01', descricao: 'A', valorCentavos: 10_000, categoria: 'Compras', cartao: 'Nu', parcelas: 1 })).result
    expect(() => run(s, (d) => payBill(d, inv.conta.id, TODAY, null, 'Reserva'))).toThrow('fora do saldo')
    const livre = free(s)
    run(s, (d) => payBill(d, inv.conta.id, TODAY, null, 'Itaú'))
    expect(free(s)).toBe(livre) // já estava previsto: o livre não muda
    const split = balanceByAccount(s.contas, s.transacoes, s.dividas, TODAY, ['Nubank', 'Itaú'])
    expect(split.shares).toEqual([{ account: 'Nubank', cents: 1_700_000 }, { account: 'Itaú', cents: -10_000 }])
    expect(accountMovements(s, 'Itaú', '2026-03-01', TODAY, 'Nubank').map((m) => [m.descricao, m.cents])).toEqual([['Fatura Nu', -10_000]])
  })
})

describe('renomear, apagar, desfazer e backup', () => {
  it('renomear a conta troca o nome nos lançamentos, e o desfazer volta tudo', () => {
    const s = base()
    const before = JSON.stringify(s.transacoes)
    const done = run(s, (d) => saveAccount(d, { nomeAtual: 'Nubank', nome: 'Nubank PF', tipo: 'corrente' }, TODAY))
    expect(s.transacoes.every((t) => t.contaOrigem === 'Nubank PF')).toBe(true)
    expect(s.meta.contasBancarias).toEqual(['Nubank PF'])
    expect(wallet(s).contas.map((c) => c.nome)).toEqual(['Nubank PF'])
    const undo = planUndo(s, done.acao.id, 2)!
    expect(JSON.stringify(undo.snapshot.transacoes.map((t) => ({ ...t, rev: 0 })))).toBe(JSON.stringify(JSON.parse(before).map((t: object) => ({ ...t, rev: 0 }))))
    expect(undo.snapshot.contasBancarias).toEqual([])
  })

  it('renomear o cartão troca faturas, itens e o nome da conta da fatura; nome repetido é recusado', () => {
    const s = base()
    run(s, (d) => saveCard(d, { nome: 'Nu', diaFechamento: 5, diaVencimento: 12 }))
    run(s, (d) => addCardPurchase(d, { data: '2026-03-01', descricao: 'A', valorCentavos: 10_000, categoria: 'Compras', cartao: 'Nu', parcelas: 1 }))
    run(s, (d) => saveCard(d, { nomeAtual: 'Nu', nome: 'Roxinho', diaFechamento: 5, diaVencimento: 12 }))
    expect(s.faturas[0].referencia).toBe('Roxinho')
    expect(s.contas[0].nome).toBe('Fatura Roxinho')
    expect(s.transacoes.find((t) => t.faturaId != null)!.contaOrigem).toBe('Roxinho')
    expect(() => run(s, (d) => saveCard(d, { nome: 'nubank', diaFechamento: null, diaVencimento: null }))).toThrow('Já existe uma conta')
    expect(() => run(s, (d) => deleteCard(d, 'Roxinho'))).toThrow('faturas')
    expect(() => run(s, (d) => deleteAccount(d, 'Nubank'))).toThrow('lançamentos')
  })

  it('o backup leva contas, cartões e de onde saiu cada pagamento, e volta igual', () => {
    const s = base()
    run(s, (d) => saveAccount(d, { nome: 'Reserva', tipo: 'investimento', rendimentoAnualBasisPoints: 1_000 }, TODAY))
    run(s, (d) => saveCard(d, { nome: 'Nu', diaFechamento: 5, diaVencimento: 12, final: '4321' }))
    const [inv] = run(s, (d) => addCardPurchase(d, { data: '2026-03-01', descricao: 'A', valorCentavos: 10_000, categoria: 'Compras', cartao: 'Nu', parcelas: 1 })).result
    run(s, (d) => payBill(d, inv.conta.id, TODAY, null, 'Nubank'))
    const back = decodeBackup(encodeBackup(s, 5), 'x.json', 6).snapshot
    const strip = <T extends { rev: number }>(rows: T[]) => rows.map(({ rev: _rev, ...r }) => r)
    expect(strip(back.contasBancarias)).toEqual(strip(s.contasBancarias))
    expect(strip(back.cartoes)).toEqual(strip(s.cartoes))
    expect(back.contas[0].pagoCom).toBe('Nubank')
    expect(overview(back, TODAY).free?.freeCents).toBe(overview(s, TODAY).free?.freeCents)
  })

  it('a prévia calcula sem gravar', () => {
    const s = base()
    const after = preview(s, 1, (d) => addEntry(d, { tipo: 'Gasto', data: TODAY, descricao: 'X', valorCentavos: 1_000, categoria: 'Outros', conta: 'Nubank' }))
    expect(after.transacoes).toHaveLength(3)
    expect(s.transacoes).toHaveLength(2)
  })
})
