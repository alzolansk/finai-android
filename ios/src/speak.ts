/** Leitura de valores pelo VoiceOver (Fase 10). Sem dependência de componente: a base usa. */
import { brlSpoken, parseMoney } from '@domain/money'

const MONEY = /([−-]\s?)?R\$\s?\d{1,3}(?:\.\d{3})*(?:,\d{2})?/g

/**
 * Texto para o VoiceOver: todo "R$ 1.234,56" vira "mil duzentos e trinta e quatro reais e
 * cinquenta e seis centavos" (Fase 10: valores lidos por extenso). Com os valores ocultos, vira
 * "valor oculto".
 */
export function speakMoney(text: string, hidden = false): string {
  return text.replace(MONEY, (m) => {
    if (hidden) return 'valor oculto'
    const cents = parseMoney(m.replace(/^[−-]\s?/, ''))
    if (cents == null) return m
    return brlSpoken(/^[−-]/.test(m) ? -cents : cents)
  })
}
