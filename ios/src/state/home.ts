/**
 * O Início no app: o hook com os números (`home-model.ts`) e as ações de dispensar e mostrar de
 * novo. A dispensa vai para `meta.preservado.avisos`, no formato do Android: sai no backup e volta
 * dele, e o Android lê a mesma dispensa.
 */
import { useMemo } from 'react'

import { type ISODate } from '@domain/civil'
import { avisosOf, dismissInbox, withAvisos, type InboxItem } from '@domain/home'

import { useApp } from './app'
import { useFinance } from './finance'
import { computeHome, type Home } from './home-model'

export type { Home } from './home-model'

export function useHome(): Home {
  const f = useFinance()
  return useMemo(() => computeHome(f.snapshot, f.today, f.free, f.cards), [f])
}

/** Dispensa um aviso: não volta, a não ser que piore (conta atrasou, valor mudou mais de 20%). */
export async function dismiss(item: InboxItem, today: ISODate) {
  const { snapshot, updateMeta } = useApp.getState()
  await updateMeta({ preservado: withAvisos(snapshot, dismissInbox(avisosOf(snapshot), item, today)) })
}

/** "Mostrar os dispensados": todos voltam, menos o coach (como no Android). */
export async function restoreDismissed() {
  const { snapshot, updateMeta } = useApp.getState()
  const kept = avisosOf(snapshot).filter((a) => a.estado !== 'dispensado' || a.id.startsWith('coach:'))
  await updateMeta({ preservado: withAvisos(snapshot, kept) })
}
