/**
 * Planejar › Orçamento (Fase 8 do iOS): o gasto do mês por categoria contra o limite, com o selo e
 * a frase do ritmo, o gasto variável do mês, a sugestão de limites e as assinaturas.
 *
 * Portas do Android: `SpendingAnalysis.paceNote` (a frase e o tom de cada categoria),
 * `LimitSuggestion` (regra 10: média de 3 meses fechados, −5% onde estourou, arredondado a R$ 10),
 * `SubscriptionLines` (há quantos meses a assinatura é cobrada) e `SubscriptionCalculator` (sem uso
 * há 45 dias, só quando o último uso foi marcado). O total variável e os selos são novos.
 */
import { type ISODate, type YM, dayOf, toEpochDay, ymAdd, ymLength, ymOf } from './civil'
import { monthEntries } from './home'
import { brl0 } from './money'
import { CATEGORIAS, type Assinatura, type Snapshot, type Transacao } from './types'
import { normalizeMerchant } from './importer/analyze'

export type BudgetTone = 'ok' | 'warn' | 'over'

/** "Cabe", "Atenção" (nesse ritmo passa), "No limite" ou "Passou". */
export type BudgetSeal = 'Cabe' | 'Atenção' | 'No limite' | 'Passou'

export interface PaceNote { note: string; tone: BudgetTone; seal: BudgetSeal | null }

/**
 * Porta de `SpendingAnalysis.paceNote`: "passa do limite em N dias" = gasto ÷ dias corridos, levado
 * até o limite. Sem limite não há frase nem selo.
 */
export function paceNote(spent: number, limit: number | null, month: YM, today: ISODate): PaceNote {
  if (limit == null || limit <= 0) return { note: '', tone: 'ok', seal: null }
  if (spent >= limit) {
    return spent === limit
      ? { note: 'No limite', tone: 'over', seal: 'No limite' }
      : { note: `Passou ${brl0(spent - limit)} do limite`, tone: 'over', seal: 'Passou' }
  }
  const remaining = limit - spent
  if (month !== ymOf(today)) return { note: `Sobrou ${brl0(remaining)} do limite`, tone: 'ok', seal: 'Cabe' }
  const perDay = spent / dayOf(today)
  const daysLeft = ymLength(month) - dayOf(today)
  const daysToLimit = perDay <= 0 ? Number.MAX_SAFE_INTEGER : Math.ceil(remaining / perDay)
  return daysToLimit <= daysLeft
    ? { note: `Nesse ritmo passa do limite em ${daysToLimit} ${daysToLimit === 1 ? 'dia' : 'dias'}`, tone: 'warn', seal: 'Atenção' }
    : { note: `Restam ${brl0(remaining)} até o fim do mês`, tone: 'ok', seal: 'Cabe' }
}

/** Os limites de um mês (o Android guarda um por categoria e mês). */
export function limitsOf(s: Snapshot, month: YM): Map<string, number> {
  return new Map(s.orcamentos.filter((o) => o.mesReferencia === month && o.limiteMensalCentavos > 0).map((o) => [o.categoria, o.limiteMensalCentavos]))
}

/** Gasto que se repete sozinho (série recorrente fora do cartão): a parte fixa do consumo. */
const isFixed = (t: Transacao) => t.recorrente && t.faturaId == null

export interface BudgetCategory {
  categoria: string
  cents: number
  n: number
  limitCents: number | null
  note: string
  tone: BudgetTone
  seal: BudgetSeal | null
  /** Quanto falta até o limite (zero quando passou). */
  restamCents: number | null
}

export interface BudgetMonth {
  month: YM
  /** Consumo do mês até hoje (no mês corrente) ou do mês inteiro. */
  totalCents: number
  /** A parte que não se repete sozinha: o que o orçamento controla de verdade. */
  variableCents: number
  /** Contas e assinaturas lançadas como série recorrente. */
  fixedCents: number
  /** Média do gasto variável nos 3 meses fechados com algum gasto; nulo sem histórico. */
  variableAverageCents: number | null
  /** Soma dos limites do mês e o gasto nas categorias que têm limite. */
  limitTotalCents: number
  limitedSpentCents: number
  /** O selo do total, contra a soma dos limites. Nulo sem limite. */
  total: PaceNote | null
  categories: BudgetCategory[]
  /** O mês corrente sem limite, mas com limites no anterior: dá para repetir. */
  canRepeatPrevious: boolean
}

function counted(transacoes: Transacao[], month: YM, today: ISODate): Transacao[] {
  return monthEntries(transacoes, month).filter((t) => t.data <= today)
}

/**
 * O orçamento de um mês. As categorias são as que tiveram gasto mais as que têm limite (no mês
 * corrente), do maior gasto para o menor, como em Gastos do Android.
 */
export function budgetMonth(s: Snapshot, today: ISODate, month: YM = ymOf(today)): BudgetMonth {
  const entries = counted(s.transacoes, month, today)
  const limits = limitsOf(s, month)
  const byCategory = new Map<string, Transacao[]>()
  for (const t of entries) byCategory.set(t.categoria, [...(byCategory.get(t.categoria) ?? []), t])
  const current = month === ymOf(today)
  const names = [...new Set([...byCategory.keys(), ...(current ? limits.keys() : [])])]
  const categories: BudgetCategory[] = names.map((categoria) => {
    const list = byCategory.get(categoria) ?? []
    const cents = list.reduce((a, t) => a + t.valorCentavos, 0)
    const limit = limits.get(categoria) ?? null
    const pace = paceNote(cents, limit, month, today)
    return { categoria, cents, n: list.length, limitCents: limit, ...pace, restamCents: limit == null ? null : Math.max(0, limit - cents) }
  }).sort((a, b) => b.cents - a.cents || (b.limitCents ?? 0) - (a.limitCents ?? 0))

  const sum = (l: Transacao[]) => l.reduce((a, t) => a + t.valorCentavos, 0)
  const variable = sum(entries.filter((t) => !isFixed(t)))
  const past = [1, 2, 3].map((i) => sum(monthEntries(s.transacoes, ymAdd(month, -i)).filter((t) => !isFixed(t)))).filter((c) => c > 0)
  const limitTotal = [...limits.values()].reduce((a, c) => a + c, 0)
  const limitedSpent = categories.filter((c) => c.limitCents != null).reduce((a, c) => a + c.cents, 0)
  return {
    month,
    totalCents: sum(entries),
    variableCents: variable,
    fixedCents: sum(entries) - variable,
    variableAverageCents: past.length ? Math.trunc(past.reduce((a, c) => a + c, 0) / past.length) : null,
    limitTotalCents: limitTotal,
    limitedSpentCents: limitedSpent,
    total: limitTotal > 0 ? paceNote(limitedSpent, limitTotal, month, today) : null,
    categories,
    canRepeatPrevious: current && limits.size === 0 && limitsOf(s, ymAdd(month, -1)).size > 0,
  }
}

export interface LimitProposal { categoria: string; suggestedCents: number; currentCents: number | null; averageCents: number; overBefore: boolean }

/** Porta de `LimitSuggestion` (regra 10): média de 3 meses fechados, −5% onde estourou, a R$ 10. */
export function limitSuggestions(s: Snapshot, today: ISODate): LimitProposal[] {
  const current = ymOf(today)
  const limits = limitsOf(s, current)
  const perMonth = [1, 2, 3].map((i) => {
    const map = new Map<string, number>()
    for (const t of monthEntries(s.transacoes, ymAdd(current, -i))) map.set(t.categoria, (map.get(t.categoria) ?? 0) + t.valorCentavos)
    return map
  }).filter((m) => m.size > 0)
  if (!perMonth.length) return []
  const out: LimitProposal[] = []
  for (const name of CATEGORIAS) {
    const values = perMonth.map((m) => m.get(name) ?? 0)
    const avg = Math.trunc(values.reduce((a, c) => a + c, 0) / values.length)
    if (avg <= 0) continue
    const currentCents = limits.get(name) ?? null
    const over = currentCents != null && values.some((v) => v > currentCents)
    const raw = over ? Math.trunc((avg * 95) / 100) : avg
    const rounded = Math.max(1000, Math.trunc((raw + 500) / 1000) * 1000)
    if (currentCents !== rounded) out.push({ categoria: name, suggestedCents: rounded, currentCents, averageCents: avg, overBefore: over })
  }
  return out
}

// ── assinaturas ─────────────────────────────────────────────────────────

/** Sem uso há este número de dias (só quando o último uso foi marcado): `SubscriptionCalculator`. */
export const SUBSCRIPTION_UNUSED_DAYS = 45

export interface SubscriptionLine {
  assinatura: Assinatura
  ativa: boolean
  mensalCents: number
  anualCents: number
  /** Há quantos meses seguidos a cobrança aparece nos gastos (`SubscriptionLines`). */
  mesesCobrada: number
  /** Dia do último uso marcado; nulo se nunca foi marcado (o iPhone não sabe se você usa um app). */
  ultimoUso: ISODate | null
  diasSemUso: number | null
  semUso: boolean
  nota: string
}

const dayFromMs = (ms: number): ISODate => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function subscriptionLines(s: Snapshot, today: ISODate): SubscriptionLine[] {
  const current = ymOf(today)
  return s.assinaturas.map((a) => {
    const key = normalizeMerchant(a.nome)
    const charged = (m: YM) => key !== '' && monthEntries(s.transacoes, m).some((t) => normalizeMerchant(t.descricao).includes(key))
    // O mês corrente pode ainda não ter a cobrança: a sequência pode começar no anterior.
    let m = charged(current) ? current : ymAdd(current, -1)
    let months = 0
    while (months < 24 && charged(m)) { months++; m = ymAdd(m, -1) }
    const ativa = a.status === 'ativa'
    const ultimoUso = a.ultimoUso != null ? dayFromMs(a.ultimoUso) : null
    const dias = ultimoUso ? toEpochDay(today) - toEpochDay(ultimoUso) : null
    const semUso = ativa && dias != null && dias >= SUBSCRIPTION_UNUSED_DAYS
    const nota = !ativa ? 'Cancelada'
      : months >= 2 ? `Cobrada há ${months} meses seguidos`
        : months === 1 ? 'Cobrada neste mês' : 'Sem cobrança lançada'
    return { assinatura: a, ativa, mensalCents: a.valorCentavos, anualCents: a.valorCentavos * 12, mesesCobrada: months, ultimoUso, diasSemUso: dias, semUso, nota }
  }).sort((x, y) => Number(y.ativa) - Number(x.ativa) || y.mensalCents - x.mensalCents)
}

export function subscriptionTotals(lines: SubscriptionLine[]) {
  const active = lines.filter((l) => l.ativa)
  const mensal = active.reduce((a, l) => a + l.mensalCents, 0)
  return { mensalCents: mensal, anualCents: mensal * 12, ativas: active.length, semUso: active.filter((l) => l.semUso).length }
}
