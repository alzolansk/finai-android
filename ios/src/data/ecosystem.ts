/**
 * Fase 13: o que o app entrega ao resto do iPhone depois de abrir ou gravar. O resumo para
 * widgets, Siri e relógio (App Group), as Atividades ao Vivo do momento, e os lançamentos
 * confirmados no Apple Watch, gravados aqui com desfazer. Sem o módulo nativo (Expo Go,
 * navegador), nada acontece.
 */
import { addEntry } from '@data/commands'
import type { Draft } from '@data/draft'
import { isValidDate, todayLocal, type ISODate } from '@domain/civil'
import { brl, count } from '@domain/money'
import { CATEGORIAS, TIPO, type Snapshot } from '@domain/types'
import { walletBalances } from '@domain/wallet'

import { native } from '@/native/finai'
import { buildGlance, livePlan } from '@/state/glance'

export interface EcoPrefs { hidden: boolean; aoVivo: boolean }

/** Grava o resumo e acerta as Atividades ao Vivo. Na demonstração, limpa (o widget pede para abrir o app). */
export async function publishGlance(snapshot: Snapshot | null, prefs: EcoPrefs): Promise<void> {
  if (!native) return
  if (!snapshot) {
    native.clearSharedState()
    await native.endLiveActivity(null).catch(() => undefined)
    return
  }
  const today = todayLocal()
  const g = buildGlance(snapshot, today, prefs.hidden)
  native.setSharedState(JSON.stringify(g))
  // Atividades ao Vivo depois: uma falha nelas não pode impedir o resumo de ser gravado.
  const plan = prefs.aoVivo && !prefs.hidden ? livePlan(g) : []
  for (const p of plan) await native.showLiveActivity(p.tipo, p.titulo, p.valor, p.detalhe, p.progresso).catch(() => undefined)
  for (const tipo of native.activeLiveActivities()) {
    if (!plan.some((p) => p.tipo === tipo)) await native.endLiveActivity(tipo).catch(() => undefined)
  }
}

export interface WatchEntry { valorCentavos: number; categoria: string; data: ISODate; descricao: string }

/** O que chegou do relógio, validado: valor positivo, categoria conhecida, data válida. */
export function parseWatchEntries(raw: string[], today: ISODate): WatchEntry[] {
  const out: WatchEntry[] = []
  for (const r of raw) {
    try {
      const o = JSON.parse(r) as { lancamento?: { valorCentavos?: unknown; categoria?: unknown; data?: unknown; descricao?: unknown } }
      const l = o.lancamento
      const cents = Number(l?.valorCentavos)
      if (!Number.isSafeInteger(cents) || cents <= 0 || cents > 100_000_000) continue
      const categoria = typeof l?.categoria === 'string' && CATEGORIAS.includes(l.categoria) ? l.categoria : 'Outros'
      const data = typeof l?.data === 'string' && isValidDate(l.data) && l.data <= today ? (l.data as ISODate) : today
      const descricao = typeof l?.descricao === 'string' && l.descricao.trim() ? l.descricao.trim().slice(0, 60) : categoria
      out.push({ valorCentavos: cents, categoria, data, descricao })
    } catch { /* item ilegível é descartado */ }
  }
  return out
}

/** Um comando só para todos os lançamentos do relógio (um desfazer volta todos). */
export function watchCommand(entries: WatchEntry[], s: Snapshot, today: ISODate) {
  const conta = walletBalances(s, today).principal || s.meta.contasBancarias[0] || 'Conta principal'
  return {
    tipo: 'lancamentos_relogio',
    resumo: entries.length === 1 ? `Do relógio: ${entries[0].descricao}, ${brl(entries[0].valorCentavos)}` : `Do relógio: ${count(entries.length, 'lançamento', 'lançamentos')}`,
    run: (d: Draft) => entries.map((e) => addEntry(d, {
      tipo: TIPO.Gasto, valorCentavos: e.valorCentavos, categoria: e.categoria, conta, data: e.data, descricao: e.descricao, origem: 'relogio',
    })),
  }
}
