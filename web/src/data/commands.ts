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
  deleteFrom, deleteOnly, editFrom, editOnly, editSingle, isRecurringSeries, laterSegments, type EditScope, type EntryChange,
} from '../domain/series'
import {
  ADJUSTMENT_LABEL, ADJUSTMENT_ORIGIN, DEBT_PAYMENT_CATEGORY, DEBT_PAYMENT_ORIGIN, TIPO, novaTransacao,
  type Acompanhamento, type Conta, type Divida, type Fatura, type Importacao, type Memoria, type Objetivo, type Orcamento, type Transacao,
} from '../domain/types'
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
  origem?: string
}

/** Lançamento comum do "+": gasto no débito/pix/dinheiro, receita ou transferência entre contas. */
export function addEntry(d: Draft, input: EntryInput): Transacao {
  need(Number.isSafeInteger(input.valorCentavos) && input.valorCentavos > 0, 'O valor precisa ser maior que zero.')
  need(isValidDate(input.data), 'A data não é válida.')
  need(input.conta.trim(), 'Escolha a conta.')
  if (input.tipo === TIPO.Transferencia) {
    need(input.contaDestino?.trim(), 'Escolha a conta de destino.')
    need(input.contaDestino!.trim().toLowerCase() !== input.conta.trim().toLowerCase(), 'A conta de destino precisa ser diferente da de origem.')
  }
  const t = d.put('transacoes', novaTransacao({
    data: input.data, descricao: input.descricao.trim() || input.categoria, valorCentavos: input.valorCentavos,
    categoria: input.tipo === TIPO.Transferencia ? 'Transferência' : input.categoria, contaOrigem: input.conta.trim(), tipo: input.tipo,
    contaDestino: input.tipo === TIPO.Transferencia ? input.contaDestino!.trim() : null, recorrente: !!input.recorrente && input.tipo !== TIPO.Transferencia,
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
  primeiroVencimento: ISODate
  parcelas: number
}

/** Compra no cartão: todas as parcelas e faturas entram juntas, ou nenhuma. */
export function addCardPurchase(d: Draft, input: CardPurchaseInput): SavedInvoice[] {
  need(input.cartao.trim(), 'Diga em qual cartão foi a compra.')
  need(Number.isInteger(input.parcelas) && input.parcelas >= 1 && input.parcelas <= 120, 'O número de parcelas precisa ficar entre 1 e 120.')
  need(Number.isSafeInteger(input.valorCentavos) && input.valorCentavos >= input.parcelas, 'O valor precisa ser maior que zero.')
  need(isValidDate(input.data) && isValidDate(input.primeiroVencimento), 'A data não é válida.')
  need(input.primeiroVencimento >= input.data, 'A primeira fatura não pode vencer antes da compra.')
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
    out.push(saveInvoice(d, input.cartao, addMonths(input.primeiroVencimento, i), null, [item]))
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

/** Pagar (ou receber) hoje: o dinheiro sai no dia do pagamento, não no vencimento. */
export function payBill(d: Draft, contaId: number, today: ISODate, expectedRev?: number | null): Conta {
  const conta = d.expect<Conta>('contas', contaId, expectedRev, 'Essa conta')
  need(conta.status !== 'pago', 'Essa conta já está paga.')
  return d.put('contas', { ...conta, status: 'pago', pagoEm: d.now, pagoDia: today })
}

export function reopenBill(d: Draft, contaId: number, expectedRev?: number | null): Conta {
  const conta = d.expect<Conta>('contas', contaId, expectedRev, 'Essa conta')
  need(conta.status === 'pago', 'Essa conta não está paga.')
  return d.put('contas', { ...conta, status: 'pendente', pagoEm: null, pagoDia: null })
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

export function saveGoal(d: Draft, input: { id?: number; nome: string; valorAlvoCentavos: number; prazo: ISODate; rev?: number | null }): Objetivo {
  need(input.nome.trim(), 'Dê um nome à meta.')
  need(Number.isSafeInteger(input.valorAlvoCentavos) && input.valorAlvoCentavos > 0, 'O valor alvo precisa ser maior que zero.')
  need(isValidDate(input.prazo), 'O prazo não é uma data válida.')
  if (input.id) {
    const goal = d.expect<Objetivo>('objetivos', input.id, input.rev, 'Essa meta')
    return d.put('objetivos', { ...goal, nome: input.nome.trim(), valorAlvoCentavos: input.valorAlvoCentavos, prazo: input.prazo })
  }
  return d.put('objetivos', {
    id: 0, tipo: 'meta', nome: input.nome.trim(), valorAlvoCentavos: input.valorAlvoCentavos, valorGuardadoCentavos: 0, prazo: input.prazo,
    prioridade: d.s.objetivos.length + 1, descricao: '', concluidoEm: null, aporteMensalCentavos: 0, rev: 0,
  })
}

export function saveLimit(d: Draft, categoria: string, mes: YM, limiteCentavos: number): Orcamento {
  need(Number.isSafeInteger(limiteCentavos) && limiteCentavos > 0, 'O limite precisa ser maior que zero.')
  return d.put<Orcamento>('orcamentos', { id: `${categoria}|${mes}`, categoria, mesReferencia: mes, limiteMensalCentavos: limiteCentavos, rev: 0 })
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
