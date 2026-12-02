/**
 * Bloqueio do app (Fase 10): com ele ligado, o FinAI abre pedindo o Face ID (ou o código do
 * iPhone) e volta a pedir depois de 60 s fora. Enquanto o app não está em primeiro plano, uma
 * capa cobre a tela, para o seletor de apps não mostrar valores.
 *
 * O app nunca fecha por causa do pedido (lição de 16/11 do Android): sem senha no aparelho ou com
 * erro do sistema, abre; cancelar deixa a tela de bloqueio com o botão para tentar de novo.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AppState, StyleSheet, View } from 'react-native'

import { Button, Icon, symbol, Txt } from '@/components/base'
import { authSupport, unlock } from '@/data/auth'
import { useDevice } from '@/state/device'
import { shouldLock } from '@/state/lock'
import { useTheme } from '@/theme/theme'

const lockIcon = symbol('lock.fill', 'lock')

export function AppLock({ children }: { children: ReactNode }) {
  const { colors } = useTheme()
  const enabled = useDevice((s) => s.bloqueio)
  const loaded = useDevice((s) => s.loaded)
  const locked = useDevice((s) => s.locked)
  const [covered, setCovered] = useState(false)
  const [asking, setAsking] = useState(false)
  const [label, setLabel] = useState('Face ID')
  const [note, setNote] = useState<string | null>(null)
  const leftAt = useRef<number | null>(null)
  const busy = useRef(false)

  const ask = async () => {
    if (busy.current) return
    busy.current = true
    const support = await authSupport()
    setLabel(support.label)
    setAsking(true)
    setNote(null)
    const r = await unlock()
    setAsking(false)
    busy.current = false
    if (r === 'cancelado') setNote('Não desbloqueou. Toque para tentar de novo.')
    else useDevice.getState().setLocked(false)
  }

  // Abriu bloqueado (o bloqueio estava ligado): pede logo.
  const shouldAsk = loaded && enabled && locked
  useEffect(() => {
    if (!shouldAsk) return
    // O pedido sai fora do efeito (o diálogo do sistema não abre antes de a tela pintar).
    const t = setTimeout(() => void ask(), 0)
    return () => clearTimeout(t)
  }, [shouldAsk])

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      const device = useDevice.getState()
      if (state === 'active') {
        setCovered(false)
        if (shouldLock(device.bloqueio, leftAt.current, Date.now())) device.setLocked(true)
        leftAt.current = null
      } else {
        if (leftAt.current == null) leftAt.current = Date.now()
        if (device.bloqueio) setCovered(true)
      }
    })
    return () => sub.remove()
  }, [])

  const showLock = loaded && enabled && locked
  return (
    <View style={{ flex: 1 }}>
      {children}
      {showLock || covered || !loaded ? (
        <View style={[StyleSheet.absoluteFill, styles.cover, { backgroundColor: colors.background }]}
          accessibilityViewIsModal importantForAccessibility="yes">
          {showLock ? (
            <View style={styles.box}>
              <View style={[styles.badge, { backgroundColor: colors.irisSoft }]}><Icon name={lockIcon} size={30} color={colors.iris} /></View>
              <Txt t="title" accessibilityRole="header" style={{ textAlign: 'center' }}>FinAI bloqueado</Txt>
              <Txt t="support" color="textSecondary" style={{ textAlign: 'center' }}>
                Seus valores ficam escondidos até você desbloquear com o {label}.
              </Txt>
              {note ? <Txt t="small" color="textMuted" style={{ textAlign: 'center' }}>{note}</Txt> : null}
              <Button primary disabled={asking} label={asking ? 'Aguardando…' : `Desbloquear com ${label}`} onPress={() => void ask()} />
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  cover: { alignItems: 'center', justifyContent: 'center', padding: 24, zIndex: 100 },
  box: { width: '100%', maxWidth: 360, gap: 14, alignItems: 'stretch' },
  badge: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
})
