/**
 * Face ID ou código do iPhone (`expo-local-authentication`). Lição do Android (16/11): o pedido de
 * desbloqueio nunca derruba o app. Sem senha no aparelho não há como pedir, então abre; erro
 * inesperado do sistema também abre; só "Cancelar" ou falha de leitura deixam a tela de bloqueio,
 * com o botão para tentar de novo.
 */
import * as LocalAuthentication from 'expo-local-authentication'
import { Platform } from 'react-native'

export type UnlockResult = 'ok' | 'cancelado' | 'sem-senha'

export interface AuthSupport {
  /** O aparelho tem Face ID, Touch ID ou pelo menos o código. */
  available: boolean
  /** "Face ID", "Touch ID" ou "código do iPhone". */
  label: string
}

export async function authSupport(): Promise<AuthSupport> {
  if (Platform.OS === 'web') return { available: false, label: 'código do iPhone' }
  try {
    const level = await LocalAuthentication.getEnrolledLevelAsync()
    if (level === LocalAuthentication.SecurityLevel.NONE) return { available: false, label: 'código do iPhone' }
    const types = await LocalAuthentication.supportedAuthenticationTypesAsync()
    const enrolled = await LocalAuthentication.isEnrolledAsync()
    const label = !enrolled ? 'código do iPhone'
      : types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION) ? 'Face ID'
        : types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT) ? 'Touch ID' : 'código do iPhone'
    return { available: true, label }
  } catch {
    return { available: false, label: 'código do iPhone' }
  }
}

/** Pede o Face ID (com o código como alternativa). Nunca lança. */
export async function unlock(reason = 'Desbloquear o FinAI'): Promise<UnlockResult> {
  try {
    const support = await authSupport()
    if (!support.available) return 'sem-senha'
    const r = await LocalAuthentication.authenticateAsync({ promptMessage: reason, cancelLabel: 'Cancelar', disableDeviceFallback: false })
    if (r.success) return 'ok'
    return r.error === 'not_enrolled' || r.error === 'passcode_not_set' || r.error === 'not_available' ? 'sem-senha' : 'cancelado'
  } catch {
    return 'sem-senha'
  }
}
