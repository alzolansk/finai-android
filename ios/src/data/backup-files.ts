/**
 * A ponte Android ↔ iOS é o arquivo de backup, nos dois sentidos. Ler: o arquivo escolhido em
 * Arquivos/iCloud (`expo-document-picker`), validado inteiro por `decodeBackup` antes de qualquer
 * gravação. Exportar: `encodeBackup` num arquivo temporário e a folha de compartilhar do iPhone
 * (salvar em Arquivos, AirDrop, mandar para o Android). Nada sai do aparelho sem esse toque.
 */
import * as DocumentPicker from 'expo-document-picker'
import { File, Paths } from 'expo-file-system'
import * as Sharing from 'expo-sharing'
import { Platform } from 'react-native'

import { decodeBackup, encodeBackup, type DecodedBackup } from '@domain/backup'
import type { Snapshot } from '@domain/types'

/** Abre o seletor de arquivos e lê o backup. `null` se a pessoa cancelou. Erros de leitura sobem como `BackupError`. */
export async function pickBackup(): Promise<DecodedBackup | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', '*/*'], copyToCacheDirectory: true, multiple: false })
  if (res.canceled || !res.assets?.length) return null
  const asset = res.assets[0]
  const text = Platform.OS === 'web' && asset.file ? await asset.file.text() : await new File(asset.uri).text()
  return decodeBackup(text, asset.name ?? 'backup.json', Date.now())
}

export function backupFileName(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `finai-backup-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}.json`
}

/** Gera o backup e abre a folha de compartilhar. Devolve o nome do arquivo. */
export async function shareBackup(s: Snapshot): Promise<string> {
  const name = backupFileName()
  const text = encodeBackup(s, Date.now())
  if (Platform.OS === 'web') {
    const blob = new Blob([text], { type: 'application/json' })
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
  await Sharing.shareAsync(file.uri, { mimeType: 'application/json', UTI: 'public.json', dialogTitle: 'Backup do FinAI' })
  return name
}
