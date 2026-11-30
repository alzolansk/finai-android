/**
 * Dados fixos da Fundação (convenção "fixtures antes de lógica real"): um snapshot fictício,
 * montado em relação a hoje só com o domínio compartilhado. Os números das telas saem do motor
 * de verdade (`@domain/cashflow`) sobre estes registros. Na Fase 2 isto dá lugar ao SQLite e aos
 * comandos de `web/src/data/commands.ts`; a demonstração passa a usar o `demoSnapshot` do web.
 */
import { type ISODate, addDays, addMonths, ymAdd, ymAtDay, ymOf } from '@domain/civil'
import { emptySnapshot, novaTransacao, type Conta, type Objetivo, type Snapshot, type Transacao } from '@domain/types'

export function demoSnapshot(today: ISODate, now: number): Snapshot {
  const s = emptySnapshot(now)
  const conta = 'Nubank'
  s.meta.contasBancarias = [conta, 'Itaú']
  const start = ymAdd(ymOf(today), -3)
  let id = 1

  const t = (p: Parameters<typeof novaTransacao>[0]): Transacao => {
    const row = novaTransacao({ ...p, id: id++ })
    s.transacoes.push(row)
    return row
  }

  t({ data: ymAtDay(start, 5), descricao: 'Salário', valorCentavos: 520_000, categoria: 'Renda', contaOrigem: conta, tipo: 'Receita', recorrente: true, rendaPrincipal: true, diaRecorrencia: 5 })
  t({ data: ymAtDay(start, 1), descricao: 'Saldo inicial', valorCentavos: 180_000, categoria: 'Renda', contaOrigem: conta, tipo: 'Receita' })
  t({ data: ymAtDay(start, 10), descricao: 'Aluguel', valorCentavos: 165_000, categoria: 'Moradia', contaOrigem: conta, recorrente: true })
  t({ data: ymAtDay(start, 15), descricao: 'Internet', valorCentavos: 11_990, categoria: 'Moradia', contaOrigem: conta, recorrente: true })
  t({ data: ymAtDay(start, 20), descricao: 'Academia', valorCentavos: 9_990, categoria: 'Saúde', contaOrigem: conta, recorrente: true })

  const gastos: [number, string, number, string][] = [
    [2, 'Supermercado Bom Preço', 38_450, 'Alimentação'], [4, 'Uber', 2_890, 'Transporte'], [7, 'Farmácia São João', 6_780, 'Saúde'],
    [9, 'Padaria da Esquina', 2_350, 'Alimentação'], [12, 'Posto Ipiranga', 21_000, 'Transporte'], [14, 'Restaurante Sabor', 8_900, 'Alimentação'],
    [17, 'Supermercado Bom Preço', 29_870, 'Alimentação'], [19, 'Cinema', 5_600, 'Lazer'], [23, 'Uber', 3_410, 'Transporte'], [26, 'Feira', 7_200, 'Alimentação'],
  ]
  for (let m = 0; m <= 3; m++) {
    for (const [day, descricao, cents, categoria] of gastos) {
      const data = ymAtDay(ymAdd(start, m), day)
      if (data > today) continue
      t({ data, descricao, valorCentavos: cents + m * 370, categoria, contaOrigem: conta })
    }
  }

  const bill = (nome: string, valorCentavos: number, vencimento: ISODate, tipo: 'a_pagar' | 'a_receber'): Conta => {
    const c: Conta = { id: id++, nome, valorCentavos, vencimento, status: 'pendente', tipo, recorrente: false, pagoEm: null, pagoDia: null, rev: 0 }
    s.contas.push(c)
    return c
  }
  bill('Conta de luz', 18_740, addDays(today, 6), 'a_pagar')
  bill('IPVA (cota única)', 142_000, addDays(today, 48), 'a_pagar')
  bill('Reembolso da viagem (Carla)', 24_000, addDays(today, 9), 'a_receber')

  const goal = (nome: string, alvo: number, guardado: number, prazo: ISODate): Objetivo => {
    const o: Objetivo = {
      id: id++, tipo: 'meta', nome, valorAlvoCentavos: alvo, valorGuardadoCentavos: guardado, prazo, prioridade: 0,
      descricao: '', concluidoEm: null, aporteMensalCentavos: 0, rev: 0,
    }
    s.objetivos.push(o)
    return o
  }
  goal('Reserva de emergência', 1_500_000, 80_000, addMonths(today, 18))
  goal('Viagem', 400_000, 15_000, addMonths(today, 8))

  s.dividas.push({
    id: id++, nome: 'Empréstimo pessoal', valorOriginalCentavos: 600_000, valorAbertoCentavos: 327_600, taxaJurosMensalBasisPoints: 289,
    parcelasRestantes: 7, valorParcelaCentavos: 46_800, parcelasTotais: 12, proximoVencimento: addDays(today, 14), diaVencimento: null,
    quitadaEm: null, ajustesVencimento: '', rev: 0,
  })
  s.orcamentos.push(
    { id: `Alimentação|${ymOf(today)}`, categoria: 'Alimentação', mesReferencia: ymOf(today), limiteMensalCentavos: 110_000, rev: 0 },
    { id: `Transporte|${ymOf(today)}`, categoria: 'Transporte', mesReferencia: ymOf(today), limiteMensalCentavos: 35_000, rev: 0 },
  )
  return s
}
