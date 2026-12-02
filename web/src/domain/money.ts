/** Dinheiro sempre em centavos inteiros. Nada aqui usa ponto flutuante para somar. */

export function brl(cents: number): string {
  const neg = cents < 0
  const abs = Math.abs(Math.trunc(cents))
  const int = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  const dec = String(abs % 100).padStart(2, '0')
  return `${neg ? '− ' : ''}R$ ${int},${dec}`
}

/** Com sinal explícito: "+ R$ 10,00" / "− R$ 10,00". */
export function brlSigned(cents: number): string {
  return cents > 0 ? `+ ${brl(cents)}` : brl(cents)
}

/**
 * Lê um valor digitado ("35,90", "R$ 1.234,56", "1234.5", "40") em centavos. Nulo se não for
 * um número. Sem vírgula nem ponto decimal, vale como reais inteiros.
 */
export function parseMoney(text: string): number | null {
  const raw = text.replace(/[R$\s]/gi, '')
  if (!raw) return null
  const neg = raw.startsWith('-') || raw.startsWith('−')
  const body = raw.replace(/^[-−+]/, '')
  if (!/^\d[\d.,]*$/.test(body)) return null
  let intPart = body
  let decPart = ''
  const comma = body.lastIndexOf(',')
  const dot = body.lastIndexOf('.')
  const sep = comma >= 0 ? comma : dot >= 0 && body.length - dot - 1 <= 2 ? dot : -1
  if (sep >= 0) {
    intPart = body.slice(0, sep)
    decPart = body.slice(sep + 1)
    if (decPart.length > 2 || /[.,]/.test(decPart)) return null
  }
  intPart = intPart.replace(/[.,]/g, '')
  if (!/^\d*$/.test(intPart) || intPart.length > 11) return null
  const cents = Number(intPart || '0') * 100 + Number(decPart.padEnd(2, '0') || '0')
  return neg ? -cents : cents
}

/** Texto para um campo de valor: "1.234,56" (sem R$). */
export function moneyInput(cents: number): string {
  return brl(cents).replace('R$ ', '').replace('− ', '-')
}

/** Plural simples: count(2, 'lançamento', 'lançamentos'). */
export function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

/**
 * Em reais inteiros, como o `formatBrl0` do Android: "R$ 1.235". Para frases, não para contas.
 * Arredonda meio real para o par, como o `NumberFormat` do Java.
 */
export function brl0(cents: number): string {
  const neg = cents < 0
  const abs = Math.abs(Math.trunc(cents))
  const rest = abs % 100
  const floor = (abs - rest) / 100
  const reais = rest > 50 || (rest === 50 && floor % 2 === 1) ? floor + 1 : floor
  return `${neg ? '− ' : ''}R$ ${String(reais).replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`
}

// ── por extenso (VoiceOver) ─────────────────────────────────────────────

const UNITS = ['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze',
  'catorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove']
const TENS = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa']
const HUNDREDS = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos']

/** 0 a 999 por extenso ("cento e vinte e três"). */
function upTo999(n: number): string {
  if (n === 100) return 'cem'
  const parts: string[] = []
  const h = Math.floor(n / 100)
  const rest = n % 100
  if (h) parts.push(HUNDREDS[h])
  if (rest >= 20) parts.push(TENS[Math.floor(rest / 10)] + (rest % 10 ? ` e ${UNITS[rest % 10]}` : ''))
  else if (rest || !h) parts.push(UNITS[rest])
  return parts.join(' e ')
}

const SCALES: [number, string, string][] = [[1e9, 'bilhão', 'bilhões'], [1e6, 'milhão', 'milhões'], [1e3, 'mil', 'mil']]

/** Inteiro não negativo por extenso, como se fala no Brasil ("mil duzentos e trinta e quatro"). */
export function numberInWords(value: number): string {
  let n = Math.trunc(Math.abs(value))
  if (n === 0) return 'zero'
  const groups: { n: number; words: string }[] = []
  for (const [size, one, many] of SCALES) {
    const g = Math.floor(n / size)
    n %= size
    if (!g) continue
    groups.push({ n: g * size, words: size === 1e3 && g === 1 ? 'mil' : `${upTo999(g)} ${g === 1 ? one : many}` })
  }
  if (n) groups.push({ n, words: upTo999(n) })
  // O último grupo leva "e" quando é menor que cem ou uma centena redonda ("mil e cem", "mil e vinte").
  return groups.map((g, i) => {
    const last = i === groups.length - 1 && i > 0
    return last && (g.n < 100 || g.n % 100 === 0) ? `e ${g.words}` : g.words
  }).join(' ')
}

/**
 * Valor em reais por extenso para o VoiceOver: "mil duzentos e trinta e quatro reais e cinquenta e
 * seis centavos"; negativo começa com "menos". Milhão redondo leva "de reais".
 */
export function brlSpoken(cents: number): string {
  const neg = cents < 0
  const abs = Math.abs(Math.trunc(cents))
  const reais = Math.floor(abs / 100)
  const cent = abs % 100
  const parts: string[] = []
  if (reais > 0 || cent === 0) {
    const of = reais >= 1e6 && reais % 1e6 === 0 ? ' de' : ''
    parts.push(`${numberInWords(reais)}${of} ${reais === 1 ? 'real' : 'reais'}`)
  }
  if (cent > 0) parts.push(`${numberInWords(cent)} ${cent === 1 ? 'centavo' : 'centavos'}`)
  return `${neg ? 'menos ' : ''}${parts.join(' e ')}`
}
