import { TIPO, type Transacao } from '@domain/types'

import { categoryStyle } from '@/theme/categories'

export function transactionRow(item: Transacao) {
  const transfer = item.tipo === TIPO.Transferencia
  const category = categoryStyle(transfer || item.tipo === TIPO.Receita ? item.tipo : item.categoria)
  return {
    title: item.descricao,
    subtitle: [item.categoria, item.contaOrigem, item.recorrente ? 'Recorrente' : null].filter(Boolean).join(' · '),
    cents: item.tipo === TIPO.Gasto ? -item.valorCentavos : item.valorCentavos,
    transfer,
    category,
  }
}
