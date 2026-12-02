/**
 * Backup automático (Fase 10): uma cópia por dia na pasta do app, que aparece em Arquivos › No
 * meu iPhone › FinAI › Backups (o `UIFileSharingEnabled` do app.json). Ficam as 7 mais recentes; app
 * vazio não grava. Os arquivos da pasta do app também entram no backup do iPhone no iCloud,
 * quando ele está ligado nos Ajustes. Mesmo formato do "Exportar backup" (abre no Android).
 */
import { Directory, File, Paths } from 'expo-file-system'
import * as Sharing from 'expo-sharing'
import { Platform } from 'react-native'

import { todayLocal } from '@domain/civil'
import { encodeBackup } from '@domain/backup'
import { csvFileName, transactionsCsv } from '@domain/csv'
import type { Snapshot } from '@domain/types'

import { copiesToDelete, dailyName, dateOfName, shouldWrite } from './auto-backup-rules'

export interface BackupCopy { name: string; date: string; bytes: number | null; uri: string }

const supported = Platform.OS === 'ios' || Platform.OS === 'android'

function folder(): Directory {
  return new Directory(Paths.document, 'Backups')
}

/** As cópias guardadas, da mais nova para a mais antiga. */
export function listCopies(): BackupCopy[] {
  if (!supported) return []
  try {
    const dir = folder()
    if (!dir.exists) return []
    return dir.list()
      .filter((x): x is File => x instanceof File && dateOfName(x.name) != null)
      .map((f) => ({ name: f.name, date: dateOfName(f.name)!, bytes: f.size ?? null, uri: f.uri }))
      .sort((a, b) => (a.name < b.name ? 1 : -1))
  } catch {
    return []
  }
}

/**
 * Grava (ou troca) a cópia de hoje e apaga as que passaram de 7. Devolve o nome gravado, ou nulo
 * quando não gravou (desligado, app vazio, demonstração, navegador).
 */
export async function runAutoBackup(s: Snapshot, space: 'pessoal' | 'demo', now = new Date()): Promise<string | null> {
  if (!supported || !shouldWrite(s, space)) return null
  try {
    const dir = folder()
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true })
    const name = dailyName(todayLocal(now))
    const file = new File(dir, name)
    // Grava num temporário e troca: um app fechado no meio não deixa a cópia do dia pela metade.
    const tmp = new File(dir, `${name}.tmp`)
    if (tmp.exists) tmp.delete()
    tmp.create()
    await tmp.write(encodeBackup(s, now.getTime()))
    if (file.exists) file.delete()
    await tmp.move(file)
    for (const old of copiesToDelete(dir.list().map((x) => x.name))) {
      const f = new File(dir, old)
      if (f.exists) f.delete()
    }
    return name
  } catch {
    return null
  }
}

/** Abre a folha de compartilhar com uma cópia (salvar no iCloud Drive, AirDrop, mandar ao Android). */
export async function shareCopy(copy: BackupCopy) {
  if (!(await Sharing.isAvailableAsync())) throw new Error('Este aparelho não abriu a folha de compartilhar.')
  await Sharing.shareAsync(copy.uri, { mimeType: 'application/json', UTI: 'public.json', dialogTitle: 'Backup do FinAI' })
}

/** Exportar CSV: gera a planilha e abre a folha de compartilhar (no navegador, baixa). */
export async function shareCsv(s: Snapshot): Promise<string> {
  const name = csvFileName(todayLocal())
  const text = transactionsCsv(s)
  if (Platform.OS === 'web') {
    const blob = new Blob([text], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
    return name
  }
  const file = new File(Paths.cache, name)
  file.create({ overwrite: true })
  await file.write(text)
  if (!(await Sharing.isAvailableAsync())) throw new Error('Este aparelho não abriu a folha de compartilhar.')
  await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', UTI: 'public.comma-separated-values-text', dialogTitle: 'Lançamentos do FinAI' })
  return name
}
