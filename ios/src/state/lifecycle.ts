/**
 * O que roda quando o app abre, sai ou grava (Fase 10): troca o agendamento das notificações e
 * grava a cópia do dia do backup automático. No iPhone não há rotina garantida em segundo plano,
 * então é aqui que os próximos 7 dias de avisos ficam agendados.
 */
import { useEffect, useRef } from 'react'
import { AppState } from 'react-native'

import { runAutoBackup } from '@/data/auto-backup'
import { reschedule } from '@/data/notifications'
import { useApp } from '@/state/app'
import { useDevice } from '@/state/device'
import { useTheme } from '@/theme/theme'

const DEBOUNCE_MS = 1500

export function useBackgroundWork() {
  const status = useApp((s) => s.status)
  const version = useApp((s) => s.version)
  const loaded = useDevice((s) => s.loaded)
  const notificacoes = useDevice((s) => s.notificacoes)
  const bloqueio = useDevice((s) => s.bloqueio)
  const { hideOnOpen } = useTheme()
  const hideRef = useRef(false)
  useEffect(() => { hideRef.current = bloqueio || hideOnOpen }, [bloqueio, hideOnOpen])

  const run = useRef(async (backup: boolean) => {
    const { snapshot, space, status: st } = useApp.getState()
    const dev = useDevice.getState()
    const ready = st === 'ready'
    const choices = dev.notificacoes
    const prefs = ready && space === 'pessoal' && choices.ligadas
      ? { vencimento: choices.vencimento, fatura: choices.fatura, foraDoPadrao: choices.foraDoPadrao, resumo: choices.resumo, ocultarValores: hideRef.current }
      : null
    await reschedule(ready ? snapshot : null, prefs)
    if (backup && ready && dev.backupAuto) await runAutoBackup(snapshot, space)
  })

  // Ao abrir (e ao mudar uma preferência): agenda; a cópia do dia sai também.
  useEffect(() => {
    if (!loaded || status !== 'ready') return
    void run.current(true)
  }, [loaded, status, notificacoes, bloqueio, hideOnOpen])

  // Depois de gravar: reagenda com os números novos, sem esperar o app sair.
  useEffect(() => {
    if (!loaded || status !== 'ready') return
    const t = setTimeout(() => void run.current(false), DEBOUNCE_MS)
    return () => clearTimeout(t)
  }, [loaded, status, version])

  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'background' || st === 'active') void run.current(st === 'background')
    })
    return () => sub.remove()
  }, [])
}
