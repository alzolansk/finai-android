/**
 * OFX (Open Financial Exchange), o arquivo que quase todo banco brasileiro exporta em "Salvar
 * extrato" e "Exportar fatura". Lê as duas variantes: OFX 1.x (SGML, sem fechar as folhas) e
 * OFX 2.x (XML). Kotlin não tem porta: é regra nova da Fase 11 do iOS, compartilhada com o web.
 *
 * Sinal: no OFX, débito é negativo nos dois extratos (conta e cartão). Aqui, positivo é saída
 * (compra, gasto), como no resto do importador; então o sinal é invertido.
 */
import { type ISODate, iso, monthLength } from '../civil'
import { findInstallment, isRefundWord, stripInstallmentText, type InvoiceMetadata, type ParseResult, type ParsedEntry } from './parse'

export interface OfxStatement {
  /** `cartao`: fatura de cartão (CCSTMTRS). `conta`: extrato de conta corrente ou poupança. */
  tipo: 'cartao' | 'conta'
  parse: ParseResult
  metadata: InvoiceMetadata
  /** Banco (ORG) e o final da conta ou do cartão, só para sugerir o destino. Nunca vai a prompt. */
  banco: string | null
  final: string | null
  /** Saldo informado pelo banco no fim do extrato (LEDGERBAL), em centavos, com a data. */
  saldo: { cents: number; data: ISODate | null } | null
}

/** O texto parece OFX: cabeçalho SGML (`OFXHEADER:`) ou XML com a raiz `<OFX>`. */
export function isOfx(text: string): boolean {
  const head = text.slice(0, 2000).replace(/^﻿/, '').trimStart()
  return /^OFXHEADER\s*:/i.test(head) || /<OFX>/i.test(head) || /<\?OFX\s/i.test(head)
}

const unescape = (t: string) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').replace(/&nbsp;/gi, ' ')

/** Valor de uma folha (`<TAG>valor`), com ou sem `</TAG>`. */
function leaf(block: string, tag: string): string | null {
  const m = new RegExp(`<${tag}>([^<\\r\\n]*)`, 'i').exec(block)
  if (!m) return null
  const v = unescape(m[1]).trim()
  return v || null
}

/** `YYYYMMDD[HHMMSS[.XXX]][[-3:BRT]]` → data civil. O fuso não muda o dia civil que o banco escreveu. */
export function ofxDate(raw: string | null): ISODate | null {
  const m = raw ? /^(\d{4})(\d{2})(\d{2})/.exec(raw.trim()) : null
  if (!m) return null
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3])
  if (mo < 1 || mo > 12 || d < 1 || y < 1900 || d > monthLength(y, mo)) return null
  return iso(y, mo, d)
}

/** `-123.45`, `-123,45`, `+1234`, `1.234,56` → centavos com o sinal do arquivo. */
export function ofxAmountCents(raw: string | null): number | null {
  if (!raw) return null
  let t = raw.trim().replace(/\s/g, '')
  if (!/^[+-]?[\d.,]+$/.test(t)) return null
  const sign = t.startsWith('-') ? -1 : 1
  t = t.replace(/^[+-]/, '')
  const lastSep = Math.max(t.lastIndexOf('.'), t.lastIndexOf(','))
  let whole = t, frac = ''
  // Separador decimal: o último ponto ou vírgula seguido de 1 ou 2 dígitos.
  if (lastSep >= 0 && t.length - lastSep - 1 <= 2) {
    whole = t.slice(0, lastSep)
    frac = t.slice(lastSep + 1)
  }
  whole = whole.replace(/[.,]/g, '')
  if (!/^\d*$/.test(whole) || !/^\d*$/.test(frac)) return null
  const cents = Number(whole || '0') * 100 + Number((frac + '00').slice(0, 2))
  return Number.isSafeInteger(cents) ? sign * cents : null
}

const GENERIC = /^(compra|pagamento|pix|transfer[eê]ncia|transf|d[eé]bito|cr[eé]dito|saque|tarifa|ted|doc|outros?)\b/i

function describe(name: string | null, memo: string | null, payee: string | null): string {
  const clean = (t: string | null) => (t ?? '').replace(/\s+/g, ' ').trim()
  const n = clean(name ?? payee), m = clean(memo)
  if (!m) return n.slice(0, 120)
  if (!n) return m.slice(0, 120)
  // NAME genérico ("PIX", "Compra no débito") com MEMO: fica o MEMO, que é o que a pessoa reconhece.
  if (GENERIC.test(n)) return m.slice(0, 120)
  const ln = n.toLowerCase(), lm = m.toLowerCase()
  if (lm.includes(ln)) return m.slice(0, 120)
  if (ln.includes(lm)) return n.slice(0, 120)
  return `${n} - ${m}`.slice(0, 120)
}

export function parseOfx(text: string): OfxStatement {
  const body = text.replace(/^﻿/, '')
  const cartao = /<CCSTMTRS>|<CREDITCARDMSGSRSV1>/i.test(body)
  const blocks = [...body.matchAll(/<STMTTRN>([\s\S]*?)(?:<\/STMTTRN>|(?=<STMTTRN>|<\/BANKTRANLIST>))/gi)].map((m) => m[1])
  const entries: ParsedEntry[] = []
  let ignored = 0
  for (const b of blocks) {
    const date = ofxDate(leaf(b, 'DTPOSTED') ?? leaf(b, 'DTUSER'))
    const amount = ofxAmountCents(leaf(b, 'TRNAMT'))
    const description = describe(leaf(b, 'NAME'), leaf(b, 'MEMO'), leaf(b, 'PAYEE'))
    if (!date || amount == null || amount === 0 || !description) {
      ignored++
      continue
    }
    // Pagamento da fatura anterior dentro da fatura do cartão: não é compra nem estorno.
    if (cartao && amount > 0 && /pagamento (recebido|efetuado|de fatura)|pgto/i.test(description)) {
      ignored++
      continue
    }
    let cents = -amount
    if (cartao && isRefundWord(description)) cents = -Math.abs(cents)
    const installment = findInstallment(description)
    const fitid = leaf(b, 'FITID')
    entries.push({
      date, description: installment ? stripInstallmentText(description, installment) : description, amountCents: cents, installment,
      rawText: [leaf(b, 'TRNTYPE'), leaf(b, 'DTPOSTED'), leaf(b, 'TRNAMT'), fitid, description].filter(Boolean).join(' | '),
      categoryHint: null,
    })
  }
  const acct = leaf(body, 'ACCTID')
  const ledger = /<LEDGERBAL>([\s\S]*?)(?:<\/LEDGERBAL>|$)/i.exec(body)?.[1] ?? null
  const ledgerCents = ledger ? ofxAmountCents(leaf(ledger, 'BALAMT')) : null
  const banco = leaf(body, 'ORG')
  return {
    tipo: cartao ? 'cartao' : 'conta',
    parse: { entries, totalLines: blocks.length, ignoredLines: ignored },
    metadata: { reference: banco, closingDate: cartao ? ofxDate(leaf(body, 'DTEND')) : null, dueDate: null },
    banco,
    final: acct ? acct.replace(/\D/g, '').slice(-4) || null : null,
    saldo: ledgerCents != null ? { cents: ledgerCents, data: ledger ? ofxDate(leaf(ledger, 'DTASOF')) : null } : null,
  }
}
