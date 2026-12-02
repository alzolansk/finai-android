/**
 * Regras do backup automático, sem Expo (testáveis no Node): o nome do arquivo do dia, quais
 * cópias ficam (as 7 mais recentes) e quando não gravar (app vazio, demonstração).
 */
import { isEmptySnapshot } from '@data/draft'
import type { ISODate } from '@domain/civil'
import type { Snapshot } from '@domain/types'

export const KEEP_COPIES = 7
const PATTERN = /^finai-backup-(\d{4}-\d{2}-\d{2})\.json$/

export const dailyName = (today: ISODate) => `finai-backup-${today}.json`

export function dateOfName(name: string): ISODate | null {
  return PATTERN.exec(name)?.[1] ?? null
}

/** Os arquivos que saem: tudo além das 7 cópias mais novas (só os do próprio backup automático). */
export function copiesToDelete(names: string[]): string[] {
  return names.filter((n) => dateOfName(n)).sort().reverse().slice(KEEP_COPIES)
}

/** App vazio não sobrescreve a cópia boa de um dia anterior; a demonstração nunca vira backup. */
export function shouldWrite(s: Snapshot, space: 'pessoal' | 'demo'): boolean {
  return space === 'pessoal' && !isEmptySnapshot(s)
}
