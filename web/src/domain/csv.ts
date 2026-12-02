/**
 * Exportar CSV (Perfil › Seus dados, Fase 10 do iOS): os lançamentos gravados numa planilha que o
 * Numbers, o Excel e o Google Planilhas abrem em português (ponto e vírgula, vírgula decimal, BOM).
 *
 * Só o que está gravado: série recorrente sai uma vez (com "todo mês" na coluna), não uma linha
 * por mês projetado. O backup continua sendo o arquivo para voltar os dados ao app.
 */
import { dmy } from './civil'
import { TIPO, type Snapshot, type Transacao } from './types'
import { wallet } from './wallet'
import { payDayLabel, payDayOf } from './income'

export const CSV_HEADER = ['Data', 'Descrição', 'Categoria', 'Tipo', 'Valor', 'Conta ou cartão', 'Destino', 'Parcela', 'Repete', 'Origem']

const TIPO_LABEL: Record<string, string> = { Gasto: 'Saída', Receita: 'Entrada', Transferencia: 'Transferência', Ajuste: 'Ajuste de saldo' }

function cell(v: string, numeric = false): string {
  // Texto que começa como fórmula vira texto (proteção contra injeção de fórmula na planilha).
  const safe = !numeric && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v
  return /[";\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

/** "-1234,56": sinal de menos ASCII e vírgula decimal, sem milhar (a planilha lê como número). */
export function csvAmount(cents: number): string {
  const abs = Math.abs(Math.trunc(cents))
  return `${cents < 0 ? '-' : ''}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, '0')}`
}

/** Saída com sinal negativo, entrada positiva; transferência e aporte sem sinal (o dinheiro mudou de lugar). */
function signed(t: Transacao): number {
  if (t.tipo === TIPO.Receita || t.tipo === TIPO.Ajuste) return t.valorCentavos
  if (t.tipo === TIPO.Transferencia) return t.valorCentavos
  return -t.valorCentavos
}

function repeats(t: Transacao): string {
  if (!t.recorrente || t.faturaId != null) return ''
  const until = t.recorrenteAte ? ` até ${t.recorrenteAte.slice(5, 7)}/${t.recorrenteAte.slice(0, 4)}` : ''
  return `todo mês (${payDayLabel(payDayOf(t))})${until}`
}

function origin(t: Transacao): string {
  if (t.faturaId != null) return 'fatura'
  if (t.objetivoId != null) return 'meta'
  return t.origem === 'manual' ? '' : t.origem
}

export function transactionsCsv(s: Snapshot): string {
  const cards = new Set(wallet(s).cartoes.map((c) => c.nome))
  const rows = [...s.transacoes].sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : a.id - b.id))
  const lines = [CSV_HEADER.join(';')]
  for (const t of rows) {
    const tipo = t.faturaId != null || cards.has(t.contaOrigem) ? 'Cartão' : TIPO_LABEL[t.tipo] ?? t.tipo
    lines.push([
      dmy(t.data), t.descricao, t.categoria, tipo, csvAmount(signed(t)), t.contaOrigem, t.contaDestino ?? '',
      t.parcelaNumero && t.parcelasTotal ? `${t.parcelaNumero}/${t.parcelasTotal}` : '', repeats(t), origin(t),
    ].map((v, i) => cell(v, i === 4)).join(';'))
  }
  return '﻿' + lines.join('\r\n') + '\r\n'
}

export function csvFileName(today: string): string {
  return `finai-lancamentos-${today}.csv`
}
