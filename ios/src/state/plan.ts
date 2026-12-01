/**
 * Planejar no app (Fase 7): a lista de desejos guardada no espaço aberto (chave `desejos`, a mesma
 * do web). É uma simulação: os itens não são lançamentos e não entram no backup. As contas da
 * lista, do Fluxo e do simulador moram em `@domain/plan`.
 */
import { useEffect, useState } from 'react'

import { newId } from '@data/draft'
import type { Desejo } from '@domain/plan'

import { useApp } from './app'

const KEY = 'desejos'

export function useWishlist() {
  const space = useApp((s) => s.space)
  const version = useApp((s) => s.version)
  const [items, setItems] = useState<Desejo[]>([])
  useEffect(() => {
    let alive = true
    useApp.getState().kvGet<Desejo[]>(KEY)
      .then((list) => { if (alive) setItems(Array.isArray(list) ? list : []) })
      .catch(() => { if (alive) setItems([]) })
    return () => { alive = false }
  }, [space, version])
  const save = (next: Desejo[]) => {
    setItems(next)
    void useApp.getState().kvSet(KEY, next).catch(() => undefined)
  }
  return {
    items,
    add: (nome: string, valorCentavos: number) => save([...items, { id: newId(), nome: nome.trim() || 'Desejo', valorCentavos }]),
    remove: (id: string) => save(items.filter((d) => d.id !== id)),
    move: (id: string, by: -1 | 1) => {
      const i = items.findIndex((d) => d.id === id)
      const j = i + by
      if (i < 0 || j < 0 || j >= items.length) return
      const next = [...items]
      ;[next[i], next[j]] = [next[j], next[i]]
      save(next)
    },
  }
}
