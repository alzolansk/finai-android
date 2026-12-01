/**
 * As abas e a ação de cada uma (o círculo ao lado da barra): Lançar em Início, Transações e
 * Intelligence; Simular compra em Planejar. A aba de onde a pessoa veio decide o que o círculo
 * abre, porque na barra nativa do iOS o círculo também é uma aba (`role="search"`).
 */
import { icons, type IconName } from '@/components/base'

export type TabAction = 'lancar' | 'simular'

export interface TabRoute { name: string; path: string; label: string; icon: IconName; action: TabAction }

export const TABS: readonly TabRoute[] = [
  { name: 'index', path: '/', label: 'Início', icon: icons.home, action: 'lancar' },
  { name: 'transacoes', path: '/transacoes', label: 'Transações', icon: icons.transactions, action: 'lancar' },
  { name: 'planejar', path: '/planejar', label: 'Planejar', icon: icons.plan, action: 'simular' },
  { name: 'intelligence', path: '/intelligence', label: 'Intelligence', icon: icons.sparkles, action: 'lancar' },
]

let last: TabRoute = TABS[0]

/** Chamado pelo layout a cada troca de rota. */
export function rememberTab(pathname: string) {
  const found = TABS.find((t) => t.path === pathname)
  if (found) last = found
}

export const lastTab = () => last
