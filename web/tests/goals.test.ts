/**
 * Planejar › Orçamento e Metas (Fase 8 do iOS). Os casos com número vêm dos testes do Android
 * (`SpendingAnalysisTest`, `LimitSuggestionTest`, `PlansTest`, `DebtCalculatorTest`): o critério da
 * fase é que selos, saldos e fins previstos saiam iguais aos do Android no mesmo dado.
 */
import { describe, expect, it } from 'vitest'
import {
  completeGoal, contribute, deleteDebt, markSubscriptionUsed, moveGoal, payDebtInstallment, removeLimit, repeatLimits, saveDebt, saveGoal,
  saveLimit, saveSubscription, setSubscriptionActive, toggleGoalItem,
} from '../src/data/commands'
import { Draft, preview } from '../src/data/draft'
import { budgetMonth, limitSuggestions, paceNote, subscriptionLines, subscriptionTotals } from '../src/domain/budget'
import { decodeBackup, encodeBackup } from '../src/domain/backup'
import {
  debtEnd, debtSummary, essentialCost, goalAsks, goalItems, goalSeal, installmentsOverview, nextExtraIncome, prepaySuggestion, prepayment,
  reserveMonths, resolveConflict, rhythmOf, type Contribution,
} from '../src/domain/goals'
import { emptySnapshot, novaTransacao, type Divida, type Objetivo, type Snapshot } from '../src/domain/types'

const NOV8 = '2026-11-08'

function snap(build: (d: Draft) => void): Snapshot {
  const d = new Draft(emptySnapshot(0), 0)
  d.s.meta.contasBancarias = ['Nubank']
  build(d)
  return d.s
}

const gasto = (d: Draft, data: string, cents: number, categoria: string, descricao = categoria, extra: Partial<Parameters<typeof novaTransacao>[0]> = {}) =>
  d.put('transacoes', novaTransacao({ data, descricao, valorCentavos: cents, categoria, contaOrigem: 'Nubank', ...extra }))

const goal = (id: number, nome: string, alvo: number, guardado: number, prazo: string, prioridade: number): Objetivo => ({
  id, tipo: 'Compra', nome, valorAlvoCentavos: alvo, valorGuardadoCentavos: guardado, prazo, prioridade, descricao: '', concluidoEm: null,
  aporteMensalCentavos: 0, rev: 1,
})

const debt = (p: Partial<Divida>): Divida => ({
  id: 1, nome: 'D', valorOriginalCentavos: 0, valorAbertoCentavos: 0, taxaJurosMensalBasisPoints: 0, parcelasRestantes: 0, valorParcelaCentavos: 0,
  parcelasTotais: 0, proximoVencimento: null, diaVencimento: null, quitadaEm: null, ajustesVencimento: '', rev: 1, ...p,
})

describe('orçamento: o ritmo de cada categoria (paceNote do Android)', () => {
  it('avisa quando o limite vai estourar antes do fim do mês', () => {
    // R$ 400 em 8 dias = R$ 50/dia; faltam R$ 100 até R$ 500: 2 dias.
    expect(paceNote(40_000, 50_000, '2026-11', NOV8)).toEqual({ note: 'Nesse ritmo passa do limite em 2 dias', tone: 'warn', seal: 'Atenção' })
  })
  it('fica calmo quando o ritmo cabe', () => {
    expect(paceNote(4_000, 100_000, '2026-11', NOV8)).toEqual({ note: 'Restam R$ 960 até o fim do mês', tone: 'ok', seal: 'Cabe' })
  })
  it('passou do limite e no limite', () => {
    expect(paceNote(60_000, 50_000, '2026-11', NOV8)).toEqual({ note: 'Passou R$ 100 do limite', tone: 'over', seal: 'Passou' })
    expect(paceNote(50_000, 50_000, '2026-11', NOV8).seal).toBe('No limite')
    expect(paceNote(10_000, null, '2026-11', NOV8).seal).toBeNull()
  })
  it('mês fechado diz quanto sobrou', () => {
    expect(paceNote(30_000, 50_000, '2026-10', NOV8).note).toBe('Sobrou R$ 200 do limite')
  })
})

describe('orçamento do mês', () => {
  it('separa variável e fixo, soma os limites e mostra a categoria com limite mesmo sem gasto', () => {
    const s = snap((d) => {
      gasto(d, '2026-11-03', 20_000, 'Alimentação', 'Mercado')
      gasto(d, '2026-11-05', 10_000, 'Lazer', 'Cinema')
      gasto(d, '2026-09-10', 5_590, 'Assinaturas', 'Netflix', { recorrente: true, diaRecorrencia: 10 })
      gasto(d, '2026-11-20', 9_000, 'Lazer', 'Show') // depois de hoje: não conta
      gasto(d, '2026-10-10', 30_000, 'Alimentação')
      gasto(d, '2026-09-10', 20_000, 'Alimentação')
      saveLimit(d, 'Alimentação', '2026-11', 50_000)
      saveLimit(d, 'Saúde', '2026-11', 20_000)
    })
    const b = budgetMonth(s, '2026-11-12')
    expect(b.totalCents).toBe(35_590)
    expect(b.fixedCents).toBe(5_590)
    expect(b.variableCents).toBe(30_000)
    expect(b.variableAverageCents).toBe(25_000)
    expect(b.limitTotalCents).toBe(70_000)
    expect(b.limitedSpentCents).toBe(20_000)
    expect(b.categories.map((c) => c.categoria)).toEqual(['Alimentação', 'Lazer', 'Assinaturas', 'Saúde'])
    const saude = b.categories.find((c) => c.categoria === 'Saúde')!
    expect(saude).toMatchObject({ cents: 0, limitCents: 20_000, seal: 'Cabe', restamCents: 20_000 })
    expect(b.categories.find((c) => c.categoria === 'Lazer')!.seal).toBeNull()
    expect(b.canRepeatPrevious).toBe(false)
  })

  it('repete os limites do mês anterior e remove um limite', () => {
    let s = snap((d) => { saveLimit(d, 'Lazer', '2026-10', 40_000); saveLimit(d, 'Saúde', '2026-10', 10_000) })
    expect(budgetMonth(s, NOV8).canRepeatPrevious).toBe(true)
    s = preview(s, 1, (d) => repeatLimits(d, '2026-10', '2026-11'))
    expect(budgetMonth(s, NOV8).limitTotalCents).toBe(50_000)
    s = preview(s, 2, (d) => removeLimit(d, 'Lazer', '2026-11'))
    expect(budgetMonth(s, NOV8).limitTotalCents).toBe(10_000)
    expect(() => preview(s, 3, (d) => removeLimit(d, 'Lazer', '2026-11'))).toThrow()
  })
})

describe('sugestão de limites (regra 10 do Android)', () => {
  const months = ['2026-10', '2026-09', '2026-08']
  it('média arredondada a R$ 10', () => {
    const s = snap((d) => months.forEach((m, i) => gasto(d, `${m}-10`, [30_000, 32_000, 34_400][i], 'Alimentação')))
    const [p] = limitSuggestions(s, NOV8)
    expect(p).toMatchObject({ averageCents: 32_133, suggestedCents: 32_000, overBefore: false })
  })
  it('5% a menos onde estourou', () => {
    const s = snap((d) => { months.forEach((m) => gasto(d, `${m}-10`, 50_000, 'Lazer')); saveLimit(d, 'Lazer', '2026-11', 40_000) })
    expect(limitSuggestions(s, NOV8)).toEqual([expect.objectContaining({ overBefore: true, suggestedCents: 48_000 })])
  })
  it('o mês corrente não entra, o igual ao limite não é proposto e mês sem dado não puxa a média', () => {
    expect(limitSuggestions(snap((d) => gasto(d, '2026-11-02', 90_000, 'Lazer')), NOV8)).toEqual([])
    expect(limitSuggestions(snap((d) => { months.forEach((m) => gasto(d, `${m}-10`, 20_000, 'Transporte')); saveLimit(d, 'Transporte', '2026-11', 20_000) }), NOV8)).toEqual([])
    const s = snap((d) => { gasto(d, '2026-10-10', 30_000, 'Saúde'); gasto(d, '2026-09-10', 30_000, 'Saúde') })
    expect(limitSuggestions(s, NOV8)[0].suggestedCents).toBe(30_000)
  })
})

describe('assinaturas', () => {
  it('meses seguidos de cobrança, custo anual e "sem uso" só com o último uso marcado', () => {
    const s = snap((d) => {
      for (const m of ['2026-10', '2026-09', '2026-08']) gasto(d, `${m}-12`, 5_590, 'Assinaturas', 'Netflix.com')
      saveSubscription(d, { nome: 'Netflix', valorCentavos: 5_590 })
      const spotify = saveSubscription(d, { nome: 'Spotify', valorCentavos: 2_190 })
      setSubscriptionActive(d, spotify.id, false)
      const gym = saveSubscription(d, { nome: 'Academia', valorCentavos: 9_990 })
      d.put('assinaturas', { ...gym, ultimoUso: new Date(2026, 8, 1, 12).getTime() })
    })
    const lines = subscriptionLines(s, NOV8)
    expect(lines.map((l) => l.assinatura.nome)).toEqual(['Academia', 'Netflix', 'Spotify'])
    const netflix = lines.find((l) => l.assinatura.nome === 'Netflix')!
    expect(netflix).toMatchObject({ mesesCobrada: 3, nota: 'Cobrada há 3 meses seguidos', anualCents: 67_080, semUso: false, ultimoUso: null })
    expect(lines.find((l) => l.assinatura.nome === 'Spotify')!.nota).toBe('Cancelada')
    expect(lines.find((l) => l.assinatura.nome === 'Academia')!).toMatchObject({ ultimoUso: '2026-09-01', diasSemUso: 68, semUso: true })
    expect(subscriptionTotals(lines)).toEqual({ mensalCents: 15_580, anualCents: 186_960, ativas: 2, semUso: 1 })
  })
  it('"usei hoje" grava o uso e tira o selo', () => {
    let s = snap((d) => { const a = saveSubscription(d, { nome: 'Academia', valorCentavos: 9_990 }); d.put('assinaturas', { ...a, ultimoUso: new Date(2026, 5, 1).getTime() }) })
    const id = s.assinaturas[0].id
    s = preview(s, new Date(2026, 10, 8, 9).getTime(), (d) => markSubscriptionUsed(d, id))
    expect(subscriptionLines(s, NOV8)[0]).toMatchObject({ diasSemUso: 0, semUso: false })
  })
})

describe('metas: o que pedem, quem cede e o selo (GoalConflictResolver do Android)', () => {
  const chile = goal(1, 'Chile', 600_000, 0, '2027-05-31', 1)
  const notebook = goal(2, 'Notebook', 300_000, 0, '2027-02-28', 2)
  it('o pedido é o que falta dividido pelos meses', () => {
    expect(goalAsks([chile, notebook], NOV8).map((a) => a.monthlyCents)).toEqual([100_000, 100_000])
  })
  it('sem conflito quando cabe; a de menor prioridade cede com o novo prazo', () => {
    expect(resolveConflict([chile, notebook], 200_000, NOV8)).toBeNull()
    const c = resolveConflict([chile, notebook], 150_000, NOV8)!
    expect(c).toMatchObject({ goalId: 2, asksCents: 200_000, newDeadline: '2027-05', newMonthlyCents: 50_000 })
    expect(resolveConflict([chile, notebook], 90_000, NOV8)!.newDeadline).toBeNull()
  })
  it('reserva contínua com aporte planejado entra no pedido mas não cede', () => {
    const reserve = { ...goal(3, 'Reserva', 0, 50_000, '2027-12-31', 2), aporteMensalCentavos: 30_000 }
    expect(goalAsks([reserve, chile], NOV8).reduce((a, x) => a + x.monthlyCents, 0)).toBe(130_000)
    expect(resolveConflict([reserve, chile], 100_000, NOV8)!.goalId).toBe(1)
    expect(goalSeal(reserve, null, NOV8)).toBe('Contínua')
  })
  it('selos', () => {
    const c = resolveConflict([chile, notebook], 150_000, NOV8)
    expect(goalSeal(chile, c, NOV8)).toBe('Em dia')
    expect(goalSeal(notebook, c, NOV8)).toBe('Não cabe')
    expect(goalSeal(goal(5, 'X', 100, 100, '2027-01-31', 3), c, NOV8)).toBe('Concluída')
    expect(goalSeal(goal(6, 'Y', 100, 0, '2026-09-30', 3), null, NOV8)).toBe('Não cabe')
  })
})

describe('ritmo pelos aportes (GoalRhythm do Android)', () => {
  const chile = goal(1, 'Chile', 600_000, 100_000, '2027-05-31', 1)
  const rec = (daysAgo: number, cents: number): Contribution => {
    const d = new Date(Date.UTC(2026, 10, 8 - daysAgo))
    return { id: daysAgo, date: d.toISOString().slice(0, 10), cents, conta: 'Itaú' }
  }
  it('meta que cabe mas não recebe nada não está em dia', () => {
    expect(goalSeal(chile, null, NOV8, rhythmOf(100_000, [], NOV8))).toBe('Sem aporte recente')
    expect(rhythmOf(100_000, [rec(75, 100_000)], NOV8).state).toBe('sem_aporte')
  })
  it('aportes recentes abaixo do pedido mostram o ritmo real', () => {
    const r = rhythmOf(100_000, [rec(70, 30_000), rec(40, 30_000), rec(5, 30_000)], NOV8)
    expect(r).toMatchObject({ state: 'abaixo', recentMonthlyCents: 30_000 })
    expect(goalSeal(chile, null, NOV8, r)).toBe('Abaixo do ritmo')
  })
  it('quem começou agora e guarda o que a meta pede está em dia; prazo vencido continua mandando', () => {
    const fresh = rhythmOf(100_000, [rec(7, 95_000)], NOV8)
    expect(fresh.state).toBe('no_ritmo')
    expect(goalSeal(chile, null, NOV8, fresh)).toBe('Em dia')
    expect(goalSeal(goal(6, 'Y', 100, 0, '2026-09-30', 3), null, NOV8, fresh)).toBe('Não cabe')
  })
})

describe('comandos das metas', () => {
  it('cria, guarda, conclui sozinha ao atingir, reabre; itens marcados; ordem troca a prioridade', () => {
    let s = snap(() => undefined)
    s = preview(s, 1, (d) => saveGoal(d, {
      nome: 'Viagem', valorAlvoCentavos: 500_000, prazo: '2027-06-30',
      itens: [{ id: '', nome: 'Passagens', valorCentavos: 300_000, feito: false }, { id: '', nome: 'Hotel', valorCentavos: 200_000, feito: false }, { id: '', nome: ' ', valorCentavos: 0, feito: false }],
    }))
    const viagem = s.objetivos[0]
    expect(goalItems(viagem)).toMatchObject({ totalCents: 500_000, feitos: 0, faltaCents: 500_000 })
    s = preview(s, 2, (d) => toggleGoalItem(d, viagem.id, viagem.itens![0].id, true))
    expect(goalItems(s.objetivos[0])).toMatchObject({ feitos: 1, feitoCents: 300_000, faltaCents: 200_000 })
    s = preview(s, 3, (d) => contribute(d, viagem.id, 500_000, 'Nubank', NOV8))
    expect(s.objetivos[0].concluidoEm).toBe(3)
    s = preview(s, 4, (d) => completeGoal(d, viagem.id, false))
    expect(s.objetivos[0].concluidoEm).toBeNull()
    s = preview(s, 5, (d) => saveGoal(d, { nome: 'Reserva', valorAlvoCentavos: 0, prazo: '2027-12-31', continua: true, aporteMensalCentavos: 20_000 }))
    const reserva = s.objetivos.find((o) => o.nome === 'Reserva')!
    expect(reserva).toMatchObject({ valorAlvoCentavos: 0, aporteMensalCentavos: 20_000, prioridade: 2, tipo: 'Reserva' })
    expect(() => preview(s, 6, (d) => completeGoal(d, reserva.id, true))).toThrow('reserva contínua')
    s = preview(s, 7, (d) => moveGoal(d, reserva.id, -1))
    expect(s.objetivos.find((o) => o.nome === 'Reserva')!.prioridade).toBe(1)
    expect(s.objetivos.find((o) => o.nome === 'Viagem')!.prioridade).toBe(2)
  })

  it('itens vão e voltam no backup (chave web.metas) sem mudar o que o Android lê', () => {
    const s = snap((d) => saveGoal(d, { nome: 'Viagem', valorAlvoCentavos: 500_000, prazo: '2027-06-30', itens: [{ id: 'a', nome: 'Hotel', valorCentavos: 200_000, feito: true }] }))
    const text = encodeBackup(s, 0)
    const root = JSON.parse(text)
    expect(root.objetivos[0].itens).toBeUndefined()
    expect(root.web.metas['1'].itens[0].nome).toBe('Hotel')
    const back = decodeBackup(text, 'b.json', 0).snapshot
    expect(back.objetivos[0].itens).toEqual([{ id: 'a', nome: 'Hotel', valorCentavos: 200_000, feito: true }])
  })
})

describe('reserva: meses do custo essencial', () => {
  it('fixos, parcelas e o avulso essencial; lazer fica fora', () => {
    const s = snap((d) => {
      gasto(d, '2026-08-05', 150_000, 'Moradia', 'Aluguel', { recorrente: true, diaRecorrencia: 5 })
      for (const m of ['2026-08', '2026-09', '2026-10']) {
        gasto(d, `${m}-12`, 60_000, 'Alimentação', 'Mercado')
        gasto(d, `${m}-15`, 40_000, 'Lazer', 'Bar')
        gasto(d, `${m}-20`, 30_000, 'Dívidas', 'Picpay · parcela', { origem: 'divida' })
      }
    })
    const cost = essentialCost(s, NOV8)!
    expect(cost.monthlyCents).toBe(240_000)
    expect(cost.months).toEqual(['2026-10', '2026-09', '2026-08'])
    expect(reserveMonths(600_000, cost)).toBe(2.5)
    expect(reserveMonths(600_000, null)).toBeNull()
  })
})

describe('dívidas (DebtCalculator do Android)', () => {
  const today = '2026-01-01'
  it('ordem pelo juro, juro do mês, progresso', () => {
    const small = debt({ id: 1, nome: 'Pequena e cara', valorOriginalCentavos: 10_000, valorAbertoCentavos: 10_000, taxaJurosMensalBasisPoints: 1000 })
    const big = debt({ id: 2, nome: 'Grande e barata', valorOriginalCentavos: 1_000_000, valorAbertoCentavos: 1_000_000, taxaJurosMensalBasisPoints: 50 })
    expect(debtSummary([big, small], today).ordered.map((p) => p.divida.nome)).toEqual(['Pequena e cara', 'Grande e barata'])
    expect(debtSummary([debt({ valorOriginalCentavos: 100_000, valorAbertoCentavos: 100_000, taxaJurosMensalBasisPoints: 500 })], today).totalMonthlyInterestCents).toBe(5_000)
    expect(debtSummary([debt({ valorOriginalCentavos: 100_000, valorAbertoCentavos: 25_000 })], today).ordered[0].progress).toBe(0.75)
  })
  it('parcela que não cobre o juro, ou saldo sem parcela, não acaba', () => {
    const rotativo = debt({ valorOriginalCentavos: 100_000, valorAbertoCentavos: 100_000, taxaJurosMensalBasisPoints: 1500, parcelasRestantes: 1, valorParcelaCentavos: 10_000 })
    expect(debtSummary([rotativo], today)).toMatchObject({ hasUnpayableDebt: true, debtFreeDate: null })
    const semParcela = debt({ id: 1, valorOriginalCentavos: 100_000, valorAbertoCentavos: 100_000, taxaJurosMensalBasisPoints: 1390 })
    const parcelado = debt({ id: 2, valorOriginalCentavos: 300_000, valorAbertoCentavos: 300_000, parcelasRestantes: 3, valorParcelaCentavos: 100_000 })
    expect(debtSummary([semParcela, parcelado], today)).toMatchObject({ hasUnpayableDebt: true, debtFreeDate: null })
    expect(debtEnd(semParcela, today).kind).toBe('sem_fim')
  })
  it('sem juro: saldo dividido pela parcela', () => {
    const d = debt({ valorOriginalCentavos: 300_000, valorAbertoCentavos: 300_000, parcelasRestantes: 3, valorParcelaCentavos: 100_000 })
    expect(debtSummary([d], today).debtFreeDate).toBe('2026-04-01')
  })
  it('contrato de parcelas termina na última parcela, não no juro reaplicado (o Picpay do relato)', () => {
    const picpay = debt({
      nome: 'Picpay', valorOriginalCentavos: 400_000, valorAbertoCentavos: 240_100, taxaJurosMensalBasisPoints: 600, parcelasRestantes: 4,
      valorParcelaCentavos: 48_100, parcelasTotais: 8, proximoVencimento: '2026-09-10',
    })
    expect(debtSummary([picpay], '2026-09-26').debtFreeDate).toBe('2026-12-10')
    expect(debtSummary([picpay], '2026-09-26').ordered[0].pagas).toBe(4)
  })
})

describe('antecipar parcelas com renda extra', () => {
  const loan = debt({
    id: 1, nome: 'Barato', valorOriginalCentavos: 50_000 * 24, valorAbertoCentavos: 50_000 * 10, taxaJurosMensalBasisPoints: 200,
    parcelasRestantes: 10, valorParcelaCentavos: 50_000, parcelasTotais: 24, proximoVencimento: '2026-11-15', diaVencimento: 15,
  })
  it('só para dívida cara (DebtPrepayment do Android)', () => {
    expect(prepayment(loan, 100_000)).toBeNull()
    const o = prepayment({ ...loan, taxaJurosMensalBasisPoints: 500 }, 100_000)!
    expect(o.installmentsCut).toBe(2)
    expect(o.savedCents).toBeGreaterThan(0)
    expect(o.amountCents).toBeLessThanOrEqual(100_000)
  })
  it('usa a maior renda extra prevista (o 13º, não o reembolso pequeno) e não mexe no livre', () => {
    const s = snap((d) => {
      d.put('transacoes', novaTransacao({ data: '2026-01-05', descricao: 'Salário', valorCentavos: 500_000, categoria: 'Renda', contaOrigem: 'Nubank', tipo: 'Receita', recorrente: true, rendaPrincipal: true, diaRecorrencia: 5 }))
      d.put('transacoes', novaTransacao({ data: '2026-12-18', descricao: '13º salário', valorCentavos: 250_000, categoria: 'Renda', contaOrigem: 'Nubank', tipo: 'Receita', extra: true }))
      d.put('contas', { id: 0, nome: 'Reembolso', valorCentavos: 24_000, vencimento: '2026-11-20', status: 'pendente', tipo: 'a_receber', recorrente: false, pagoEm: null, pagoDia: null, rev: 0 })
      d.put('dividas', { ...loan, id: 0, taxaJurosMensalBasisPoints: 500 })
      d.put('dividas', { ...loan, id: 0, nome: 'Barato' })
    })
    expect(nextExtraIncome(s, NOV8)).toEqual({ date: '2026-12-18', descricao: '13º salário', cents: 250_000 })
    const sug = prepaySuggestion(s, NOV8)!
    expect(sug.prepayment.debtId).toBe(1)
    expect(sug.prepayment.installmentsCut).toBeGreaterThan(0)
    expect(sug.prepayment.amountCents).toBeLessThanOrEqual(250_000)
    // Recomendação: nada é gravado, o livre não muda.
    expect(s.transacoes).toHaveLength(2)
    expect(nextExtraIncome(s, '2026-12-18')).toBeNull()
    expect(nextExtraIncome(s, '2026-11-01')!.cents).toBe(250_000)
  })
})

describe('comandos de dívida e o total em parcelas', () => {
  it('cadastra pelo contrato, registra a parcela, apaga; o total em parcelas e o mês livre', () => {
    let s = snap(() => undefined)
    s = preview(s, 1, (d) => saveDebt(d, { nome: 'Celular', parcelada: true, valorCentavos: 19_000, total: 12, pagas: 6, proximoVencimento: '2026-11-15', taxaBasisPoints: 0 }))
    expect(s.dividas[0]).toMatchObject({ parcelasRestantes: 6, valorAbertoCentavos: 114_000, valorOriginalCentavos: 228_000, diaVencimento: 15 })
    expect(debtEnd(s.dividas[0], NOV8)).toEqual({ date: '2027-04-15', kind: 'contrato' })
    expect(installmentsOverview(s, NOV8)).toEqual({ openCents: 114_000, monthCents: 19_000, freeFrom: '2027-05' })
    s = preview(s, 2, (d) => payDebtInstallment(d, 1, 'Nubank', '2026-11-15'))
    expect(s.dividas[0]).toMatchObject({ parcelasRestantes: 5, proximoVencimento: '2026-12-15' })
    s = preview(s, 3, (d) => saveDebt(d, { id: 1, nome: 'Celular novo', parcelada: true, valorCentavos: 19_000, total: 12, pagas: 7, proximoVencimento: '2026-12-15', taxaBasisPoints: 250 }))
    expect(s.dividas[0]).toMatchObject({ nome: 'Celular novo', valorOriginalCentavos: 228_000, taxaJurosMensalBasisPoints: 250 })
    expect(() => preview(s, 4, (d) => saveDebt(d, { nome: 'X', parcelada: true, valorCentavos: 100, total: 3, pagas: 3, proximoVencimento: NOV8, taxaBasisPoints: 0 }))).toThrow()
    s = preview(s, 5, (d) => deleteDebt(d, 1))
    expect(s.dividas).toHaveLength(0)
  })
})
