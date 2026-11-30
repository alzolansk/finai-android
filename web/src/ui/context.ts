import { createContext, useContext } from 'react'
import type { Agent } from '../agent/agent'
import type { ScreenContext } from '../agent/interpret'
import type { Target } from '../agent/tools'
import type { ActionSpec, Space, Store } from '../data/store'
import type { ISODate, YM } from '../domain/civil'
import type { FreeReference } from '../domain/queries'
import type { Snapshot } from '../domain/types'
import type { FilesState } from './files-state'
import type { ModalState } from './modais'

export type Tela = 'hoje' | 'agenda' | 'gastos' | 'planos' | 'arquivos' | 'caixa' | 'config'
export const TELAS: Tela[] = ['hoje', 'agenda', 'gastos', 'planos', 'arquivos', 'caixa', 'config']

export interface Toast { text: string; acaoId?: string; erro?: boolean }

export interface AppCtx {
  store: Store
  s: Snapshot
  space: Space
  today: ISODate
  tela: Tela
  go: (tela: Tela) => void
  /** Contexto selecionado, que o agente passa a conhecer. */
  ctx: ScreenContext
  setFatura: (id: number | null) => void
  agenda: { mes: YM; dia: ISODate }
  setAgenda: (dia: ISODate) => void
  /** Abre o registro de uma fonte (linha, fatura, conta, dia, meta). */
  open: (target: Target, from?: 'agente') => void
  setModal: (m: ModalState | null) => void
  agent: Agent
  agentOpen: boolean
  setAgentOpen: (open: boolean) => void
  /** Abre o agente e envia a pergunta. */
  ask: (text: string) => void
  toast: (t: Toast | null) => void
  /** Grava uma ação pelas telas; mostra o aviso com Desfazer ou o erro. */
  run: <R>(spec: Omit<ActionSpec<R>, 'id' | 'origem'> & { id?: string }, ok?: string) => Promise<R | null>
  undo: (acaoId: string) => Promise<void>
  switchSpace: (space: Space | null) => Promise<void>
  files: FilesState
  /** No celular, depois de abrir uma fonte pelo agente: o caminho de volta para a conversa. */
  voltarAgente: (() => void) | null
  refs: FreeReference[]
}

export const Ctx = createContext<AppCtx | null>(null)
export const useApp = () => {
  const v = useContext(Ctx)
  if (!v) throw new Error('fora do app')
  return v
}

