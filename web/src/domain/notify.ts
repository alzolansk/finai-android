/**
 * Notificações locais do iPhone (Fase 10): o que avisar, quando e com que texto. Kotlin puro no
 * Android (`NotificationPlanner` + `FinanceCheckWorker`); aqui é TypeScript puro, sem Expo.
 *
 * O iPhone não garante rotina em segundo plano (seção 2 do `planning-ios.md`), então o app
 * **agenda** os próximos dias sempre que abre ou vai para o segundo plano, e troca tudo a cada vez.
 * Nenhum número é calculado aqui: vêm do motor (livre, Agenda, faturas, "Para você saber").
 *
 * Regras anti-ruído do design:
 * - só das 9h às 21h;
 * - no máximo 2 por dia fora de vencimento (vencimentos do mesmo dia viram uma notificação só);
 * - sempre com o efeito no livre;
 * - um aviso por evento por dia (`sent` guarda o que já foi entregue hoje).
 */
import { freeToSpend, monthMovements, type FreeToSpend, type Movement } from './cashflow'
import { type ISODate, addDays, dm, weekday, ymOf } from './civil'
import { avisosOf, dismissedIds, homeCoach, inboxItems, monthClosing, monthLimits, visibleInbox, type InboxItem } from './home'
import { brl0, count } from './money'
import type { Snapshot } from './types'
import { cardInvoices, engine, spendable, wallet } from './wallet'
import { metWatches } from './watches'

export type NotifyKind = 'vencimento' | 'fatura' | 'fora_do_padrao' | 'resumo'

export interface NotifyPrefs {
  vencimento: boolean
  fatura: boolean
  foraDoPadrao: boolean
  resumo: boolean
  /** Com o bloqueio ou "abrir com valores ocultos", a notificação não mostra valores. */
  ocultarValores: boolean
}

export const DEFAULT_NOTIFY_PREFS: NotifyPrefs = { vencimento: true, fatura: true, foraDoPadrao: true, resumo: true, ocultarValores: false }

export interface PlannedNotification {
  /** Identificador do agendamento: o evento e o dia (`evento@data`). */
  id: string
  /** O evento, sem o dia: é a chave do "um aviso por evento por dia". */
  event: string
  kind: NotifyKind
  date: ISODate
  /** Minutos desde a meia-noite, entre 9h e 21h. */
  minutes: number
  title: string
  subtitle: string
  body: string
  /** Rota do app que o toque abre. */
  route: string
}

export const QUIET_START = 9 * 60
export const QUIET_END = 21 * 60
export const MAX_NON_DUE_PER_DAY = 2
/** Quantos dias à frente o app agenda (o iOS guarda até 64 pendentes). */
export const PLAN_DAYS = 7

const DUE_TOMORROW_AT = 19 * 60
const DUE_TODAY_AT = 9 * 60
const INVOICE_AT = 10 * 60
const ALERT_SLOTS = [12 * 60 + 30, 18 * 60 + 30]
const SUMMARY_AT = 18 * 60
/** Aviso fora do padrão espera pelo menos isto depois de agendado (a pessoa acabou de ver o app). */
const ALERT_GAP = 120

/** Prioridade para o limite de 2 por dia: o que mexe no dinheiro antes. */
const PRIORITY: Record<string, number> = { falta: 0, fatura: 1, limite: 2, acompanhamento: 3, resumo: 4, coach: 5 }

export interface PlanInput {
  today: ISODate
  /** Minutos desde a meia-noite, agora. */
  nowMinutes: number
  prefs: NotifyPrefs
  /** Eventos já entregues: evento → último dia entregue. */
  sent?: Record<string, ISODate>
  days?: number
}

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
export const timeLabel = hhmm

function freeOf(s: Snapshot, today: ISODate): FreeToSpend | null {
  const [contas, transacoes, dividas] = engine(s)
  return freeToSpend(contas, transacoes, dividas, today, s.meta.margemCentavos)
}

/** "sobram R$ 1.220 até 6/12": o efeito no livre, em toda notificação. */
function freeLine(free: FreeToSpend | null, hide: boolean): string {
  if (!free) return 'Cadastre a renda para ver o livre até o salário.'
  if (hide) return 'O livre já conta com isso.'
  if (free.shortfall) return `Seu livre está zerado: faltam ${brl0(free.shortfall.cents)} em ${dm(free.shortfall.date)}.`
  return `Livre até ${dm(free.windowEnd)}: ${brl0(free.freeCents)}.`
}

function names(list: string[]): string {
  const short = list.map((n) => (n.length > 24 ? `${n.slice(0, 23)}…` : n))
  if (short.length <= 1) return short[0] ?? ''
  if (short.length <= 3) return `${short.slice(0, -1).join(', ')} e ${short[short.length - 1]}`
  return `${short.slice(0, 2).join(', ')} e mais ${short.length - 2}`
}

/** Saídas ainda não pagas, por dia de vencimento (contas, faturas, parcelas, fixos). */
function pendingOutflows(s: Snapshot, today: ISODate, until: ISODate): Map<ISODate, Movement[]> {
  const v = spendable(s)
  const current = ymOf(today)
  const old: Movement[] = v.contas.filter((c) => c.status !== 'pago' && c.tipo === 'a_pagar' && ymOf(c.vencimento) < current).map((c) => ({
    date: c.vencimento, descricao: c.nome, cents: -c.valorCentavos, status: 'Atrasado', balanceAfterCents: null, source: { kind: 'conta', c }, movedFrom: null,
  }))
  const out = new Map<ISODate, Movement[]>()
  for (const m of [...monthMovements(v.contas, v.transacoes, v.dividas, today, 2), ...old]) {
    if (m.cents >= 0 || ['Realizado', 'Pago', 'Recebido', 'Estimado'].includes(m.status)) continue
    if (m.source?.kind === 'lancamento' && m.source.t.id < 0) continue
    if (m.date > until) continue
    out.set(m.date, [...(out.get(m.date) ?? []), m])
  }
  return out
}

/**
 * O plano dos próximos dias. Devolve só o que fica no futuro (depois de `nowMinutes` hoje), em
 * ordem de horário, já com o limite de 2 por dia fora de vencimento.
 */
export function planNotifications(s: Snapshot, input: PlanInput): PlannedNotification[] {
  const { today, nowMinutes, prefs } = input
  const sent = input.sent ?? {}
  const hide = prefs.ocultarValores
  const days = input.days ?? PLAN_DAYS
  const until = addDays(today, days)
  const free = freeOf(s, today)
  const money = (cents: number) => (hide ? '' : brl0(cents))
  const out: (PlannedNotification & { priority: number })[] = []
  const add = (n: Omit<PlannedNotification, 'id'>, priority = 9) => {
    if (n.date < today || n.date > until) return
    if (n.date === today && n.minutes <= nowMinutes) return
    if (n.minutes < QUIET_START || n.minutes > QUIET_END) return
    if (sent[n.event] === n.date) return
    out.push({ ...n, id: `${n.event}@${n.date}`, priority })
  }

  // Vencimentos: na véspera às 19h e no dia às 9h; atrasados entram no dia de hoje (ou amanhã).
  if (prefs.vencimento) {
    const pending = pendingOutflows(s, today, until)
    const late = [...pending].filter(([d]) => d < today).flatMap(([, l]) => l)
    const groups = [...pending].filter(([d]) => d >= today)
    if (late.length) groups.unshift(['atrasadas', late])
    for (const [date, list] of groups) {
      const total = list.reduce((a, m) => a + -m.cents, 0)
      const overdue = date === 'atrasadas'
      const label = list.length === 1 ? list[0].descricao : count(list.length, 'conta', 'contas')
      const value = hide ? '' : `${brl0(total)} a pagar. `
      const listed = list.length > 1 ? `${names(list.map((m) => m.descricao))}. ` : ''
      const effect = `Já está na conta do seu livre. ${freeLine(free, hide)}`
      if (overdue) {
        const when = nowMinutes < DUE_TODAY_AT ? today : addDays(today, 1)
        add({
          event: `atrasada-${list.map((m) => m.descricao).join('+')}`, kind: 'vencimento', date: when, minutes: DUE_TODAY_AT,
          subtitle: 'Atrasada', title: list.length === 1 ? `${label} ficou para trás` : `${label} ficaram para trás`,
          body: `${value}${listed}Quanto antes pagar, menos juros. Se já pagou, é só marcar no app. ${freeLine(free, hide)}`, route: '/',
        })
        continue
      }
      const ev = `vence-${date}`
      add({
        event: ev, kind: 'vencimento', date: addDays(date, -1), minutes: DUE_TOMORROW_AT, subtitle: 'Vence amanhã',
        title: list.length === 1 ? `${label} está chegando` : `${label} vencem amanhã`, body: `${value}${listed}${effect}`, route: '/',
      })
      add({
        event: ev, kind: 'vencimento', date, minutes: DUE_TODAY_AT, subtitle: 'Vence hoje',
        title: list.length === 1 ? `${label} é hoje` : `${label} vencem hoje`, body: `${value}${listed}Pagou? Marca no app. ${freeLine(free, hide)}`, route: '/',
      })
    }
  }

  // Fatura fechada: no dia seguinte ao fechamento, com o total e o vencimento.
  if (prefs.fatura) {
    for (const card of wallet(s).cartoes) {
      for (const inv of cardInvoices(s, card.nome, today)) {
        if (inv.status !== 'aberta' || !inv.fechamento || inv.totalCents <= 0) continue
        const date = addDays(inv.fechamento, 1)
        add({
          event: `fatura-${card.nome}-${inv.vencimento}`, kind: 'fatura', date, minutes: INVOICE_AT, subtitle: 'Fatura fechada',
          title: `A fatura do ${card.nome} fechou`,
          body: `${hide ? '' : `${brl0(inv.totalCents)}, `}vence em ${dm(inv.vencimento)}. Compras de agora entram na próxima. ${freeLine(free, hide)}`,
          route: `/cartao?nome=${encodeURIComponent(card.nome)}`,
        }, PRIORITY.fatura)
      }
    }
  }

  // Fora do padrão: limite, falta prevista, novidade no gasto, aviso pedido no Intelligence.
  if (prefs.foraDoPadrao) {
    const avisos = avisosOf(s)
    const items = visibleInbox(inboxItems(s, today, {
      free, limits: monthLimits(s, today), coach: homeCoach(s.transacoes, today, dismissedIds(avisos)), closing: monthClosing(s, today),
      watches: metWatches(s, today),
    }), avisos, today).filter((i) => i.kind === 'limite' || i.kind === 'falta' || i.kind === 'coach' || i.kind === 'acompanhamento')
    const slots: { date: ISODate; minutes: number }[] = []
    for (let d = 0; d <= 1; d++) for (const m of ALERT_SLOTS) slots.push({ date: addDays(today, d), minutes: m })
    const first = slots.find((x) => x.date > today || x.minutes >= nowMinutes + ALERT_GAP)!
    for (const item of items) {
      const text = alertText(item, money, hide)
      add({ event: item.id, kind: 'fora_do_padrao', date: first.date, minutes: first.minutes, ...text, body: `${text.body} ${freeLine(free, hide)}`.trim() }, PRIORITY[item.kind] ?? 9)
    }
  }

  // Resumo de domingo às 18h: a semana que vem e o livre.
  if (prefs.resumo) {
    let sunday = today
    while (weekday(sunday) !== 0) sunday = addDays(sunday, 1)
    if (sunday === today && nowMinutes >= SUMMARY_AT) sunday = addDays(today, 7)
    if (sunday <= until) add(weeklySummary(s, today, sunday, free, hide), PRIORITY.resumo)
  }

  // Até 2 por dia fora de vencimento, pela prioridade; vencimento não entra na conta.
  const byDay = new Map<ISODate, number>()
  return out
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.priority - b.priority || a.minutes - b.minutes))
    .filter((n) => {
      if (n.kind === 'vencimento') return true
      const used = byDay.get(n.date) ?? 0
      if (used >= MAX_NON_DUE_PER_DAY) return false
      byDay.set(n.date, used + 1)
      return true
    })
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.minutes - b.minutes))
    .map(({ priority: _p, ...n }) => n)
}

function alertText(item: InboxItem, money: (c: number) => string, hide: boolean): Pick<PlannedNotification, 'title' | 'subtitle' | 'body' | 'route'> {
  switch (item.kind) {
    case 'limite': {
      const over = item.level > 0
      const category = item.title.replace(/ (atingiu o limite|perto do limite)$/, '')
      const spent = money(item.valueCents)
      return {
        subtitle: over ? 'Limite atingido' : 'Quase no limite',
        title: over ? `${category} passou do combinado` : `${category} está no fim do limite`,
        body: `${spent ? `${spent} gastos. ` : ''}${over ? 'O limite do mês já foi. Dá para segurar até o mês virar?' : 'Ainda dá tempo de fechar o mês dentro do limite.'}`,
        route: '/planejar',
      }
    }
    case 'falta':
      return { subtitle: 'Falta prevista', title: 'O saldo vai ficar negativo', body: 'Vale adiar um gasto ou rever a data de uma conta.', route: '/planejar' }
    case 'acompanhamento':
      return { subtitle: 'Você pediu para avisar', title: item.title, body: hide ? '' : item.body, route: '/planejar' }
    default:
      return { subtitle: 'Novidade no seu gasto', title: item.title, body: hide ? '' : item.body, route: '/transacoes' }
  }
}

function weeklySummary(s: Snapshot, today: ISODate, sunday: ISODate, free: FreeToSpend | null, hide: boolean): Omit<PlannedNotification, 'id'> {
  const from = addDays(sunday, 1)
  const to = addDays(sunday, 7)
  const ahead = [...pendingOutflows(s, today, to)].filter(([d]) => d >= from).flatMap(([, l]) => l)
  const total = ahead.reduce((a, m) => a + -m.cents, 0)
  const week = ahead.length === 0
    ? 'Nenhuma conta vence na semana que vem.'
    : `Na semana que vem: ${count(ahead.length, 'compromisso', 'compromissos')}${hide ? '' : ` somando ${brl0(total)}`} (${names(ahead.map((m) => m.descricao))}).`
  const perDay = free && !free.shortfall && !hide ? ` São ${brl0(free.perDayCents)} por dia.` : ''
  return {
    event: `resumo-${sunday}`, kind: 'resumo', date: sunday, minutes: SUMMARY_AT, subtitle: 'Resumo de domingo', title: 'Sua semana no FinAI',
    body: `${week} ${freeLine(free, hide)}${perDay}`, route: '/',
  }
}

/** Uma notificação de exemplo, para o botão "Testar" do Perfil (nada é alterado). */
export function sampleNotification(s: Snapshot, today: ISODate, hide: boolean): Pick<PlannedNotification, 'title' | 'subtitle' | 'body'> {
  return { subtitle: 'Teste do FinAI', title: 'As notificações estão ligadas', body: `É assim que os avisos chegam. ${freeLine(freeOf(s, today), hide)}` }
}
