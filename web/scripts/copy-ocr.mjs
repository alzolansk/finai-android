// Copia o motor de OCR (Tesseract em WebAssembly) e o idioma português para public/ocr,
// para o OCR rodar inteiro neste computador, sem baixar nada de CDN.
import { cpSync, existsSync, mkdirSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(root, 'public', 'ocr')
mkdirSync(out, { recursive: true })

const core = join(root, 'node_modules', 'tesseract.js-core')
for (const name of readdirSync(core)) {
  if (/^tesseract-core.*lstm.*\.(js|wasm)$/.test(name)) cpSync(join(core, name), join(out, name))
}
cpSync(join(root, 'node_modules', 'tesseract.js', 'dist', 'worker.min.js'), join(out, 'worker.min.js'))
const lang = join(root, 'node_modules', '@tesseract.js-data', 'por', '4.0.0_best_int', 'por.traineddata.gz')
if (existsSync(lang)) cpSync(lang, join(out, 'por.traineddata.gz'))
console.log('OCR local pronto em public/ocr')
