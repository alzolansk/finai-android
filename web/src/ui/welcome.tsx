import { useRef, useState } from 'react'
import { demoSnapshot } from '../data/demo'
import { Store, type Space } from '../data/store'
import { BackupError, decodeBackup, type DecodedBackup } from '../domain/backup'
import type { ISODate } from '../domain/civil'
import { BackupPreview } from './arquivos'

/** Primeiro acesso: começar vazio, importar o backup do Android ou explorar a demonstração (separada). */
export function Welcome({ store, today, onChoose }: { store: Store; today: ISODate; onChoose: (space: Space) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [decoded, setDecoded] = useState<DecodedBackup | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const pick = async (file: File | undefined) => {
    if (!file) return
    setError(null)
    try {
      setDecoded(decodeBackup(await file.text(), file.name, Date.now()))
    } catch (e) {
      setError(e instanceof BackupError ? e.message : 'Não foi possível ler o arquivo.')
    }
  }

  const apply = async () => {
    if (!decoded) return
    setBusy(true)
    try {
      await store.open('pessoal')
      await store.replaceAll(decoded.snapshot)
      onChoose('pessoal')
    } catch (e) {
      setError(`Não foi possível gravar a cópia: ${(e as Error).message}. Nada foi alterado.`)
      setBusy(false)
    }
  }

  const demo = async () => {
    setBusy(true)
    await store.open('demo')
    if (store.isEmpty) await store.replaceAll(demoSnapshot(today, Date.now()))
    onChoose('demo')
  }

  return (
    <div className="welcome">
      <div className="inner">
        <div className="brand" style={{ padding: 0 }}><span className="logo" aria-hidden="true">F</span>FinAI <span className="tag">Web</span></div>
        <h1 style={{ fontSize: 28 }}>Como você quer começar?</h1>
        <p className="sub" style={{ margin: 0 }}>Seus dados ficam guardados neste navegador. Nada é enviado a um servidor.</p>
        {decoded ? (
          <BackupPreview decoded={decoded} destino="Base pessoal deste navegador (vazia)" busy={busy} onApply={() => void apply()} onCancel={() => setDecoded(null)} />
        ) : (
          <div className="grid g3">
            <button className="opt" onClick={() => onChoose('pessoal')} disabled={busy}>
              <strong>Começar vazio</strong>
              <span className="note">Cadastre sua renda e as contas da semana em três perguntas. Dá para importar o backup depois, em Arquivos.</span>
            </button>
            <button className="opt" onClick={() => input.current?.click()} disabled={busy}>
              <strong>Importar meu backup Android</strong>
              <span className="note">O arquivo JSON gerado no celular em Configurações › Privacidade e dados. Você confere uma prévia antes de aplicar.</span>
            </button>
            <button className="opt" onClick={() => void demo()} disabled={busy}>
              <strong>Explorar uma demonstração</strong>
              <span className="note">Dados fictícios num espaço separado. Não se mistura com a sua base e dá para sair a qualquer momento.</span>
            </button>
          </div>
        )}
        <input ref={input} className="sr" type="file" accept=".json,application/json" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = '' }} aria-label="Arquivo de backup do FinAI" />
        {error && <div className="box ng" role="alert">{error}</div>}
      </div>
    </div>
  )
}
