/**
 * Ferramentas do agente. Cada uma valida os próprios argumentos, calcula pelo código de domínio
 * e devolve o texto pronto com as referências usadas (linha, fatura, dia). Escritas passam pelos
 * mesmos comandos das telas (`data/commands.ts`), numa ação atômica e idempotente.
 * O modelo de linguagem, quando há um, só escolhe a ferramenta: nenhum número vem dele.
 */
import { type ISODate, type YM, MONTHS_PT, addDays, dayOf, dm, dmy, isValidDate, ymAtDay, ymOf } from '../domain/civil'
import { incomeNoun, paymentWindow, project, variableProvision, type Movement as _M_ } from '../domain/cashflow'
import {
  addCardPurchase, addEntry, addMemory, addWatch, contribute, deleteEntry, editEntry,
} from '../data/commands'
import { clone, runAction, type ActionSpec, type Committed } from '../data/draft'
import { goalsStatus, type GoalSeal } from '../domain/goals'
import { limitsOf } from '../domain/budget'
import { classify } from '../domain/importer/analyze'
import { brl, brl0, count } from '../domain/money'
import { purchaseAdvice, type AdviceLevel, type ReasonTone } from '../domain/plan'
import { suggestCategory } from '../domain/transactions'
import {
  accountsOf, byCategory, cardsOf, consumption, fold, invoiceView, matchCategory, movementKind, nextInvoiceDue, overview,
  savingsCapacity, upcoming,
} from '../domain/queries'
import { isRecurringSeries, occurrenceFor, type EditScope } from '../domain/series'
import { CATEGORIAS, TIPO, type Acao, type Snapshot, type Transacao } from '../domain/types'
import { engine, resolveInvoice } from '../domain/wallet'
import { CATEGORY_WATCH_PERCENT, WATCH_CATEGORY, categorySpent, categoryWatch, increasePercent, spendingIncrease } from '../domain/watches'
import type { ScreenContext } from './interpret'

export type Target =
  | { kind: 'transacao'; id: number; month?: YM }
  | { kind: 'fatura'; id: number; destaque?: number[] }
  | { kind: 'conta'; id: number }
  | { kind: 'dia'; date: ISODate }
  | { kind: 'meta'; id: number }
  | { kind: 'divida'; id: number }
  | { kind: 'tela'; tela: string }

export interface SourceRef { label: string; target: Target }

/** Uma mudança proposta, presa ao registro e à versão que o usuário viu. */
export interface Proposal {
  /** Também é a chave de idempotência da ação: confirmar duas vezes grava uma. */
  id: string
  tool: string
  args: Record<string, unknown>
  resumo: string
  /** Registros que a proposta toca e a versão de cada um quando ela foi feita. */
  alvos: { store: 'transacoes' | 'contas' | 'objetivos'; id: number; rev: number }[]
  variantes: { rotulo: string; valor: string }[]
  estado: 'pendente' | 'aplicada' | 'cancelada' | 'invalida'
}

/**
 * O que o agente precisa de um armazenamento. O IndexedDB do web (`data/store.ts`) e o SQLite do
 * iPhone (`ios/src/data/store.ts`) cumprem o mesmo contrato.
 */
export interface AgentStore {
  readonly snapshot: Snapshot
  commit<R>(spec: ActionSpec<R>, now?: number): Promise<Committed<R>>
  undo(acaoId: string, now?: number): Promise<Acao>
  kvGet<T>(key: string): Promise<T | undefined>
  kvSet(key: string, value: unknown): Promise<void>
}

/**
 * A resposta em cartão (design Liquid Glass do iPhone). Todo número aqui vem do motor, calculado
 * no aparelho; o texto da resposta continua completo para quem não desenha cartões (o web) e para
 * o leitor de tela.
 */
export type Card =
  | {
    kind: 'livre'
    freeCents: number
    /** Véspera da próxima renda. */
    windowEnd: ISODate
    nextIncome: ISODate
    incomeNoun: string
    perDayCents: number
    days: number
    accountCents: number
    lowest: { date: ISODate; cents: number }
    marginCents: number
    shortfall: { date: ISODate; cents: number; causa: string | null } | null
    /** O que sai até o dia mais apertado (até 3). */
    saidas: { label: string; date: ISODate; cents: number }[]
    /** A estimativa do dia a dia por dia, fora do número (nula sem histórico). */
    estimateDayCents: number | null
  }
  | {
    kind: 'registro'
    tipo: 'Gasto' | 'Receita'
    valorCentavos: number
    descricao: string
    categoria: string
    /** Conta ou cartão de onde sai. */
    conta: string
    noCartao: boolean
    parcelas: number
    data: ISODate
    /** O efeito antes de gravar: fatura que recebe a compra e o livre antes e depois. */
    efeito: string
  }
  | {
    kind: 'compra'
    /** O conselho do "Posso comprar?": fluxo lançado, dia a dia, metas e limite da categoria. */
    verdict: AdviceLevel
    valorCentavos: number
    parcelas: number
    parcelaCentavos: number
    cartao: string | null
    descricao: string
    /** Menor saldo de cada mês, sem e com a compra. */
    meses: { month: YM; withoutCents: number; withCents: number }[]
    firstDue: ISODate | null
    firstViable: ISODate | null
    /** Os motivos do veredito, do mais grave para o mais leve. */
    reasons: { tone: ReasonTone; text: string }[]
  }
  | {
    kind: 'metas'
    metas: { id: number; nome: string; progress: number; seal: GoalSeal; tone: 'good' | 'warn' | 'info'; linha: string }[]
  }
  | {
    kind: 'subiram'
    month: YM
    previous: YM
    day: number
    /** Começo de mês: o mês que acabou, inteiro, contra o anterior. */
    fechado: boolean
    linhas: { categoria: string; beforeCents: number; nowCents: number; diffCents: number; percent: number | null }[]
    /** O aviso oferecido para a categoria que mais subiu. */
    aviso: { categoria: string; limiteCentavos: number | null; avisoCentavos: number | null; ativo: boolean } | null
  }

export interface Reply {
  text: string
  /** A chamada feita, para transparência: "gasto_categoria(categoria=Transporte, fatura=3)". */
  tool: string | null
  sources: SourceRef[]
  proposal?: Proposal
  /** Opções de resposta quando falta uma informação (alvo ambíguo, cartão não dito). */
  opcoes?: { rotulo: string; enviar: string }[]
  /** Ação gravada por esta resposta: é o que o botão Desfazer reverte. */
  acaoId?: string
  nota?: string
  card?: Card
}

export interface Env {
  store: AgentStore
  today: ISODate
  ctx: ScreenContext
  /** Identidade desta mensagem do usuário: reenvio não grava duas vezes. */
  turnId: string
  now: number
  /** Ações gravadas pelo agente nesta conversa, da mais nova para a mais antiga. */
  acoesDaConversa: string[]
  /**
   * Lançamento pedido no chat vira proposta com Confirmar, Editar e Cancelar (o cartão de
   * registro do iPhone). Desligado, o pedido explícito grava direto e oferece Desfazer (o web).
   */
  confirmarLancamentos?: boolean
}

export const WRITE_TOOLS = ['lancar', 'comprar_cartao', 'guardar_meta', 'editar_lancamento', 'excluir_lancamento', 'acompanhar', 'avisar_categoria', 'lembrar', 'desfazer']

/** Descrição das ferramentas para o modelo de linguagem (só nomes e argumentos; nenhum dado financeiro). */
export const TOOL_SPECS = [
  { nome: 'livre', args: '{}', uso: 'quanto está livre para gastar e de onde vem esse número' },
  { nome: 'saldo', args: '{}', uso: 'saldo em conta hoje, por conta' },
  { nome: 'gasto_categoria', args: '{"categoria": texto|null, "naFatura": bool, "de": "AAAA-MM-DD"|null, "ate": "AAAA-MM-DD"|null}', uso: 'quanto foi gasto numa categoria, num período ou na fatura em contexto' },
  { nome: 'compromissos', args: '{"dias": número}', uso: 'contas, faturas e parcelas que vencem nos próximos dias' },
  { nome: 'quando_posso_comprar', args: '{"valorCentavos": inteiro, "descricao": texto, "parcelas": inteiro|null, "cartao": texto|null}', uso: 'simular uma compra, à vista ou parcelada, e achar a primeira data viável (não grava nada)' },
  { nome: 'quanto_posso_guardar', args: '{}', uso: 'capacidade de aporte agora e por mês' },
  { nome: 'metas', args: '{}', uso: 'como estão as metas e objetivos: progresso, ritmo e o que cada uma pede por mês' },
  { nome: 'gastos_que_subiram', args: '{}', uso: 'quais categorias de gasto aumentaram neste mês contra o mês anterior' },
  { nome: 'lancar', args: '{"tipo": "Gasto"|"Receita"|"Transferencia", "valorCentavos": inteiro, "descricao": texto, "categoria": texto|null, "conta": texto|null, "data": "AAAA-MM-DD"|null}', uso: 'registrar um gasto, receita ou transferência que o usuário disse que aconteceu' },
  { nome: 'comprar_cartao', args: '{"valorCentavos": inteiro, "descricao": texto, "categoria": texto|null, "cartao": texto|null, "parcelas": inteiro, "data": "AAAA-MM-DD"|null}', uso: 'registrar compra no cartão de crédito, à vista ou parcelada' },
  { nome: 'guardar_meta', args: '{"meta": texto|null, "valorCentavos": inteiro, "conta": texto|null}', uso: 'guardar dinheiro numa meta' },
  { nome: 'editar_lancamento', args: '{"busca": texto, "valorCentavos": inteiro|null, "categoria": texto|null, "data": "AAAA-MM-DD"|null}', uso: 'corrigir valor, categoria ou data de um lançamento' },
  { nome: 'excluir_lancamento', args: '{"busca": texto}', uso: 'excluir um lançamento' },
  { nome: 'acompanhar', args: '{"objetivo": "guardar"|"comprar", "valorCentavos": inteiro, "descricao": texto}', uso: 'avisar quando uma condição for verdadeira' },
  { nome: 'avisar_categoria', args: '{"categoria": texto, "porcento": inteiro|null, "valorCentavos": inteiro|null}', uso: 'avisar quando o gasto do mês numa categoria passar de uma parte do limite (padrão 80%) ou de um valor' },
  { nome: 'lembrar', args: '{"texto": texto}', uso: 'guardar uma preferência que o usuário pediu para lembrar' },
  { nome: 'desfazer', args: '{}', uso: 'desfazer a última ação feita pelo agente' },
  { nome: 'ajuda', args: '{}', uso: 'quando nada acima serve' },
] as const

// ── validação ───────────────────────────────────────────────────────────

class ArgError extends Error {}

const cents = (v: unknown, required = true): number | null => {
  if (v == null) {
    if (required) throw new ArgError('Qual é o valor?')
    return null
  }
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v <= 0 || v > 100_000_000_00) throw new ArgError('Não entendi o valor. Diga em reais, por exemplo "35,90".')
  return v
}
const text = (v: unknown, max = 80): string => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const date = (v: unknown): ISODate | null => (isValidDate(v) ? v : null)

function pickName(said: string, known: string[]): string | null {
  const q = fold(said).trim()
  if (!q) return null
  return known.find((k) => fold(k).trim() === q) ?? known.find((k) => fold(k).includes(q) || q.includes(fold(k).trim())) ?? null
}

const txRef = (t: Transacao): SourceRef => ({ label: `${dm(t.data)} · ${t.descricao} · ${brl(t.valorCentavos)}`, target: t.faturaId != null ? { kind: 'fatura', id: t.faturaId, destaque: [t.id] } : { kind: 'transacao', id: t.id, month: ymOf(t.data) } })

function movementRef(s: Snapshot, m: _M_): SourceRef {
  const label = `${dm(m.date)} · ${m.descricao} · ${brl(m.cents)}`
  if (m.source?.kind === 'conta') {
    const f = s.faturas.find((x) => x.contaId === (m.source as { c: { id: number } }).c.id)
    return { label, target: f ? { kind: 'fatura', id: f.id } : { kind: 'conta', id: m.source.c.id } }
  }
  if (m.source?.kind === 'lancamento') return { label, target: { kind: 'transacao', id: m.source.t.id, month: ymOf(m.source.t.data) } }
  if (m.source?.kind === 'parcela') return { label, target: { kind: 'divida', id: m.source.p.divida.id } }
  return { label, target: { kind: 'dia', date: m.date } }
}

const call = (name: string, args: Record<string, unknown>) =>
  `${name}(${Object.entries(args).filter(([, v]) => v != null && v !== '' && v !== false).map(([k, v]) => `${k}=${typeof v === 'string' ? v : JSON.stringify(v)}`).join(', ')})`

function freeLine(s: Snapshot, today: ISODate): string {
  const o = overview(s, today)
  if (!o.free) return `Saldo em conta: ${brl(o.accountCents)}.`
  return o.free.shortfall ? `Não há livre: falta ${brl(o.free.shortfall.cents)} a partir de ${dm(o.free.shortfall.date)}.` : `Livre até ${dm(o.free.windowEnd)}: ${brl(o.free.freeCents)}.`
}

function freeDelta(before: Snapshot, after: Snapshot, today: ISODate): string {
  const a = overview(before, today).free, b = overview(after, today).free
  if (!a || !b) return `Saldo em conta: de ${brl(overview(before, today).accountCents)} para ${brl(overview(after, today).accountCents)}.`
  if (a.freeCents === b.freeCents) return `O livre continua em ${brl(b.freeCents)}.`
  return `O livre foi de ${brl(a.freeCents)} para ${brl(b.freeCents)}.`
}

/** O snapshot depois de uma ação, sem gravar: para mostrar o efeito antes do sim. */
function dryRun<R>(s: Snapshot, run: ActionSpec<R>['run'], now: number): Snapshot {
  const copy = clone(s)
  runAction(copy, { id: 'previa', tipo: 'previa', origem: 'agente', resumo: '', run }, now)
  return copy
}

function freeEffect(before: Snapshot, after: Snapshot, today: ISODate): string {
  const a = overview(before, today).free, b = overview(after, today).free
  if (!a || !b) return 'Sem uma próxima renda cadastrada, o livre não é calculado.'
  if (a.freeCents === b.freeCents) return `O livre até ${dm(b.windowEnd)} não muda (${brl(b.freeCents)}).`
  return b.freeCents < a.freeCents ? `O livre cai de ${brl(a.freeCents)} para ${brl(b.freeCents)}.` : `O livre sobe de ${brl(a.freeCents)} para ${brl(b.freeCents)}.`
}

function freeCard(s: Snapshot, today: ISODate): Card | undefined {
  const f = overview(s, today).free
  if (!f) return undefined
  const provision = variableProvision(...engine(s), today)
  return {
    kind: 'livre', freeCents: f.freeCents, windowEnd: f.windowEnd, nextIncome: f.nextIncome.date, incomeNoun: incomeNoun(f.nextIncome),
    perDayCents: f.perDayCents, days: f.days, accountCents: f.accountCents, lowest: { date: f.lowest.date, cents: f.lowest.cents },
    marginCents: f.marginCents, shortfall: f.shortfall ? { date: f.shortfall.date, cents: f.shortfall.cents, causa: f.shortfall.causa ?? null } : null,
    saidas: f.movements.filter((m) => m.date <= f.lowest.date && m.cents < 0).slice(0, 3).map((m) => ({ label: m.descricao, date: m.date, cents: m.cents })),
    estimateDayCents: provision ? Math.round(provision.monthlyAverageCents / 30) : null,
  }
}

/** Primeiro vencimento de uma compra no cartão: a regra do formulário (fechamento), senão a fatura conhecida. */
function cardFirstDue(s: Snapshot, cartao: string, data: ISODate): { due: ISODate; byClosing: boolean } | null {
  const r = resolveInvoice(s, cartao, data, 0)
  if (r) return { due: r.vencimento, byClosing: true }
  const due = nextInvoiceDue(s, cartao, data)
  return due ? { due, byClosing: false } : null
}

const SEAL_ORDER: Record<GoalSeal, number> = { 'Não cabe': 0, 'Sem aporte recente': 1, 'Abaixo do ritmo': 2, 'Em dia': 3, 'Contínua': 4, 'Concluída': 5 }

/** Lançamentos que combinam com a busca, do mais recente para o mais antigo (até 90 dias atrás e 60 à frente). */
function findEntries(s: Snapshot, busca: string, today: ISODate): Transacao[] {
  const q = fold(busca).trim()
  const from = addDays(today, -90), to = addDays(today, 60)
  const out: Transacao[] = []
  for (const t of s.transacoes) {
    if (t.tipo === TIPO.Ajuste) continue
    const shown = isRecurringSeries(t) ? occurrenceFor(t, ymOf(today)) ?? t : t
    if (!isRecurringSeries(t) && (shown.data < from || shown.data > to)) continue
    const hay = fold(`${shown.descricao} ${shown.categoria}`)
    if (!q || hay.includes(q) || q.split(' ').filter((w) => w.length > 2).every((w) => hay.includes(w))) out.push(shown)
  }
  return out.sort((a, b) => (a.data > b.data ? -1 : a.data < b.data ? 1 : b.id - a.id))
}

/** "Posso comprar X em N parcelas?": o mesmo conselho do "Posso comprar?" (`purchaseAdvice`). */
function simulateCard(s: Snapshot, today: ISODate, valor: number, nome: string, parcelas: number, cartaoDito: string): Reply {
  const cards = cardsOf(s)
  const cartao = (cartaoDito && pickName(cartaoDito, cards)) || cards[0] || null
  const categoria = suggestCategory(s, nome)?.categoria ?? null
  const advice = purchaseAdvice(s, today, { valorCentavos: valor, data: today, cartao, parcelas: cartao ? parcelas : 1, categoria }, nome)
  const sim = advice.sim
  const n = sim.schedule.payments.length
  const first = sim.schedule.payments[0]
  const onde = cartao
    ? `Uma compra de ${brl(valor)} em ${n}x no ${cartao} começa na fatura que vence em ${dmy(first.date)}${sim.schedule.certa ? '' : ' (data estimada: informe o fechamento do cartão na Carteira)'}.`
    : `Sem cartão cadastrado, simulei ${nome.toLowerCase() === 'compra' ? 'a compra' : nome} de ${brl(valor)} à vista, hoje.`
  const escolha = cartao && !cartaoDito && cards.length > 1 ? ` Usei o ${cartao}; no simulador dá para trocar o cartão.` : ''
  const viavel = sim.verdict === 'Não cabe' && sim.firstViable ? ` Pelo que está lançado, a partir de ${dmy(sim.firstViable)} ela cabe mantendo a margem.` : ''
  const motivos = advice.reasons.filter((r) => r.tone !== 'ok').map((r) => r.text).join(' ')
  const parcelaCentavos = first?.cents ?? valor
  return {
    tool: call('quando_posso_comprar', { valor: brl(valor), parcelas: n, cartao }),
    nota: `Origem: Agenda, com cada parcela no vencimento da fatura, mais a estimativa do dia a dia, as metas e o limite da categoria · período: até ${dm(sim.horizonEnd)} · simulação: nada foi registrado.`,
    sources: [{ label: 'Abrir no simulador', target: { kind: 'tela', tela: `simular:${valor}:${n}:${cartao ?? ''}` } }],
    card: {
      kind: 'compra', verdict: advice.level, valorCentavos: valor, parcelas: n, parcelaCentavos, cartao, descricao: nome,
      meses: sim.months.map((m) => ({ month: m.month, withoutCents: m.withoutCents, withCents: m.withCents })),
      firstDue: cartao ? first.date : null, firstViable: sim.firstViable, reasons: advice.reasons.map((r) => ({ tone: r.tone, text: r.text })),
    },
    text: `${advice.level}. ${onde} ${advice.sentence}${motivos ? ` ${motivos}` : ''}${viavel}${escolha}`,
  }
}

// ── execução ────────────────────────────────────────────────────────────

export async function runTool(tool: string, raw: Record<string, unknown>, env: Env): Promise<Reply> {
  try {
    return await dispatch(tool, raw, env)
  } catch (e) {
    if (e instanceof ArgError) return { text: e.message, tool: null, sources: [] }
    return { text: (e as Error).message || 'Não consegui concluir.', tool: null, sources: [] }
  }
}

async function dispatch(tool: string, raw: Record<string, unknown>, env: Env): Promise<Reply> {
  const { store, today } = env
  const s = store.snapshot
  switch (tool) {
    case 'livre': {
      const o = overview(s, today)
      if (!o.free) {
        return { tool: 'livre()', sources: [{ label: 'Configurações › Minha renda', target: { kind: 'tela', tela: 'config' } }], text: `Em conta hoje: ${brl(o.accountCents)}. Sem uma próxima renda cadastrada eu não consigo dizer quanto está livre nem quando o dinheiro aperta.` }
      }
      const f = o.free
      const until = f.movements.filter((m) => m.date <= f.lowest.date)
      const sources: SourceRef[] = [{ label: `Dia mais apertado: ${dm(f.lowest.date)}`, target: { kind: 'dia', date: f.lowest.date } }, ...until.slice(0, 5).map((m) => movementRef(s, m))]
      const head = f.shortfall
        ? `Não há livre: o saldo previsto fica negativo em ${brl(f.shortfall.cents)} a partir de ${dm(f.shortfall.date)}${f.shortfall.causa ? ` (${f.shortfall.causa})` : ''}.`
        : `Você tem ${brl(f.freeCents)} livres até ${dm(f.windowEnd)}, véspera do ${incomeNoun(f.nextIncome)} de ${dm(f.nextIncome.date)}: cerca de ${brl(f.perDayCents)} por dia.`
      return {
        tool: 'livre()', sources,
        text: `${head}\n\nEm conta hoje: ${brl(f.accountCents)}. Até o dia mais apertado (${dm(f.lowest.date)}) ${until.length ? `acontecem ${count(until.length, 'movimento', 'movimentos')} e o saldo previsto chega a ${brl(f.lowest.cents)}` : `nada está previsto e o saldo fica em ${brl(f.lowest.cents)}`}. A margem de segurança de ${brl(f.marginCents)} já está descontada.`,
        nota: `Origem: Agenda, sem a estimativa do dia a dia · período: ${dm(today)} a ${dm(f.windowEnd)} · escopo: todas as contas.`,
        card: freeCard(s, today),
      }
    }

    case 'saldo': {
      const o = overview(s, today)
      const lines = o.accounts.map((a) => `${a.account}: ${brl(a.cents)}`).join('\n')
      return {
        tool: 'saldo()', sources: [{ label: 'Hoje › Saldo em conta', target: { kind: 'tela', tela: 'hoje' } }],
        text: `Saldo em conta hoje: ${brl(o.accountCents)}.${o.accounts.length > 1 ? `\n\n${lines}` : ''}`,
        nota: `Origem: lançamentos e contas já efetivados até ${dmy(today)}${o.accounts.length > 1 ? ` · o que não diz a conta fica em ${o.mainAccount}` : ''}.`,
      }
    }

    case 'gasto_categoria': {
      const categoryNames = [...new Set([...CATEGORIAS, 'Estornos', ...s.transacoes.map((t) => t.categoria)])]
      const said = text(raw.categoria)
      const categoria = said ? matchCategory(said, categoryNames) : null
      if (said && !categoria) return { tool: null, sources: [], text: `Não conheço a categoria "${said}". As categorias são: ${CATEGORIAS.join(', ')}.` }
      const faturaId = typeof raw.faturaId === 'number' ? raw.faturaId : raw.naFatura ? env.ctx.faturaId : null
      if (raw.naFatura && faturaId == null) {
        const recent = [...s.faturas].sort((a, b) => (a.vencimento > b.vencimento ? -1 : 1)).slice(0, 4)
        if (!recent.length) return { tool: null, sources: [], text: 'Ainda não há nenhuma fatura registrada. Importe uma em Arquivos.' }
        return {
          tool: null, sources: [], text: 'De qual fatura?',
          opcoes: recent.map((f) => ({ rotulo: `${f.referencia} · vence ${dm(f.vencimento)}`, enviar: `#ferramenta gasto_categoria ${JSON.stringify({ categoria, faturaId: f.id })}` })),
        }
      }
      if (faturaId != null) {
        const v = invoiceView(s, faturaId)
        if (!v) return { tool: null, sources: [], text: 'Essa fatura não existe mais.' }
        const escopo = `fatura ${v.fatura.referencia} com vencimento em ${dmy(v.fatura.vencimento)}`
        const nota = `Origem: itens confirmados da ${escopo} · período: compras de ${v.itens.length ? `${dm(v.itens[0].data)} a ${dm(v.itens[v.itens.length - 1].data)}` : '—'} · escopo: só esta fatura.`
        const faturaRef: SourceRef = { label: `Fatura ${v.fatura.referencia} · ${dm(v.fatura.vencimento)}`, target: { kind: 'fatura', id: v.fatura.id } }
        if (!categoria) {
          return {
            tool: call('gasto_categoria', { fatura: faturaId }), sources: [faturaRef], nota,
            text: `A ${escopo} soma ${brl(v.totalCents)} líquidos em ${count(v.itens.length, 'linha', 'linhas')}.\n\n${v.categorias.map((c) => `${c.categoria}: ${brl(c.cents)}`).join('\n')}`,
          }
        }
        const itens = v.itens.filter((t) => t.categoria === categoria)
        const total = itens.reduce((a, t) => a + t.valorCentavos, 0)
        return {
          tool: call('gasto_categoria', { categoria, fatura: faturaId }), nota,
          sources: [...itens.map((t) => ({ label: `${dm(t.data)} · ${t.descricao} · ${brl(t.valorCentavos)}`, target: { kind: 'fatura', id: v.fatura.id, destaque: [t.id] } as Target })), faturaRef],
          text: itens.length
            ? `Na ${escopo}, ${categoria} somou ${brl(total)} em ${count(itens.length, 'compra confirmada', 'compras confirmadas')}: ${itens.map((t) => `${t.descricao} (${dm(t.data)}, ${brl(t.valorCentavos)})`).join('; ')}.`
            : `Na ${escopo} não há nenhuma compra confirmada de ${categoria}: ${brl(0)}.`,
        }
      }
      const de = date(raw.de) ?? ymAtDay(ymOf(today), 1)
      const ate = date(raw.ate) ?? today
      const rotulo = text(raw.rotulo) || (date(raw.de) ? `${dmy(de)} a ${dmy(ate)}` : 'este mês')
      const all = consumption(s.transacoes, de, ate > today ? today : ate)
      const nota = `Origem: gastos lançados e compras de cartão pela data da compra · período: ${dmy(de)} a ${dmy(ate > today ? today : ate)} · escopo: todas as contas e cartões.`
      if (!categoria) {
        const cats = byCategory(all)
        return {
          tool: call('gasto_categoria', { de, ate }), nota, sources: [{ label: 'Abrir em Gastos', target: { kind: 'tela', tela: 'gastos' } }],
          text: all.length ? `Em ${rotulo} você gastou ${brl(all.reduce((a, t) => a + t.valorCentavos, 0))} em ${count(all.length, 'lançamento', 'lançamentos')}.\n\n${cats.map((c) => `${c.categoria}: ${brl(c.cents)}`).join('\n')}` : `Não há gastos lançados em ${rotulo}.`,
        }
      }
      const itens = all.filter((t) => t.categoria === categoria)
      const total = itens.reduce((a, t) => a + t.valorCentavos, 0)
      return {
        tool: call('gasto_categoria', { categoria, de, ate }), nota,
        sources: [...itens.slice(0, 8).map(txRef), { label: 'Abrir em Gastos', target: { kind: 'tela', tela: 'gastos' } }],
        text: itens.length
          ? `Em ${rotulo}, ${categoria} somou ${brl(total)} em ${count(itens.length, 'lançamento', 'lançamentos')}.${itens.length > 8 ? ' Abaixo estão os 8 mais recentes; os outros estão em Gastos.' : ''}`
          : `Não há gastos de ${categoria} em ${rotulo}: ${brl(0)}.`,
      }
    }

    case 'compromissos': {
      const dias = typeof raw.dias === 'number' && raw.dias >= 1 && raw.dias <= 365 ? Math.trunc(raw.dias) : 30
      const list = upcoming(s, today, dias, 40)
      const total = list.reduce((a, m) => a - m.cents, 0)
      return {
        tool: call('compromissos', { dias }), sources: list.slice(0, 8).map((m) => movementRef(s, m)),
        nota: `Origem: Agenda (contas, faturas, parcelas e gastos fixos) · período: ${dm(today)} a ${dm(addDays(today, dias))}.`,
        text: list.length
          ? `Nos próximos ${dias} dias saem ${brl(total)} em ${count(list.length, 'compromisso', 'compromissos')}:\n\n${list.slice(0, 8).map((m) => `${dm(m.date)} · ${m.descricao} (${movementKind(s, m)}${m.status === 'Atrasado' ? ', atrasado' : ''}): ${brl(-m.cents)}`).join('\n')}${list.length > 8 ? `\n… e mais ${list.length - 8}, na Agenda.` : ''}`
          : `Nada previsto para sair nos próximos ${dias} dias.`,
      }
    }

    case 'quando_posso_comprar': {
      const valor = cents(raw.valorCentavos)!
      const nome = text(raw.descricao) || 'Compra'
      const parcelasDitas = typeof raw.parcelas === 'number' && Number.isInteger(raw.parcelas) && raw.parcelas > 1 ? Math.min(24, raw.parcelas) : 1
      const cartaoDito = text(raw.cartao)
      if (parcelasDitas > 1 || cartaoDito) return simulateCard(s, today, valor, nome, parcelasDitas, cartaoDito)
      const end = addDays(today, 183)
      const margin = s.meta.margemCentavos
      const p = project(...engine(s), today, end)
      const w = paymentWindow(p, valor, margin)
      const provision = variableProvision(...engine(s), today)
      const withEstimate = provision ? paymentWindow(project(...engine(s), today, end, [], provision), valor, margin) : null
      let verdict: string
      if (w.firstWithMargin === today) verdict = `Sim: ${nome} de ${brl(valor)} cabe hoje, mantendo a margem de segurança de ${brl(margin)}.`
      else if (w.firstWithMargin) verdict = `Hoje não: a primeira data em que ${nome} de ${brl(valor)} cabe mantendo a margem de ${brl(margin)} é ${dmy(w.firstWithMargin)}.`
      else if (w.firstViable) verdict = `${nome} de ${brl(valor)} só cabe usando a margem de segurança, a partir de ${dmy(w.firstViable)}. Mantendo a margem, não cabe nos próximos 6 meses.`
      else verdict = `${nome} de ${brl(valor)} não cabe nos próximos 6 meses sem deixar o saldo negativo em algum dia.`
      const low = w.lowestAfter ? ` Depois da compra, o menor saldo previsto seria ${brl(w.lowestAfter.cents)} em ${dm(w.lowestAfter.date)}.` : ''
      const est = withEstimate && provision
        ? `\n\nEstimativa do dia a dia, à parte: contando cerca de ${brl(provision.monthlyAverageCents)} por mês de gastos variáveis ainda não lançados, a primeira data seria ${withEstimate.firstWithMargin ? dmy(withEstimate.firstWithMargin) : 'depois de 6 meses'}.`
        : '\n\nAinda não há histórico suficiente para a estimativa do dia a dia; o veredito acima só usa o que está na Agenda.'
      const day = w.firstWithMargin ?? w.firstViable
      return {
        tool: call('quando_posso_comprar', { valor: brl(valor) }), nota: `Origem: Agenda · período: ${dm(today)} a ${dm(end)} · simulação: nada foi registrado.`,
        sources: day ? [{ label: `Ver ${dm(day)} na Agenda`, target: { kind: 'dia', date: day } }] : [], text: verdict + low + est,
      }
    }

    case 'quanto_posso_guardar': {
      const o = overview(s, today)
      const c = savingsCapacity(s, today, o.free)
      return {
        tool: 'quanto_posso_guardar()', sources: [{ label: 'Planos › Metas', target: { kind: 'tela', tela: 'planos' } }],
        nota: 'Origem: Agenda para "agora"; média dos próximos 6 meses com a estimativa do dia a dia para "por mês". Recomendação não desconta do livre.',
        text: `Agora cabe guardar até ${brl(c.agoraCents)} sem passar da margem antes da próxima renda${o.free ? ` (${dm(o.free.nextIncome.date)})` : ''}.\n\nOlhando os próximos 6 meses, a capacidade de poupança antes dos gastos variáveis é de cerca de ${brl(c.porMesCents)} por mês${c.estimativaMensalCents != null ? `. Seu dia a dia costuma levar ${brl(c.estimativaMensalCents)} por mês e não foi descontado` : ''}.`,
      }
    }

    case 'lancar': {
      const valor = cents(raw.valorCentavos)!
      const tipo = raw.tipo === 'Receita' ? 'Receita' : raw.tipo === 'Transferencia' ? 'Transferencia' : 'Gasto'
      const contas = accountsOf(s)
      const descricao = text(raw.descricao)
      if (!descricao) throw new ArgError('Com o que foi? Diga, por exemplo, "gastei 35,90 na farmácia".')
      const contaDita = text(raw.conta)
      const conta = (contaDita && pickName(contaDita, contas)) || overview(s, today).mainAccount || contas[0]
      if (tipo === 'Transferencia') throw new ArgError('Transferência entre contas eu ainda não registro pelo chat: use o "+ Lançar".')
      const categoria = tipo === 'Receita' ? 'Renda' : (text(raw.categoria) && matchCategory(text(raw.categoria), CATEGORIAS)) || (classify(descricao).source === 'regra' ? classify(descricao).categoria : 'Outros')
      const data = date(raw.data) ?? today
      if (env.confirmarLancamentos) {
        const args = { tipo: tipo as 'Gasto' | 'Receita', valorCentavos: valor, descricao, categoria, conta, data }
        const after = dryRun(s, (d) => addEntry(d, { ...args, origem: 'agente' }), env.now)
        const efeito = `${tipo === 'Receita' ? 'Entra na' : 'Sai da'} conta ${conta} ${data === today ? 'hoje' : `em ${dmy(data)}`}. ${freeEffect(s, after, today)}`
        const proposal: Proposal = {
          id: env.turnId, tool: 'lancar', args, estado: 'pendente', alvos: [], variantes: [],
          resumo: `${tipo === 'Receita' ? 'Receita' : 'Gasto'} de ${brl(valor)} em "${descricao}" (${categoria}), ${data === today ? 'hoje' : `em ${dmy(data)}`}, na conta ${conta}`,
        }
        return {
          tool: call('lancar', { tipo, valor: brl(valor), descricao, categoria, conta, data }), proposal, sources: [],
          card: { kind: 'registro', tipo, valorCentavos: valor, descricao, categoria, conta, noCartao: false, parcelas: 1, data, efeito },
          text: `Vou registrar ${tipo === 'Receita' ? 'esta entrada' : 'esta saída'}: ${proposal.resumo}. ${freeEffect(s, after, today)} Confirma?`,
        }
      }
      const before = s
      const done = await store.commit({
        id: env.turnId, tipo: 'lancar', origem: 'agente', resumo: `${tipo === 'Receita' ? 'Receita' : 'Gasto'} de ${brl(valor)} · ${descricao}`,
        run: (d) => addEntry(d, { tipo, data, descricao, valorCentavos: valor, categoria, conta, origem: 'agente' }),
      }, env.now)
      if (!done.applied) return { tool: null, sources: [], text: 'Esse pedido já tinha sido registrado: não lancei de novo.', acaoId: done.acao.id }
      const t = done.result!
      return {
        tool: call('lancar', { tipo, valor: brl(valor), descricao, categoria, conta, data }), acaoId: done.acao.id,
        sources: [{ label: `${dm(t.data)} · ${t.descricao} · ${brl(valor)}`, target: { kind: 'transacao', id: t.id, month: ymOf(t.data) } }, { label: 'Ver em Hoje', target: { kind: 'tela', tela: 'hoje' } }, { label: `Ver ${dm(t.data)} na Agenda`, target: { kind: 'dia', date: t.data } }],
        text: `Registrei: ${tipo === 'Receita' ? 'receita' : 'gasto'} de ${brl(valor)} em "${t.descricao}" (${categoria}), ${data === today ? 'hoje' : `em ${dmy(data)}`}, na conta ${conta}. ${freeDelta(before, store.snapshot, today)}`,
      }
    }

    case 'comprar_cartao': {
      const valor = cents(raw.valorCentavos)!
      const descricao = text(raw.descricao)
      if (!descricao) throw new ArgError('O que foi comprado?')
      const parcelas = typeof raw.parcelas === 'number' && Number.isInteger(raw.parcelas) && raw.parcelas >= 1 && raw.parcelas <= 120 ? raw.parcelas : 1
      const data = date(raw.data) ?? today
      const cards = cardsOf(s)
      const said = text(raw.cartao)
      const cartao = said ? pickName(said, cards) ?? said : cards.length === 1 ? cards[0] : null
      const resto = { valorCentavos: valor, descricao, categoria: raw.categoria ?? null, parcelas, data }
      if (!cartao) {
        return {
          tool: null, sources: [], text: `Em qual cartão foi ${descricao} de ${brl(valor)}${parcelas > 1 ? ` em ${parcelas}x` : ''}?`,
          opcoes: [
            ...cards.map((c) => ({ rotulo: c, enviar: `#ferramenta comprar_cartao ${JSON.stringify({ ...resto, cartao: c })}` })),
            { rotulo: 'Não foi no cartão', enviar: `#ferramenta lancar ${JSON.stringify({ tipo: 'Gasto', valorCentavos: valor, descricao, categoria: raw.categoria ?? null, data })}` },
          ],
        }
      }
      // O mesmo caminho do formulário: a fatura sai do fechamento do cartão; sem ele, da fatura conhecida.
      const dito = date(raw.primeiroVencimento)
      const found = dito ? { due: dito, byClosing: false } : cardFirstDue(s, cartao, data)
      if (!found) return { tool: null, sources: [], text: `Não sei quando vence a fatura do cartão ${cartao}. Informe o fechamento e o vencimento dele na Carteira, ou lance a compra pelo "+" informando o vencimento.` }
      const due = found.due
      const categoria = (text(raw.categoria) && matchCategory(text(raw.categoria), CATEGORIAS)) || (classify(descricao).source === 'regra' ? classify(descricao).categoria : 'Outros')
      const base = Math.trunc(valor / parcelas)
      const fatura = s.faturas.find((f) => f.referencia.trim().toLowerCase() === cartao.trim().toLowerCase() && f.vencimento === due)
      const conta = fatura ? s.contas.find((c) => c.id === fatura.contaId) : null
      const args = { valorCentavos: valor, descricao, categoria, cartao, parcelas, data, primeiroVencimento: found.byClosing ? null : due }
      const proposal: Proposal = {
        id: env.turnId, tool: 'comprar_cartao', estado: 'pendente', variantes: [], args,
        resumo: `Compra de ${brl(valor)} em "${descricao}" (${categoria}) no cartão ${cartao}${parcelas > 1 ? `, em ${parcelas}x de ${brl(base)}` : ''}, a partir da fatura que vence em ${dmy(due)}`,
        alvos: conta ? [{ store: 'contas', id: conta.id, rev: conta.rev }] : [],
      }
      let efeito = `Entra na fatura que vence em ${dmy(due)}.`
      try {
        const after = dryRun(s, (d) => addCardPurchase(d, { ...args, primeiroVencimento: args.primeiroVencimento ?? undefined }), env.now)
        efeito += ` ${freeEffect(s, after, today)}`
      } catch { /* a prévia falhou: o sim mostra o erro */ }
      return {
        tool: call('comprar_cartao', { valor: brl(valor), descricao, cartao, parcelas, primeiroVencimento: due }), proposal,
        sources: fatura ? [{ label: `Fatura ${cartao} · ${dm(due)}`, target: { kind: 'fatura', id: fatura.id } }] : [{ label: `Ver ${dm(due)} na Agenda`, target: { kind: 'dia', date: due } }],
        card: { kind: 'registro', tipo: 'Gasto', valorCentavos: valor, descricao, categoria, conta: cartao, noCartao: true, parcelas, data, efeito },
        text: `Vou registrar: ${proposal.resumo}. O saldo só muda no pagamento da fatura. Confirma?`,
      }
    }

    case 'guardar_meta': {
      const valor = cents(raw.valorCentavos)!
      const abertas = s.objetivos.filter((o) => o.concluidoEm == null)
      if (!abertas.length) return { tool: null, sources: [{ label: 'Planos › Metas', target: { kind: 'tela', tela: 'planos' } }], text: 'Você ainda não tem nenhuma meta. Crie uma em Planos e eu guardo nela.' }
      const said = text(raw.meta)
      const nome = said ? pickName(said, abertas.map((o) => o.nome)) : abertas.length === 1 ? abertas[0].nome : null
      const goal = typeof raw.metaId === 'number' ? abertas.find((o) => o.id === raw.metaId) : abertas.find((o) => o.nome === nome)
      if (!goal) {
        return {
          tool: null, sources: [], text: `Em qual meta eu guardo ${brl(valor)}?`,
          opcoes: abertas.map((o) => ({ rotulo: o.nome, enviar: `#ferramenta guardar_meta ${JSON.stringify({ metaId: o.id, valorCentavos: valor, conta: raw.conta ?? null })}` })),
        }
      }
      const contas = accountsOf(s)
      const conta = (text(raw.conta) && pickName(text(raw.conta), contas)) || overview(s, today).mainAccount || contas[0]
      const before = s
      const done = await store.commit({
        id: env.turnId, tipo: 'guardar_meta', origem: 'agente', resumo: `Aporte de ${brl(valor)} em ${goal.nome}`,
        run: (d) => contribute(d, goal.id, valor, conta, today),
      }, env.now)
      if (!done.applied) return { tool: null, sources: [], text: 'Esse aporte já tinha sido registrado: não guardei de novo.', acaoId: done.acao.id }
      const after = store.snapshot.objetivos.find((o) => o.id === goal.id)!
      return {
        tool: call('guardar_meta', { meta: goal.nome, valor: brl(valor), conta }), acaoId: done.acao.id,
        sources: [{ label: `Meta ${goal.nome}`, target: { kind: 'meta', id: goal.id } }, { label: `Ver ${dm(today)} na Agenda`, target: { kind: 'dia', date: today } }],
        text: `Guardei ${brl(valor)} em ${goal.nome}, saindo da conta ${conta}: a meta foi de ${brl(goal.valorGuardadoCentavos)} para ${brl(after.valorGuardadoCentavos)}${goal.valorAlvoCentavos > 0 ? ` de ${brl(goal.valorAlvoCentavos)}` : ''}. ${freeDelta(before, store.snapshot, today)}`,
      }
    }

    case 'editar_lancamento':
    case 'excluir_lancamento': {
      const excluir = tool === 'excluir_lancamento'
      const candidates = typeof raw.id === 'number' ? findEntries(s, '', today).filter((t) => t.id === raw.id) : findEntries(s, text(raw.busca), today)
      if (!text(raw.busca) && typeof raw.id !== 'number') throw new ArgError(`Qual lançamento? Diga parte da descrição, por exemplo "${excluir ? 'exclua' : 'mude'} o gasto do mercado".`)
      if (!candidates.length) return { tool: null, sources: [], text: `Não achei nenhum lançamento recente com "${text(raw.busca)}".` }
      if (candidates.length > 1) {
        const { busca: _b, ...rest } = raw
        return {
          tool: null, sources: [], text: `Achei ${candidates.length} lançamentos com "${text(raw.busca)}". Qual deles?`,
          opcoes: candidates.slice(0, 5).map((t) => ({ rotulo: `${dm(t.data)} · ${t.descricao} · ${brl(t.valorCentavos)}`, enviar: `#ferramenta ${tool} ${JSON.stringify({ ...rest, id: t.id })}` })),
        }
      }
      const t = candidates[0]
      const stored = s.transacoes.find((x) => x.id === t.id)!
      const serie = isRecurringSeries(stored)
      const novoValor = excluir ? null : cents(raw.valorCentavos, false)
      const novaCategoria = excluir ? null : text(raw.categoria) ? matchCategory(text(raw.categoria), CATEGORIAS) : null
      const novaData = excluir ? null : date(raw.data)
      if (!excluir && novoValor == null && !novaCategoria && !novaData) throw new ArgError(`O que eu mudo em "${t.descricao}"? Diga o novo valor, a categoria ou a data.`)
      if (!excluir && stored.faturaId != null && (novoValor != null || novaData)) {
        return { tool: null, sources: [txRef(t)], text: 'Item de fatura eu só mudo de categoria pelo chat. Valor e data se corrigem pela própria fatura, na Agenda.' }
      }
      const mudancas = [novoValor != null ? `valor de ${brl(t.valorCentavos)} para ${brl(novoValor)}` : null, novaCategoria ? `categoria de ${t.categoria} para ${novaCategoria}` : null, novaData ? `data de ${dmy(t.data)} para ${dmy(novaData)}` : null].filter(Boolean).join(', ')
      const args = { id: t.id, month: ymOf(t.data), valorCentavos: novoValor, categoria: novaCategoria, data: novaData }
      const proposal: Proposal = {
        id: env.turnId, tool, args, estado: 'pendente', alvos: [{ store: 'transacoes', id: stored.id, rev: stored.rev }],
        resumo: excluir ? `Excluir "${t.descricao}" de ${dmy(t.data)} (${brl(t.valorCentavos)})` : `Mudar "${t.descricao}" de ${dmy(t.data)}: ${mudancas}`,
        variantes: serie ? [{ rotulo: 'Só esta ocorrência', valor: 'so_esta' }, { rotulo: 'Esta e as próximas', valor: 'esta_e_proximas' }] : [],
      }
      // Edição simples pedida com todas as letras roda direto; série e exclusão sempre pedem o sim.
      if (!excluir && !serie && raw.__explicito === true) return applyProposal(proposal, null, env)
      return {
        tool: call(tool, { id: t.id }), proposal, sources: [txRef(t)],
        text: `${proposal.resumo}.${serie ? ' Esse lançamento se repete todo mês: escolha o alcance.' : ' Confirma?'}`,
      }
    }

    case 'acompanhar': {
      const valor = cents(raw.valorCentavos)!
      const objetivo = raw.objetivo === 'comprar' ? 'comprar' : 'guardar'
      const descricao = objetivo === 'guardar' ? `Avisar quando couber guardar ${brl(valor)}` : `Avisar quando couber comprar algo de ${brl(valor)}`
      const done = await store.commit({
        id: env.turnId, tipo: 'acompanhar', origem: 'agente', resumo: descricao,
        run: (d) => addWatch(d, { tipo: objetivo === 'guardar' ? 'cabe_guardar' : 'cabe_comprar', alvo: objetivo, valorCentavos: valor, descricao }),
      }, env.now)
      const livre = overview(store.snapshot, today).free?.freeCents ?? 0
      return {
        tool: call('acompanhar', { objetivo, valor: brl(valor) }), acaoId: done.acao.id, sources: [{ label: 'Caixa › Acompanhamentos', target: { kind: 'tela', tela: 'caixa' } }],
        text: `Combinado: vou acompanhar a condição "livre de pelo menos ${brl(valor)}". ${livre >= valor ? `Ela já é verdadeira hoje (livre de ${brl(livre)}).` : `Hoje o livre é ${brl(livre)}: ainda não cabe.`} O aviso aparece na Caixa quando você abrir o FinAI Web; na web não há notificação em segundo plano.`,
      }
    }

    case 'metas': {
      const st = goalsStatus(s, today, overview(s, today).free)
      const abertas = st.goals.filter((g) => g.goal.concluidoEm == null && g.seal !== 'Concluída')
      if (!abertas.length) {
        return { tool: 'metas()', sources: [{ label: 'Planejar › Metas', target: { kind: 'tela', tela: 'planos' } }], text: st.goals.length ? 'Todas as suas metas estão concluídas. Crie uma nova em Planejar › Metas.' : 'Você ainda não tem nenhuma meta. Crie uma em Planejar › Metas e eu acompanho o ritmo.' }
      }
      const sorted = [...abertas].sort((a, b) => SEAL_ORDER[a.seal] - SEAL_ORDER[b.seal] || a.goal.prioridade - b.goal.prioridade)
      const linha = (g: (typeof sorted)[number]): string => {
        if (g.seal === 'Contínua') return g.askCents > 0 ? `Reserva contínua · ${brl(g.goal.valorGuardadoCentavos)} guardados, ${brl(g.askCents)} por mês planejados` : `Reserva contínua · ${brl(g.goal.valorGuardadoCentavos)} guardados`
        const base = `${brl(g.goal.valorGuardadoCentavos)} de ${brl(g.goal.valorAlvoCentavos)}`
        if (g.seal === 'Não cabe' && st.conflict?.goalId === g.goal.id) return `${base} · não cabe no prazo: pede ${brl(g.askCents)} por mês`
        if (g.seal === 'Não cabe') return `${base} · o prazo já passou`
        if (g.seal === 'Sem aporte recente') return `${base} · pede ${brl(g.askCents)} por mês, sem aporte nos últimos 60 dias`
        if (g.seal === 'Abaixo do ritmo') return `${base} · pede ${brl(g.askCents)} por mês, você guardou ${brl(g.rhythm?.recentMonthlyCents ?? 0)} por mês`
        return `${base} · ${brl(g.askCents)} por mês até ${MONTHS_PT[Number(g.goal.prazo.slice(5, 7)) - 1]} de ${g.goal.prazo.slice(0, 4)}`
      }
      const emDia = sorted.filter((g) => g.seal === 'Em dia').length
      const atencao = sorted.filter((g) => g.tone === 'warn')
      const head = [
        emDia ? `${count(emDia, 'meta está em dia', 'metas estão em dia')}.` : null,
        atencao.length ? `${atencao[0].goal.nome}: ${atencao[0].seal.toLowerCase()}${atencao[0].askCents > 0 ? `, pede ${brl(atencao[0].askCents)} por mês` : ''}.` : null,
        st.conflict ? `As metas pedem ${brl(st.asksCents)} por mês e cabe guardar ${brl(st.fitsCents)}.` : null,
      ].filter(Boolean).join(' ') || `${count(sorted.length, 'meta em aberto', 'metas em aberto')}.`
      return {
        tool: 'metas()', sources: [{ label: 'Planejar › Metas', target: { kind: 'tela', tela: 'planos' } }],
        nota: 'Origem: metas e aportes registrados · ritmo: aportes dos últimos 3 meses contra o que cada meta pede · quanto cabe guardar: média dos próximos 6 meses.',
        card: { kind: 'metas', metas: sorted.slice(0, 5).map((g) => ({ id: g.goal.id, nome: g.goal.nome, progress: g.progress, seal: g.seal, tone: g.tone, linha: linha(g) })) },
        text: `${head}\n\n${sorted.slice(0, 5).map((g) => `${g.goal.nome} (${g.seal}): ${linha(g)}`).join('\n')}`,
      }
    }

    case 'gastos_que_subiram': {
      const inc = spendingIncrease(s, today)
      const mesAnterior = MONTHS_PT[Number(inc.previous.slice(5, 7)) - 1]
      const mes = MONTHS_PT[Number(inc.month.slice(5, 7)) - 1]
      const nota = inc.fechado
        ? `Origem: gastos lançados e compras de cartão pela data · período: ${mes} inteiro contra ${mesAnterior} inteiro (o mês atual começou há ${dayOf(today)} ${dayOf(today) === 1 ? 'dia' : 'dias'}) · escopo: todas as contas e cartões.`
        : `Origem: gastos lançados e compras de cartão pela data · período: dias 1 a ${inc.day} deste mês contra dias 1 a ${inc.previousDay} de ${mesAnterior} · escopo: todas as contas e cartões.`
      if (!inc.lines.length) return { tool: 'gastos_que_subiram()', sources: [], nota, text: inc.fechado ? `Não há gastos lançados em ${mes} nem em ${mesAnterior}.` : `Não há gastos lançados neste mês nem em ${mesAnterior} até o dia ${inc.day}.` }
      const top = inc.top
      let aviso: Extract<Card, { kind: 'subiram' }>['aviso'] = null
      if (top) {
        const limite = limitsOf(s, inc.month).get(top.categoria) ?? null
        aviso = { categoria: top.categoria, limiteCentavos: limite, avisoCentavos: limite != null ? Math.round(limite * CATEGORY_WATCH_PERCENT / 100) : null, ativo: !!categoryWatch(s, top.categoria) }
      }
      const comparacao = inc.fechado ? `em ${mes}, contra ${mesAnterior}` : `contra ${mesAnterior} no mesmo número de dias`
      const intro = inc.fechado ? `O mês começou agora, então comparei ${mes} inteiro com ${mesAnterior}. ` : ''
      const head = intro + (top
        ? `${top.categoria} foi o que mais subiu ${comparacao}: mais ${brl(top.diffCents)} (${count(top.nNow, 'lançamento', 'lançamentos')}, contra ${top.nBefore}).`
        : `Nenhuma categoria subiu ${comparacao}.`)
      const linhas = inc.lines.slice(0, 5)
      return {
        tool: 'gastos_que_subiram()', nota,
        sources: [{ label: 'Planejar › Orçamento', target: { kind: 'tela', tela: 'orcamento' } }],
        card: { kind: 'subiram', month: inc.month, previous: inc.previous, day: inc.day, fechado: inc.fechado, aviso, linhas: linhas.map((l) => ({ categoria: l.categoria, beforeCents: l.beforeCents, nowCents: l.nowCents, diffCents: l.diffCents, percent: increasePercent(l) })) },
        text: `${head}\n\n${linhas.map((l) => `${l.categoria}: ${brl(l.beforeCents)} → ${brl(l.nowCents)} (${l.diffCents >= 0 ? 'mais' : 'menos'} ${brl(Math.abs(l.diffCents))})`).join('\n')}`,
      }
    }

    case 'avisar_categoria': {
      const said = text(raw.categoria)
      const categoria = said ? matchCategory(said, [...new Set([...CATEGORIAS, ...s.transacoes.map((t) => t.categoria)])]) : null
      if (!categoria) throw new ArgError(said ? `Não conheço a categoria "${said}".` : 'De qual categoria? Diga, por exemplo, "avise aos 80% de Alimentação".')
      const existing = categoryWatch(s, categoria)
      if (existing) return { tool: null, sources: [{ label: 'Planejar › Orçamento', target: { kind: 'tela', tela: 'orcamento' } }], text: `Já existe um aviso para ${categoria}: quando passar de ${brl(existing.valorCentavos)} no mês.` }
      const valorDito = cents(raw.valorCentavos, false)
      const porcento = typeof raw.porcento === 'number' && raw.porcento > 0 && raw.porcento <= 200 ? Math.round(raw.porcento) : CATEGORY_WATCH_PERCENT
      const limite = limitsOf(s, ymOf(today)).get(categoria) ?? null
      if (valorDito == null && limite == null) {
        return {
          tool: null, sources: [{ label: `Definir limite de ${categoria}`, target: { kind: 'tela', tela: `limite:${categoria}` } }],
          text: `${categoria} não tem limite neste mês, então não há ${porcento}% para avisar. Defina um limite no Orçamento, ou peça com um valor: "avise quando ${categoria} passar de 400".`,
        }
      }
      const teto = valorDito ?? Math.round(limite! * porcento / 100)
      const gasto = categorySpent(s, categoria, today)
      const descricao = valorDito != null ? `Avisar quando ${categoria} passar de ${brl0(teto)} no mês` : `Avisar quando ${categoria} passar de ${porcento}% do limite (${brl0(teto)}) no mês`
      const done = await store.commit({
        id: env.turnId, tipo: 'avisar_categoria', origem: 'agente', resumo: descricao,
        run: (d) => addWatch(d, { tipo: WATCH_CATEGORY, alvo: categoria, valorCentavos: teto, descricao }),
      }, env.now)
      if (!done.applied) return { tool: null, sources: [], text: 'Esse aviso já tinha sido criado: não criei de novo.', acaoId: done.acao.id }
      return {
        tool: call('avisar_categoria', { categoria, teto: brl(teto) }), acaoId: done.acao.id,
        sources: [{ label: 'Planejar › Orçamento', target: { kind: 'tela', tela: 'orcamento' } }],
        text: `Aviso criado: ${categoria} ${valorDito != null ? `acima de ${brl(teto)}` : `aos ${porcento}% do limite (${brl(teto)})`} no mês. Hoje são ${brl(gasto)}${gasto > teto ? ', então ele já aparece em "Para você saber"' : ''}. O aviso aparece no Início, em "Para você saber", e volta a valer a cada mês.`,
      }
    }

    case 'lembrar': {
      const texto = text(raw.texto, 240)
      if (!texto) throw new ArgError('O que eu devo lembrar?')
      const done = await store.commit({ id: env.turnId, tipo: 'lembrar', origem: 'agente', resumo: `Guardar: ${texto}`, run: (d) => addMemory(d, texto, 'chat') }, env.now)
      return { tool: 'lembrar()', acaoId: done.acao.id, sources: [], text: `Guardei em "Sei sobre você": ${texto}. Um chat novo não apaga isso; você pode excluir no painel.` }
    }

    case 'desfazer': {
      const id = env.acoesDaConversa.find((a) => s.acoes.find((x) => x.id === a)?.desfeitaEm == null)
      if (!id) return { tool: null, sources: [], text: 'Não há nenhuma ação minha nesta conversa para desfazer. Lançamentos feitos pelas telas se desfazem no aviso que aparece ao salvar, ou excluindo o registro.' }
      const before = s
      const acao = await store.undo(id, env.now)
      return {
        tool: 'desfazer()', sources: [{ label: 'Ver em Hoje', target: { kind: 'tela', tela: 'hoje' } }, { label: `Ver ${dm(today)} na Agenda`, target: { kind: 'dia', date: today } }],
        text: `Desfiz: ${acao.resumo}. ${freeDelta(before, store.snapshot, today)}`,
      }
    }

    default:
      return {
        tool: null, sources: [],
        text: 'Eu consulto e registro com os seus dados, calculando aqui no aparelho. Exemplos: "quanto tenho livre?", "quanto gastei em transporte este mês?", "o que vence nos próximos 15 dias?", "posso comprar um fone de 300 em 3x?", "como estão minhas metas?", "quais gastos aumentaram?", "gastei 35,90 na farmácia", "guarde 100 na reserva", "desfaz".',
      }
  }
}

/**
 * Aplica uma proposta confirmada. A versão de cada registro é conferida dentro da transação:
 * se ele mudou depois da proposta, nada é gravado e a proposta deixa de valer.
 */
export async function applyProposal(p: Proposal, variante: string | null, env: Env): Promise<Reply> {
  const { store, today } = env
  const before = store.snapshot
  const a = p.args
  if (p.tool === 'lancar') {
    const done = await store.commit({
      id: p.id, tipo: 'lancar', origem: 'agente', resumo: p.resumo,
      run: (d) => addEntry(d, {
        tipo: a.tipo as 'Gasto' | 'Receita', data: a.data as ISODate, descricao: a.descricao as string, valorCentavos: a.valorCentavos as number,
        categoria: a.categoria as string, conta: a.conta as string, origem: 'agente',
      }),
    }, env.now)
    if (!done.applied) return { tool: null, sources: [], text: 'Esse lançamento já tinha sido registrado: não lancei de novo.', acaoId: done.acao.id }
    const t = done.result!
    return {
      tool: call('lancar', { confirmado: 'sim' }), acaoId: done.acao.id,
      sources: [{ label: `${dm(t.data)} · ${t.descricao} · ${brl(t.valorCentavos)}`, target: { kind: 'transacao', id: t.id, month: ymOf(t.data) } }, { label: `Ver ${dm(t.data)} na Agenda`, target: { kind: 'dia', date: t.data } }],
      text: `Registrado: ${p.resumo}. ${freeDelta(before, store.snapshot, today)}`,
    }
  }
  if (p.tool === 'comprar_cartao') {
    const done = await store.commit({
      id: p.id, tipo: 'comprar_cartao', origem: 'agente', resumo: p.resumo,
      run: (d) => {
        for (const alvo of p.alvos) d.expect(alvo.store, alvo.id, alvo.rev, 'A fatura deste cartão')
        return addCardPurchase(d, {
          data: a.data as ISODate, descricao: a.descricao as string, valorCentavos: a.valorCentavos as number, categoria: a.categoria as string,
          cartao: a.cartao as string, primeiroVencimento: (a.primeiroVencimento as ISODate | null) ?? undefined, parcelas: a.parcelas as number,
        })
      },
    }, env.now)
    if (!done.applied) return { tool: null, sources: [], text: 'Essa compra já tinha sido registrada: não lancei de novo.', acaoId: done.acao.id }
    const first = done.result![0]
    return {
      tool: call('comprar_cartao', { confirmado: 'sim' }), acaoId: done.acao.id,
      sources: [{ label: `Fatura ${first.fatura.referencia} · ${dm(first.fatura.vencimento)}`, target: { kind: 'fatura', id: first.fatura.id, destaque: first.itens.map((i) => i.id) } }, { label: `Ver ${dm(first.fatura.vencimento)} na Agenda`, target: { kind: 'dia', date: first.fatura.vencimento } }],
      text: `Registrado: ${p.resumo}. ${freeDelta(before, store.snapshot, today)}`,
    }
  }
  const alvo = p.alvos[0]
  const month = a.month as YM
  const scope = (variante as EditScope | null) ?? null
  if (p.tool === 'excluir_lancamento') {
    const done = await store.commit({ id: p.id, tipo: 'excluir_lancamento', origem: 'agente', resumo: p.resumo, run: (d) => deleteEntry(d, { id: alvo.id, rev: alvo.rev, month, scope }) }, env.now)
    return { tool: call('excluir_lancamento', { confirmado: 'sim' }), acaoId: done.acao.id, sources: [{ label: 'Ver em Hoje', target: { kind: 'tela', tela: 'hoje' } }], text: `Feito: ${p.resumo}. ${freeDelta(before, store.snapshot, today)}` }
  }
  if (p.tool === 'editar_lancamento') {
    const done = await store.commit({
      id: p.id, tipo: 'editar_lancamento', origem: 'agente', resumo: p.resumo,
      run: (d) => {
        const stored = d.expect<Transacao>('transacoes', alvo.id, alvo.rev, 'Esse lançamento')
        const shown = isRecurringSeries(stored) ? occurrenceFor(stored, month) ?? stored : stored
        return editEntry(d, {
          id: alvo.id, rev: alvo.rev, month, scope,
          change: { data: (a.data as ISODate | null) ?? shown.data, valorCentavos: (a.valorCentavos as number | null) ?? shown.valorCentavos, descricao: shown.descricao, categoria: (a.categoria as string | null) ?? shown.categoria, contaOrigem: shown.contaOrigem },
        })
      },
    }, env.now)
    const t = store.snapshot.transacoes.find((x) => x.id === done.result) ?? store.snapshot.transacoes.find((x) => x.id === alvo.id)
    return { tool: call('editar_lancamento', { confirmado: 'sim' }), acaoId: done.acao.id, sources: t ? [txRef(isRecurringSeries(t) ? occurrenceFor(t, month) ?? t : t)] : [], text: `Feito: ${p.resumo}. ${freeDelta(before, store.snapshot, today)}` }
  }
  return { tool: null, sources: [], text: 'Não sei aplicar essa proposta.' }
}

export { freeLine }
