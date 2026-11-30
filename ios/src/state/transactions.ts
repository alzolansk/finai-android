/**
 * Os filtros de Transações, divididos entre a aba (busca e período) e a folha Filtros (tipo,
 * conta, categoria). Só estado de tela: a lista sai de `@domain/transactions`.
 */
import { create } from 'zustand'

import { EMPTY_FILTER, type TxFilter } from '@domain/transactions'

interface FilterState {
  filter: TxFilter
  set: (patch: Partial<TxFilter>) => void
  clear: () => void
}

export const useTxFilter = create<FilterState>((set) => ({
  filter: EMPTY_FILTER,
  set: (patch) => set((s) => ({ filter: { ...s.filter, ...patch } })),
  clear: () => set({ filter: EMPTY_FILTER }),
}))
