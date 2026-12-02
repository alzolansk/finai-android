/**
 * "Minha renda": porta de `domain/IncomeSplit.kt` do Android (divisão do salário em adiantamento e
 * saldo, a renda de hoje e a regeneração que não mexe no que já foi recebido), mais a regra nova
 * do iOS (Fase 10): o pagamento pode cair no N-ésimo dia útil (`workdays.ts`) em vez do dia fixo.
 *
 * Funções puras: devolvem o que gravar; o comando `saveIncome` grava numa ação só. Nenhuma
 * ocorrência é gravada por mês: continuam sendo séries recorrentes projetadas por `occurrenceFor`.
 */
import { type ISODate, type YM, dayOf, ymAdd, ymAtDay, ymLength, ymOf } from './civil'
import { salariesOf } from './cashflow'
import {
  encodeOverrides, isRecurringSeries, occurrenceFor, overridesOf, recurrenceDay, regularDate, seriesEnd, seriesRoot, startMonth,
  transactionsInMonth, type OccurrenceOverride,
} from './series'
import { TIPO, type Transacao } from './types'
import { MAX_BUSINESS_DAY, businessDayLabel, nthBusinessDay } from './workdays'

export type IncomePart = 'adiantamento' | 'saldo'

/** Como o adiantamento é definido: porcentagem do líquido ou valor fixo ("pct:40" / "fixo:200000"). */
export type AdvanceRule = { kind: 'pct'; pct: number } | { kind: 'fixo'; cents: number }

export function encodeRule(r: AdvanceRule): string {
  return r.kind === 'pct' ? `pct:${r.pct}` : `fixo:${r.cents}`
}

export function decodeRule(text: string | null | undefined): AdvanceRule | null {
  if (!text) return null
  const i = text.indexOf(':')
  if (i < 0) return null
  const raw = text.slice(i + 1)
  if (!/^-?\d+$/.test(raw)) return null
  const value = Number(raw)
  const kind = text.slice(0, i)
  if (kind === 'pct') return { kind: 'pct', pct: value }
  if (kind === 'fixo') return { kind: 'fixo', cents: value }
  return null
}

/** O dia em que o dinheiro cai: dia fixo do mês ou o N-ésimo dia útil (regra nova do iOS). */
export type PayDay = { kind: 'fixo'; dia: number } | { kind: 'util'; n: number }

export const payDayLabel = (p: PayDay) => (p.kind === 'util' ? businessDayLabel(p.n) : `dia ${p.dia}`)

/** A data do pagamento no mês. Dia fixo além do fim do mês cai no último dia. */
export function payDate(p: PayDay, month: YM): ISODate {
  if (p.kind === 'util') return nthBusinessDay(month, p.n)
  return ymAtDay(month, Math.min(Math.max(1, p.dia), ymLength(month)))
}

/** Para comparar com o dia do adiantamento: o N-ésimo dia útil fica, no máximo, perto do dia 14. */
const approxDay = (p: PayDay) => (p.kind === 'util' ? Math.min(p.n + 4, 14) : p.dia)

export interface IncomeSplit {
  rule: AdvanceRule
  advanceDay: number
  /** Quando cai o saldo (o "pagamento"): dia fixo ou N-ésimo dia útil. */
  balance: PayDay
  balanceNextMonth: boolean
}

export const ADVANCE_DAY = 20
export const BALANCE_DAY = 5
export const MIN_PCT = 10
export const MAX_PCT = 90
export const PCT_STEP = 5
export const MIN_FIXED_CENTS = 50_000
export const MAX_FIXED_CENTS = 500_000
export const FIXED_STEP_CENTS = 5_000

export const ADVANCE_NAME = 'Adiantamento salarial'
export const BALANCE_NAME = 'Saldo do salário'

export function newSplit(rule: AdvanceRule, advanceDay = ADVANCE_DAY, balance: PayDay = { kind: 'fixo', dia: BALANCE_DAY }, balanceNextMonth?: boolean): IncomeSplit {
  return { rule, advanceDay, balance, balanceNextMonth: balanceNextMonth ?? approxDay(balance) < advanceDay }
}

/** Porcentagem arredondada para o centavo mais próximo (meio centavo sobe); fixo nunca passa do total. */
export function advanceCents(split: IncomeSplit, totalCents: number): number {
  const r = split.rule
  const raw = r.kind === 'pct' ? Math.floor((totalCents * Math.min(100, Math.max(0, r.pct)) + 50) / 100) : r.cents
  return Math.min(Math.max(0, raw), Math.max(0, totalCents))
}

export const balanceCents = (split: IncomeSplit, totalCents: number) => totalCents - advanceCents(split, totalCents)

export const balanceMonth = (split: IncomeSplit, competence: YM) => (split.balanceNextMonth ? ymAdd(competence, 1) : competence)

export const incomePart = (t: Transacao): IncomePart | null => (t.rendaParte === 'adiantamento' || t.rendaParte === 'saldo' ? t.rendaParte : null)
export const isSplitIncome = (t: Transacao) => t.rendaGrupo != null && incomePart(t) != null

/** Competência (mês trabalhado) de um recebimento que cai em `receiptMonth`. */
export const competenceOf = (t: Transacao, receiptMonth: YM): YM => ymAdd(receiptMonth, t.competenciaDeslocamento)

/** O dia da série como `PayDay`. */
export const payDayOf = (t: Transacao): PayDay => (t.diaUtil ? { kind: 'util', n: t.diaUtil } : { kind: 'fixo', dia: recurrenceDay(t) })

/** Receitas (projetadas, com exceções) cuja competência é `competence` (`IncomeCompetence.receipts`). */
export function competenceReceipts(transacoes: Transacao[], competence: YM): Transacao[] {
  const offsets = [...new Set(transacoes.map((t) => t.competenciaDeslocamento))]
  return offsets.flatMap((offset) => transactionsInMonth(
    transacoes.filter((t) => t.competenciaDeslocamento === offset && t.faturaId == null && t.tipo === TIPO.Receita),
    ymAdd(competence, -offset),
  ))
}

/** Os campos do dia de uma série: o fixo no `diaRecorrencia` (o Android lê esse), o útil no `diaUtil`. */
function dayFields(p: PayDay, date: ISODate): Pick<Transacao, 'diaRecorrencia' | 'diaUtil'> {
  return p.kind === 'util' ? { diaRecorrencia: dayOf(date), diaUtil: p.n } : { diaRecorrencia: p.dia, diaUtil: null }
}

/** O que gravar para criar, dividir ou desfazer a divisão do salário. */
export interface IncomePlan { insert: Transacao[]; update: Transacao[]; delete: Transacao[] }

/**
 * Entradas de um salário que começa na competência `startComp`. `template` dá descrição,
 * categoria e conta; `pay` é o dia do recebimento integral (sem divisão).
 */
export function generateIncome(template: Transacao, totalCents: number, split: IncomeSplit | null, startComp: YM, pay: PayDay, group: string): Transacao[] {
  if (!(totalCents > 0)) throw new Error('O salário precisa ser maior que zero.')
  const base: Transacao = {
    ...template, id: 0, rev: 0, valorCentavos: totalCents, tipo: TIPO.Receita, recorrente: true, extra: false,
    faturaId: null, compraId: null, parcelaNumero: null, parcelasTotal: null, objetivoId: null,
    recorrenteAte: null, diaRecorrencia: null, diaUtil: null, excecoes: '', serieId: null,
    competenciaDeslocamento: 0, rendaGrupo: null, rendaParte: null, rendaDivisao: null,
  }
  if (!split) {
    const data = payDate(pay, startComp)
    return [{ ...base, data, ...dayFields(pay, data), rendaPrincipal: true }]
  }
  const adv = advanceCents(split, totalCents)
  const rest = totalCents - adv
  if (!(adv > 0 && rest > 0)) throw new Error('As duas partes precisam ter valor.')
  const next = balanceMonth(split, startComp)
  const common: Transacao = { ...base, rendaGrupo: group, rendaDivisao: encodeRule(split.rule) }
  const advDate = payDate({ kind: 'fixo', dia: split.advanceDay }, startComp)
  const balDate = payDate(split.balance, next)
  return [
    // O ciclo "até o próximo salário" começa no adiantamento; o saldo é entrada dentro dele.
    { ...common, data: advDate, diaRecorrencia: split.advanceDay, diaUtil: null, descricao: ADVANCE_NAME, valorCentavos: adv, rendaParte: 'adiantamento', rendaPrincipal: true },
    {
      ...common, data: balDate, ...dayFields(split.balance, balDate), descricao: BALANCE_NAME, valorCentavos: rest, rendaParte: 'saldo',
      competenciaDeslocamento: split.balanceNextMonth ? -1 : 0, rendaPrincipal: false,
    },
  ]
}

/** A renda de hoje: o que "Minha renda" mostra e edita. */
export interface IncomeConfig {
  totalCents: number
  split: IncomeSplit | null
  /** O dia do salário integral (sem divisão). Com divisão, o do saldo está em `split.balance`. */
  pay: PayDay
  descricao: string
  conta: string
  /** Primeira competência em que uma mudança passa a valer. */
  nextCompetence: YM
  template: Transacao
}

/**
 * Séries do salário principal: as recorrentes marcadas como renda (ou reconhecidas pelo nome), as
 * duas partes de um salário dividido e os trechos anteriores de cada uma.
 */
export function incomeFamily(all: Transacao[]): Transacao[] {
  const seed = salariesOf(all).filter(isRecurringSeries)
  if (!seed.length) return []
  const groups = new Set(seed.map((t) => t.rendaGrupo).filter((g): g is string => g != null))
  const roots = new Set(seed.map(seriesRoot))
  return all.filter((t) => isRecurringSeries(t) && t.tipo === TIPO.Receita && ((t.rendaGrupo != null && groups.has(t.rendaGrupo)) || roots.has(seriesRoot(t))))
}

const latest = (rows: Transacao[]) => rows.reduce<Transacao | null>((a, b) => (!a || startMonth(b) > startMonth(a) ? b : a), null)

/** Meses em que a série tem ocorrência (do começo ao fim, ou até dois meses depois de hoje) e a data de cada uma. */
function occurrences(row: Transacao, today: ISODate): [YM, ISODate][] {
  if (!isRecurringSeries(row)) return [[startMonth(row), row.data]]
  const begin = startMonth(row)
  const end = seriesEnd(row) ?? ymAdd(begin > ymOf(today) ? begin : ymOf(today), 2)
  const out: [YM, ISODate][] = []
  for (let m = begin; m <= end; m = ymAdd(m, 1)) {
    const o = occurrenceFor(row, m)
    if (o) out.push([m, o.data])
  }
  return out
}

/** Última competência com recebimento já efetivado (data até hoje) nas séries; nulo se nenhum. */
export function lastPaidCompetence(rows: Transacao[], today: ISODate): YM | null {
  let max: YM | null = null
  for (const row of rows) {
    for (const [m, date] of occurrences(row, today)) {
      if (date > today) continue
      const c = competenceOf(row, m)
      if (!max || c > max) max = c
    }
  }
  return max
}

export function currentIncome(all: Transacao[], today: ISODate): IncomeConfig | null {
  const rows = incomeFamily(all)
  if (!rows.length) return null
  const open = rows.filter((t) => seriesEnd(t) == null)
  const live = open.length ? open : rows
  const advance = latest(live.filter((t) => incomePart(t) === 'adiantamento'))
  const balance = latest(live.filter((t) => incomePart(t) === 'saldo'))
  const template = advance ?? latest(live)!
  const total = advance && balance ? advance.valorCentavos + balance.valorCentavos : template.valorCentavos
  const rule = advance && balance ? decodeRule(advance.rendaDivisao) : null
  const split = advance && balance && rule
    ? { rule, advanceDay: recurrenceDay(advance), balance: payDayOf(balance), balanceNextMonth: balance.competenciaDeslocamento === -1 }
    : null
  const paid = lastPaidCompetence(rows, today)
  const next = paid ? ymAdd(paid, 1) : rows.map((t) => competenceOf(t, startMonth(t))).reduce((a, b) => (b < a ? b : a))
  const integral = rows.find((t) => !isSplitIncome(t))
  const pay = split ? split.balance : payDayOf(integral ?? template)
  return { totalCents: total, split, pay, descricao: template.descricao, conta: template.contaOrigem, nextCompetence: next, template }
}

/**
 * Troca a renda (valor, divisão, dias). `rows` são todas as séries atuais dela. `split` nulo =
 * integral, no dia `pay`. Muda só o que ainda não foi recebido: a divisão nova vale a partir da
 * primeira competência sem recebimento; se o adiantamento da competência em curso já foi pago, o
 * saldo pendente dela vira "salário − adiantamento já pago" (o fechamento conta o salário uma vez).
 */
export function regenerateIncome(
  rows: Transacao[], totalCents: number, split: IncomeSplit | null, today: ISODate, pay?: PayDay | null,
  patch: Partial<Pick<Transacao, 'descricao' | 'contaOrigem'>> = {}, newGroup: () => string = () => `renda-${Date.now()}`,
): IncomePlan {
  if (!rows.length) throw new Error('Nenhuma renda cadastrada.')
  const template = { ...latest(rows)!, ...patch }
  const lastPaid = lastPaidCompetence(rows, today)
  const startComp = lastPaid ? ymAdd(lastPaid, 1) : rows.map((t) => ymAdd(startMonth(t), t.competenciaDeslocamento)).reduce((a, b) => (b < a ? b : a))
  const group = rows.find((t) => t.rendaGrupo != null)?.rendaGrupo ?? newGroup()
  const integralRow = rows.find((t) => !isSplitIncome(t))
  const integralPay: PayDay = pay ?? (integralRow ? payDayOf(integralRow) : { kind: 'fixo', dia: BALANCE_DAY })

  // Com dias livres, o adiantamento seguinte pode cair antes do saldo anterior.
  const paidAdvances = new Map<YM, number>()
  for (const row of rows.filter((t) => incomePart(t) === 'adiantamento')) {
    for (const [m, date] of occurrences(row, today)) {
      if (date <= today) paidAdvances.set(competenceOf(row, m), occurrenceFor(row, m)!.valorCentavos)
    }
  }

  const update: Transacao[] = []
  const del: Transacao[] = []
  const moved: Transacao[] = []
  for (const row of rows) {
    const occ = occurrences(row, today)
    const paid = occ.filter(([, date]) => date <= today)
    const pendingBalances = incomePart(row) === 'saldo'
      ? occ.filter(([m, date]) => date > today && paidAdvances.has(competenceOf(row, m)))
      : []
    if (pendingBalances.length) {
      const last = pendingBalances[pendingBalances.length - 1][0]
      const overrides = new Map<YM, OccurrenceOverride>(overridesOf(row).filter((o) => o.mes <= last).map((o) => [o.mes, o]))
      for (const [month, date] of pendingBalances) {
        const pending = totalCents - paidAdvances.get(competenceOf(row, month))!
        const targetMonth = split ? balanceMonth(split, competenceOf(row, month)) : month
        if (split && targetMonth !== month) {
          const targetDate = payDate(split.balance, targetMonth)
          if (targetDate >= today) {
            const original = occurrenceFor(row, month)!
            moved.push({
              ...original, id: 0, rev: 0, data: targetDate, valorCentavos: pending, ...dayFields(split.balance, targetDate),
              recorrenteAte: targetMonth, competenciaDeslocamento: split.balanceNextMonth ? -1 : 0, excecoes: '',
            })
            overrides.set(month, { mes: month, pulada: true })
            continue
          }
        }
        const wanted = split ? payDate(split.balance, month) : null
        const newDate = wanted && wanted !== regularDate(row, month) && wanted > today ? wanted : date
        overrides.set(month, {
          ...(overrides.get(month) ?? { mes: month }),
          data: newDate !== regularDate(row, month) ? newDate : null,
          valorCentavos: pending !== row.valorCentavos ? pending : null,
        })
      }
      update.push({ ...row, recorrenteAte: last, excecoes: encodeOverrides([...overrides.values()]) })
    } else if (!paid.length) {
      del.push(row)
    } else {
      const last = paid.map(([m]) => m).reduce((a, b) => (b > a ? b : a))
      update.push({ ...row, recorrenteAte: last, excecoes: encodeOverrides(overridesOf(row).filter((o) => o.mes <= last)) })
    }
  }
  const insert = generateIncome(template, totalCents, split, startComp, integralPay, group)
  return { insert: [...moved, ...insert], update, delete: del }
}

/**
 * Primeira renda: a competência em que o próximo recebimento ainda está por vir. Com divisão,
 * conta o adiantamento (é ele que abre o ciclo).
 */
export function firstIncomeCompetence(split: IncomeSplit | null, pay: PayDay, today: ISODate): YM {
  const month = ymOf(today)
  const first = split ? payDate({ kind: 'fixo', dia: split.advanceDay }, month) : payDate(pay, month)
  return first > today ? month : ymAdd(month, 1)
}

export function validatePayDay(p: PayDay): string | null {
  if (p.kind === 'util') return p.n >= 1 && p.n <= MAX_BUSINESS_DAY ? null : `Escolha do 1º ao ${MAX_BUSINESS_DAY}º dia útil.`
  return p.dia >= 1 && p.dia <= 31 ? null : 'Escolha um dia de 1 a 31.'
}

/** "R$ 5.850 todo 5º dia útil", para o Perfil. */
export function incomeSummary(c: IncomeConfig): string {
  if (!c.split) return `todo ${payDayLabel(c.pay)}`
  return `adiantamento no dia ${c.split.advanceDay}, saldo no ${payDayLabel(c.split.balance)}`
}
