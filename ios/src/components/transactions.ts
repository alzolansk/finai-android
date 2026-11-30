import { dm } from '@domain/civil'
import { withoutParcel, type TxRow } from '@domain/transactions'
import { TIPO, type Transacao } from '@domain/types'

import { categoryStyle } from '@/theme/categories'

export function transactionRow(item: Transacao) {
  const transfer = item.tipo === TIPO.Transferencia
  const category = categoryStyle(transfer || item.tipo === TIPO.Receita ? item.tipo : item.categoria)
  const conta = transfer && item.contaDestino ? `${item.contaOrigem} → ${item.contaDestino}` : item.contaOrigem
  return {
    title: item.descricao,
    subtitle: [transfer ? null : item.categoria, conta].filter(Boolean).join(' · '),
    cents: item.tipo === TIPO.Gasto ? -item.valorCentavos : item.valorCentavos,
    transfer,
    category,
  }
}

/** Linha da lista de Transações, com os selos (Importado, Repetição, Cartão) e a data futura. */
export function listRow(r: TxRow) {
  const badges = [r.series ? 'Repetição' : null, r.imported ? 'Importado' : null, r.card ? 'Cartão' : null].filter((b): b is string => !!b)
  const base = transactionRow(r.t)
  if (!r.compra) return { ...base, badges }
  return { ...base, title: `${withoutParcel(r.t.descricao)} · ${r.compra.parcelas}x`, cents: r.cents, badges }
}

export const relativeDay = (date: string, today: string) => (date === today ? 'Hoje' : dm(date))
