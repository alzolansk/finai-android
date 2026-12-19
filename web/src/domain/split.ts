/**
 * A divisão do valor mensal das metas entre os recebimentos da renda principal de um mês
 * (automática, num recebimento só ou personalizada). Função pura: quem decide quais são os
 * recebimentos de cada mês é `cycles.ts`. A soma das partes é sempre o valor mensal, ao centavo.
 */
import type { AporteModo, Meta, Planejamento } from './types'

export const DEFAULT_PLANNING: Planejamento = { aportes: { modo: 'automatico', recebimento: 0, partes: [] }, metasNaCompra: 'proteger' }

const MODES: AporteModo[] = ['automatico', 'unico', 'personalizado']

/** O planejamento gravado, com o padrão no que faltar ou vier estragado (backup antigo, outro aparelho). */
export function planningOf(meta: Pick<Meta, 'planejamento'> | null | undefined): Planejamento {
  return readPlanning(meta?.planejamento) ?? DEFAULT_PLANNING
}

export function readPlanning(raw: unknown): Planejamento | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as { aportes?: unknown; metasNaCompra?: unknown }
  const a = (r.aportes && typeof r.aportes === 'object' ? r.aportes : {}) as { modo?: unknown; recebimento?: unknown; partes?: unknown }
  const modo = MODES.includes(a.modo as AporteModo) ? (a.modo as AporteModo) : 'automatico'
  const recebimento = Number.isSafeInteger(a.recebimento) && (a.recebimento as number) >= 0 ? (a.recebimento as number) : 0
  const partes = Array.isArray(a.partes) ? a.partes.filter((x): x is number => Number.isFinite(x) && x >= 0).map((x) => Math.round(x)) : []
  return { aportes: { modo, recebimento, partes }, metasNaCompra: r.metasNaCompra === 'flexivel' ? 'flexivel' : 'proteger' }
}

/**
 * O peso de cada recebimento do mês (na ordem das datas). `cents` é o valor de cada um; sem
 * valor (data estimada), os recebimentos pesam igual.
 */
export function splitWeights(p: Planejamento, cents: number[]): number[] {
  const k = cents.length
  if (!k) return []
  const { modo, recebimento, partes } = p.aportes
  if (modo === 'unico') {
    const at = Math.min(recebimento, k - 1)
    return cents.map((_, i) => (i === at ? 1 : 0))
  }
  if (modo === 'personalizado' && partes.some((x) => x > 0)) {
    // Mês com menos recebimentos que partes: o que sobra vai para o último; com mais, os extras não recebem.
    const w = cents.map((_, i) => (i < partes.length ? partes[i] : 0))
    if (partes.length > k) w[k - 1] += partes.slice(k).reduce((a, x) => a + x, 0)
    if (w.some((x) => x > 0)) return w
  }
  const total = cents.reduce((a, x) => a + Math.max(0, x), 0)
  return total > 0 ? cents.map((x) => Math.max(0, x)) : cents.map(() => 1)
}

/** `total` em partes inteiras na proporção de `weights`; a soma é exatamente `total`. */
export function allocate(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, x) => a + x, 0)
  if (!weights.length || total <= 0 || sum <= 0) return weights.map(() => 0)
  const raw = weights.map((w) => (total * w) / sum)
  const out = raw.map(Math.floor)
  let left = total - out.reduce((a, x) => a + x, 0)
  // O resto vai para as maiores frações; empate fica com o primeiro.
  const order = raw.map((x, i) => ({ i, f: x - Math.floor(x) })).filter((x) => weights[x.i] > 0).sort((a, b) => b.f - a.f || a.i - b.i)
  for (let j = 0; left > 0 && order.length; j = (j + 1) % order.length, left--) out[order[j].i]++
  return out
}

/** Nome do recebimento pela ordem no mês. */
export const receiptName = (i: number) => `${i + 1}º recebimento`
