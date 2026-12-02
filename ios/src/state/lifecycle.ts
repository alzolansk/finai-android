/**
 * O que roda quando o app abre, sai ou grava (Fase 10): troca o agendamento das notificações e
 * grava a cópia do dia do backup automático. No iPhone não há rotina garantida em segundo plano,
 * então é aqui que os próximos 7 dias de avisos ficam agendados. Fase 13: também grava o resumo
 * dos widgets, da Siri e do relógio, acerta as Atividades ao Vivo e recebe o que foi lançado no
 * Apple Watch.
 */
import { useEffect, useRef } from 'react'
import { AppState } from 'react-native'

import { todayLocal } from '@domain/civil'

import { runAutoBackup } from '@/data/auto-backup'
import { parseWatchEntries, publishGlance, watchCommand } from '@/data/ecosystem'
import { reschedule } from '@/data/notifications'
import { useApp } from '@/state/app'
import { useDevice } from '@/state/device'
import { native } from '@/native/finai'
import { useTheme } from '@/theme/theme'

const DEBOUNCE_MS = 1500

export function useBackgroundWork() {
  const status = useApp((s) => s.status)
  const version = useApp((s) => s.version)
  const loaded = useDevice((s) => s.loaded)
  const notificacoes = useDevice((s) => s.notificacoes)
  const bloqueio = useDevice((s) => s.bloqueio)
  const aoVivo = useDevice((s) => s.aoVivo)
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
    // O resumo da Siri e dos widgets vem antes: não pode esperar pelo agendamento dos avisos.
    await publishGlance(ready && space === 'pessoal' ? snapshot : null, { hidden: hideRef.current, aoVivo: dev.aoVivo }).catch(() => undefined)
    await reschedule(ready ? snapshot : null, prefs)
    if (backup && ready && dev.backupAuto) await runAutoBackup(snapshot, space)
  })

  // Ao abrir (e ao mudar uma preferência): agenda; a cópia do dia sai também.
  useEffect(() => {
    if (!loaded || status !== 'ready') return
    void run.current(true)
  }, [loaded, status, notificacoes, bloqueio, hideOnOpen, aoVivo])

  // Depois de gravar: reagenda com os números novos, sem esperar o app sair.
  useEffect(() => {
    if (!loaded || status !== 'ready') return
    const t = setTimeout(() => void run.current(false), DEBOUNCE_MS)
    return () => clearTimeout(t)
  }, [loaded, status, version])

  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'background' || st === 'active') void run.current(st === 'background')
      if (st === 'active') void takeWatch()
    })
    const watch = native?.addListener('onWatchEntry', () => void takeWatch())
    return () => {
      sub.remove()
      watch?.remove()
    }
  }, [])

  // Lançamentos confirmados no Apple Watch enquanto o app estava fechado.
  useEffect(() => {
    if (status === 'ready') void takeWatch()
  }, [status])
}

/** Grava o que veio do relógio na base pessoal, num só comando (o aviso com Desfazer aparece). */
async function takeWatch() {
  if (!native) return
  const { status, space, snapshot, commit } = useApp.getState()
  if (status !== 'ready' || space !== 'pessoal') return
  const entries = parseWatchEntries(native.takeWatchEntries(), todayLocal())
  if (!entries.length) return
  await commit({ ...watchCommand(entries, snapshot, todayLocal()), origem: 'tela' }).catch(() => undefined)
}
