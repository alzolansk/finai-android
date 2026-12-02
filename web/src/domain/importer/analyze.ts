/**
 * Classificação, duplicatas e a prévia da fatura. Porta de `MerchantClassifier.kt`,
 * `DuplicateDetector.kt` e `ImportAnalyzer.kt`, mais a impressão digital de linha, que é da web:
 * reconhece o mesmo conteúdo reimportado em outro formato sem apagar duas compras idênticas.
 */
import { type ISODate, daysBetween, dm } from '../civil'
import { CATEGORIAS, type RegraCategoria, type Transacao } from '../types'
import { foldAccents, type InvoiceMetadata, type ParseResult, type ParsedEntry } from './parse'

export const CATEGORIA_ESTORNO = 'Estornos'
const FALLBACK = 'Outros'
const ACQUIRER_PREFIX = /^(pag|pagseguro|pg|mp|mercadopago|mercado pago|ebn|dl|ec|iz|cie|pay|paypal|stone|cielo|rede)\s*\*\s*/

const RULES: [string[], string][] = [
  [['ifood', 'rappi', 'uber eats', 'supermercado', 'mercado', 'hipermerc', 'atacad', 'carrefour', 'pao de acucar', 'extra ', 'assai', 'sendas',
    'big bompreco', 'zona sul', 'padaria', 'panificadora', 'restaurante', 'lanchonete', 'pizzaria', 'hamburgueria', 'burger', 'mcdonald', 'bk ',
    'burger king', 'subway', 'outback', 'habib', 'china in box', 'cafe', 'starbucks', 'acai', 'sorveteria', 'confeitaria', 'churrascaria', 'bar e',
    'emporio', 'hortifruti', 'sacolao', 'acougue', 'swift', 'dia supermerc', 'sams club'], 'Alimentação'],
  [['uber', '99 ', '99app', '99 tecnologia', 'cabify', 'taxi', 'posto ', 'ipiranga', 'shell', 'petrobras', 'br distribuidora', 'combustivel',
    'estacionamento', 'parking', 'estapar', 'onibus', 'metro ', 'metro sp', 'cptm', 'bilhete unico', 'riocard', 'pedagio', 'sem parar',
    'conectcar', 'veloe', 'localiza', 'movida', 'unidas', 'latam', 'gol linhas', 'azul linhas', 'passagem aerea', 'buser', 'blablacar',
    'mecanica', 'auto center', 'pneus', 'ipva', 'detran', 'licenciamento'], 'Transporte'],
  [['netflix', 'spotify', 'amazon prime', 'prime video', 'disney', 'hbo', 'max ', 'globoplay', 'paramount', 'apple.com/bill', 'apple services',
    'itunes', 'google play', 'youtube premium', 'deezer', 'tidal', 'crunchyroll', 'kindle unlimited', 'audible', 'canva', 'adobe',
    'microsoft 365', 'office 365', 'dropbox', 'icloud', 'chatgpt', 'openai', 'anthropic', 'claude.ai', 'github', 'notion', 'linkedin premium',
    'assinatura', 'mensalidade plataforma'], 'Assinaturas'],
  [['farmacia', 'drogaria', 'droga raia', 'drogasil', 'pacheco', 'pague menos', 'laboratorio', 'fleury', 'dasa', 'sabin', 'hospital', 'clinica',
    'consultorio', 'dentista', 'odonto', 'unimed', 'amil', 'bradesco saude', 'sulamerica saude', 'psicolog', 'terapia', 'fisioterapia', 'oftalmo',
    'otica', 'plano de saude', 'academia', 'smart fit', 'bluefit', 'gympass', 'wellhub', 'crossfit', 'pilates'], 'Saúde'],
  [['cinema', 'cinemark', 'kinoplex', 'uci ', 'ingresso.com', 'sympla', 'eventim', 'ticketmaster', 'teatro', 'show ', 'festival', 'steam',
    'playstation', 'xbox', 'nintendo', 'epic games', 'riot games', 'blizzard', 'livraria', 'saraiva', 'hotel', 'airbnb', 'booking', 'viagem',
    'bar ', 'pub ', 'balada', 'boate'], 'Lazer'],
  [['amazon.com.br', 'mercadolivre', 'mercado livre', 'shopee', 'aliexpress', 'shein', 'temu', 'magazine luiza', 'magalu', 'americanas',
    'casas bahia', 'renner', 'c&a', 'cea pay', 'riachuelo', 'zara', 'nike', 'adidas', 'centauro', 'decathlon', 'netshoes', 'kabum', 'leroy merlin'], 'Compras'],
  [['aluguel', 'condominio', 'imobiliaria', 'enel', 'light ', 'cemig', 'copel', 'cpfl', 'equatorial', 'energisa', 'eletropaulo', 'sabesp', 'cedae',
    'copasa', 'sanepar', 'caesb', 'comgas', 'naturgy', 'gas natural', 'vivo', 'claro', 'tim ', 'oi fibra', 'net claro', 'internet', 'telefonica',
    'iptu', 'seguro residencial', 'leroy merlin', 'telhanorte', 'c&c casa', 'casa e construcao', 'ferragem', 'material de construcao', 'tok stok',
    'mobly', 'madeiramadeira', 'faxina', 'diarista'], 'Moradia'],
  [['escola', 'colegio', 'faculdade', 'universidade', 'curso ', 'udemy', 'alura', 'coursera', 'duolingo', 'mensalidade escolar', 'livraria',
    'material escolar'], 'Educação'],
  [['barbearia', 'salao', 'cabeleireir', 'lavanderia', 'tinturaria', 'cartorio', 'contador', 'advogado', 'correios', 'chaveiro', 'costureira'], 'Serviços'],
]

const KNOWN_SUBSCRIPTIONS = ['netflix', 'spotify', 'amazon prime', 'prime video', 'disney', 'hbo', 'globoplay', 'paramount', 'apple.com/bill',
  'itunes', 'google play', 'youtube premium', 'deezer', 'crunchyroll', 'audible', 'canva', 'adobe', 'microsoft 365', 'office 365', 'dropbox',
  'icloud', 'chatgpt', 'openai', 'anthropic', 'claude.ai', 'github', 'notion', 'linkedin premium', 'gympass', 'wellhub', 'smart fit', 'bluefit',
  'unimed', 'amil', 'plano de saude', 'seguro', 'mensalidade', 'assinatura']

export function normalizeMerchant(description: string): string {
  let text = foldAccents(description.toLowerCase())
  text = text.replace(ACQUIRER_PREFIX, '')
  text = text.replace(/\*+/g, ' ')
  text = text.replace(/\b\d{4,}\b/g, ' ')
  text = text.replace(/\b(ltda|me|epp|sa|s\/a|eireli|cia)\b/g, ' ')
  text = text.replace(/\s+-\s+[a-z\s]{2,20}\s+(br|[a-z]{2})$/, ' ')
  text = text.replace(/\s+br$/, ' ')
  text = text.replace(/[^a-z0-9\s./]/g, ' ')
  return text.replace(/\s+/g, ' ').trim()
}

export type CategorySource = 'regra' | 'aprendida' | 'arquivo' | 'revisar' | 'usuario'

export function classify(description: string): { categoria: string; source: CategorySource } {
  const n = normalizeMerchant(description)
  const hit = RULES.find(([keywords]) => keywords.some((k) => n.includes(k)))
  return hit ? { categoria: hit[1], source: 'regra' } : { categoria: FALLBACK, source: 'revisar' }
}

export function normalizeCategoryName(raw: string): string | null {
  const c = foldAccents(raw.toLowerCase().trim())
  return CATEGORIAS.find((x) => foldAccents(x.toLowerCase()) === c) ?? null
}

export const isKnownSubscription = (description: string) => {
  const n = normalizeMerchant(description)
  return KNOWN_SUBSCRIPTIONS.some((k) => n.includes(k))
}

// ── duplicatas ──────────────────────────────────────────────────────────

function levenshtein(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const cur = new Array<number>(b.length + 1)
    cur[0] = i
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(cur[j - 1] + 1, prev[j] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = cur
  }
  return prev[b.length]
}

export function similarity(a: string, b: string): number {
  if (!a && !b) return 1
  if (!a || !b) return 0
  if (a === b) return 1
  return 1 - levenshtein(a, b) / Math.max(a.length, b.length)
}

const sameMerchant = (a: string, b: string) => similarity(a, b) >= 0.85 || (a.length >= 6 && b.length >= 6 && (a.includes(b) || b.includes(a)))

function sameCard(a: string, b: string): boolean {
  const x = normalizeMerchant(a), y = normalizeMerchant(b)
  if (!x || !y) return true
  return x === y || x.startsWith(y) || y.startsWith(x)
}

export type DuplicateVerdict = 'nao' | 'provavel' | 'possivel'

/** Já existe um lançamento parecido? Só sinaliza; quem decide é o usuário. */
export function checkDuplicate(entry: ParsedEntry, existing: Transacao[], card: string | null): { verdict: DuplicateVerdict; reason: string | null } {
  if (!entry.date) return { verdict: 'nao', reason: null }
  const merchant = normalizeMerchant(entry.description)
  let possible: { verdict: DuplicateVerdict; reason: string } | null = null
  for (const t of existing) {
    if (t.parcelaNumero != null && entry.installment && t.parcelaNumero !== entry.installment.current) continue
    if (t.parcelasTotal != null && entry.installment && t.parcelasTotal !== entry.installment.total) continue
    if (Math.abs(t.valorCentavos) !== Math.abs(entry.amountCents)) continue
    const days = Math.abs(daysBetween(t.data, entry.date))
    const desc = t.compraId != null && t.descricao.includes(' · parcela ') ? t.descricao.slice(0, t.descricao.lastIndexOf(' · parcela ')) : t.descricao
    const existingMerchant = normalizeMerchant(t.descricaoOriginal || desc)
    const otherCard = card != null && (t.faturaId != null || t.compraId != null) && !!t.contaOrigem.trim() && !sameCard(card, t.contaOrigem)
    if (days === 0 && sameMerchant(merchant, existingMerchant) && !otherCard) {
      return { verdict: 'provavel', reason: `Já existe "${t.descricao}" em ${dm(t.data)} com o mesmo valor.` }
    }
    if (otherCard && days === 0 && sameMerchant(merchant, existingMerchant) && !possible) {
      possible = { verdict: 'possivel', reason: `Mesmo valor e data de "${t.descricao}", mas no cartão ${t.contaOrigem}.` }
      continue
    }
    if (days <= 3 && similarity(merchant, existingMerchant) >= 0.55 && !possible) {
      possible = { verdict: 'possivel', reason: `Parecido com "${t.descricao}" de ${dm(t.data)}, mesmo valor.` }
    }
  }
  return possible ?? { verdict: 'nao', reason: null }
}

// ── impressão digital ───────────────────────────────────────────────────

/** FNV-1a de 64 bits em hex: estável entre sessões e navegadores. */
export function hash(text: string): string {
  let h = 0xcbf29ce484222325n
  for (const byte of new TextEncoder().encode(text)) {
    h ^= BigInt(byte)
    h = (h * 0x100000001b3n) & 0xffffffffffffffffn
  }
  return h.toString(16).padStart(16, '0')
}

/** O conteúdo financeiro da linha, sem depender do formato do arquivo (CSV, XLSX, PDF). */
function lineBase(e: ParsedEntry): string {
  return [e.date ?? '', e.amountCents, normalizeMerchant(e.description), e.installment ? `${e.installment.current}/${e.installment.total}` : ''].join('|')
}

/**
 * Uma chave por linha. Linhas idênticas no mesmo arquivo recebem um ordinal (#1, #2): duas
 * compras iguais são duas compras, e na reimportação as duas são reconhecidas.
 */
export function lineKeys(entries: ParsedEntry[]): string[] {
  const seen = new Map<string, number>()
  return entries.map((e) => {
    const base = lineBase(e)
    const n = (seen.get(base) ?? 0) + 1
    seen.set(base, n)
    return `${hash(base)}#${n}`
  })
}

export function contentKey(entries: ParsedEntry[]): string {
  return hash(lineKeys(entries).slice().sort().join(','))
}

// ── prévia ──────────────────────────────────────────────────────────────

export interface ImportItem {
  id: string
  entry: ParsedEntry
  lineKey: string
  categoria: string
  categorySource: CategorySource
  /** Guardar a correção como regra para este estabelecimento. */
  remember: boolean
  duplicate: DuplicateVerdict
  /** A mesma linha já entrou por uma importação anterior. */
  alreadyImported: boolean
  motivo: string
  selected: boolean
}

export interface ImportPreview {
  sourceName: string
  format: string
  usedOcr: boolean
  items: ImportItem[]
  totalLines: number
  ignoredLines: number
  metadata: InvoiceMetadata
  contentKey: string
  note: string | null
}

export function analyzeImport(
  parse: ParseResult, existing: Transacao[], regras: RegraCategoria[], card: string | null,
): ImportItem[] {
  const keys = lineKeys(parse.entries)
  const importedKeys = new Set(existing.filter((t) => t.linhaChave).map((t) => t.linhaChave as string))
  const learned = new Map(regras.map((r) => [r.id, r.categoria]))
  const seenInFile = new Map<string, number>()
  return parse.entries.map((entry, i) => {
    const base = lineBase(entry)
    const repeat = (seenInFile.get(base) ?? 0) + 1
    seenInFile.set(base, repeat)
    let categoria: string
    let source: CategorySource
    const hint = entry.categoryHint ? normalizeCategoryName(entry.categoryHint) : null
    const rule = learned.get(normalizeMerchant(entry.description))
    if (entry.amountCents < 0) {
      categoria = CATEGORIA_ESTORNO
      source = 'regra'
    } else if (rule) {
      categoria = rule
      source = 'aprendida'
    } else if (hint) {
      categoria = hint
      source = 'arquivo'
    } else ({ categoria, source } = classify(entry.description))

    const alreadyImported = importedKeys.has(keys[i])
    const dup = alreadyImported ? { verdict: 'provavel' as DuplicateVerdict, reason: 'Esta linha já entrou numa importação anterior.' } : checkDuplicate(entry, existing, card)
    const motivos: string[] = []
    if (dup.reason) motivos.push(dup.reason)
    if (repeat > 1) motivos.push(`Aparece ${repeat} vezes neste arquivo. Mantida: podem ser compras diferentes.`)
    if (entry.amountCents < 0) motivos.push('Estorno: reduz o total.')
    if (source === 'revisar') motivos.push('Categoria a revisar.')
    if (source === 'aprendida') motivos.push('Categoria da sua regra.')
    if (entry.installment) motivos.push('Parcela.')
    if (isKnownSubscription(entry.description) && entry.amountCents > 0) motivos.push('Assinatura conhecida.')
    if (!entry.date) motivos.push('Sem data legível.')
    return {
      id: `linha-${i}`, entry, lineKey: keys[i], categoria, categorySource: source, remember: false,
      duplicate: dup.verdict, alreadyImported, motivo: motivos.join(' '),
      selected: dup.verdict !== 'provavel' && entry.date != null,
    }
  })
}

export const netSelected = (items: ImportItem[]) => items.filter((i) => i.selected).reduce((a, i) => a + i.entry.amountCents, 0)

/** Vencimento sugerido quando o documento não traz: dia 10 do mês seguinte à última compra. */
export function suggestDueDate(items: ImportItem[], today: ISODate): ISODate {
  const last = items.map((i) => i.entry.date).filter((d): d is ISODate => !!d).sort().pop() ?? today
  const y = Number(last.slice(0, 4)), m = Number(last.slice(5, 7))
  const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1
  return `${String(ny).padStart(4, '0')}-${String(nm).padStart(2, '0')}-10`
}

// ── extrato de conta ────────────────────────────────────────────────────

const CARD_PAYMENT = /\b(pagamento|pgto|pag)\b.*\b(fatura|cartao|card)\b|\bfatura\b.*\b(cartao|card)\b/

/**
 * Extrato de conta (Fase 11): positivo é saída, negativo é entrada. A entrada vai para "Renda"
 * como entrada avulsa; o pagamento da fatura do cartão vem desmarcado, porque no FinAI ele é
 * registrado ao pagar a fatura na Carteira (senão sairia duas vezes do saldo).
 */
export function analyzeStatement(parse: ParseResult, existing: Transacao[], regras: RegraCategoria[]): ImportItem[] {
  return analyzeImport(parse, existing, regras, null).map((i) => {
    const n = normalizeMerchant(i.entry.description)
    if (i.entry.amountCents < 0) {
      return { ...i, categoria: CATEGORIA_ENTRADA, categorySource: 'regra' as CategorySource, motivo: i.motivo.replace('Estorno: reduz o total.', 'Entrada na conta.') }
    }
    if (CARD_PAYMENT.test(n)) {
      return { ...i, selected: false, motivo: `${i.motivo} Pagamento de fatura: no FinAI ele entra ao pagar a fatura na Carteira.`.trim() }
    }
    return i
  })
}

export const CATEGORIA_ENTRADA = 'Renda'

/** Quanto o extrato muda o saldo da conta: entradas menos saídas das linhas marcadas. */
export const statementEffect = (items: ImportItem[]) => -netSelected(items)
