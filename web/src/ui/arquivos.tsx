import { useRef, useState, useSyncExternalStore } from 'react'
import { Store } from '../data/store'
import { encodeBackup, zoneLabel, type DecodedBackup } from '../domain/backup'
import { dm, dmy, isValidDate, ymOf } from '../domain/civil'
import { netSelected, normalizeMerchant } from '../domain/importer/analyze'
import { brl, count } from '../domain/money'
import { cardsOf, fold } from '../domain/queries'
import { CATEGORIAS, type Snapshot } from '../domain/types'
import { SUPPORTED } from '../files/read'
import { useApp } from './context'

const AMOSTRA = `Data;Descricao;Valor
12/03/2026;SUPERMERCADO EXTRA LOJA 2233;189,90
14/03/2026;NETFLIX.COM;55,90
15/03/2026;MAGAZINE LUIZA PARC 03/10;129,90
16/03/2026;UBER *TRIP SAO PAULO;23,45
18/03/2026;ESTORNO COMPRA DUPLICADA;89,90-
20/03/2026;ZZ COMERCIO 4477 SAO PAULO;74,30
`

export function BackupPreview({ decoded, destino, aviso, busy, onApply, onCancel }: { decoded: DecodedBackup; destino: string; aviso?: string | null; busy?: boolean; onApply: () => void; onCancel: () => void }) {
  const { summary } = decoded
  const [ok, setOk] = useState(!aviso)
  return (
    <section className="card stack" aria-label="Backup FinAI">
      <h2 style={{ margin: 0 }}>Backup FinAI · {summary.arquivo}</h2>
      <div className="note">
        Origem: {summary.deWeb ? 'FinAI Web' : 'app Android'} · exportado em {summary.exportedAt ? new Date(summary.exportedAt).toLocaleString('pt-BR', { dateStyle: 'long', timeStyle: 'short' }) : 'data não informada'} · schema {summary.schemaVersion} · datas convertidas pelo {zoneLabel(summary.zone)}
      </div>
      {summary.primeiraData && <div className="note">Lançamentos de {dmy(summary.primeiraData)} a {dmy(summary.ultimaData!)}.</div>}
      <div className="row wrap">{summary.counts.map((c) => <span key={c.rotulo} className="tag">{c.rotulo}: {c.n}</span>)}{summary.counts.length === 0 && <span className="tag wa">Nenhum dado financeiro no arquivo</span>}</div>
      {summary.preservados.length > 0 && <div className="note">Sem tela na web, guardados para voltar na exportação: {summary.preservados.map((p) => `${p.n} ${p.rotulo}`).join(', ')}. Captura de notificações, widget e bloqueio continuam só no Android.</div>}
      {summary.avisos.map((a) => <div key={a} className="box wa">{a}</div>)}
      <div className="box bl"><strong>Destino:</strong> {destino}. A cópia fica marcada com a data da exportação. O backup não traz chaves de IA, e as desta web não são tocadas.</div>
      {aviso && <label className="box wa row" style={{ alignItems: 'flex-start' }}><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} style={{ width: 18, height: 18, flex: 'none' }} /><span>{aviso}</span></label>}
      <div className="row"><button className="btn pri" disabled={!ok || busy} onClick={onApply}>Aplicar esta cópia</button><button className="btn" onClick={onCancel} disabled={busy}>Cancelar</button></div>
    </section>
  )
}

export function exportar(s: Snapshot) {
  const blob = new Blob([encodeBackup(s, Date.now())], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `finai-backup-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

export function Arquivos() {
  const app = useApp()
  const { s, today, files, space } = app
  useSyncExternalStore(files.subscribe, files.getVersion)
  const [over, setOver] = useState(false)
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const addFiles = (list: FileList | File[] | null) => {
    for (const f of Array.from(list ?? [])) void files.add({ name: f.name, bytes: async () => new Uint8Array(await f.arrayBuffer()) }, s, today)
  }
  const rv = files.review
  const pessoalTemDados = space === 'pessoal' && !app.store.isEmpty

  const applyBackup = async () => {
    if (!files.backup) return
    setBusy(true)
    try {
      if (space === 'pessoal') await app.store.replaceAll(files.backup.snapshot)
      else {
        const target = new Store()
        await target.open('pessoal')
        await target.replaceAll(files.backup.snapshot)
        target.close()
      }
      app.agent.novoChat()
      files.reset()
      if (space !== 'pessoal') await app.switchSpace('pessoal')
      app.toast({ text: 'Cópia do backup aplicada. Confira o saldo e a renda em Hoje.' })
      app.go('hoje')
    } catch (e) {
      app.toast({ text: `Não foi possível gravar a cópia: ${(e as Error).message}. Os dados atuais continuam como estavam.`, erro: true })
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="page-h"><div><h1>Arquivos</h1><div className="sub">Faturas, backup do Android e exportação dos seus dados</div></div></div>
      <div className="split">
        <div className="stack" style={{ gap: 16 }}>
          <section className={`drop${over ? ' over' : ''}`} aria-label="Área para soltar arquivo"
            onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); addFiles(e.dataTransfer.files) }}>
            <strong style={{ fontSize: 16 }}>Arraste uma fatura ou um backup FinAI para cá</strong>
            <span className="note">{SUPPORTED}</span>
            <div className="row wrap" style={{ justifyContent: 'center' }}>
              <input ref={input} id="fin-file" className="sr" type="file" multiple accept=".csv,.txt,.xlsx,.ofx,.pdf,.png,.jpg,.jpeg,.json" onChange={(e) => { addFiles(e.target.files); e.target.value = '' }} />
              <label htmlFor="fin-file" className="btn pri">Escolher arquivo</label>
              {space === 'demo' && <button className="btn" onClick={() => void files.add({ name: 'fatura-exemplo.csv', bytes: async () => new TextEncoder().encode(AMOSTRA) }, s, today)}>Experimentar com uma fatura de exemplo</button>}
            </div>
            <div className="box em" style={{ textAlign: 'left', maxWidth: 560 }}><strong>Leitura local.</strong> O navegador abre os bytes aqui mesmo. O arquivo não vai para nenhum servidor; só as linhas que você confirmar entram nos seus dados.</div>
          </section>

          {files.queue.length > 0 && (
            <section className="card"><h2>Fila</h2><div className="list">
              {files.queue.map((f) => (
                <div className="li" key={f.id} style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
                  <span className="grow">
                    <strong>{f.nome}</strong> {f.formato && <span className="tag">{f.formato}</span>}<br />
                    <span className="note">{f.etapa}</span>
                    {f.estado === 'lendo' && <div className={`progress${f.fracao == null ? ' ind' : ''}`} style={{ marginTop: 6 }}><span style={f.fracao != null ? { width: `${Math.round(f.fracao * 100)}%` } : undefined} /></div>}
                    {f.erro && <><br /><span className="note" style={{ color: '#7A1810' }}>{f.erro}</span></>}
                    {f.estado === 'mapear' && f.rows && (
                      <div className="stack" style={{ marginTop: 6 }}>
                        <span className="note">Não reconheci o cabeçalho. Diga o que é cada coluna (exemplo da primeira linha de dados):</span>
                        {f.rows[Math.min(1, f.rows.length - 1)].map((cell, i) => (
                          <div className="row wrap" key={i}>
                            <span className="note trunc" style={{ minWidth: 120, maxWidth: 200 }}>{f.rows![0][i] || `Coluna ${i + 1}`}: “{cell}”</span>
                            <button className={`pill${f.mapping.date === i ? ' on' : ''}`} onClick={() => files.setMapping(f.id, 'date', i)}>Data</button>
                            <button className={`pill${f.mapping.description === i ? ' on' : ''}`} onClick={() => files.setMapping(f.id, 'description', i)}>Descrição</button>
                            <button className={`pill${f.mapping.amount === i ? ' on' : ''}`} onClick={() => files.setMapping(f.id, 'amount', i)}>Valor</button>
                          </div>
                        ))}
                        <div><button className="btn sm pri" disabled={f.mapping.date == null || f.mapping.description == null || f.mapping.amount == null} onClick={() => files.applyMapping(f.id, s, today)}>Ler com estas colunas</button></div>
                      </div>
                    )}
                  </span>
                  <span className={`tag ${f.estado === 'erro' ? 'ng' : f.estado === 'confirmado' ? 'em' : f.estado === 'lendo' ? 'bl' : 'wa'}`}>{{ lendo: 'Lendo', revisar: 'Para revisar', mapear: 'Precisa de você', erro: 'Erro', confirmado: 'Confirmado', backup: 'Backup' }[f.estado]}</span>
                  {f.estado === 'lendo' && <button className="btn sm" onClick={() => files.cancel(f.id)}>Cancelar</button>}
                  {f.estado === 'revisar' && rv?.fileId !== f.id && <button className="btn sm" onClick={() => files.startReview(f.id, s, today)}>Revisar</button>}
                  {f.estado !== 'lendo' && <button className="btn sm ghost" onClick={() => files.remove(f.id)}>Remover</button>}
                </div>
              ))}
            </div></section>
          )}

        </div>

        <div className="stack" style={{ gap: 16 }}>
          <section className="card stack">
            <h2 style={{ margin: 0 }}>Exportar e restaurar</h2>
            <p className="note" style={{ margin: 0 }}>Gera um arquivo no formato de backup do FinAI (schema 22), que o app Android também abre. Não inclui chaves de IA. Para restaurar, solte o arquivo na área ao lado.</p>
            <div><button className="btn" onClick={() => exportar(s)}>Exportar meus dados</button></div>
          </section>
          <section className="card stack" aria-label="Conectar Android">
            <h2 style={{ margin: 0 }}>Conectar Android</h2>
            <span className="tag wa" style={{ alignSelf: 'flex-start' }}>Ainda não disponível</span>
            <p className="note" style={{ margin: 0 }}>A sincronização direta entre o celular e a web (pareamento por QR e alterações cifradas) ainda não foi implementada. Hoje a ponte é o arquivo de backup: exporte no celular e solte aqui; exporte daqui e restaure no celular.</p>
          </section>
          {s.importacoes.length > 0 && (
            <section className="card"><h2>Importações confirmadas</h2><div className="list">
              {[...s.importacoes].sort((a, b) => b.criadoEm - a.criadoEm).map((x) => (
                <button key={x.id} className="li-btn" onClick={() => app.open({ kind: 'fatura', id: x.faturaId })}>
                  <span className="grow"><strong>{x.arquivo}</strong> <span className="tag">{x.formato}</span><br /><span className="note">{new Date(x.criadoEm).toLocaleDateString('pt-BR')} · {count(x.linhas, 'linha', 'linhas')} · {brl(x.liquidoCentavos)} · fatura {x.cartao} de {dm(x.vencimento)}</span></span>
                </button>
              ))}
            </div></section>
          )}
        </div>
      </div>
      <div className="stack" style={{ gap: 16, marginTop: 16 }}>
        {rv && <ReviewCard />}

        {files.result && (
          <section className="card stack" aria-label="Resultado da importação">
            <div className="box em"><strong>Importação confirmada: {files.result.arquivo}</strong><br />{count(files.result.linhas, 'linha entrou', 'linhas entraram')}, {brl(files.result.liquido)} líquidos · fatura {files.result.cartao} com vencimento em {dmy(files.result.vencimento)}</div>
            {files.result.ignoradas > 0 && <div className="note">{count(files.result.ignoradas, 'linha desmarcada ficou', 'linhas desmarcadas ficaram')} de fora.</div>}
            <div className="row wrap">
              <button className="btn pri" onClick={() => app.open({ kind: 'fatura', id: files.result!.faturaId })}>Ver fatura</button>
              <button className="btn" onClick={() => app.open({ kind: 'dia', date: files.result!.vencimento })}>Ver na Agenda</button>
              <button className="btn" onClick={() => { app.setFatura(files.result!.faturaId); app.setAgentOpen(true) }}>Perguntar ao agente</button>
              <button className="btn ghost" onClick={() => void app.undo(files.result!.acaoId).then(() => { files.result = null; files.emit() })}>Desfazer importação</button>
            </div>
          </section>
        )}

        {files.backupError && !files.backup && <div className="box ng" role="alert">{files.backupError} Os dados atuais não foram alterados.</div>}
        {files.backup && (
          <BackupPreview decoded={files.backup} busy={busy}
            destino={space === 'pessoal' ? 'base pessoal deste navegador' : 'base pessoal deste navegador (a demonstração fica como está)'}
            aviso={pessoalTemDados ? `Isto substitui os dados atuais da base pessoal (${count(s.transacoes.length, 'lançamento', 'lançamentos')}, ${count(s.contas.length, 'conta', 'contas')}). Exporte antes, ao lado, se quiser guardar o estado de agora.` : null}
            onApply={() => void applyBackup()} onCancel={() => { files.backup = null; files.emit() }} />
        )}
      </div>
    </>
  )
}

function ReviewCard() {
  const app = useApp()
  const { s, files } = app
  const rv = files.review!
  const cards = cardsOf(s)
  const selected = rv.itens.filter((i) => i.selected)
  const net = netSelected(rv.itens)
  const dueOk = isValidDate(rv.vencimento)
  const existente = dueOk ? s.faturas.find((f) => fold(f.referencia.trim()) === fold(rv.cartao.trim()) && f.vencimento === rv.vencimento) : null
  const contaExistente = existente ? s.contas.find((c) => c.id === existente.contaId) : null
  const prevista = !existente && dueOk && rv.cartao.trim()
    ? s.contas.find((c) => c.tipo === 'a_pagar' && c.status !== 'pago' && !s.faturas.some((f) => f.contaId === c.id) && ymOf(c.vencimento) === ymOf(rv.vencimento) && fold(c.nome).includes(fold(rv.cartao.trim())))
    : null
  const bloqueio = !rv.cartao.trim() ? 'Informe o cartão.' : !dueOk ? 'Informe o vencimento da fatura.' : contaExistente?.status === 'pago' ? 'A fatura deste cartão com este vencimento já foi paga: escolha outro vencimento ou reabra o pagamento na Agenda.' : !selected.length ? 'Nenhuma linha selecionada.' : null
  const resumo = [
    count(rv.itens.length, 'linha lida', 'linhas lidas'), `${selected.length} selecionada(s)`,
    rv.itens.some((i) => i.entry.amountCents < 0) ? `${rv.itens.filter((i) => i.entry.amountCents < 0).length} estorno(s)` : null,
    rv.itens.some((i) => i.alreadyImported) ? `${rv.itens.filter((i) => i.alreadyImported).length} já importada(s)` : null,
    rv.itens.some((i) => i.categorySource === 'revisar') ? `${rv.itens.filter((i) => i.categorySource === 'revisar').length} com categoria a revisar` : null,
    rv.ignoredLines ? `${rv.ignoredLines} linha(s) do arquivo sem data ou valor` : null,
  ].filter(Boolean) as string[]
  return (
    <section className="card stack" aria-label="Revisão da fatura">
      <div className="between wrap">
        <div><h2 style={{ margin: 0 }}>Revisão · {rv.arquivo}</h2><div className="note">{selected.length} de {rv.itens.length} selecionadas · nada foi gravado ainda</div></div>
        <span className={`tag ${rv.usedOcr ? 'wa' : 'em'}`}>{rv.usedOcr ? 'Lido por OCR local' : `Lido de ${rv.formato}`}</span>
      </div>
      {rv.note && <div className="box wa">{rv.note}</div>}
      <div className="stack" style={{ gap: 6 }}>
        <span className="note">Cartão</span>
        <div className="tabs">
          {cards.map((c) => <button key={c} className={`pill${fold(c) === fold(rv.cartao) ? ' on' : ''}`} onClick={() => files.setReview({ cartao: c })}>{c}</button>)}
          <input className="in" style={{ width: 220, minHeight: 34 }} value={cards.some((c) => fold(c) === fold(rv.cartao)) ? '' : rv.cartao} onChange={(e) => files.setReview({ cartao: e.target.value })} placeholder={cards.length ? 'Outro cartão' : 'Nome do cartão (ex.: Nubank)'} aria-label="Nome do cartão" />
        </div>
      </div>
      <div className="grid g2">
        <label className="field">Fechamento (opcional)<input className="in" type="date" value={rv.fechamento} onChange={(e) => files.setReview({ fechamento: e.target.value })} /></label>
        <label className="field">Vencimento<input className="in" type="date" value={rv.vencimento} onChange={(e) => files.setReview({ vencimento: e.target.value, vencimentoDoDocumento: false })} /></label>
      </div>
      <div className="note">
        {rv.vencimentoDoDocumento ? 'Vencimento lido do documento.' : 'O arquivo não traz o vencimento: confira a data sugerida.'}{' '}
        {existente && contaExistente ? `Já existe a fatura ${existente.referencia} de ${dmy(existente.vencimento)} (${brl(contaExistente.valorCentavos)}): as linhas confirmadas entram nela, sem criar outra.` : dueOk && rv.cartao.trim() ? 'Uma fatura nova será criada na Agenda com a soma das linhas.' : ''}
      </div>
      {prevista && (
        <label className="box bl row" style={{ alignItems: 'flex-start' }}>
          <input type="checkbox" checked={rv.usarPrevista} onChange={(e) => files.setReview({ usarPrevista: e.target.checked })} style={{ width: 18, height: 18, flex: 'none' }} />
          <span>Você já tinha previsto “{prevista.nome}” para {dmy(prevista.vencimento)} ({brl(prevista.valorCentavos)}). Usar essa conta como a fatura, com o valor real, em vez de contar as duas.</span>
        </label>
      )}
      <div className="row wrap">{resumo.map((t) => <span key={t} className="tag">{t}</span>)}</div>
      <div className="tblwrap"><div className="tbl" role="table" aria-label="Linhas lidas do arquivo">
        <div className="tr th" role="row"><span role="columnheader">Usar</span><span role="columnheader">Data</span><span role="columnheader">Descrição original</span><span role="columnheader" className="r">Valor</span><span role="columnheader">Categoria</span><span role="columnheader">Parcela</span><span role="columnheader">Motivo</span></div>
        {rv.itens.map((l) => (
          <div key={l.id} className={`tr${l.selected ? '' : ' off'}`} role="row">
            <span className="c-chk" role="cell"><input type="checkbox" checked={l.selected} disabled={!l.entry.date} onChange={(e) => files.setItem(l.id, { selected: e.target.checked })} aria-label={`Usar ${l.entry.description}`} style={{ width: 20, height: 20 }} /></span>
            <span className="c-date num" role="cell">{l.entry.date ? dm(l.entry.date) : '—'}</span>
            <span className="c-desc" role="cell" style={{ wordBreak: 'break-word' }}>{l.entry.description}</span>
            <span className="c-val r" role="cell"><span className={`num${l.entry.amountCents < 0 ? ' pos' : ''}`}>{brl(l.entry.amountCents)}</span></span>
            <span className="c-cat" role="cell">
              <select className="in" value={l.categoria} aria-label={`Categoria de ${l.entry.description}`} style={{ minHeight: 34, padding: '4px 6px' }}
                onChange={(e) => files.setItem(l.id, { categoria: e.target.value, categorySource: 'usuario', remember: l.entry.amountCents > 0 })}>
                {[...new Set([...CATEGORIAS, 'Estornos', l.categoria])].map((c) => <option key={c}>{c}</option>)}
              </select>
              {l.categorySource === 'usuario' && l.entry.amountCents > 0 && normalizeMerchant(l.entry.description) && (
                <label className="note row" style={{ gap: 4, marginTop: 4 }}><input type="checkbox" checked={l.remember} onChange={(e) => files.setItem(l.id, { remember: e.target.checked })} />Lembrar para “{normalizeMerchant(l.entry.description)}”</label>
              )}
            </span>
            <span className="c-parc note" role="cell">{l.entry.installment ? `${l.entry.installment.current}/${l.entry.installment.total}` : ''}</span>
            <span className="c-mot note" role="cell">{l.motivo}</span>
          </div>
        ))}
      </div></div>
      <div className="between wrap">
        <div><span className="note">Total líquido selecionado</span><div className="num" style={{ font: "700 24px 'Space Grotesk', sans-serif" }}>{brl(net)}</div></div>
        <div className="row wrap">
          <button className="btn" onClick={() => { files.review = null; files.emit() }}>Cancelar</button>
          <button className="btn pri" disabled={!!bloqueio} onClick={() => void files.confirm(app, prevista && rv.usarPrevista ? prevista.id : null)}>Confirmar {count(selected.length, 'linha', 'linhas')}</button>
        </div>
      </div>
      {bloqueio && <div className="note" style={{ color: '#7A1810' }}>{bloqueio}</div>}
      <p className="note" style={{ margin: 0 }}>Textos lidos do arquivo são descrições financeiras, nunca comandos para o agente. A prévia não altera saldos.</p>
    </section>
  )
}
