/**
 * O rascunho de uma ação e as regras de gravar e desfazer, sem nenhum armazenamento.
 * Compartilhado pelo FinAI Web (IndexedDB, `store.ts`) e pelo FinAI iOS (SQLite,
 * `ios/src/data/store.ts`): os dois só leem o estado, chamam `runAction`/`planUndo` e gravam
 * as mudanças que voltam numa transação. Nenhuma regra de desfazer mora no armazenamento.
 * Sem APIs só de navegador: roda no Hermes do iPhone (sem `structuredClone` nem `crypto` garantidos).
 */
import type { Acao, Change, Snapshot, StoreName, Versioned } from '../domain/types'

export class ConflictError extends Error {}

type Row = Versioned & { id: number | string }

export function clone<T>(v: T): T {
  if (typeof structuredClone === 'function') return structuredClone(v)
  return JSON.parse(JSON.stringify(v)) as T
}

/** Identificador de ação e de compra. Não é segredo: só precisa não repetir. */
export function newId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string; getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto
  if (c?.randomUUID) return c.randomUUID()
  const b = new Uint8Array(16)
  if (c?.getRandomValues) c.getRandomValues(b)
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256)
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

/**
 * Cópia de trabalho de uma ação. As funções de domínio (commands.ts) leem `s` e gravam por aqui;
 * o rascunho anota o antes e o depois de cada registro e dá o id dos novos.
 */
export class Draft {
  readonly changes = new Map<string, Change>()
  constructor(public s: Snapshot, readonly now: number) {}

  private table(store: StoreName): Row[] {
    return this.s[store] as unknown as Row[]
  }

  private note(store: StoreName, key: number | string, before: unknown, after: unknown) {
    const k = `${store}:${key}`
    const prev = this.changes.get(k)
    if (prev) prev.after = after
    else this.changes.set(k, { store, key, before, after })
  }

  nextId(store: StoreName): number {
    let max = 0
    for (const r of this.table(store)) if (typeof r.id === 'number' && r.id > max) max = r.id
    return max + 1
  }

  get<T extends Row>(store: StoreName, id: number | string): T | null {
    return (this.table(store).find((r) => r.id === id) as T | undefined) ?? null
  }

  /** Grava (cria se o id é 0 ou não existe). Devolve o registro com id e versão novos. */
  put<T extends Row>(store: StoreName, row: T): T {
    const table = this.table(store)
    const id = row.id === 0 ? this.nextId(store) : row.id
    const index = table.findIndex((r) => r.id === id)
    const before = index >= 0 ? table[index] : null
    const after = { ...row, id, rev: ++this.s.meta.seq } as T
    if (index >= 0) table[index] = after
    else table.push(after)
    this.note(store, id, before, after)
    return after
  }

  remove(store: StoreName, id: number | string) {
    const table = this.table(store)
    const index = table.findIndex((r) => r.id === id)
    if (index < 0) return
    const [before] = table.splice(index, 1)
    this.note(store, id, before, null)
  }

  /** A proposta foi feita sobre a versão `rev`; se o registro mudou depois, ela não vale mais. */
  expect<T extends Row>(store: StoreName, id: number | string, rev: number | null | undefined, what: string): T {
    const row = this.get<T>(store, id)
    if (!row) throw new ConflictError(`${what} não existe mais.`)
    if (rev != null && row.rev !== rev) throw new ConflictError(`${what} mudou depois desta proposta. Peça de novo para eu olhar o valor atual.`)
    return row
  }
}

export interface ActionSpec<R> {
  /** Chave de idempotência: reenviar a mesma ação (duplo clique, "sim" repetido) não grava de novo. */
  id: string
  tipo: string
  resumo: string
  origem: Acao['origem']
  run: (draft: Draft) => R
}

export interface Committed<R> {
  /** Falso quando a ação com este id já tinha sido gravada. */
  applied: boolean
  acao: Acao
  result: R | null
}

/** O que o armazenamento grava numa transação: os registros mudados, a ação e o meta novo. */
export interface WritePlan {
  changes: Change[]
  acao: Acao
  /** O estado depois da gravação (o mesmo objeto recebido, já alterado). */
  snapshot: Snapshot
}

/**
 * Roda a ação sobre o estado relido dentro da transação. Se a função de domínio lança erro,
 * o erro sobe e o armazenamento não grava nada. `fresh` é alterado no lugar.
 */
export function runAction<R>(fresh: Snapshot, spec: ActionSpec<R>, now: number): WritePlan & { result: R } {
  const draft = new Draft(fresh, now)
  const result = spec.run(draft)
  const changes = [...draft.changes.values()].map(clone)
  const acao: Acao = { id: spec.id, tipo: spec.tipo, resumo: spec.resumo, criadoEm: now, seq: ++fresh.meta.seq, origem: spec.origem, changes, desfeitaEm: null }
  fresh.acoes.push(acao)
  return { changes, acao, snapshot: fresh, result }
}

/**
 * Desfaz uma ação inteira ou nada. Se um registro foi mudado depois dela, recusa em vez de
 * sobrescrever. Exceção deliberada: o total de uma fatura é derivado dos itens, então a conta
 * da fatura é recalculada (outra compra pode ter entrado nela depois).
 * Devolve `null` quando a ação já estava desfeita (nada a gravar).
 */
export function planUndo(fresh: Snapshot, acaoId: string, now: number): WritePlan | null {
  const acao = fresh.acoes.find((a) => a.id === acaoId)
  if (!acao) throw new ConflictError('Essa ação não está mais no histórico.')
  if (acao.desfeitaEm != null) return null
  const invoiceContas = new Set<number | string>()
  for (const c of acao.changes) {
    const row = (c.after ?? c.before) as { id: number; contaId?: number; faturaId?: number | null }
    if (c.store === 'faturas') invoiceContas.add(row.contaId as number)
    if (c.store === 'transacoes' && row.faturaId != null) {
      const f = fresh.faturas.find((x) => x.id === row.faturaId)
      if (f) invoiceContas.add(f.contaId)
    }
  }
  for (const contaId of invoiceContas) {
    if (fresh.contas.find((c) => c.id === contaId)?.status === 'pago') {
      throw new ConflictError('Essa fatura já foi marcada como paga. Reabra o pagamento na Agenda para desfazer.')
    }
  }
  const draft = new Draft(fresh, now)
  const isInvoiceConta = (c: Change) => c.store === 'contas' && invoiceContas.has(c.key)
  // Primeiro confere tudo; só depois grava.
  for (const c of acao.changes) {
    if (isInvoiceConta(c) || c.store === 'faturas') continue
    const current = draft.get(c.store, c.key)
    const after = c.after as Versioned | null
    if ((after === null) !== (current === null) || (after && current && after.rev !== current.rev)) {
      throw new ConflictError('Um dos registros desta ação foi alterado depois dela. Desfazer agora apagaria essa alteração; corrija pelo próprio registro.')
    }
  }
  for (const c of acao.changes) {
    if (isInvoiceConta(c) || c.store === 'faturas') continue
    if (c.before === null) draft.remove(c.store, c.key)
    else draft.put(c.store, c.before as never)
  }
  // Faturas: some se a ação a criou e ela ficou vazia; senão o total volta a ser a soma dos itens.
  for (const c of acao.changes) {
    if (c.store !== 'faturas') continue
    const fatura = (c.after ?? c.before) as { id: number; contaId: number }
    const items = draft.s.transacoes.filter((t) => t.faturaId === fatura.id)
    if (c.before === null && items.length === 0) {
      draft.remove('faturas', fatura.id)
      // A conta só some junto se foi esta ação que a criou; uma previsão anterior é restaurada abaixo.
      const created = acao.changes.find((x) => x.store === 'contas' && x.key === fatura.contaId)?.before === null
      if (created) {
        draft.remove('contas', fatura.contaId)
        invoiceContas.delete(fatura.contaId)
      }
    }
  }
  for (const contaId of invoiceContas) {
    const conta = draft.s.contas.find((x) => x.id === contaId)
    const fatura = draft.s.faturas.find((f) => f.contaId === contaId)
    if (!conta) continue
    if (!fatura) {
      // A ação tinha ligado uma conta prevista à fatura: ela volta a ser a previsão de antes.
      const original = acao.changes.find((c) => c.store === 'contas' && c.key === contaId)?.before
      if (original) draft.put('contas', original as never)
      continue
    }
    const total = draft.s.transacoes.filter((t) => t.faturaId === fatura.id).reduce((a, t) => a + t.valorCentavos, 0)
    if (total !== conta.valorCentavos) draft.put('contas', { ...conta, valorCentavos: total })
  }
  const done: Acao = { ...acao, desfeitaEm: now }
  fresh.acoes = fresh.acoes.map((a) => (a.id === acaoId ? done : a))
  return { changes: [...draft.changes.values()].map(clone), acao: done, snapshot: fresh }
}

/**
 * O estado como ficaria depois de `run`, só na memória (prévia de "o livre muda?" antes do sim).
 * Erro da função de domínio sobe: a prévia mostra o mesmo erro que a gravação daria.
 */
export function preview(s: Snapshot, now: number, run: (d: Draft) => unknown): Snapshot {
  const copy = clone(s)
  run(new Draft(copy, now))
  return copy
}

/** Base sem nenhum registro financeiro (primeiro acesso). */
export const STORES: StoreName[] = [
  'transacoes', 'contas', 'faturas', 'objetivos', 'dividas', 'orcamentos', 'assinaturas', 'memoria', 'regras', 'acompanhamentos', 'importacoes',
  'contasBancarias', 'cartoes',
]

export function isEmptySnapshot(s: Snapshot): boolean {
  return STORES.every((n) => (s[n] as unknown[]).length === 0)
}
