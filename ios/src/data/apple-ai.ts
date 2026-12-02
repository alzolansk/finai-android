/**
 * Fase 12: o modelo da Apple no próprio iPhone (Foundation Models, iOS 26 com Apple Intelligence)
 * como primeiro provedor do Intelligence, sem rede. Recebe o mesmo prompt mínimo dos provedores
 * gratuitos (a mensagem, a data e os nomes cadastrados, nunca valores) e só escolhe a ferramenta:
 * as contas continuam no motor e nenhuma escrita acontece sem o sim.
 *
 * Os provedores com chave ficam para quando o aparelho não tem o modelo, ele falha ou o pedido é
 * longo demais para a janela dele.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'

import { ProviderError, type ChatProvider, type ChatTurn } from '@agent/provider'

import { native, type AppleAiStatus } from '@/native/finai'

/** A janela do modelo do aparelho é curta (cerca de 4 mil tokens): acima disso, vai para a nuvem. */
export const APPLE_MAX_CHARS = 9_000
const PREF_KEY = 'finai:ia:aparelho'

export const APPLE_NAME = 'Modelo do iPhone'

export const STATUS_TEXT: Record<AppleAiStatus, string> = {
  available: 'Pronto: as perguntas são entendidas aqui, sem internet.',
  deviceNotEligible: 'Este iPhone não tem Apple Intelligence. O Intelligence usa as chaves abaixo ou a interpretação local.',
  notEnabled: 'Ligue a Apple Intelligence em Ajustes › Apple Intelligence e Siri para usar o modelo do aparelho.',
  modelNotReady: 'O modelo da Apple ainda está sendo baixado. Enquanto isso, valem as chaves abaixo ou a interpretação local.',
  unavailable: 'O modelo do aparelho não está disponível agora.',
  unsupported: 'Precisa do iOS 26 com Apple Intelligence e do FinAI instalado (o Expo Go não tem o modelo).',
}

/** O provedor sobre uma função que responde (o módulo nativo no iPhone, um falso no teste). */
export function makeAppleProvider(respond: (instructions: string, prompt: string) => Promise<string>, maxChars = APPLE_MAX_CHARS): ChatProvider {
  return {
    nome: APPLE_NAME,
    async complete(turns: ChatTurn[], signal?: AbortSignal) {
      const instructions = turns.filter((t) => t.role === 'system').map((t) => t.content).join('\n\n')
      const prompt = turns.filter((t) => t.role === 'user').map((t) => t.content).join('\n\n')
      if (instructions.length + prompt.length > maxChars) throw new ProviderError('O pedido é longo demais para o modelo do aparelho.', 'vazio')
      if (signal?.aborted) throw new ProviderError('O pedido foi cancelado.', 'tempo')
      let text: string
      try {
        text = await respond(instructions, prompt)
      } catch (e) {
        throw new ProviderError((e as Error).message || 'O modelo do aparelho não respondeu.', 'http')
      }
      if (!text.trim()) throw new ProviderError('O modelo do aparelho respondeu vazio.', 'vazio')
      return text
    },
  }
}

export async function appleStatus(): Promise<AppleAiStatus> {
  if (!native) return 'unsupported'
  try {
    return await native.appleAiStatus()
  } catch {
    return 'unavailable'
  }
}

/** A pessoa pode desligar o modelo do aparelho (Perfil › Intelligence). Ligado por padrão. */
export async function applePreferred(): Promise<boolean> {
  return (await AsyncStorage.getItem(PREF_KEY).catch(() => null)) !== '0'
}

export async function setApplePreferred(on: boolean): Promise<void> {
  await AsyncStorage.setItem(PREF_KEY, on ? '1' : '0').catch(() => undefined)
}

/** O provedor do aparelho, se está disponível e ligado; senão `null`. */
export async function appleProvider(): Promise<ChatProvider | null> {
  if (!native || !(await applePreferred())) return null
  if ((await appleStatus()) !== 'available') return null
  const mod = native
  return makeAppleProvider((instructions, prompt) => mod.appleAiRespond(instructions, prompt))
}
