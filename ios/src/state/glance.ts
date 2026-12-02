/**
 * Fase 13: o resumo que widgets, Siri, Live Activity e relógio mostram. Calculado aqui pelo motor
 * e já formatado: o Swift só lê e desenha, nenhuma conta acontece fora do motor. Com "ocultar
 * valores" ou o bloqueio ligado, os valores saem trocados por "••••" (o widget não pede Face ID).
 */
import { freeToSpend } from '@domain/cashflow'
import { budgetMonth } from '@domain/budget'
import { daysBetween, dm, type ISODate } from '@domain/civil'
import { brl } from '@domain/money'
import { upcoming } from '@domain/queries'
import type { Snapshot } from '@domain/types'
import { engine } from '@domain/wallet'

export const HIDDEN = '••••'

export interface Glance {
  v: 1
  /** Quando foi calculado (ms), para o widget dizer "atualizado às". */
  em: number
  hoje: ISODate
  oculto: boolean
  livre: { texto: string; cents: number; ate: string; salario: ISODate; dias: number; porDia: string; porDiaCents: number; falta: boolean } | null
  proximas: { nome: string; valor: string; dia: string; data: ISODate; hoje: boolean }[]
  meta: { nome: string; guardado: string; alvo: string; progresso: number } | null
  mes: { gasto: string; limite: string | null; progresso: number | null; categorias: { nome: string; gasto: string; progresso: number | null }[] } | null
}

export function buildGlance(s: Snapshot, today: ISODate, hidden: boolean, now = Date.now()): Glance {
  const money = (cents: number) => (hidden ? HIDDEN : brl(cents))
  const [contas, visible, dividas] = engine(s)
  const free = freeToSpend(contas, visible, dividas, today, s.meta.margemCentavos)
  const livre = free ? {
    texto: money(free.freeCents), cents: hidden ? 0 : free.freeCents, ate: dm(free.windowEnd), salario: free.nextIncome.date,
    dias: Math.max(1, daysBetween(today, free.nextIncome.date)), porDia: money(free.perDayCents), porDiaCents: hidden ? 0 : free.perDayCents,
    falta: !!free.shortfall,
  } : null
  const proximas = upcoming(s, today, 21, 4).map((m) => ({ nome: m.descricao, valor: money(-m.cents), dia: dm(m.date), data: m.date, hoje: m.date === today }))
  const goals = s.objetivos.filter((o) => o.concluidoEm == null && o.valorAlvoCentavos > 0)
  const first = [...goals].sort((a, b) => a.prioridade - b.prioridade || a.id - b.id)[0]
  const meta = first ? {
    nome: first.nome, guardado: money(first.valorGuardadoCentavos), alvo: money(first.valorAlvoCentavos),
    progresso: Math.max(0, Math.min(1, first.valorGuardadoCentavos / first.valorAlvoCentavos)),
  } : null
  const b = budgetMonth(s, today)
  const ratio = (spent: number, limit: number | null) => (limit && limit > 0 ? Math.max(0, Math.min(1.5, spent / limit)) : null)
  const mes = b.totalCents > 0 || b.limitTotalCents > 0 ? {
    gasto: money(b.variableCents), limite: b.limitTotalCents ? money(b.limitTotalCents) : null,
    progresso: ratio(b.limitedSpentCents, b.limitTotalCents || null),
    categorias: b.categories.filter((c) => c.cents > 0).slice(0, 4).map((c) => ({ nome: c.categoria, gasto: money(c.cents), progresso: ratio(c.cents, c.limitCents) })),
  } : null
  return { v: 1, em: now, hoje: today, oculto: hidden, livre, proximas, meta, mes }
}

// ── Live Activity ───────────────────────────────────────────────────────

/** Abaixo disto por dia, nos 5 dias antes do salário, a contagem aparece na tela bloqueada. */
export const LIVE_PER_DAY_CENTS = 40_000
export const LIVE_DAYS = 5

export interface LivePlan { tipo: 'salario' | 'fatura'; titulo: string; valor: string; detalhe: string; progresso: number }

/**
 * As Atividades ao Vivo que devem estar na tela agora: "Até o salário" nos 5 dias antes dele
 * quando o livre por dia fica abaixo de R$ 400, e a fatura que vence hoje. Sem push, só o app
 * aberto as atualiza; o que não está na lista é encerrado.
 */
export function livePlan(g: Glance): LivePlan[] {
  const out: LivePlan[] = []
  const l = g.livre
  if (l && l.dias <= LIVE_DAYS && (l.falta || (!g.oculto && l.porDiaCents < LIVE_PER_DAY_CENTS))) {
    out.push({
      tipo: 'salario', titulo: 'Até o salário', valor: l.texto,
      detalhe: l.falta ? 'Falta dinheiro antes do salário' : `${l.dias === 1 ? 'Amanhã' : `${l.dias} dias`} · ${l.porDia} por dia`,
      progresso: Math.max(0, Math.min(1, 1 - l.dias / LIVE_DAYS)),
    })
  }
  const due = g.proximas.find((p) => p.hoje && /fatura/i.test(p.nome))
  if (due) out.push({ tipo: 'fatura', titulo: due.nome, valor: due.valor, detalhe: 'Vence hoje', progresso: 1 })
  return out
}

