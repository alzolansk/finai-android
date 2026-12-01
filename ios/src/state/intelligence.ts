/**
 * O Intelligence do iPhone (Fase 9): o agente compartilhado (`@agent/agent`, o mesmo do web) sobre
 * o SQLite do espaço aberto. Só interpreta e chama as ferramentas; números e gravações são do motor
 * e dos comandos compartilhados. A conversa fica na tabela `kv` do espaço (fora do backup); "Nova"
 * a limpa, e o que a pessoa pediu para lembrar fica em "Sei sobre você".
 */
import { useSyncExternalStore } from 'react'

import { Agent } from '@agent/agent'
import type { ScreenContext } from '@agent/interpret'
import { PROVIDER_ORDER, PROVIDER_TIMEOUT_MS } from '@agent/provider'
import type { AgentStore } from '@agent/tools'
import { todayLocal } from '@domain/civil'

import { chatProvider } from '@/data/ai-keys'
import { useApp } from '@/state/app'

/** O agente grava pelo mesmo `commit` das telas: o aviso "Desfazer" e os números se atualizam. */
const store: AgentStore = {
  get snapshot() {
    return useApp.getState().snapshot
  },
  commit: (spec) => useApp.getState().commit(spec),
  undo: (acaoId) => useApp.getState().undo(acaoId),
  kvGet: (key) => useApp.getState().kvGet(key),
  kvSet: (key, value) => useApp.getState().kvSet(key, value),
}

export const agent = new Agent(store, chatProvider, {
  // Registro pedido no chat vira o cartão com Confirmar, Editar e Cancelar (design Liquid Glass).
  confirmarLancamentos: true,
  // O roteador espera 50 s por provedor; o agente espera o roteador inteiro.
  providerTimeoutMs: PROVIDER_ORDER.length * PROVIDER_TIMEOUT_MS + 5_000,
})

export const CHAT_CONTEXT: ScreenContext = { tela: 'intelligence', faturaId: null, dia: null, mes: null }

// A conversa é do espaço aberto: relida ao abrir os dados e ao trocar de espaço.
useApp.subscribe((now, before) => {
  if (now.status === 'ready' && (before.status !== 'ready' || now.space !== before.space)) void agent.load()
})
if (useApp.getState().status === 'ready') void agent.load()

export function useAgent(): Agent {
  useSyncExternalStore(agent.subscribe, agent.getVersion)
  return agent
}

export const sendToAgent = (text: string, rotulo?: string) => agent.send(text, CHAT_CONTEXT, todayLocal(), undefined, rotulo)
