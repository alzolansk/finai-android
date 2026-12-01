/**
 * Demonstração: dados fictícios, gerados em relação a hoje, num espaço separado da base pessoal.
 * Usa os mesmos comandos de domínio das telas, então o resultado é um estado válido de verdade.
 */
import { type ISODate, addDays, addMonths, ymAdd, ymAtDay, ymOf } from '../domain/civil'
import { emptySnapshot, novaTransacao, type Snapshot } from '../domain/types'
import { addBill, addCardPurchase, addEntry, contribute, payBill, saveAccount, saveCard, saveGoal, saveSubscription } from './commands'
import { Draft } from './draft'

export function demoSnapshot(today: ISODate, now: number): Snapshot {
  const d = new Draft(emptySnapshot(now), now)
  const start = ymAdd(ymOf(today), -3)
  const conta = 'Nubank'
  d.s.meta.contasBancarias = [conta, 'Itaú']

  // Renda principal recorrente no dia 5 e saldo inicial.
  d.put('transacoes', novaTransacao({
    data: ymAtDay(start, 5), descricao: 'Salário', valorCentavos: 520_000, categoria: 'Renda', contaOrigem: conta, tipo: 'Receita',
    recorrente: true, rendaPrincipal: true, diaRecorrencia: 5,
  }))
  addEntry(d, { tipo: 'Receita', data: ymAtDay(start, 1), descricao: 'Saldo inicial', valorCentavos: 180_000, categoria: 'Renda', conta })
  addEntry(d, { tipo: 'Transferencia', data: ymAtDay(start, 6), descricao: 'Para o Itaú', valorCentavos: 60_000, categoria: 'Transferência', conta, contaDestino: 'Itaú' })
  // Gastos fixos.
  d.put('transacoes', novaTransacao({ data: ymAtDay(start, 10), descricao: 'Aluguel', valorCentavos: 165_000, categoria: 'Moradia', contaOrigem: conta, recorrente: true }))
  d.put('transacoes', novaTransacao({ data: ymAtDay(start, 15), descricao: 'Internet', valorCentavos: 11_990, categoria: 'Moradia', contaOrigem: conta, recorrente: true }))
  d.put('transacoes', novaTransacao({ data: ymAtDay(start, 20), descricao: 'Academia', valorCentavos: 9_990, categoria: 'Saúde', contaOrigem: conta, recorrente: true }))

  // Dia a dia dos últimos meses.
  const gastos: [number, string, number, string][] = [
    [2, 'Supermercado Bom Preço', 38_450, 'Alimentação'], [4, 'Uber', 2_890, 'Transporte'], [7, 'Farmácia São João', 6_780, 'Saúde'],
    [9, 'Padaria da Esquina', 2_350, 'Alimentação'], [12, 'Posto Ipiranga', 21_000, 'Transporte'], [14, 'Restaurante Sabor', 8_900, 'Alimentação'],
    [17, 'Supermercado Bom Preço', 29_870, 'Alimentação'], [19, 'Cinema', 5_600, 'Lazer'], [23, 'Uber', 3_410, 'Transporte'], [26, 'Feira', 7_200, 'Alimentação'],
  ]
  for (let m = 0; m <= 3; m++) {
    for (const [day, descricao, cents, categoria] of gastos) {
      const data = ymAtDay(ymAdd(start, m), day)
      if (data > today) continue
      addEntry(d, { tipo: 'Gasto', data, descricao, valorCentavos: cents + m * 370, categoria, conta })
    }
  }

  // Cartão: faturas dos últimos meses (pagas) e a próxima em aberto, com uma compra parcelada.
  const cartao = 'Nubank Crédito'
  saveCard(d, { nome: cartao, diaFechamento: 5, diaVencimento: 12, final: '4821' })
  for (let m = -2; m <= 0; m++) {
    const due = ymAtDay(ymAdd(ymOf(today), m), 12)
    const compra = addMonths(due, -1)
    const saved = addCardPurchase(d, { data: addDays(compra, 3), descricao: 'Netflix', valorCentavos: 5_590, categoria: 'Assinaturas', cartao, primeiroVencimento: due, parcelas: 1 })
    addCardPurchase(d, { data: addDays(compra, 8), descricao: 'Mercado Livre', valorCentavos: 18_990 + m * 900, categoria: 'Compras', cartao, primeiroVencimento: due, parcelas: 1 })
    if (due < today) payBill(d, saved[0].conta.id, due)
  }
  addCardPurchase(d, { data: addDays(today, -20), descricao: 'Magazine Luiza', valorCentavos: 129_900, categoria: 'Compras', cartao, primeiroVencimento: ymAtDay(ymAdd(ymOf(today), 1), 12), parcelas: 10 })

  // Carteira: uma caixinha de investimento (fora do livre) e o vale-refeição com recarga no dia 1.
  saveAccount(d, { nome: 'Caixinha', tipo: 'investimento', rendimentoAnualBasisPoints: 1_050 }, today)
  addEntry(d, { tipo: 'Transferencia', data: addDays(today, -25), descricao: 'Aporte na Caixinha', valorCentavos: 250_000, categoria: 'Transferência', conta, contaDestino: 'Caixinha' })
  saveAccount(d, { nome: 'Vale-refeição', tipo: 'vale_refeicao', diaRecarga: 1, valorRecargaCentavos: 88_000 }, ymAtDay(start, 1))
  addEntry(d, { tipo: 'Receita', data: ymAtDay(start, 1), descricao: 'Saldo do vale', valorCentavos: 31_000, categoria: 'Vale-refeição', conta: 'Vale-refeição' })
  for (let m = 0; m <= 3; m++) {
    for (const day of [3, 11, 18, 24]) {
      const data = ymAtDay(ymAdd(start, m), day)
      if (data <= today) addEntry(d, { tipo: 'Gasto', data, descricao: 'Restaurante por quilo', valorCentavos: 4_150 + day * 10, categoria: 'Alimentação', conta: 'Vale-refeição' })
    }
  }

  // Contas a pagar e a receber.
  addBill(d, { nome: 'Conta de luz', valorCentavos: 18_740, vencimento: addDays(today, 6), tipo: 'a_pagar' })
  addBill(d, { nome: 'IPVA (cota única)', valorCentavos: 142_000, vencimento: addDays(today, 48), tipo: 'a_pagar' })
  addBill(d, { nome: 'Reembolso da viagem (Carla)', valorCentavos: 24_000, vencimento: addDays(today, 9), tipo: 'a_receber' })

  // Metas e dívida.
  const reserva = saveGoal(d, { nome: 'Reserva de emergência', valorAlvoCentavos: 0, prazo: addMonths(today, 18), continua: true, aporteMensalCentavos: 40_000 })
  const viagem = saveGoal(d, {
    nome: 'Viagem', valorAlvoCentavos: 400_000, prazo: addMonths(today, 8),
    itens: [
      { id: 'demo-passagens', nome: 'Passagens', valorCentavos: 220_000, feito: false },
      { id: 'demo-hotel', nome: 'Hotel', valorCentavos: 140_000, feito: false },
      { id: 'demo-seguro', nome: 'Seguro viagem', valorCentavos: 40_000, feito: true },
    ],
  })
  contribute(d, reserva.id, 40_000, conta, addDays(today, -40))
  contribute(d, reserva.id, 40_000, conta, addDays(today, -10))
  contribute(d, viagem.id, 15_000, conta, addDays(today, -75))
  d.put('dividas', {
    id: 0, nome: 'Empréstimo pessoal', valorOriginalCentavos: 600_000, valorAbertoCentavos: 327_600, taxaJurosMensalBasisPoints: 389, parcelasRestantes: 7,
    valorParcelaCentavos: 46_800, parcelasTotais: 12, proximoVencimento: addDays(today, 14), diaVencimento: null, quitadaEm: null, ajustesVencimento: '', rev: 0,
  })
  // Renda extra prevista (13º): a sugestão de antecipar parcelas do empréstimo caro usa ela.
  addEntry(d, { tipo: 'Receita', data: addDays(today, 18), descricao: '13º salário', valorCentavos: 260_000, categoria: 'Renda', conta })
  // Assinaturas: a Netflix aparece nas faturas; a academia teve o último uso marcado há tempo.
  saveSubscription(d, { nome: 'Netflix', valorCentavos: 5_590 })
  const gym = saveSubscription(d, { nome: 'Academia', valorCentavos: 9_990 })
  d.put('assinaturas', { ...gym, ultimoUso: now - 62 * 86_400_000 })
  saveSubscription(d, { nome: 'Spotify', valorCentavos: 2_190 })
  d.put('orcamentos', { id: `Alimentação|${ymOf(today)}`, categoria: 'Alimentação', mesReferencia: ymOf(today), limiteMensalCentavos: 110_000, rev: 0 })
  d.put('orcamentos', { id: `Lazer|${ymOf(today)}`, categoria: 'Lazer', mesReferencia: ymOf(today), limiteMensalCentavos: 8_000, rev: 0 })
  d.put('orcamentos', { id: `Transporte|${ymOf(today)}`, categoria: 'Transporte', mesReferencia: ymOf(today), limiteMensalCentavos: 35_000, rev: 0 })
  return d.s
}
