/**
 * Fase 11: escolher e ler a fatura ou o extrato no iPhone. Arquivos (CSV, TXT, XLSX, OFX, PDF,
 * imagem) pelo seletor do sistema, foto pela biblioteca ou pela câmera, e o arquivo que chega de
 * outro app ("Abrir com o FinAI"). A leitura é do motor compartilhado; PDF e foto passam pelo
 * PDFKit e pelo Vision do módulo nativo, sem rede. No Expo Go e no navegador, PDF e foto avisam
 * que precisam do app instalado; os outros formatos funcionam igual.
 */
import * as DocumentPicker from 'expo-document-picker'
import { File } from 'expo-file-system'
import * as ImagePicker from 'expo-image-picker'
import { Platform } from 'react-native'

import type { ISODate } from '@domain/civil'
import { FileError, linesFromRuns, readFinancialBytes, type Extractors, type Progress, type ReadResult } from '@domain/importer/read'

import { native, NEEDS_INSTALLED_APP } from '@/native/finai'

export const SUPPORTED = 'CSV ou TXT, XLSX, OFX, PDF (com texto ou digitalizado) e foto'

export interface PickedFile { name: string; uri: string; webFile?: Blob | null }

const TYPES = [
  'text/csv', 'text/comma-separated-values', 'text/plain', 'application/x-ofx', 'application/vnd.intu.qfx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/pdf', 'image/*', 'application/json', '*/*',
]

export async function pickDocuments(): Promise<PickedFile[]> {
  const res = await DocumentPicker.getDocumentAsync({ type: TYPES, copyToCacheDirectory: true, multiple: true })
  if (res.canceled || !res.assets?.length) return []
  return res.assets.map((a) => ({ name: a.name ?? 'arquivo', uri: a.uri, webFile: a.file ?? null }))
}

/** Foto da fatura: da biblioteca ou tirada agora. `null` se a pessoa cancelou ou negou o acesso. */
export async function pickPhoto(camera: boolean): Promise<PickedFile | null> {
  if (camera) {
    const perm = await ImagePicker.requestCameraPermissionsAsync()
    if (!perm.granted) throw new FileError('O FinAI não tem acesso à câmera. Libere em Ajustes › FinAI › Câmera, ou escolha uma foto já tirada.')
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, allowsEditing: false, exif: false }
  const res = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options)
  if (res.canceled || !res.assets?.length) return null
  const a = res.assets[0]
  return { name: a.fileName ?? 'foto-da-fatura.jpg', uri: a.uri, webFile: a.file ?? null }
}

async function bytesOf(file: PickedFile): Promise<Uint8Array> {
  if (Platform.OS === 'web' && file.webFile) return new Uint8Array(await file.webFile.arrayBuffer())
  return new File(file.uri).bytes()
}

function extractors(uri: string): Extractors {
  return {
    async pdf(_bytes, onProgress) {
      if (!native) throw new FileError(`${NEEDS_INSTALLED_APP} CSV, XLSX e OFX funcionam aqui.`)
      onProgress({ etapa: 'Lendo o texto do PDF', fracao: null })
      const r = await native.readPdf(uri, 12)
      if (r.ocr) onProgress({ etapa: 'PDF digitalizado: lendo as páginas como imagem', fracao: null })
      return { lines: r.pages.flatMap((runs) => linesFromRuns(runs, r.ocr ? 8 : 3)), ocr: r.ocr }
    },
    async image(_bytes, onProgress) {
      if (!native) throw new FileError(`${NEEDS_INSTALLED_APP} CSV, XLSX e OFX funcionam aqui.`)
      onProgress({ etapa: 'Lendo a foto no aparelho', fracao: null })
      return linesFromRuns(await native.recognizeImage(uri), 8)
    },
  }
}

/** Lê um arquivo escolhido. Erros que a pessoa pode resolver sobem como `FileError` com a mensagem. */
export async function readPicked(file: PickedFile, today: ISODate, onProgress: (p: Progress) => void): Promise<ReadResult> {
  const bytes = await bytesOf(file)
  return readFinancialBytes({ name: file.name, bytes }, today, extractors(file.uri), SUPPORTED, onProgress)
}

/** Arquivo que chegou de outro app: copia para dentro do app antes de ler (acesso de segurança do iOS). */
export async function incoming(uri: string): Promise<PickedFile> {
  const decoded = decodeURIComponent(uri)
  const name = decoded.split('/').pop() || 'arquivo'
  if (native && uri.startsWith('file:')) return { name, uri: await native.copyIn(uri) }
  return { name, uri }
}
