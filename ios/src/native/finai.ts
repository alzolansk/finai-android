/**
 * O módulo nativo próprio (`modules/finai-native`, Swift). Só existe no app instalado (`.ipa`):
 * no Expo Go e no navegador ele não está, e cada função cai num caminho que não quebra a tela.
 */
import { requireOptionalNativeModule } from 'expo'

export interface Run { x: number; y: number; s: string }

export type AppleAiStatus = 'available' | 'deviceNotEligible' | 'notEnabled' | 'modelNotReady' | 'unavailable' | 'unsupported'

interface FinaiNativeModule {
  readPdf(uri: string, maxOcrPages: number): Promise<{ pages: Run[][]; ocr: boolean }>
  recognizeImage(uri: string): Promise<Run[]>
  copyIn(uri: string): Promise<string>
  appleAiStatus(): Promise<AppleAiStatus>
  appleAiRespond(instructions: string, prompt: string): Promise<string>
  setSharedState(json: string): void
  clearSharedState(): void
  appGroupAvailable(): boolean
  sharedStateInfo(): { grupo?: string; assinados: string[]; gravadoEm?: number; temResumo: boolean }
  liveActivitiesEnabled(): boolean
  showLiveActivity(tipo: string, titulo: string, valor: string, detalhe: string, progresso: number): Promise<string>
  endLiveActivity(tipo: string | null): Promise<void>
  activeLiveActivities(): string[]
  watchStatus(): { suportado: boolean; pareado: boolean; instalado: boolean }
  takeWatchEntries(): string[]
  addListener(event: 'onWatchEntry', fn: () => void): { remove(): void }
}

export const native: FinaiNativeModule | null = requireOptionalNativeModule<FinaiNativeModule>('FinaiNative')

/** Mensagem para quando a função precisa do app instalado (Expo Go e navegador não têm o módulo). */
export const NEEDS_INSTALLED_APP = 'Isto precisa do FinAI instalado pelo .ipa: o Expo Go e a prévia no navegador não têm o leitor do iPhone.'
