/**
 * Interpretação local e determinística: funciona sem rede e sem provedor. Decide só QUAL
 * ferramenta e com quais argumentos; os números e a permissão de gravar são do código de
 * domínio (tools.ts). A autorização é a do Android (`domain/assistant/AssistantIntents.kt`).
 */
import { type ISODate, type YM, addDays, isValidDate, iso, monthLength, parts, ymAdd, ymAtDay, ymEnd, ymOf } from '../domain/civil'
import { classify } from '../domain/importer/analyze'
import { parseMoney } from '../domain/money'
import { fold } from '../domain/queries'

export interface ScreenContext {
  tela: string
  /** Fatura aberta ou recém-importada: "daquela fatura" refere-se a ela. */
  faturaId: number | null
  dia: ISODate | null
  mes: YM | null
}

export interface Vocabulary {
  categorias: string[]
  contas: string[]
  cartoes: string[]
  metas: string[]
}

export interface Interpretation {
  tool: string
  args: Record<string, unknown>
}

// ── autorização ─────────────────────────────────────────────────────────

export type AuthKind = 'explicito' | 'hipotetico' | 'sim' | 'nao'

const HYPOTHETICAL_START = /^(e\s+)?(se\s|caso\s|talvez|sera\s+que|acho\s+que|posso\s|devo\s|deveria|da\s+(pra|para)\s|consigo\s|vale\s+a\s+pena|como\s+fic|quanto\s|quantos\s|quando\s|qual\s|quais\s|o\s+que\s|por\s*que|porque\s|simul|quero\s+saber|queria\s+saber|me\s+explic|explique|explica|compar|mostr|list|sera\s|e\s+se\s|imagina|suponha|estou\s+pensando|to\s+pensando|pensando\s+em|vou\s+(poder|conseguir)|vai\s+(dar|sobrar|caber)|sobra\s|tem\s+como)/
const HYPOTHETICAL_ANYWHERE = /\b(talvez|se\s+eu|o\s+que\s+(voce|vc)\s+acha|(faca|faz)\s+o\s+que\s+(voce\s+)?achar\s+melhor|o\s+que\s+for\s+melhor|como\s+(voce|vc)\s+preferir|nao\s+sei\s+se)\b/
const AFFIRM = /^(sim|isso|isso\s+mesmo|confirmo|confirma|confirmar|confirmado|pode|pode\s+sim|pode\s+fazer|pode\s+aplicar|pode\s+lancar|ok|okay|claro|aplique|aplica|aplicar|faca|faz|manda|manda\s+ver|exato|com\s+certeza|quero|quero\s+sim|salva|salvar|salve|fechado|beleza|certo|s)\b[\s\p{P}]*$/u
const DENY = /^(nao|n|cancela|cancelar|cancele|deixa|deixa\s+pra\s+la|esquece|nao\s+precisa|para|melhor\s+nao|agora\s+nao)\b/

/** Pergunta, hipótese ou sugestão aberta nunca autoriza gravação; "sim" só vale para a proposta na tela. */
export function classifyAuthorization(text: string): AuthKind {
  const f = fold(text).trim()
  const words = f.split(/\s+/).length
  if (HYPOTHETICAL_ANYWHERE.test(f)) return 'hipotetico'
  if (words <= 6 && AFFIRM.test(f) && !f.includes('?')) return 'sim'
  if (words <= 6 && DENY.test(f) && !f.includes('?')) return 'nao'
  if (f.includes('?') || HYPOTHETICAL_START.test(f) || /\bquanto\s+(eu\s+)?(vou|posso|consigo|poderei|da|sobra|vai)\b/.test(f)) return 'hipotetico'
  return 'explicito'
}

const MONEY = /(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?:\s*(reais|real|conto|contos|pila|mil))?/gi

/** Valores em dinheiro ditos na mensagem (não conta "3x", datas nem "dia 10"). */
export function moneyIn(text: string): number[] {
  const out: number[] = []
  const f = text.toLowerCase()
  for (const m of f.matchAll(MONEY)) {
    const start = m.index ?? 0
    const end = start + m[0].length
    const before = f.slice(Math.max(0, start - 6), start)
    const after = f.slice(end, end + 3)
    if (/^\s*x\b/.test(after) || /^\s*(vezes|parcel)/.test(f.slice(end, end + 9))) continue // "3x", "3 vezes"
    if (/^[/]\d/.test(after) || /\d[/]$/.test(before)) continue // data 12/03
    if (/(dia|em|ultimos|ha)\s$/.test(before) && !m[0].includes(',') && !/r\$/.test(m[0]) && !m[2]) {
      if (/dia\s$/.test(before) || /^\s*(dias|meses|x)/.test(f.slice(end, end + 7))) continue
    }
    if (/^\s*(dias|meses|anos|%)/.test(f.slice(end, end + 7))) continue
    if (/^(19|20)\d{2}$/.test(m[1]) && !m[2] && !/r\$/.test(m[0])) continue // ano: "março de 2026"
    let cents = parseMoney(m[1])
    if (cents == null) continue
    if (m[2] === 'mil') cents *= 1000
    if (cents > 0) out.push(cents)
  }
  return out
}

// ── datas e períodos ────────────────────────────────────────────────────

const MONTH_NAMES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

export function dateIn(text: string, today: ISODate): ISODate | null {
  const f = fold(text)
  if (/\banteontem\b/.test(f)) return addDays(today, -2)
  if (/\bontem\b/.test(f)) return addDays(today, -1)
  if (/\bamanha\b/.test(f)) return addDays(today, 1)
  if (/\bhoje\b/.test(f)) return today
  const m = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(f)
  if (m) {
    const y = m[3] ? (Number(m[3]) < 100 ? 2000 + Number(m[3]) : Number(m[3])) : parts(today).y
    const d = iso(y, Number(m[2]), Number(m[1]))
    if (isValidDate(d)) return d
  }
  const dia = /\bdia\s+(\d{1,2})\b/.exec(f)
  if (dia) {
    const { y, m: mo } = parts(today)
    const day = Number(dia[1])
    if (day >= 1 && day <= monthLength(y, mo)) return iso(y, mo, day)
  }
  return null
}

export interface Period { de: ISODate; ate: ISODate; rotulo: string }

export function periodIn(text: string, today: ISODate): Period | null {
  const f = fold(text)
  const cur = ymOf(today)
  const month = (ym: YM, rotulo: string, untilToday = false): Period => ({ de: ymAtDay(ym, 1), ate: untilToday ? today : ymEnd(ym), rotulo })
  if (/\b(mes passado|ultimo mes|mes anterior)\b/.test(f)) return month(ymAdd(cur, -1), 'mês passado')
  if (/\b(este|esse|neste|nesse|no) mes\b|\bmes atual\b/.test(f)) return month(cur, 'este mês', true)
  if (/\b(este|esse|neste|nesse) ano\b|\bno ano\b/.test(f)) return { de: `${today.slice(0, 4)}-01-01`, ate: today, rotulo: 'este ano' }
  const last = /\bultimos?\s+(\d{1,3})\s+dias\b/.exec(f)
  if (last) return { de: addDays(today, -Number(last[1]) + 1), ate: today, rotulo: `últimos ${last[1]} dias` }
  if (/\b(esta|essa|nesta|nessa) semana\b/.test(f)) return { de: addDays(today, -6), ate: today, rotulo: 'últimos 7 dias' }
  if (/\bhoje\b/.test(f)) return { de: today, ate: today, rotulo: 'hoje' }
  if (/\bontem\b/.test(f)) return { de: addDays(today, -1), ate: addDays(today, -1), rotulo: 'ontem' }
  for (let i = 0; i < 12; i++) {
    const re = new RegExp(`\\b(?:em|de|no mes de)\\s+${MONTH_NAMES[i]}(?:\\s+(?:de\\s+)?(\\d{4}))?\\b`)
    const m = re.exec(f)
    if (m) {
      let y = m[1] ? Number(m[1]) : parts(today).y
      if (!m[1] && iso(y, i + 1, 1) > today) y -= 1
      const ym = `${y}-${String(i + 1).padStart(2, '0')}`
      return month(ym, `${MONTH_NAMES[i] === 'marco' ? 'março' : MONTH_NAMES[i]} de ${y}`, ym === cur)
    }
  }
  return null
}

// ── frase de lançamento ─────────────────────────────────────────────────

function findName(f: string, names: string[]): string | null {
  const sorted = [...names].sort((a, b) => b.length - a.length)
  return sorted.find((n) => fold(n).trim().length >= 2 && new RegExp(`(^|[^a-z0-9])${fold(n).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(f)) ?? null
}

export interface EntryPhrase {
  tipo: 'Gasto' | 'Receita' | 'Transferencia'
  valorCentavos: number | null
  descricao: string
  categoria: string | null
  conta: string | null
  data: ISODate | null
  cartao: string | null
  noCartao: boolean
  parcelas: number
}

/** "35,90 de farmácia hoje no pix" → campos do lançamento. Usada pelo "+" e pelo agente. */
export function parseEntryPhrase(text: string, vocab: Vocabulary, today: ISODate): EntryPhrase {
  const f = fold(text)
  const values = moneyIn(text)
  const tipo = /\b(recebi|ganhei|entrou|caiu|recebimento|me pagaram)\b/.test(f) ? 'Receita' : /\b(transferi|transferencia|passei)\b/.test(f) ? 'Transferencia' : 'Gasto'
  const parc = /\b(\d{1,2})\s*x\b|\bem\s+(\d{1,2})\s+(vezes|parcelas)\b/.exec(f)
  const parcelas = parc ? Number(parc[1] ?? parc[2]) : 1
  const cartao = findName(f, vocab.cartoes)
  const noCartao = /\b(cartao|credito|parcelad[oa]|fatura)\b/.test(f) || parcelas > 1 || (cartao != null && !findName(f, vocab.contas))
  const conta = findName(f, vocab.contas)
  const categoriaDita = findName(f, vocab.categorias)
  let rest = ' ' + f + ' '
  rest = rest.replace(/\b(em\s+)?\d{1,2}\s*x\b|\bem\s+\d{1,2}\s+(vezes|parcelas)\b/g, ' ')
  rest = rest.replace(MONEY, (m) => (/\d/.test(m) ? ' ' : m))
  rest = rest.replace(/\b(gastei|paguei|comprei|lancar?|lance|registr[ae]r?|anot[ae]r?|recebi|ganhei|transferi|adicion[ae]r?|coloca|coloque|bota|bote|um gasto|uma despesa|uma receita|uma compra|um lancamento|por favor|pra mim|para mim|agora|foi|foram)\b/g, ' ')
  rest = rest.replace(/\b(hoje|ontem|anteontem|amanha|dia\s+\d{1,2}|\d{1,2}\/\d{1,2}(\/\d{2,4})?)\b/g, ' ')
  rest = rest.replace(/\b(no|na|em|com|via|pelo|pela|de)?\s*(meu\s+|minha\s+)?(pix|debito|dinheiro|boleto|cartao de credito|cartao|credito|parcelad[oa])\b/g, ' ')
  for (const n of [conta, cartao]) if (n) rest = rest.replace(new RegExp(`\\b(no|na|do|da|pelo|pela|com o|com a|conta)?\\s*${fold(n).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`), ' ')
  rest = rest.replace(/\s+/g, ' ').trim()
  for (let prev = ''; prev !== rest;) {
    prev = rest
    rest = rest.replace(/^(de|do|da|em|no|na|com|para|pra|um|uma|o|a)(\s+|$)/, '').replace(/(^|\s+)(de|do|da|em|no|na|com|para|pra|um|uma)$/, '').trim()
  }
  // A descrição volta com a grafia original quando dá para achar o trecho na frase.
  let descricao = rest
  const idx = fold(text).indexOf(rest)
  if (rest && idx >= 0 && fold(text).length === text.length) descricao = text.slice(idx, idx + rest.length)
  descricao = descricao ? descricao[0].toUpperCase() + descricao.slice(1) : ''
  let categoria = categoriaDita
  if (!categoria && tipo === 'Gasto' && descricao) {
    const c = classify(descricao)
    if (c.source === 'regra') categoria = c.categoria
  }
  return { tipo, valorCentavos: values[0] ?? null, descricao, categoria, conta, data: dateIn(text, today), cartao, noCartao, parcelas }
}

// ── intérprete local ────────────────────────────────────────────────────

/** Texto do alvo de uma edição/exclusão: o que vem depois de "o gasto/lançamento/compra". */
function targetText(f: string): string {
  const m = /\b(?:o|a|do|da|esse|essa|este|esta)?\s*(?:gasto|lancamento|compra|despesa|receita|conta)\s+(?:d[eoa]\s+|com\s+|n[oa]\s+)?(.+?)(?:\s+(?:para|pra|de)\s+(?:r\$|\d)|\s+para\s+a?\s*categoria|\s+de\s+hoje|\s+de\s+ontem|$)/.exec(f)
  return (m?.[1] ?? '').replace(/\b(que|eu|fiz|lancei|acabei de|agora|ultimo|ultima)\b/g, ' ').replace(/\s+/g, ' ').trim()
}

export function interpretLocal(message: string, ctx: ScreenContext, vocab: Vocabulary, today: ISODate): Interpretation {
  const f = fold(message).trim()
  const values = moneyIn(message)
  const categoria = findName(f, [...vocab.categorias, 'Estornos'])
  const periodo = periodIn(message, today)

  if (/^(desfaz|desfaca|desfazer|volta\s+atras|reverte|reverter)\b|\bdesfaz(er)?\s+(isso|o ultimo|a ultima|esse|essa)\b/.test(f)) return { tool: 'desfazer', args: {} }

  const lembrar = /^(?:lembre|lembra|guarde|anote|memorize|lembre-se)(?:\s+se)?\s+(?:de\s+)?que\s+(.+)$/.exec(f)
  if (lembrar) return { tool: 'lembrar', args: { texto: message.replace(/^[^q]*que\s+/i, '').trim() } }

  // "Avisar aos 80% de Alimentação", "avise quando Lazer passar de 400": o aviso de categoria.
  const porcento = /\b(\d{1,3})\s*%/.exec(f)
  if (/\bavis[aeo]r?\b/.test(f) && categoria && (porcento || /\blimite\b|\bpassar\s+de\b|\bchegar\s+(a|em)\b/.test(f))) {
    return { tool: 'avisar_categoria', args: { categoria, porcento: porcento ? Number(porcento[1]) : null, valorCentavos: porcento ? null : values[0] ?? null } }
  }

  if (/\b(me\s+)?avis[ae]r?\b.*\bquando\b/.test(f) || /\bacompanh[ae]r?\b/.test(f)) {
    return { tool: 'acompanhar', args: { objetivo: /\bcompr/.test(f) ? 'comprar' : 'guardar', valorCentavos: values[0] ?? null, descricao: message.trim() } }
  }

  if (/\b(exclu[ai]r?|exclua|apag[au]e?r?|remov[ae]r?|delet[ae]r?)\b/.test(f)) {
    return { tool: 'excluir_lancamento', args: { busca: targetText(f) || f.replace(/\b(exclu\w+|apag\w+|remov\w+|delet\w+|o|a|gasto|lancamento|compra|de|do|da)\b/g, ' ').replace(/\s+/g, ' ').trim() } }
  }

  if (/\b(mud[ae]r?|alter[ae]r?|corrij[ae]|corrigir|troc[ae]r?|troque|edit[ae]r?)\b/.test(f)) {
    const catTo = /\b(?:para|pra)\s+(?:a\s+)?(?:categoria\s+)?([a-z ]+)$/.exec(f)
    const novaCategoria = catTo ? findName(' ' + catTo[1] + ' ', vocab.categorias) : null
    const busca = targetText(f) || f.replace(/\b(mud\w+|alter\w+|corrij\w+|corrigir|troc\w+|troque|edit\w+|o|a|valor|categoria|data|gasto|lancamento|compra|de|do|da|para|pra)\b/g, ' ').replace(MONEY, ' ').replace(/\s+/g, ' ').trim()
    return {
      tool: 'editar_lancamento',
      args: { busca: novaCategoria ? busca.replace(fold(novaCategoria), '').trim() : busca, valorCentavos: values.length ? values[values.length - 1] : null, categoria: novaCategoria, data: dateIn(message, today) },
    }
  }

  const guardar = /\b(guard(e|ar|ei|a)|aport(e|ar|ei|a)|separ(e|ar|ei|a)|coloqu(e|ei)|coloca|bot(e|ei|a)|reserv(e|ar|ei|a))\b/.test(f)
  if (guardar && /\b(quanto|cabe|posso|consigo|da (pra|para)|capacidade)\b/.test(f) && !values.length) return { tool: 'quanto_posso_guardar', args: {} }
  if (guardar && values.length) {
    return { tool: 'guardar_meta', args: { meta: findName(f, vocab.metas), valorCentavos: values[0], conta: findName(f, vocab.contas) } }
  }
  if (/\b(quanto|cabe)\b.*\bguardar\b|\bcapacidade de aporte\b/.test(f)) return { tool: 'quanto_posso_guardar', args: {} }

  if (values.length && /\b(posso|consigo|da (pra|para)|quando|e se|se eu|vale a pena|cabe)\b/.test(f) && /\b(compr|pag|gast|troc|adquir|cabe)/.test(f)) {
    const p = parseEntryPhrase(message.replace(/\b(posso|consigo|quando|e se eu|se eu|vale a pena|da pra|da para|dá pra|dá para|comprar|pagar|gastar|com|um|uma)\b/gi, ' '), vocab, today)
    return { tool: 'quando_posso_comprar', args: { valorCentavos: values[0], descricao: p.descricao || 'Compra', parcelas: p.parcelas > 1 ? p.parcelas : null, cartao: p.cartao } }
  }

  const escreve = /\b(gastei|paguei|comprei|lanc[ae]r?|lance|registr[ae]r?|anot[ae]r?|recebi|ganhei|transferi|adicion[ae]r?)\b/.test(f)
  if (values.length && escreve) {
    const p = parseEntryPhrase(message, vocab, today)
    if (p.noCartao) {
      return { tool: 'comprar_cartao', args: { valorCentavos: p.valorCentavos, descricao: p.descricao, categoria: p.categoria, cartao: p.cartao, parcelas: p.parcelas, data: p.data } }
    }
    return { tool: 'lancar', args: { tipo: p.tipo, valorCentavos: p.valorCentavos, descricao: p.descricao, categoria: p.categoria, conta: p.conta, data: p.data } }
  }

  if (/\b(aument\w*|subi\w*|cresce\w*|gastando mais|mais (do que|que) (o mes|no mes))\b/.test(f) && /\b(gast\w*|despesas?|categorias?|mes)\b/.test(f) && !values.length) {
    return { tool: 'gastos_que_subiram', args: {} }
  }
  if (/\b(metas?|objetivos?)\b/.test(f) && !values.length && !categoria) return { tool: 'metas', args: {} }

  const sobreFatura = /\bfatura\b/.test(f) || (ctx.faturaId != null && /\b(dessa|desta|daquela|nessa|nesta|dela|nela)\b/.test(f))
  if (categoria && (/\b(quanto|qual|quais|total|soma|gast|foi|deu|saiu)\b/.test(f) || sobreFatura)) {
    return { tool: 'gasto_categoria', args: { categoria, naFatura: sobreFatura, de: periodo?.de ?? null, ate: periodo?.ate ?? null, rotulo: periodo?.rotulo ?? null } }
  }
  if (sobreFatura && /\b(quanto|qual|total|soma|valor|deu|resumo)\b/.test(f) && !values.length) {
    return { tool: 'gasto_categoria', args: { categoria: null, naFatura: true } }
  }
  if (/\b(compromiss\w*|vencimentos?|contas?\s+(a pagar|que vencem|dos proximos)|o que (vence|tenho (para|pra) pagar)|proximas contas)\b/.test(f)) {
    const dias = /\b(\d{1,3})\s+dias\b/.exec(f)
    return { tool: 'compromissos', args: { dias: dias ? Number(dias[1]) : 30 } }
  }
  if (/\blivre\b|\bposso gastar\b|\bquanto (eu )?(tenho|sobra|posso)\b|\bde onde vem\b/.test(f)) return { tool: 'livre', args: {} }
  if (/\bsaldo\b|\bquanto tem na conta\b/.test(f)) return { tool: 'saldo', args: {} }
  if (/\b(quanto|qual|total|gast)\b/.test(f) && (periodo || /\bgast/.test(f))) {
    return { tool: 'gasto_categoria', args: { categoria: null, naFatura: sobreFatura, de: periodo?.de ?? null, ate: periodo?.ate ?? null, rotulo: periodo?.rotulo ?? null } }
  }
  if (values.length && !f.includes('?')) {
    // "35,90 de farmácia hoje no pix": frase de lançamento sem verbo.
    const p = parseEntryPhrase(message, vocab, today)
    if (p.descricao) {
      return p.noCartao
        ? { tool: 'comprar_cartao', args: { valorCentavos: p.valorCentavos, descricao: p.descricao, categoria: p.categoria, cartao: p.cartao, parcelas: p.parcelas, data: p.data } }
        : { tool: 'lancar', args: { tipo: p.tipo, valorCentavos: p.valorCentavos, descricao: p.descricao, categoria: p.categoria, conta: p.conta, data: p.data } }
    }
  }
  return { tool: 'ajuda', args: {} }
}
