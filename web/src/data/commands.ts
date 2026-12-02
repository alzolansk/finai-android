/**
 * Comandos de domínio: as únicas funções que mudam dados financeiros. Rodam sobre o rascunho de
 * uma ação (`Draft`), dentro da transação do `Store.commit`. Tela, importação e agente chamam
 * exatamente as mesmas funções; o agente nunca grava por outro caminho.
 * Regras portadas de `data/repository/FinanceRepository.kt`.
 */
import { type ISODate, type YM, addDays, addMonths, isValidDate, ymAtDay, ymOf } from '../domain/civil'
import { debtAfterPayment, installmentInMonth } from '../domain/cashflow'
import { normalizeMerchant, type ImportItem } from '../domain/importer/analyze'
import {
  decodeOverrides, deleteFrom, deleteOnly, editFrom, editOnly, editSingle, encodeOverrides, isActiveIn, isRecurringSeries, laterSegments, occurrenceFor, startMonth,
  type EditScope, type EntryChange,
} from '../domain/series'
import {
  ADJUSTMENT_LABEL, ADJUSTMENT_ORIGIN, DEBT_PAYMENT_CATEGORY, DEBT_PAYMENT_ORIGIN, TIPO, novaTransacao,
  type Acompanhamento, type Assinatura, type Cartao, type Conta, type ContaBancaria, type Divida, type Fatura, type Importacao, type ItemMeta, type Memoria, type Objetivo,
  type Orcamento, type TipoContaBancaria, type Transacao,
} from '../domain/types'
import {
  VR_DEFAULT_CATEGORIES, accountAllows, findAccount, findCard, nameKey, newAccount, newCard, nextRecharge, outsideFree, resolveInvoice, wallet,
} from '../domain/wallet'
import {
  currentIncome, firstIncomeCompetence, generateIncome, incomeFamily, regenerateIncome, validatePayDay, type IncomeSplit, type PayDay,
} from '../domain/income'
import { ConflictError, newId, type Draft } from './draft'

function need(cond: unknown, message: string): asserts cond {
  if (!cond) throw new Error(message)
}

/** Lembra a conta bancária usada, a mais recente primeiro. */
function touchAccount(d: Draft, name: string | null | undefined) {
  const n = (name ?? '').trim()
  if (!n) return
  const rest = d.s.meta.contasBancarias.filter((x) => x.trim().toLowerCase() !== n.toLowerCase())
  const known = d.s.meta.contasBancarias.find((x) => x.trim().toLowerCase() === n.toLowerCase())
  d.s.meta.contasBancarias = [known ?? n, ...rest]
}

// ── lançamentos ─────────────────────────────────────────────────────────

export interface EntryInput {
  tipo: 'Gasto' | 'Receita' | 'Transferencia'
  data: ISODate
  descricao: string
  valorCentavos: number
  categoria: string
  conta: string
  contaDestino?: string | null
  recorrente?: boolean
  /** Série com fim: o último mês em que se repete (só com `recorrente`). */
  recorrenteAte?: YM | null
  origem?: string
}

/** Lançamento comum do "+": gasto no débito/pix/dinheiro, receita ou transferência entre contas. */
export function addEntry(d: Draft, input: EntryInput): Transacao {
  need(Number.isSafeInteger(input.valorCentavos) && input.valorCentavos > 0, 'O valor precisa ser maior que zero.')
  need(isValidDate(input.data), 'A data não é válida.')
  need(input.conta.trim(), 'Escolha a conta.')
  if (input.recorrente && input.recorrenteAte) need(input.recorrenteAte >= ymOf(input.data), 'A repetição precisa terminar depois do primeiro mês.')
  const account = findAccount(d.s, input.conta)
  if (input.tipo === TIPO.Gasto && account && !accountAllows(account, input.categoria)) {
    throw new Error(`${account.nome} é vale-refeição: só paga ${(account.categoriasPermitidas.length ? account.categoriasPermitidas : VR_DEFAULT_CATEGORIES).join(', ')}.`)
  }
  if (input.tipo === TIPO.Transferencia) {
    need(input.contaDestino?.trim(), 'Escolha a conta de destino.')
    need(input.contaDestino!.trim().toLowerCase() !== input.conta.trim().toLowerCase(), 'A conta de destino precisa ser diferente da de origem.')
  }
  const t = d.put('transacoes', novaTransacao({
    data: input.data, descricao: input.descricao.trim() || input.categoria, valorCentavos: input.valorCentavos,
    categoria: input.tipo === TIPO.Transferencia ? 'Transferência' : input.categoria, contaOrigem: input.conta.trim(), tipo: input.tipo,
    contaDestino: input.tipo === TIPO.Transferencia ? input.contaDestino!.trim() : null, recorrente: !!input.recorrente && input.tipo !== TIPO.Transferencia,
    recorrenteAte: input.recorrente && input.recorrenteAte ? input.recorrenteAte : null,
    origem: input.origem ?? 'manual',
  }))
  touchAccount(d, input.conta)
  if (input.tipo === TIPO.Transferencia) touchAccount(d, input.contaDestino)
  return t
}

export interface SavedInvoice { fatura: Fatura; conta: Conta; criada: boolean; itens: Transacao[] }

/**
 * A conta da Agenda, a fatura e os itens entram juntos. Se já existe fatura do mesmo cartão com
 * o mesmo vencimento, os itens entram nela e o total é recalculado: nunca duas faturas para a
 * mesma cobrança. `contaPrevistaId` reaproveita uma conta lançada à mão como previsão.
 */
export function saveInvoice(d: Draft, card: string, due: ISODate, closing: ISODate | null, items: Transacao[], contaPrevistaId: number | null = null): SavedInvoice {
  const referencia = card.trim().slice(0, 60)
  need(referencia, 'Informe o cartão.')
  need(isValidDate(due), 'Informe o vencimento da fatura.')
  const existing = d.s.faturas.find((f) => f.referencia.trim().toLowerCase() === referencia.toLowerCase() && f.vencimento === due)
  if (existing) {
    const account = d.get<Conta>('contas', existing.contaId)
    need(account, 'A conta desta fatura não existe mais.')
    need(account.status !== 'pago', 'Esta fatura já foi paga. Escolha uma fatura em aberto.')
    const saved = items.map((it) => d.put('transacoes', { ...it, id: 0, faturaId: existing.id, contaOrigem: referencia }))
    const total = d.s.transacoes.filter((t) => t.faturaId === existing.id).reduce((a, t) => a + t.valorCentavos, 0)
    const conta = d.put('contas', { ...account, valorCentavos: total })
    return { fatura: existing, conta, criada: false, itens: saved }
  }
  const total = items.reduce((a, t) => a + t.valorCentavos, 0)
  let conta: Conta
  const prevista = contaPrevistaId != null ? d.get<Conta>('contas', contaPrevistaId) : null
  if (prevista) {
    need(prevista.status !== 'pago' && !d.s.faturas.some((f) => f.contaId === prevista.id), 'A conta prevista escolhida já foi paga ou já é uma fatura.')
    conta = d.put('contas', { ...prevista, nome: `Fatura ${referencia}`, valorCentavos: total, vencimento: due })
  } else {
    conta = d.put('contas', {
      id: 0, nome: `Fatura ${referencia}`, valorCentavos: total, vencimento: due, status: 'pendente', tipo: 'a_pagar', recorrente: false,
      pagoEm: null, pagoDia: null, rev: 0,
    })
  }
  const fatura = d.put<Fatura>('faturas', { id: 0, contaId: conta.id, referencia, fechamento: closing, vencimento: due, rev: 0 })
  const saved = items.map((it) => d.put('transacoes', { ...it, id: 0, faturaId: fatura.id, contaOrigem: referencia }))
  return { fatura, conta, criada: true, itens: saved }
}

export interface CardPurchaseInput {
  data: ISODate
  descricao: string
  valorCentavos: number
  categoria: string
  cartao: string
  /**
   * Vencimento da primeira fatura. Sem ele, cada parcela cai na fatura que o fechamento do
   * cartão indica (`resolveInvoice`): compra depois do fechamento vai para a fatura seguinte.
   */
  primeiroVencimento?: ISODate | null
  parcelas: number
}

/** Compra no cartão: todas as parcelas e faturas entram juntas, ou nenhuma. */
export function addCardPurchase(d: Draft, input: CardPurchaseInput): SavedInvoice[] {
  need(input.cartao.trim(), 'Diga em qual cartão foi a compra.')
  need(Number.isInteger(input.parcelas) && input.parcelas >= 1 && input.parcelas <= 120, 'O número de parcelas precisa ficar entre 1 e 120.')
  need(Number.isSafeInteger(input.valorCentavos) && input.valorCentavos >= input.parcelas, 'O valor precisa ser maior que zero.')
  need(isValidDate(input.data), 'A data não é válida.')
  const first = input.primeiroVencimento ?? null
  if (first != null) {
    need(isValidDate(first), 'A data não é válida.')
    need(first >= input.data, 'A primeira fatura não pode vencer antes da compra.')
  }
  // Os ciclos são decididos antes de gravar: a fatura nova de uma parcela não muda a das outras.
  const cycles = Array.from({ length: input.parcelas }, (_, i) => {
    if (first != null) return { vencimento: addMonths(first, i), fechamento: null as ISODate | null }
    const r = resolveInvoice(d.s, input.cartao, input.data, i)
    need(r, `Informe o dia de fechamento e de vencimento do ${input.cartao.trim()} (Carteira) ou o vencimento da primeira fatura.`)
    return { vencimento: r.vencimento, fechamento: r.fechamento }
  })
  const compraId = newId()
  const base = Math.trunc(input.valorCentavos / input.parcelas)
  const remainder = input.valorCentavos % input.parcelas
  const out: SavedInvoice[] = []
  for (let i = 0; i < input.parcelas; i++) {
    const item = novaTransacao({
      data: input.data, descricao: input.descricao.trim() + (input.parcelas > 1 ? ` · parcela ${i + 1}/${input.parcelas}` : ''),
      valorCentavos: base + (i < remainder ? 1 : 0), categoria: input.categoria, contaOrigem: input.cartao.trim(),
      compraId, parcelaNumero: i + 1, parcelasTotal: input.parcelas,
    })
    out.push(saveInvoice(d, input.cartao, cycles[i].vencimento, cycles[i].fechamento, [item]))
  }
  return out
}

/** Aporte: a transferência e o novo valor guardado da meta juntos. */
export function contribute(d: Draft, goalId: number, cents: number, conta: string, data: ISODate, expectedRev?: number | null): Transacao {
  need(Number.isSafeInteger(cents) && cents > 0, 'O valor precisa ser maior que zero.')
  const goal = d.expect<Objetivo>('objetivos', goalId, expectedRev, 'Essa meta')
  const t = d.put('transacoes', novaTransacao({
    data, descricao: `Aporte · ${goal.nome}`, valorCentavos: cents, categoria: 'Metas', contaOrigem: conta.trim(), tipo: TIPO.Transferencia,
    objetivoId: goal.id, contaDestino: goal.nome,
  }))
  const guardado = goal.valorGuardadoCentavos + cents
  const done = goal.valorAlvoCentavos > 0 && guardado >= goal.valorAlvoCentavos
  d.put('objetivos', { ...goal, valorGuardadoCentavos: guardado, concluidoEm: done ? goal.concluidoEm ?? d.now : null })
  touchAccount(d, conta)
  return t
}

/** Conciliação: o ajuste é um lançamento próprio, com sinal, que reancora o saldo da conta. */
export function reconcile(d: Draft, conta: string, diffCents: number, today: ISODate): Transacao {
  need(Number.isSafeInteger(diffCents) && diffCents !== 0, 'Não há diferença para ajustar.')
  return d.put('transacoes', novaTransacao({
    data: today, descricao: ADJUSTMENT_LABEL, valorCentavos: diffCents, categoria: ADJUSTMENT_LABEL, contaOrigem: conta.trim(),
    tipo: TIPO.Ajuste, origem: ADJUSTMENT_ORIGIN,
  }))
}

function recomputeInvoice(d: Draft, faturaId: number) {
  const fatura = d.get<Fatura>('faturas', faturaId)
  const conta = fatura ? d.get<Conta>('contas', fatura.contaId) : null
  if (!fatura || !conta) return
  const total = d.s.transacoes.filter((t) => t.faturaId === faturaId).reduce((a, t) => a + t.valorCentavos, 0)
  if (total !== conta.valorCentavos) d.put('contas', { ...conta, valorCentavos: total })
}

function invoiceOpenFor(d: Draft, t: Transacao, what: string) {
  if (t.faturaId == null) return
  const fatura = d.get<Fatura>('faturas', t.faturaId)
  const conta = fatura ? d.get<Conta>('contas', fatura.contaId) : null
  need(conta?.status !== 'pago', `A fatura desta compra já foi paga. Reabra o pagamento dela na Agenda para ${what}.`)
}

export interface EditInput { id: number; rev?: number | null; month?: YM; scope?: EditScope | null; change: EntryChange }

/**
 * Edição de um lançamento. Avulso grava no próprio registro (item de fatura recalcula o total e
 * continua no mesmo cartão). Recorrente pede o alcance: só esta ocorrência ou esta e as próximas.
 */
export function editEntry(d: Draft, input: EditInput): number {
  const stored = d.expect<Transacao>('transacoes', input.id, input.rev, 'Esse lançamento')
  need(stored.objetivoId == null, 'Aporte não é editado aqui: exclua e registre de novo.')
  need(stored.origem !== DEBT_PAYMENT_ORIGIN, 'Para corrigir um pagamento de parcela, exclua e pague de novo.')
  if (isRecurringSeries(stored)) {
    need(input.scope, 'Diga se a mudança vale só para esta ocorrência ou para esta e as próximas.')
    const month = input.month ?? ymOf(input.change.data)
    if (input.scope === 'so_esta') return d.put('transacoes', editOnly(stored, month, input.change)).id
    const edit = editFrom(stored, month, input.change, laterSegments(stored, month, d.s.transacoes))
    for (const x of edit.delete) d.remove('transacoes', x.id)
    if (edit.update) d.put('transacoes', edit.update)
    const inserted = edit.insert ? d.put('transacoes', edit.insert) : null
    return inserted?.id ?? edit.update?.id ?? stored.id
  }
  let updated = editSingle(stored, input.change)
  if (stored.faturaId != null) {
    updated = { ...updated, contaOrigem: stored.contaOrigem }
    if (updated.valorCentavos !== stored.valorCentavos) invoiceOpenFor(d, stored, 'mudar o valor')
  } else if (stored.tipo !== TIPO.Ajuste) need(updated.valorCentavos > 0, 'O valor precisa ser maior que zero.')
  d.put('transacoes', updated)
  if (stored.faturaId != null) recomputeInvoice(d, stored.faturaId)
  return stored.id
}

/**
 * "Tornar fixo" (sugestão de conta fixa no Início): o lançamento mais recente vira "todo mês" a
 * partir da data dele. Os meses anteriores ficam como foram lançados; os próximos entram na previsão.
 */
export function makeRecurring(d: Draft, id: number, expectedRev?: number | null): Transacao {
  const stored = d.expect<Transacao>('transacoes', id, expectedRev, 'Esse lançamento')
  need(stored.tipo === TIPO.Gasto && stored.faturaId == null && stored.compraId == null, 'Só um gasto avulso fora do cartão vira conta fixa.')
  need(!stored.recorrente, 'Esse lançamento já se repete todo mês.')
  return d.put('transacoes', { ...stored, recorrente: true })
}

/** "Lançamentos parecidos passam a usar esta categoria": a regra do estabelecimento (Android: `aprenderCategoria`). */
export function learnCategory(d: Draft, descricao: string, categoria: string) {
  // Item de compra parcelada: a regra é do lugar, sem o " · parcela 3/12".
  const key = normalizeMerchant(descricao.replace(/\s·\sparcela\s\d+\/\d+$/, ''))
  if (key.length >= 3) d.put('regras', { id: key, categoria, rev: 0 })
}

export interface RecategorizeInput { id: number; rev?: number | null; month?: YM; scope?: EditScope | null; categoria: string; aprender: boolean }

/**
 * Muda só a categoria (série com o alcance pedido, item de fatura no próprio item) e, se pedido,
 * ensina a regra para os próximos lançamentos do mesmo lugar.
 */
export function recategorize(d: Draft, input: RecategorizeInput): number {
  const stored = d.expect<Transacao>('transacoes', input.id, input.rev, 'Esse lançamento')
  need(stored.tipo === TIPO.Gasto, 'Só gasto tem categoria para mudar.')
  need(input.categoria.trim(), 'Escolha a categoria.')
  const month = input.month ?? ymOf(stored.data)
  const occ = isRecurringSeries(stored) ? occurrenceFor(stored, month) : stored
  need(occ, 'Esse mês não faz parte da recorrência.')
  const change: EntryChange = { data: occ.data, valorCentavos: occ.valorCentavos, descricao: occ.descricao, categoria: input.categoria, contaOrigem: occ.contaOrigem }
  const id = editEntry(d, { id: stored.id, rev: input.rev, month, scope: input.scope, change })
  if (input.aprender) learnCategory(d, change.descricao, input.categoria)
  return id
}

export interface DeleteInput { id: number; rev?: number | null; month?: YM; scope?: EditScope | null }

/** Exclusão: desfaz também o que o lançamento mexeu (meta, fatura, dívida). */
export function deleteEntry(d: Draft, input: DeleteInput) {
  const stored = d.expect<Transacao>('transacoes', input.id, input.rev, 'Esse lançamento')
  if (isRecurringSeries(stored)) {
    need(input.scope && input.month, 'Diga se quer excluir só esta ocorrência ou esta e as próximas.')
    if (input.scope === 'so_esta') {
      d.put('transacoes', deleteOnly(stored, input.month))
      return
    }
    const edit = deleteFrom(stored, input.month, laterSegments(stored, input.month, d.s.transacoes))
    for (const x of edit.delete) d.remove('transacoes', x.id)
    if (edit.update) d.put('transacoes', edit.update)
    return
  }
  invoiceOpenFor(d, stored, 'excluir')
  d.remove('transacoes', stored.id)
  if (stored.objetivoId != null) {
    const goal = d.get<Objetivo>('objetivos', stored.objetivoId)
    if (goal) {
      const guardado = Math.max(0, goal.valorGuardadoCentavos - stored.valorCentavos)
      d.put('objetivos', { ...goal, valorGuardadoCentavos: guardado, concluidoEm: goal.valorAlvoCentavos > 0 && guardado >= goal.valorAlvoCentavos ? goal.concluidoEm : null })
    }
  }
  if (stored.faturaId != null) {
    const left = d.s.transacoes.filter((t) => t.faturaId === stored.faturaId)
    const fatura = d.get<Fatura>('faturas', stored.faturaId)
    if (fatura && left.length === 0) {
      d.remove('faturas', fatura.id)
      d.remove('contas', fatura.contaId)
    } else recomputeInvoice(d, stored.faturaId)
  }
}

// ── contas a pagar e a receber ──────────────────────────────────────────

export interface BillInput { nome: string; valorCentavos: number; vencimento: ISODate; tipo: 'a_pagar' | 'a_receber'; recorrente?: boolean }

export function addBill(d: Draft, input: BillInput): Conta {
  need(input.nome.trim(), 'Dê um nome à conta.')
  need(Number.isSafeInteger(input.valorCentavos) && input.valorCentavos > 0, 'O valor precisa ser maior que zero.')
  need(isValidDate(input.vencimento), 'A data não é válida.')
  return d.put('contas', {
    id: 0, nome: input.nome.trim(), valorCentavos: input.valorCentavos, vencimento: input.vencimento, status: 'pendente', tipo: input.tipo,
    recorrente: !!input.recorrente, pagoEm: null, pagoDia: null, rev: 0,
  })
}

/**
 * Pagar (ou receber) hoje: o dinheiro sai no dia do pagamento, não no vencimento. `pagoCom` diz de
 * qual conta saiu (iOS/web); sem ela, o saldo por conta põe o pagamento na conta principal.
 */
export function payBill(d: Draft, contaId: number, today: ISODate, expectedRev?: number | null, pagoCom?: string | null): Conta {
  const conta = d.expect<Conta>('contas', contaId, expectedRev, 'Essa conta')
  need(conta.status !== 'pago', 'Essa conta já está paga.')
  const from = pagoCom?.trim()
  if (from) {
    const account = findAccount(d.s, from)
    need(!account || !outsideFree(account.tipo), `Pague com uma conta corrente ou dinheiro: ${from} fica fora do saldo em conta.`)
    touchAccount(d, from)
  }
  return d.put('contas', { ...conta, status: 'pago', pagoEm: d.now, pagoDia: today, ...(from ? { pagoCom: from } : {}) })
}

export function reopenBill(d: Draft, contaId: number, expectedRev?: number | null): Conta {
  const conta = d.expect<Conta>('contas', contaId, expectedRev, 'Essa conta')
  need(conta.status === 'pago', 'Essa conta não está paga.')
  const { pagoCom: _from, ...rest } = conta
  return d.put('contas', { ...rest, status: 'pendente', pagoEm: null, pagoDia: null })
}

export function editBill(d: Draft, contaId: number, patch: { valorCentavos?: number; vencimento?: ISODate; nome?: string }, expectedRev?: number | null): Conta {
  const conta = d.expect<Conta>('contas', contaId, expectedRev, 'Essa conta')
  need(!d.s.faturas.some((f) => f.contaId === conta.id) || patch.valorCentavos === undefined || patch.valorCentavos === conta.valorCentavos,
    'O valor de uma fatura é a soma das compras: altere os itens dela.')
  if (patch.valorCentavos !== undefined) need(Number.isSafeInteger(patch.valorCentavos) && patch.valorCentavos > 0, 'O valor precisa ser maior que zero.')
  if (patch.vencimento !== undefined) need(isValidDate(patch.vencimento), 'A data não é válida.')
  const next = d.put('contas', { ...conta, ...patch, nome: patch.nome?.trim() || conta.nome })
  const fatura = d.s.faturas.find((f) => f.contaId === conta.id)
  if (fatura && patch.vencimento && patch.vencimento !== fatura.vencimento) d.put('faturas', { ...fatura, vencimento: patch.vencimento })
  return next
}

export function deleteBill(d: Draft, contaId: number, expectedRev?: number | null) {
  const conta = d.expect<Conta>('contas', contaId, expectedRev, 'Essa conta')
  for (const f of d.s.faturas.filter((x) => x.contaId === conta.id)) {
    for (const t of d.s.transacoes.filter((x) => x.faturaId === f.id)) d.remove('transacoes', t.id)
    d.remove('faturas', f.id)
  }
  d.remove('contas', conta.id)
}

/** Parcela de dívida: o gasto do pagamento e a dívida andando uma parcela, juntos. */
export function payDebtInstallment(d: Draft, dividaId: number, conta: string, today: ISODate, expectedRev?: number | null): Transacao {
  const divida = d.expect<Divida>('dividas', dividaId, expectedRev, 'Essa dívida')
  const month = divida.proximoVencimento ? ymOf(divida.proximoVencimento) : ymOf(today)
  const p = installmentInMonth(divida, month, today)
  need(p, 'Essa dívida não tem parcela em aberto.')
  const t = d.put('transacoes', novaTransacao({
    data: today, descricao: `${divida.nome} · parcela${p.numero != null ? ` ${p.numero}/${p.total}` : ''}`, valorCentavos: p.valorCentavos,
    categoria: DEBT_PAYMENT_CATEGORY, contaOrigem: conta.trim(), origem: DEBT_PAYMENT_ORIGIN,
  }))
  const after = debtAfterPayment({ ...divida, valorParcelaCentavos: p.valorCentavos }, today)
  d.put('dividas', { ...after, valorParcelaCentavos: divida.valorParcelaCentavos, quitadaEm: after.parcelasRestantes === 0 ? d.now : divida.quitadaEm })
  touchAccount(d, conta)
  return t
}

// ── metas, limites, memória, acompanhamentos ────────────────────────────

export interface GoalInput {
  id?: number
  rev?: number | null
  nome: string
  /** Zero com `continua`: reserva sem valor-alvo. */
  valorAlvoCentavos: number
  prazo: ISODate
  /** Reserva contínua: sem alvo, sem conclusão; pode ter um aporte mensal planejado. */
  continua?: boolean
  aporteMensalCentavos?: number
  tipo?: string
  itens?: ItemMeta[] | null
  /**
   * Correção do quanto está guardado (o "Saldo atual" da edição no Android): troca o número sem
   * criar movimento, então o saldo das contas não muda. Para guardar dinheiro novo, é o aporte.
   */
  guardadoCentavos?: number
}

export function saveGoal(d: Draft, input: GoalInput): Objetivo {
  need(input.nome.trim(), 'Dê um nome à meta.')
  const continua = input.continua === true
  const alvo = continua ? 0 : input.valorAlvoCentavos
  need(continua || (Number.isSafeInteger(alvo) && alvo > 0), 'O valor alvo precisa ser maior que zero.')
  need(isValidDate(input.prazo), 'O prazo não é uma data válida.')
  const aporte = input.aporteMensalCentavos ?? 0
  need(Number.isSafeInteger(aporte) && aporte >= 0, 'O aporte mensal não é um valor válido.')
  const itens = input.itens === undefined ? undefined : cleanItems(input.itens)
  const guardado = input.guardadoCentavos
  need(guardado === undefined || (Number.isSafeInteger(guardado) && guardado >= 0), 'O valor guardado não é um valor válido.')
  if (input.id) {
    const goal = d.expect<Objetivo>('objetivos', input.id, input.rev, 'Essa meta')
    const saved = guardado ?? goal.valorGuardadoCentavos
    const done = !continua && saved >= alvo
    return d.put('objetivos', {
      ...goal, nome: input.nome.trim(), valorAlvoCentavos: alvo, prazo: input.prazo, aporteMensalCentavos: continua ? aporte : goal.aporteMensalCentavos,
      valorGuardadoCentavos: saved,
      tipo: input.tipo ?? (continua ? 'Reserva' : goal.tipo), concluidoEm: continua ? null : done ? goal.concluidoEm ?? d.now : null,
      ...(itens === undefined ? {} : { itens }),
    })
  }
  return d.put('objetivos', {
    id: 0, tipo: input.tipo ?? (continua ? 'Reserva' : 'meta'), nome: input.nome.trim(), valorAlvoCentavos: alvo, valorGuardadoCentavos: guardado ?? 0, prazo: input.prazo,
    prioridade: d.s.objetivos.reduce((m, o) => Math.max(m, o.prioridade), 0) + 1, descricao: '', concluidoEm: !continua && (guardado ?? 0) >= alvo ? d.now : null,
    aporteMensalCentavos: continua ? aporte : 0, itens: itens ?? null, rev: 0,
  })
}

function cleanItems(list: ItemMeta[] | null): ItemMeta[] | null {
  const out = (list ?? []).filter((i) => i.nome.trim()).map((i) => {
    need(Number.isSafeInteger(i.valorCentavos) && i.valorCentavos >= 0, `O valor de "${i.nome.trim()}" não é válido.`)
    return { id: i.id || newId(), nome: i.nome.trim().slice(0, 60), valorCentavos: i.valorCentavos, feito: i.feito === true }
  })
  return out.length ? out : null
}

/** Marca um item da meta como feito (comprado, pago) ou desfaz. */
export function toggleGoalItem(d: Draft, goalId: number, itemId: string, feito: boolean, expectedRev?: number | null): Objetivo {
  const goal = d.expect<Objetivo>('objetivos', goalId, expectedRev, 'Essa meta')
  need(goal.itens?.some((i) => i.id === itemId), 'Esse item não está mais na meta.')
  return d.put('objetivos', { ...goal, itens: goal.itens!.map((i) => (i.id === itemId ? { ...i, feito } : i)) })
}

/** Concluir ou reabrir uma meta. Reserva contínua não se conclui. */
export function completeGoal(d: Draft, goalId: number, done: boolean, expectedRev?: number | null): Objetivo {
  const goal = d.expect<Objetivo>('objetivos', goalId, expectedRev, 'Essa meta')
  need(!done || goal.valorAlvoCentavos > 0, 'Uma reserva contínua não tem conclusão.')
  return d.put('objetivos', { ...goal, concluidoEm: done ? goal.concluidoEm ?? d.now : null })
}

/** Apaga a meta. Os aportes já feitos ficam no histórico como transferências. */
export function deleteGoal(d: Draft, goalId: number, expectedRev?: number | null) {
  d.expect<Objetivo>('objetivos', goalId, expectedRev, 'Essa meta')
  d.remove('objetivos', goalId)
}

/** Troca a prioridade de duas metas (a de cima é a última a ceder quando não cabe tudo). */
export function moveGoal(d: Draft, goalId: number, by: -1 | 1) {
  const ordered = [...d.s.objetivos].filter((o) => o.concluidoEm == null).sort((a, b) => a.prioridade - b.prioridade || a.id - b.id)
  const i = ordered.findIndex((o) => o.id === goalId)
  const j = i + by
  need(i >= 0, 'Essa meta não existe mais.')
  if (j < 0 || j >= ordered.length) return
  ;[ordered[i], ordered[j]] = [ordered[j], ordered[i]]
  ordered.forEach((o, n) => { if (o.prioridade !== n + 1) d.put('objetivos', { ...o, prioridade: n + 1 }) })
}

export function saveLimit(d: Draft, categoria: string, mes: YM, limiteCentavos: number): Orcamento {
  need(Number.isSafeInteger(limiteCentavos) && limiteCentavos > 0, 'O limite precisa ser maior que zero.')
  return d.put<Orcamento>('orcamentos', { id: `${categoria}|${mes}`, categoria, mesReferencia: mes, limiteMensalCentavos: limiteCentavos, rev: 0 })
}

export function removeLimit(d: Draft, categoria: string, mes: YM) {
  need(d.get('orcamentos', `${categoria}|${mes}`), 'Essa categoria não tem limite neste mês.')
  d.remove('orcamentos', `${categoria}|${mes}`)
}

/** Repete no mês os limites de outro (o Android guarda um limite por mês). */
export function repeatLimits(d: Draft, from: YM, to: YM): number {
  const source = d.s.orcamentos.filter((o) => o.mesReferencia === from && o.limiteMensalCentavos > 0)
  need(source.length, 'Não há limites para repetir.')
  for (const o of source) if (!d.get('orcamentos', `${o.categoria}|${to}`)) saveLimit(d, o.categoria, to, o.limiteMensalCentavos)
  return source.length
}

// ── assinaturas ─────────────────────────────────────────────────────────

export function saveSubscription(d: Draft, input: { id?: number; rev?: number | null; nome: string; valorCentavos: number }): Assinatura {
  need(input.nome.trim(), 'Dê um nome à assinatura.')
  need(Number.isSafeInteger(input.valorCentavos) && input.valorCentavos > 0, 'O valor precisa ser maior que zero.')
  if (input.id) {
    const a = d.expect<Assinatura>('assinaturas', input.id, input.rev, 'Essa assinatura')
    return d.put('assinaturas', { ...a, nome: input.nome.trim(), valorCentavos: input.valorCentavos })
  }
  return d.put<Assinatura>('assinaturas', { id: 0, nome: input.nome.trim(), valorCentavos: input.valorCentavos, ultimoUso: null, status: 'ativa', rev: 0 })
}

/** "Usei hoje": o único jeito de o app saber do uso (o iPhone não informa uso de outros apps). */
export function markSubscriptionUsed(d: Draft, id: number, expectedRev?: number | null): Assinatura {
  const a = d.expect<Assinatura>('assinaturas', id, expectedRev, 'Essa assinatura')
  return d.put('assinaturas', { ...a, ultimoUso: d.now })
}

export function setSubscriptionActive(d: Draft, id: number, ativa: boolean, expectedRev?: number | null): Assinatura {
  const a = d.expect<Assinatura>('assinaturas', id, expectedRev, 'Essa assinatura')
  return d.put('assinaturas', { ...a, status: ativa ? 'ativa' : 'cancelada' })
}

export function deleteSubscription(d: Draft, id: number, expectedRev?: number | null) {
  d.expect<Assinatura>('assinaturas', id, expectedRev, 'Essa assinatura')
  d.remove('assinaturas', id)
}

// ── dívidas ─────────────────────────────────────────────────────────────

export interface DebtInput {
  id?: number
  rev?: number | null
  nome: string
  /** Com parcelas: o contrato ("24x de R$ 550, já paguei 5, vence dia 10"). */
  parcelada: boolean
  /** Valor da parcela (parcelada) ou o saldo em aberto (sem parcelas). */
  valorCentavos: number
  total: number
  pagas: number
  proximoVencimento: ISODate | null
  /** Juros ao mês em pontos-base (2,5% = 250). Zero quando não se sabe. */
  taxaBasisPoints: number
  /** Saldo devedor informado à mão numa dívida parcelada; nulo estima pelas parcelas que faltam. */
  saldoCentavos?: number | null
}

/** Porta de `DebtEntry.build`: a dívida como aparece no contrato, com restantes e saldo derivados. */
export function saveDebt(d: Draft, input: DebtInput): Divida {
  need(input.nome.trim(), 'Dê um nome à dívida.')
  need(Number.isSafeInteger(input.valorCentavos) && input.valorCentavos > 0, input.parcelada ? 'O valor da parcela precisa ser maior que zero.' : 'O saldo precisa ser maior que zero.')
  need(Number.isSafeInteger(input.taxaBasisPoints) && input.taxaBasisPoints >= 0 && input.taxaBasisPoints <= 10_000, 'Os juros precisam ficar entre 0% e 100% ao mês.')
  const initial = input.id ? d.expect<Divida>('dividas', input.id, input.rev, 'Essa dívida') : null
  const base: Divida = initial ?? {
    id: 0, nome: '', valorOriginalCentavos: 0, valorAbertoCentavos: 0, taxaJurosMensalBasisPoints: 0, parcelasRestantes: 0, valorParcelaCentavos: 0,
    parcelasTotais: 0, proximoVencimento: null, diaVencimento: null, quitadaEm: null, ajustesVencimento: '', rev: 0,
  }
  if (input.parcelada) {
    need(Number.isSafeInteger(input.total) && input.total >= 1 && input.total <= 600, 'O número de parcelas precisa ficar entre 1 e 600.')
    need(Number.isSafeInteger(input.pagas) && input.pagas >= 0 && input.pagas < input.total, 'As parcelas pagas precisam ser menos que o total.')
    need(input.proximoVencimento && isValidDate(input.proximoVencimento), 'Diga quando vence a próxima parcela.')
    const restantes = Math.max(0, input.total - input.pagas)
    const saldo = input.saldoCentavos != null && input.saldoCentavos > 0 ? input.saldoCentavos : input.valorCentavos * restantes
    const sameDate = initial?.proximoVencimento === input.proximoVencimento
    return d.put('dividas', {
      ...base, nome: input.nome.trim(),
      // Editar não reescreve o valor original: é a referência da barra de progresso.
      valorOriginalCentavos: initial && base.valorOriginalCentavos > 0 ? base.valorOriginalCentavos : Math.max(input.valorCentavos * input.total, saldo),
      valorAbertoCentavos: saldo, taxaJurosMensalBasisPoints: input.taxaBasisPoints, parcelasRestantes: restantes, parcelasTotais: input.total,
      valorParcelaCentavos: input.valorCentavos, proximoVencimento: input.proximoVencimento,
      diaVencimento: sameDate && base.diaVencimento != null ? base.diaVencimento : Number(input.proximoVencimento.slice(8, 10)),
      quitadaEm: null,
    })
  }
  return d.put('dividas', {
    ...base, nome: input.nome.trim(),
    valorOriginalCentavos: initial && base.valorOriginalCentavos >= input.valorCentavos ? base.valorOriginalCentavos : input.valorCentavos,
    valorAbertoCentavos: input.valorCentavos, taxaJurosMensalBasisPoints: input.taxaBasisPoints, parcelasRestantes: 0, parcelasTotais: 0,
    valorParcelaCentavos: 0, proximoVencimento: null, diaVencimento: null, ajustesVencimento: '', quitadaEm: null,
  })
}

/** Apaga a dívida; as parcelas futuras saem da Agenda. Pagamentos já gravados ficam como gastos. */
export function deleteDebt(d: Draft, id: number, expectedRev?: number | null) {
  d.expect<Divida>('dividas', id, expectedRev, 'Essa dívida')
  d.remove('dividas', id)
}

export function addMemory(d: Draft, texto: string, origem: string): Memoria {
  need(texto.trim(), 'Não há o que guardar.')
  return d.put<Memoria>('memoria', { id: 0, texto: texto.trim().slice(0, 240), tipo: 'preferencia', criadoEm: d.now, origem, rev: 0 })
}

export function removeMemory(d: Draft, id: number) {
  d.remove('memoria', id)
}

export function addWatch(d: Draft, input: { tipo: string; alvo: string; alvoId?: number | null; valorCentavos: number; descricao: string }): Acompanhamento {
  return d.put<Acompanhamento>('acompanhamentos', {
    id: 0, tipo: input.tipo, alvo: input.alvo, alvoId: input.alvoId ?? null, valorCentavos: input.valorCentavos, descricao: input.descricao,
    estado: 'ativo', criadoEm: d.now, ultimaAvaliacao: null, ultimoResultado: null, rev: 0,
  })
}

export function setWatchState(d: Draft, id: number, estado: string, resultado?: string | null, dia?: ISODate) {
  const a = d.get<Acompanhamento>('acompanhamentos', id)
  if (!a) throw new ConflictError('Esse acompanhamento não existe mais.')
  d.put('acompanhamentos', { ...a, estado, ultimoResultado: resultado ?? a.ultimoResultado, ultimaAvaliacao: dia ?? a.ultimaAvaliacao })
}

// ── importação de fatura ────────────────────────────────────────────────

export interface ImportInput {
  importacaoId: string
  acaoId: string
  arquivo: string
  formato: string
  conteudoChave: string
  cartao: string
  vencimento: ISODate
  fechamento: ISODate | null
  itens: ImportItem[]
  /** Conta lançada à mão como previsão desta fatura, para não contar duas vezes. */
  contaPrevistaId: number | null
}

/**
 * Confirma as linhas selecionadas: liga as compras ao vencimento, grava a origem (para o
 * "abrir a linha" e para reconhecer o mesmo conteúdo depois) e as regras de categoria pedidas.
 * A descrição original do arquivo é guardada como dado, nunca interpretada.
 */
export function importInvoice(d: Draft, input: ImportInput): { saved: SavedInvoice; importacao: Importacao } {
  const selected = input.itens.filter((i) => i.selected)
  need(selected.length > 0, 'Nenhuma linha selecionada.')
  need(selected.every((i) => i.entry.date), 'Há linha selecionada sem data.')
  const items = selected.map((i) => novaTransacao({
    data: i.entry.date as ISODate,
    descricao: i.entry.description + (i.entry.installment ? ` · parcela ${i.entry.installment.current}/${i.entry.installment.total}` : ''),
    valorCentavos: i.entry.amountCents, categoria: i.categoria, contaOrigem: input.cartao.trim(), origem: 'importado',
    parcelaNumero: i.entry.installment?.current ?? null, parcelasTotal: i.entry.installment?.total ?? null,
    importacaoId: input.importacaoId, linhaChave: i.lineKey, descricaoOriginal: i.entry.description,
  }))
  const saved = saveInvoice(d, input.cartao, input.vencimento, input.fechamento, items, input.contaPrevistaId)
  for (const i of selected) {
    if (i.remember && i.entry.amountCents > 0) {
      const key = normalizeMerchant(i.entry.description)
      if (key) d.put('regras', { id: key, categoria: i.categoria, rev: 0 })
    }
  }
  const importacao = d.put<Importacao>('importacoes', {
    id: input.importacaoId, arquivo: input.arquivo, formato: input.formato, conteudoChave: input.conteudoChave, cartao: input.cartao.trim(),
    vencimento: input.vencimento, faturaId: saved.fatura.id, contaId: saved.conta.id, criadoEm: d.now, linhas: selected.length,
    liquidoCentavos: items.reduce((a, t) => a + t.valorCentavos, 0), acaoId: input.acaoId, rev: 0,
  })
  return { saved, importacao }
}

export interface StatementInput {
  importacaoId: string
  acaoId: string
  arquivo: string
  formato: string
  conteudoChave: string
  /** A conta bancária do extrato. */
  conta: string
  itens: ImportItem[]
}

/**
 * Extrato de conta (Fase 11): cada linha marcada vira um movimento já acontecido da conta
 * (saída como gasto, entrada como receita avulsa), com a impressão digital para reconhecer a
 * reimportação. Não cria fatura nem conta da Agenda.
 */
export function importStatement(d: Draft, input: StatementInput): { itens: Transacao[]; importacao: Importacao } {
  const selected = input.itens.filter((i) => i.selected)
  need(selected.length > 0, 'Nenhuma linha selecionada.')
  need(selected.every((i) => i.entry.date), 'Há linha selecionada sem data.')
  const conta = input.conta.trim()
  need(conta, 'Escolha a conta do extrato.')
  const itens = selected.map((i) => d.put('transacoes', novaTransacao({
    data: i.entry.date as ISODate, descricao: i.entry.description, valorCentavos: Math.abs(i.entry.amountCents),
    categoria: i.entry.amountCents < 0 ? 'Renda' : i.categoria, contaOrigem: conta,
    tipo: i.entry.amountCents < 0 ? TIPO.Receita : TIPO.Gasto, extra: i.entry.amountCents < 0, origem: 'importado',
    importacaoId: input.importacaoId, linhaChave: i.lineKey, descricaoOriginal: i.entry.description,
  })))
  touchAccount(d, conta)
  for (const i of selected) {
    if (i.remember && i.entry.amountCents > 0) {
      const key = normalizeMerchant(i.entry.description)
      if (key) d.put('regras', { id: key, categoria: i.categoria, rev: 0 })
    }
  }
  const ultima = selected.map((i) => i.entry.date as ISODate).sort().pop()!
  const importacao = d.put<Importacao>('importacoes', {
    id: input.importacaoId, arquivo: input.arquivo, formato: input.formato, conteudoChave: input.conteudoChave, cartao: conta,
    vencimento: ultima, faturaId: 0, contaId: 0, criadoEm: d.now, linhas: selected.length,
    liquidoCentavos: selected.reduce((a, i) => a + i.entry.amountCents, 0), acaoId: input.acaoId, destino: 'extrato', rev: 0,
  })
  return { itens, importacao }
}

// ── carteira: contas e cartões ──────────────────────────────────────────

function nameTaken(d: Draft, name: string, except: string | null) {
  const k = nameKey(name)
  if (except != null && nameKey(except) === k) return
  const w = wallet(d.s)
  need(!w.contas.some((c) => nameKey(c.nome) === k), `Já existe uma conta chamada ${name.trim()}.`)
  need(!w.cartoes.some((c) => nameKey(c.nome) === k), `Já existe um cartão chamado ${name.trim()}.`)
}

/** Troca o nome em tudo o que o cita (o nome é a identidade, como no Android). Uma ação só: o desfazer volta tudo. */
function renameEverywhere(d: Draft, from: string, to: string, card: boolean) {
  const k = nameKey(from)
  for (const t of [...d.s.transacoes]) {
    let next = t
    if (nameKey(t.contaOrigem) === k && (t.faturaId != null) === card) next = { ...next, contaOrigem: to }
    if (!card && t.tipo === TIPO.Transferencia && t.objetivoId == null && nameKey(t.contaDestino) === k) next = { ...next, contaDestino: to }
    if (!card && t.excecoes && decodeOverrides(t.excecoes).some((o) => nameKey(o.contaOrigem) === k)) {
      next = { ...next, excecoes: encodeOverrides(decodeOverrides(t.excecoes).map((o) => (nameKey(o.contaOrigem) === k ? { ...o, contaOrigem: to } : o))) }
    }
    if (next !== t) d.put('transacoes', next)
  }
  if (card) {
    for (const f of [...d.s.faturas]) {
      if (nameKey(f.referencia) !== k) continue
      d.put('faturas', { ...f, referencia: to })
      const conta = d.get<Conta>('contas', f.contaId)
      if (conta && conta.nome.trim().toLowerCase() === `fatura ${k}`) d.put('contas', { ...conta, nome: `Fatura ${to}` })
    }
    for (const i of [...d.s.importacoes]) if (nameKey(i.cartao) === k) d.put('importacoes', { ...i, cartao: to })
  } else {
    for (const c of [...d.s.contas]) if (c.pagoCom && nameKey(c.pagoCom) === k) d.put('contas', { ...c, pagoCom: to })
    d.s.meta.contasBancarias = d.s.meta.contasBancarias.map((n) => (nameKey(n) === k ? to : n))
  }
}

/** Encerra a recarga do vale a partir da próxima data (as que já aconteceram ficam). */
function stopRecharge(d: Draft, acc: ContaBancaria, today: ISODate) {
  if (acc.recargaId == null) return
  const series = d.get<Transacao>('transacoes', acc.recargaId)
  if (!series || !isRecurringSeries(series) || acc.diaRecarga == null) return
  const month = ymOf(nextRecharge(acc.diaRecarga, today))
  if (startMonth(series) >= month) {
    deleteEntry(d, { id: series.id, scope: 'esta_e_proximas', month: startMonth(series) })
  } else if (isActiveIn(series, month)) deleteEntry(d, { id: series.id, scope: 'esta_e_proximas', month })
}

export interface AccountInput {
  /** O nome de hoje (conta registrada ou derivada); vazio para uma conta nova. */
  nomeAtual?: string | null
  rev?: number | null
  nome: string
  tipo: TipoContaBancaria
  categoriasPermitidas?: string[]
  diaRecarga?: number | null
  valorRecargaCentavos?: number | null
  rendimentoAnualBasisPoints?: number | null
}

/**
 * Cria ou edita uma conta. Renomear troca o nome nos lançamentos. Vale-refeição com recarga
 * grava a recarga como entrada recorrente na própria conta, a partir da próxima data.
 */
export function saveAccount(d: Draft, input: AccountInput, today: ISODate): ContaBancaria {
  const nome = input.nome.trim().slice(0, 40)
  need(nome, 'Dê um nome à conta.')
  const current = input.nomeAtual?.trim() ? findAccount(d.s, input.nomeAtual) : null
  need(!input.nomeAtual?.trim() || current, 'Essa conta não existe mais.')
  nameTaken(d, nome, current?.nome ?? null)
  const stored = current?.id ? d.expect<ContaBancaria>('contasBancarias', current.id, input.rev, 'Essa conta') : null
  const base = stored ?? newAccount(nome, input.tipo)
  const vr = input.tipo === 'vale_refeicao'
  const dia = vr ? input.diaRecarga ?? null : null
  const valor = vr ? input.valorRecargaCentavos ?? null : null
  need(dia == null || (Number.isInteger(dia) && dia >= 1 && dia <= 31), 'O dia da recarga precisa ficar entre 1 e 31.')
  need(valor == null || (Number.isSafeInteger(valor) && valor > 0), 'O valor da recarga precisa ser maior que zero.')
  need((dia == null) === (valor == null), 'Informe o dia e o valor da recarga, ou deixe os dois em branco.')
  const bp = input.tipo === 'investimento' ? input.rendimentoAnualBasisPoints ?? null : null
  need(bp == null || (Number.isSafeInteger(bp) && bp >= 0 && bp <= 100_000), 'O rendimento precisa ficar entre 0% e 1000% ao ano.')

  if (current && current.nome !== nome) renameEverywhere(d, current.nome, nome, false)
  let recargaId = base.recargaId
  const changedRecharge = base.diaRecarga !== dia || base.valorRecargaCentavos !== valor
  if (changedRecharge) {
    stopRecharge(d, { ...base, nome }, today)
    recargaId = null
    if (dia != null && valor != null) {
      const first = nextRecharge(dia, today)
      recargaId = d.put('transacoes', novaTransacao({
        data: first, descricao: `Recarga ${nome}`, valorCentavos: valor, categoria: 'Vale-refeição', contaOrigem: nome, tipo: TIPO.Receita,
        recorrente: true, extra: true, diaRecorrencia: dia,
      })).id
    }
  }
  const categorias = vr ? (input.categoriasPermitidas?.filter((c) => c.trim()).length ? input.categoriasPermitidas.filter((c) => c.trim()) : [...VR_DEFAULT_CATEGORIES]) : []
  const saved = d.put<ContaBancaria>('contasBancarias', {
    ...base, nome, tipo: input.tipo, categoriasPermitidas: categorias, diaRecarga: dia, valorRecargaCentavos: valor, recargaId, rendimentoAnualBasisPoints: bp,
  })
  touchAccount(d, nome)
  return saved
}

/** Apaga o registro de uma conta sem nenhum lançamento (com lançamentos, ela continuaria aparecendo). */
export function deleteAccount(d: Draft, nome: string) {
  const k = nameKey(nome)
  const used = d.s.transacoes.some((t) => (t.faturaId == null && nameKey(t.contaOrigem) === k) || nameKey(t.contaDestino) === k)
    || d.s.contas.some((c) => c.pagoCom && nameKey(c.pagoCom) === k)
  need(!used, 'Essa conta tem lançamentos. Para tirar da lista, mova ou exclua os lançamentos dela antes.')
  const rec = d.s.contasBancarias.find((c) => nameKey(c.nome) === k)
  if (rec) d.remove('contasBancarias', rec.id)
  d.s.meta.contasBancarias = d.s.meta.contasBancarias.filter((n) => nameKey(n) !== k)
}

export interface CardInput {
  nomeAtual?: string | null
  rev?: number | null
  nome: string
  diaFechamento: number | null
  diaVencimento: number | null
  final?: string | null
}

/** Cria ou edita um cartão (sem limite, D1). Renomear troca o nome nas faturas e nos itens. */
export function saveCard(d: Draft, input: CardInput): Cartao {
  const nome = input.nome.trim().slice(0, 40)
  need(nome, 'Dê um nome ao cartão.')
  const current = input.nomeAtual?.trim() ? findCard(d.s, input.nomeAtual) : null
  need(!input.nomeAtual?.trim() || current, 'Esse cartão não existe mais.')
  nameTaken(d, nome, current?.nome ?? null)
  const day = (v: number | null, what: string) => {
    need(v == null || (Number.isInteger(v) && v >= 1 && v <= 31), `O dia de ${what} precisa ficar entre 1 e 31.`)
    return v
  }
  const diaFechamento = day(input.diaFechamento, 'fechamento'), diaVencimento = day(input.diaVencimento, 'vencimento')
  need((diaFechamento == null) === (diaVencimento == null), 'Informe o dia de fechamento e o de vencimento, ou deixe os dois em branco.')
  need(diaFechamento == null || diaFechamento !== diaVencimento, 'A fatura não fecha e vence no mesmo dia.')
  const final = input.final?.trim() || null
  need(final == null || /^\d{4}$/.test(final), 'O final do cartão são os últimos 4 dígitos.')
  const stored = current?.id ? d.expect<Cartao>('cartoes', current.id, input.rev, 'Esse cartão') : null
  if (current && current.nome !== nome) renameEverywhere(d, current.nome, nome, true)
  return d.put<Cartao>('cartoes', { ...(stored ?? newCard(nome)), nome, diaFechamento, diaVencimento, final })
}

/** Apaga o registro de um cartão sem fatura. */
export function deleteCard(d: Draft, nome: string) {
  need(!d.s.faturas.some((f) => nameKey(f.referencia) === nameKey(nome)), 'Esse cartão tem faturas: ele continua na Carteira enquanto elas existirem.')
  const rec = d.s.cartoes.find((c) => nameKey(c.nome) === nameKey(nome))
  if (rec) d.remove('cartoes', rec.id)
}

// ── primeiro acesso ─────────────────────────────────────────────────────

export interface InitialSetupInput {
  /** Nome da conta bancária principal. */
  conta: string
  /** Saldo em conta hoje (pode ser zero ou negativo). */
  saldoCentavos: number | null
  /** Renda principal: valor e a data do próximo recebimento (depois de hoje). */
  rendaCentavos: number | null
  proximoRecebimento: ISODate | null
  /** Margem de segurança; sem ela fica a padrão. */
  margemCentavos?: number | null
  contas?: { nome: string; valorCentavos: number | null; dia: number | null }[]
  today: ISODate
}

/**
 * "Começar do zero": conta principal, saldo de hoje, a renda principal recorrente e as contas
 * que vencem logo. O livre sai disso pelo motor de sempre. Usado pelo web e pelo iOS.
 */
export function initialSetup(d: Draft, input: InitialSetupInput) {
  const { today } = input
  const conta = input.conta.trim() || 'Conta principal'
  touchAccount(d, conta)
  if (input.margemCentavos != null) {
    need(Number.isSafeInteger(input.margemCentavos) && input.margemCentavos >= 0, 'A margem de segurança não pode ser negativa.')
    d.s.meta.margemCentavos = input.margemCentavos
  }
  if (input.saldoCentavos) {
    need(Number.isSafeInteger(input.saldoCentavos), 'O saldo não é um valor válido.')
    d.put('transacoes', novaTransacao({
      data: today, descricao: 'Saldo inicial', valorCentavos: input.saldoCentavos, categoria: 'Renda', contaOrigem: conta, tipo: TIPO.Receita, extra: true,
    }))
  }
  if (input.rendaCentavos && input.rendaCentavos > 0) {
    const prox = input.proximoRecebimento
    need(prox && isValidDate(prox) && prox > today, 'Informe a data do próximo recebimento (depois de hoje).')
    d.put('transacoes', novaTransacao({
      data: prox, descricao: 'Salário', valorCentavos: input.rendaCentavos, categoria: 'Renda', contaOrigem: conta, tipo: TIPO.Receita,
      recorrente: true, rendaPrincipal: true, diaRecorrencia: Number(prox.slice(8, 10)),
    }))
  }
  for (const c of input.contas ?? []) {
    if (!c.nome.trim() || !c.valorCentavos) continue
    const day = Math.min(28, Math.max(1, c.dia || Number(today.slice(8, 10))))
    let due = ymAtDay(ymOf(today), day)
    if (due < today) due = ymAtDay(ymOf(addDays(ymAtDay(ymOf(today), 28), 7)), day)
    addBill(d, { nome: c.nome, valorCentavos: c.valorCentavos, vencimento: due, tipo: 'a_pagar' })
  }
  need(d.changes.size > 0, 'Preencha pelo menos o saldo ou a renda.')
}

// ── renda (Perfil › Renda, Fase 10 do iOS) ───────────────────────────────

export interface IncomeInput {
  /** Salário líquido do mês inteiro. */
  totalCents: number
  /** Sem divisão: o dia do recebimento (fixo ou N-ésimo dia útil). Com divisão, o do saldo vai em `split.balance`. */
  pay: PayDay
  split: IncomeSplit | null
  conta: string
  descricao?: string | null
  today: ISODate
}

/**
 * Cria ou troca a renda principal (porta do `IncomePlanner` do Android, com o dia útil). Com renda
 * já cadastrada, regenera sem tocar no que já foi recebido; sem ela, cria a série a partir do
 * próximo recebimento.
 */
export function saveIncome(d: Draft, input: IncomeInput): { inseridas: number; alteradas: number } {
  need(Number.isSafeInteger(input.totalCents) && input.totalCents > 0, 'O salário precisa ser maior que zero.')
  const payError = validatePayDay(input.split ? input.split.balance : input.pay)
  need(!payError, payError ?? '')
  if (input.split) need(input.split.advanceDay >= 1 && input.split.advanceDay <= 31, 'O dia do adiantamento vai de 1 a 31.')
  const conta = input.conta.trim()
  need(conta, 'Escolha a conta onde a renda cai.')
  touchAccount(d, conta)
  const rows = incomeFamily(d.s.transacoes)
  const descricao = input.descricao?.trim()
  if (!rows.length) {
    const template = novaTransacao({
      data: input.today, descricao: descricao || 'Salário', valorCentavos: input.totalCents, categoria: 'Renda', contaOrigem: conta, tipo: TIPO.Receita,
    })
    const start = firstIncomeCompetence(input.split, input.pay, input.today)
    const rowsNew = generateIncome(template, input.totalCents, input.split, start, input.pay, `renda-${newId()}`)
    for (const t of rowsNew) d.put('transacoes', t)
    return { inseridas: rowsNew.length, alteradas: 0 }
  }
  const current = currentIncome(d.s.transacoes, input.today)
  const patch = {
    contaOrigem: conta,
    ...(descricao && current && !input.split && !current.split ? { descricao } : {}),
  }
  const plan = regenerateIncome(rows, input.totalCents, input.split, input.today, input.pay, patch, () => `renda-${newId()}`)
  for (const t of plan.delete) d.remove('transacoes', t.id)
  for (const t of plan.update) d.put('transacoes', t)
  for (const t of plan.insert) d.put('transacoes', t)
  return { inseridas: plan.insert.length, alteradas: plan.update.length + plan.delete.length }
}
