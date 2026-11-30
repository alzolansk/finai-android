/**
 * Carteira (Fase 4 do iOS, regra nova do design, compartilhada com o web): contas e cartões como
 * registros, a fatura de cada compra pela data de fechamento e o saldo que entra no livre.
 *
 * O nome continua sendo a identidade (como no Android: `contaOrigem`, `Fatura.referencia`). Uma
 * conta ou cartão sem registro (backup do Android, nome digitado num lançamento, fatura importada)
 * aparece derivado: conta `corrente` e cartão com os dias lidos das faturas. Assim um backup do
 * Android abre com as contas e cartões que tinha, sem migração de dados, e os números não mudam:
 * nada derivado fica fora do livre.
 */
import { type ISODate, type YM, addMonths, ymAdd, ymAtDay, ymLength, ymOf } from './civil'
import { balanceByAccount } from './cashflow'
import { bankAccountsOf } from './backup'
import { transactionsInMonth } from './series'
import { TIPO, type Cartao, type Conta, type ContaBancaria, type Fatura, type Snapshot, type TipoContaBancaria, type Transacao } from './types'

export const nameKey = (name: string | null | undefined) => (name ?? '').trim().toLowerCase()

export const ACCOUNT_TYPES: { tipo: TipoContaBancaria; rotulo: string }[] = [
  { tipo: 'corrente', rotulo: 'Conta corrente' },
  { tipo: 'dinheiro', rotulo: 'Dinheiro' },
  { tipo: 'vale_refeicao', rotulo: 'Vale-refeição' },
  { tipo: 'investimento', rotulo: 'Investimento' },
]

export const accountTypeLabel = (tipo: TipoContaBancaria) => ACCOUNT_TYPES.find((t) => t.tipo === tipo)?.rotulo ?? 'Conta'

/** Vale-refeição e investimento ficam fora do saldo em conta e do livre (D5, D7). */
export const outsideFree = (tipo: TipoContaBancaria) => tipo === 'vale_refeicao' || tipo === 'investimento'

/** Com a lista do Android (D2), "mercado e restaurantes" é Alimentação. */
export const VR_DEFAULT_CATEGORIES = ['Alimentação']

export function newAccount(nome: string, tipo: TipoContaBancaria = 'corrente'): ContaBancaria {
  return {
    id: 0, nome: nome.trim(), tipo, categoriasPermitidas: tipo === 'vale_refeicao' ? [...VR_DEFAULT_CATEGORIES] : [],
    diaRecarga: null, valorRecargaCentavos: null, recargaId: null, rendimentoAnualBasisPoints: null, rev: 0,
  }
}

export function newCard(nome: string): Cartao {
  return { id: 0, nome: nome.trim(), diaFechamento: null, diaVencimento: null, final: null, rev: 0 }
}

// ── quais contas e cartões existem ─────────────────────────────────────

export interface Wallet {
  /** Registradas e derivadas (id 0), na ordem de uso. */
  contas: ContaBancaria[]
  cartoes: Cartao[]
}

function uniqueNames(lists: string[][]): string[] {
  const seen = new Map<string, string>()
  for (const list of lists) for (const n of list) if (n.trim() && !seen.has(nameKey(n))) seen.set(nameKey(n), n.trim())
  return [...seen.values()]
}

/** Nomes dos cartões: registrados, das faturas (a mais recente primeiro) e dos itens de fatura. */
function cardNames(s: Snapshot): string[] {
  const byDue = [...s.faturas].sort((a, b) => (a.vencimento > b.vencimento ? -1 : a.vencimento < b.vencimento ? 1 : 0)).map((f) => f.referencia)
  const items = s.transacoes.filter((t) => t.faturaId != null).map((t) => t.contaOrigem)
  return uniqueNames([s.cartoes.map((c) => c.nome), byDue, items])
}

export function wallet(s: Snapshot): Wallet {
  const cards = cardNames(s)
  const cardKeys = new Set(cards.map(nameKey))
  const accountNames = uniqueNames([s.meta.contasBancarias, bankAccountsOf(s.transacoes), s.contasBancarias.map((c) => c.nome)])
    .filter((n) => !cardKeys.has(nameKey(n)) || s.contasBancarias.some((c) => nameKey(c.nome) === nameKey(n)))
  const contas = accountNames.map((n) => s.contasBancarias.find((c) => nameKey(c.nome) === nameKey(n)) ?? newAccount(n, nameKey(n) === 'dinheiro' ? 'dinheiro' : 'corrente'))
  const cartoes = cards.map((n) => s.cartoes.find((c) => nameKey(c.nome) === nameKey(n)) ?? newCard(n))
  return { contas, cartoes }
}

export const findAccount = (s: Snapshot, name: string) => wallet(s).contas.find((c) => nameKey(c.nome) === nameKey(name)) ?? null
export const findCard = (s: Snapshot, name: string) => wallet(s).cartoes.find((c) => nameKey(c.nome) === nameKey(name)) ?? null

/** Pode pagar esta categoria? Só o vale-refeição restringe. */
export function accountAllows(conta: ContaBancaria, categoria: string): boolean {
  if (conta.tipo !== 'vale_refeicao') return true
  const allowed = conta.categoriasPermitidas.length ? conta.categoriasPermitidas : VR_DEFAULT_CATEGORIES
  return allowed.some((c) => nameKey(c) === nameKey(categoria))
}

// ── fatura de cada compra (regra do fechamento) ────────────────────────

export interface CardDays { fechamento: number | null; vencimento: number | null; /** Dias do registro (não lidos das faturas). */ informados: boolean }

const faturasOf = (s: Snapshot, card: string) => s.faturas.filter((f) => nameKey(f.referencia) === nameKey(card))

/** Os dias do cartão: os do registro; sem eles, os da fatura mais recente. */
export function cardDays(s: Snapshot, card: string): CardDays {
  const rec = s.cartoes.find((c) => nameKey(c.nome) === nameKey(card))
  if (rec?.diaFechamento && rec.diaVencimento) return { fechamento: rec.diaFechamento, vencimento: rec.diaVencimento, informados: true }
  const mine = faturasOf(s, card).sort((a, b) => (a.vencimento > b.vencimento ? -1 : 1))
  const closed = mine.find((f) => f.fechamento != null)
  return {
    fechamento: rec?.diaFechamento ?? (closed ? Number(closed.fechamento!.slice(8, 10)) : null),
    vencimento: rec?.diaVencimento ?? (mine[0] ? Number(mine[0].vencimento.slice(8, 10)) : null),
    informados: false,
  }
}

export interface CardCycle { fechamento: ISODate; vencimento: ISODate }

const dayIn = (month: YM, day: number) => ymAtDay(month, Math.min(day, ymLength(month)))

/** O ciclo que fecha no mês `month`: o vencimento é o primeiro dia de vencimento depois do fechamento. */
export function cycleClosingIn(month: YM, diaFechamento: number, diaVencimento: number): CardCycle {
  const fechamento = dayIn(month, diaFechamento)
  let vencimento = dayIn(month, diaVencimento)
  if (vencimento <= fechamento) vencimento = dayIn(ymAdd(month, 1), diaVencimento)
  return { fechamento, vencimento }
}

/**
 * A fatura de uma compra: compra até o dia do fechamento entra na fatura que fecha nele; depois
 * dele, na seguinte (mesma regra do Android em `EntryOptions.resolveCardDue`). `offset` pula
 * meses (a parcela 2 fica um ciclo depois da 1).
 */
export function cycleFor(diaFechamento: number, diaVencimento: number, purchase: ISODate, offset = 0): CardCycle {
  let month = ymOf(purchase)
  if (purchase > dayIn(month, diaFechamento)) month = ymAdd(month, 1)
  return cycleClosingIn(ymAdd(month, offset), diaFechamento, diaVencimento)
}

/** O fechamento que antecede um vencimento (para faturas gravadas sem a data de fechamento). */
export function closingBefore(due: ISODate, diaFechamento: number): ISODate {
  const month = ymOf(due)
  const same = dayIn(month, diaFechamento)
  return same < due ? same : dayIn(ymAdd(month, -1), diaFechamento)
}

function paidDues(s: Snapshot, card: string): Set<ISODate> {
  return new Set(faturasOf(s, card).filter((f) => s.contas.find((c) => c.id === f.contaId)?.status === 'pago').map((f) => f.vencimento))
}

export interface ResolvedInvoice {
  fechamento: ISODate | null
  vencimento: ISODate
  /** Calculada pelos dias informados no cartão; sem eles é sugestão pelas faturas. */
  certa: boolean
}

/**
 * Em que fatura cai uma compra feita em `purchase` (`offset`: parcelas seguintes). Fatura já paga
 * não recebe compra: vai para a próxima. Nulo quando o cartão não tem dia de vencimento conhecido.
 */
export function resolveInvoice(s: Snapshot, card: string, purchase: ISODate, offset = 0): ResolvedInvoice | null {
  const days = cardDays(s, card)
  const paid = paidDues(s, card)
  if (days.fechamento && days.vencimento) {
    // A primeira fatura não paga recebe a parcela 1; as seguintes andam um ciclo cada a partir dela.
    for (let k = 0; k < 24; k++) {
      if (paid.has(cycleFor(days.fechamento, days.vencimento, purchase, k).vencimento)) continue
      return { ...cycleFor(days.fechamento, days.vencimento, purchase, k + offset), certa: days.informados }
    }
    return null
  }
  // Sem fechamento: a fatura em aberto que vence primeiro a partir da compra, senão o mesmo dia
  // de vencimento da última, no primeiro mês possível.
  const open = faturasOf(s, card).filter((f) => f.vencimento >= purchase && !paid.has(f.vencimento)).map((f) => f.vencimento).sort()
  let first: ISODate | null = open[0] ?? null
  if (!first && days.vencimento) {
    for (let i = 0; i < 24 && !first; i++) {
      const d = dayIn(ymAdd(ymOf(purchase), i), days.vencimento)
      if (d >= purchase && !paid.has(d)) first = d
    }
  }
  if (!first) return null
  return { fechamento: null, vencimento: offset ? addMonths(first, offset) : first, certa: false }
}

// ── faturas e parcelas de um cartão ────────────────────────────────────

export type InvoiceStatus = 'paga' | 'fechada' | 'aberta' | 'futura'

export interface CardInvoice {
  /** Nula para a fatura atual ainda sem compra (só com os dias do cartão). */
  fatura: Fatura | null
  conta: Conta | null
  fechamento: ISODate | null
  vencimento: ISODate
  totalCents: number
  itens: number
  status: InvoiceStatus
  /** Fechada, não paga e com o vencimento já passado. */
  atrasada: boolean
}

/**
 * As faturas de um cartão, da mais antiga para a mais nova: pagas, fechada (a pagar), a aberta
 * (o ciclo em que uma compra de hoje entra) e as futuras previstas (parcelas já lançadas).
 */
export function cardInvoices(s: Snapshot, card: string, today: ISODate): CardInvoice[] {
  const days = cardDays(s, card)
  // A aberta é a fatura em que uma compra de hoje entraria (fatura já paga não recebe compra).
  const current = days.fechamento && days.vencimento ? resolveInvoice(s, card, today) : null
  const list: CardInvoice[] = faturasOf(s, card).map((f) => {
    const conta = s.contas.find((c) => c.id === f.contaId) ?? null
    const itens = s.transacoes.filter((t) => t.faturaId === f.id)
    const fechamento = f.fechamento ?? (days.fechamento ? closingBefore(f.vencimento, days.fechamento) : null)
    return {
      fatura: f, conta, fechamento, vencimento: f.vencimento, totalCents: itens.reduce((a, t) => a + t.valorCentavos, 0), itens: itens.length,
      status: 'futura' as InvoiceStatus, atrasada: false,
    }
  }).sort((a, b) => (a.vencimento < b.vencimento ? -1 : a.vencimento > b.vencimento ? 1 : 0))

  let open: CardInvoice | null = null
  for (const inv of list) {
    if (inv.conta?.status === 'pago') inv.status = 'paga'
    else if (inv.fechamento ? inv.fechamento < today : inv.vencimento < today) inv.status = 'fechada'
    else if (!open && (!current || inv.vencimento <= current.vencimento)) {
      inv.status = 'aberta'
      open = inv
    }
    inv.atrasada = inv.status === 'fechada' && inv.vencimento < today
  }
  if (!open && current && !list.some((i) => i.vencimento === current.vencimento)) {
    list.push({ fatura: null, conta: null, fechamento: current.fechamento, vencimento: current.vencimento, totalCents: 0, itens: 0, status: 'aberta', atrasada: false })
    list.sort((a, b) => (a.vencimento < b.vencimento ? -1 : a.vencimento > b.vencimento ? 1 : 0))
  }
  return list
}

export interface InstallmentPlan {
  compraId: string
  descricao: string
  categoria: string
  totalCents: number
  parcelas: number
  parcelaCents: number
  /** Parcelas em faturas já pagas. */
  pagas: number
  restanteCents: number
  ultimoVencimento: ISODate | null
}

const PARCEL_SUFFIX = /\s·\sparcela \d+\/\d+$/

/** Compras parceladas do cartão que ainda têm parcela em fatura não paga. */
export function cardInstallments(s: Snapshot, card: string): InstallmentPlan[] {
  const groups = new Map<string, Transacao[]>()
  for (const t of s.transacoes) {
    if (t.faturaId == null || t.compraId == null || (t.parcelasTotal ?? 1) < 2 || nameKey(t.contaOrigem) !== nameKey(card)) continue
    groups.set(t.compraId, [...(groups.get(t.compraId) ?? []), t])
  }
  const out: InstallmentPlan[] = []
  for (const [compraId, items] of groups) {
    const withInvoice = items.map((t) => {
      const f = s.faturas.find((x) => x.id === t.faturaId)
      return { t, due: f?.vencimento ?? null, paid: s.contas.find((c) => c.id === f?.contaId)?.status === 'pago' }
    }).sort((a, b) => (a.t.parcelaNumero ?? 0) - (b.t.parcelaNumero ?? 0))
    const open = withInvoice.filter((x) => !x.paid)
    if (!open.length) continue
    const first = withInvoice[0].t
    out.push({
      compraId, descricao: first.descricao.replace(PARCEL_SUFFIX, ''), categoria: first.categoria,
      totalCents: items.reduce((a, t) => a + t.valorCentavos, 0), parcelas: first.parcelasTotal ?? items.length, parcelaCents: first.valorCentavos,
      pagas: withInvoice.length - open.length, restanteCents: open.reduce((a, x) => a + x.t.valorCentavos, 0),
      ultimoVencimento: withInvoice.map((x) => x.due).filter((d): d is ISODate => d != null).sort().pop() ?? null,
    })
  }
  return out.sort((a, b) => ((a.ultimoVencimento ?? '') < (b.ultimoVencimento ?? '') ? -1 : 1))
}

// ── o que entra no livre ────────────────────────────────────────────────

/** Marca do aporte numa conta fora do livre: sai do livre como o aporte numa meta. */
export const RESERVE_TRANSFER_GOAL_ID = -1

export interface SpendableView {
  contas: Conta[]
  transacoes: Transacao[]
  dividas: Snapshot['dividas']
  /** Nomes das contas fora do livre (vale-refeição e investimento). */
  fora: Set<string>
}

/**
 * Os registros como o motor do livre deve vê-los: o que acontece dentro de uma conta fora do
 * livre não entra; transferir para ela sai do livre (como aporte); resgatar dela entra. Sem conta
 * fora do livre, devolve as mesmas listas (os números de sempre, iguais aos do Android).
 */
export function spendable(s: Snapshot): SpendableView {
  const fora = new Set(s.contasBancarias.filter((c) => outsideFree(c.tipo)).map((c) => nameKey(c.nome)))
  if (!fora.size) return { contas: s.contas, transacoes: s.transacoes, dividas: s.dividas, fora }
  const out = (name: string | null) => fora.has(nameKey(name))
  const transacoes: Transacao[] = []
  for (const t of s.transacoes) {
    if (t.faturaId != null) {
      transacoes.push(t)
      continue
    }
    if (t.tipo === TIPO.Transferencia && t.objetivoId == null) {
      const from = out(t.contaOrigem), to = out(t.contaDestino)
      if (!from && !to) transacoes.push(t)
      else if (!from && to) transacoes.push({ ...t, objetivoId: RESERVE_TRANSFER_GOAL_ID })
      else if (from && !to && t.contaDestino) {
        transacoes.push({ ...t, tipo: TIPO.Receita, extra: true, rendaPrincipal: false, contaOrigem: t.contaDestino, contaDestino: null })
      }
      continue
    }
    if (!out(t.contaOrigem)) transacoes.push(t)
  }
  const contas = s.contas.map((c) => (c.pagoCom && out(c.pagoCom) ? { ...c, pagoCom: null } : c))
  return { contas, transacoes, dividas: s.dividas, fora }
}

export interface AccountBalance { conta: ContaBancaria; cents: number; noLivre: boolean }

export interface WalletBalances {
  contas: AccountBalance[]
  /** Soma das contas que entram no livre: o "saldo em conta". */
  noLivreCents: number
  /** Investimentos (reserva) e vale-refeição, à parte. */
  reservaCents: number
  valeCents: number
  /** Conta que recebe o que não diz de onde saiu (conta paga sem `pagoCom`, parcela de dívida). */
  principal: string
}

/** Saldo de hoje de cada conta, pela mesma regra do Android (`AccountBalance.byAccount`). */
export function walletBalances(s: Snapshot, today: ISODate): WalletBalances {
  const { contas } = wallet(s)
  // A principal nunca é uma conta fora do livre: elas vêm por último na lista.
  const ordered = [...contas.filter((c) => !outsideFree(c.tipo)), ...contas.filter((c) => outsideFree(c.tipo))]
  const split = balanceByAccount(s.contas, s.transacoes, s.dividas, today, ordered.map((c) => c.nome))
  const rows = contas.map((conta) => ({
    conta, noLivre: !outsideFree(conta.tipo), cents: split.shares.find((x) => nameKey(x.account) === nameKey(conta.nome))?.cents ?? 0,
  }))
  const sum = (f: (r: AccountBalance) => boolean) => rows.filter(f).reduce((a, r) => a + r.cents, 0)
  return {
    contas: rows, noLivreCents: sum((r) => r.noLivre), reservaCents: sum((r) => r.conta.tipo === 'investimento'),
    valeCents: sum((r) => r.conta.tipo === 'vale_refeicao'), principal: split.main,
  }
}

/** Rendimento estimado de um mês, só informativo (taxa anual digitada pela pessoa). */
export function monthlyYieldCents(balanceCents: number, annualBasisPoints: number | null): number | null {
  if (!annualBasisPoints || annualBasisPoints <= 0 || balanceCents <= 0) return null
  return Math.round(balanceCents * (Math.pow(1 + annualBasisPoints / 10_000, 1 / 12) - 1))
}

// ── movimentos de uma conta ────────────────────────────────────────────

export interface AccountMovement {
  key: string
  date: ISODate
  descricao: string
  /** Com sinal, do ponto de vista desta conta. */
  cents: number
  categoria: string
  transacao: Transacao | null
  conta: Conta | null
}

/**
 * O que passou por uma conta entre `from` e `to` (lançamentos e transferências, pela ocorrência
 * do mês nas séries, e contas pagas com ela), do mais recente para o mais antigo.
 */
export function accountMovements(s: Snapshot, name: string, from: ISODate, to: ISODate, principal: string): AccountMovement[] {
  const k = nameKey(name)
  const out: AccountMovement[] = []
  for (let m = ymOf(from); m <= ymOf(to); m = ymAdd(m, 1)) {
    for (const t of transactionsInMonth(s.transacoes.filter((x) => x.faturaId == null), m)) {
      if (t.data < from || t.data > to) continue
      const origin = nameKey(t.contaOrigem) === k
      const dest = t.tipo === TIPO.Transferencia && t.objetivoId == null && nameKey(t.contaDestino) === k
      if (!origin && !dest) continue
      const cents = t.tipo === TIPO.Receita || t.tipo === TIPO.Ajuste ? t.valorCentavos : dest ? t.valorCentavos : -t.valorCentavos
      out.push({ key: `t${t.id}:${t.data}`, date: t.data, descricao: t.descricao, cents, categoria: t.tipo === TIPO.Transferencia ? 'Transferencia' : t.tipo === TIPO.Receita ? 'Receita' : t.categoria, transacao: t, conta: null })
    }
  }
  for (const c of s.contas) {
    if (c.status !== 'pago' || !c.pagoDia || c.pagoDia < from || c.pagoDia > to) continue
    if (nameKey(c.pagoCom ?? principal) !== k) continue
    out.push({ key: `c${c.id}`, date: c.pagoDia, descricao: c.nome, cents: c.tipo === 'a_receber' ? c.valorCentavos : -c.valorCentavos, categoria: c.tipo === 'a_receber' ? 'Receita' : s.faturas.some((f) => f.contaId === c.id) ? 'Fatura' : 'Conta', transacao: null, conta: c })
  }
  return out.sort((a, b) => (a.date > b.date ? -1 : a.date < b.date ? 1 : 0))
}

/** A próxima data de recarga do vale (hoje conta). */
export function nextRecharge(day: number, today: ISODate): ISODate {
  const here = dayIn(ymOf(today), day)
  return here >= today ? here : dayIn(ymAdd(ymOf(today), 1), day)
}

/** Os três argumentos do motor (`project`, `freeToSpend`…) já na visão do livre: `project(...engine(s), today, end)`. */
export function engine(s: Snapshot): readonly [Conta[], Transacao[], Snapshot['dividas']] {
  const v = spendable(s)
  return [v.contas, v.transacoes, v.dividas] as const
}
