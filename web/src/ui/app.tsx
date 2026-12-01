import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Agent } from '../agent/agent'
import type { ScreenContext } from '../agent/interpret'
import { httpProvider } from '../agent/provider'
import { loadProviderConfig } from './provider-config'
import type { Target } from '../agent/tools'
import { IncompatibleDataError, Store, newId, type ActionSpec, type Space } from '../data/store'
import { type ISODate, fullDate, todayLocal, ymOf } from '../domain/civil'
import { freeReference, overview, type FreeReference } from '../domain/queries'
import { AgentPanel } from './agente'
import { Agenda } from './agenda'
import { Arquivos } from './arquivos'
import { Ctx, TELAS, type AppCtx, type Tela, type Toast } from './context'
import { FilesState } from './files-state'
import { Hoje } from './hoje'
import { Modal, type ModalState } from './modais'
import { Caixa, Config, Gastos, Planos, caixaCount } from './outras'
import { Welcome } from './welcome'

const SPACE_KEY = 'finai-web:espaco'
const store = new Store()
const agent = new Agent(store, async () => httpProvider(await loadProviderConfig()))
const files = new FilesState()

function useToday(): ISODate {
  const [today, setToday] = useState(todayLocal())
  useEffect(() => {
    const tick = () => setToday(todayLocal())
    const id = window.setInterval(tick, 60_000)
    window.addEventListener('focus', tick)
    return () => {
      window.clearInterval(id)
      window.removeEventListener('focus', tick)
    }
  }, [])
  return today
}

const telaFromHash = (): Tela => {
  const h = window.location.hash.replace(/^#\/?/, '') as Tela
  return TELAS.includes(h) ? h : 'hoje'
}

const I = {
  hoje: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>,
  agenda: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>,
  gastos: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg>,
  planos: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" /></svg>,
  arquivos: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" /><path d="M14 3v6h6M9 14h6M9 17h4" /></svg>,
  caixa: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M22 12h-6l-2 3h-4l-2-3H2" /><path d="M5.5 5h13L22 12v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6z" /></svg>,
  agente: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>,
  config: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" /></svg>,
}

export function App() {
  const today = useToday()
  const [space, setSpace] = useState<Space | null>(() => (localStorage.getItem(SPACE_KEY) as Space | null))
  const [ready, setReady] = useState(false)
  const [fatal, setFatal] = useState<string | null>(null)
  const [tela, setTela] = useState<Tela>(telaFromHash)
  const [faturaId, setFaturaId] = useState<number | null>(null)
  const [dia, setDia] = useState<ISODate>(today)
  const [modal, setModal] = useState<ModalState | null>(null)
  const [agentOpen, setAgentOpenRaw] = useState(() => window.innerWidth > 1180)
  const [backToAgent, setBackToAgent] = useState(false)
  const [toast, setToast] = useState<Toast | null>(null)
  const [refs, setRefs] = useState<FreeReference[]>([])
  const rootRef = useRef<HTMLDivElement>(null)

  useSyncExternalStore(store.subscribe, store.getVersion)
  const s = store.snapshot

  useEffect(() => {
    if (!space) return
    let cancelled = false
    setReady(false)
    store.open(space)
      .then(async () => {
        await agent.load()
        if (cancelled) return
        setRefs((await store.kvGet<FreeReference[]>('referencias')) ?? [])
        setReady(true)
      })
      .catch((e) => setFatal(e instanceof IncompatibleDataError ? e.message : `Não foi possível abrir os dados deste navegador (${(e as Error).message}).`))
    return () => {
      cancelled = true
    }
  }, [space])

  // Uma referência do livre por dia, para "O que mudou no meu dinheiro?".
  useEffect(() => {
    if (!ready) return
    const free = overview(store.snapshot, today).free
    if (!free) return
    void store.kvGet<FreeReference[]>('referencias').then((saved) => {
      const list = saved ?? []
      if (list.some((r) => r.date === today)) return
      const next = [...list, freeReference(free)].slice(-45)
      void store.kvSet('referencias', next)
      setRefs(next)
    })
  }, [ready, today, s.meta.seq])

  useEffect(() => {
    const onHash = () => setTela(telaFromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    if (!toast || toast.erro) return
    const id = window.setTimeout(() => setToast(null), 9000)
    return () => window.clearTimeout(id)
  }, [toast])

  const narrow = () => (rootRef.current?.clientWidth ?? window.innerWidth) <= 1180
  const go = useCallback((t: Tela) => {
    if (window.location.hash !== `#/${t}`) window.location.hash = `/${t}`
    setTela(t)
    setModal(null)
    if (narrow()) setAgentOpenRaw(false)
  }, [])
  const setAgentOpen = useCallback((open: boolean) => {
    setAgentOpenRaw(open)
    if (open) setBackToAgent(false)
  }, [])

  const open = useCallback((target: Target, from?: 'agente') => {
    // No celular o agente ocupa a tela: fecha para mostrar o registro e deixa o caminho de volta.
    if (from === 'agente' && narrow()) {
      setAgentOpenRaw(false)
      setBackToAgent(true)
    }
    if (target.kind === 'tela') return go(target.tela as Tela)
    if (target.kind === 'dia') {
      setDia(target.date)
      setModal(null)
      if (window.location.hash !== '#/agenda') window.location.hash = '/agenda'
      setTela('agenda')
      return
    }
    if (target.kind === 'fatura') setFaturaId(target.id)
    if (target.kind === 'meta' || target.kind === 'divida') {
      setModal(null)
      window.location.hash = '/planos'
      setTela('planos')
      return
    }
    setModal(target)
  }, [go])

  const run = useCallback(async <R,>(spec: Omit<ActionSpec<R>, 'id' | 'origem'> & { id?: string }, ok?: string): Promise<R | null> => {
    try {
      const done = await store.commit({ origem: 'tela', ...spec, id: spec.id ?? newId() })
      if (done.applied) setToast({ text: ok ?? spec.resumo, acaoId: done.acao.id })
      return done.result
    } catch (e) {
      setToast({ text: (e as Error).message || 'Não foi possível salvar.', erro: true })
      return null
    }
  }, [])

  const undo = useCallback(async (acaoId: string) => {
    try {
      const acao = await store.undo(acaoId)
      setToast({ text: `Desfeito: ${acao.resumo}` })
    } catch (e) {
      setToast({ text: (e as Error).message, erro: true })
    }
  }, [])

  const switchSpace = useCallback(async (next: Space | null) => {
    setModal(null)
    setFaturaId(null)
    files.reset()
    if (next) localStorage.setItem(SPACE_KEY, next)
    else localStorage.removeItem(SPACE_KEY)
    if (next === null) store.close()
    setReady(false)
    setSpace(next)
  }, [])

  const ctx: ScreenContext = useMemo(() => ({ tela, faturaId, dia: tela === 'agenda' ? dia : null, mes: tela === 'agenda' ? ymOf(dia) : null }), [tela, faturaId, dia])

  const ask = useCallback((text: string) => {
    setAgentOpen(true)
    void agent.send(text, { tela, faturaId, dia: tela === 'agenda' ? dia : null, mes: null }, today)
  }, [tela, faturaId, dia, today, setAgentOpen])

  if (fatal) {
    return <div className="app"><div className="welcome"><div className="inner"><div className="card stack"><h2>Não foi possível abrir</h2><p>{fatal}</p><div><button className="btn pri" onClick={() => window.location.reload()}>Recarregar</button></div></div></div></div></div>
  }
  if (!space) return <div className="app"><Welcome store={store} today={today} onChoose={(sp) => void switchSpace(sp)} /></div>
  if (!ready) return <div className="app"><div className="welcome"><p className="note">Abrindo seus dados…</p></div></div>

  const value: AppCtx = {
    store, s, space, today, tela, go, ctx, setFatura: setFaturaId, agenda: { mes: ymOf(dia), dia }, setAgenda: setDia, open, setModal, agent, agentOpen, setAgentOpen,
    ask, toast: setToast, run, undo, switchSpace, files, refs,
    voltarAgente: backToAgent && !agentOpen ? () => { setModal(null); setAgentOpen(true) } : null,
  }
  const cx = caixaCount(s, today)
  const nav = (t: Tela, label: string, icon: ReactNode, badge?: number) => (
    <button className={`nav-i${tela === t ? ' on' : ''}`} onClick={() => go(t)} aria-current={tela === t ? 'page' : undefined}>
      {icon}{label}{badge ? <span className="badge" aria-label={`${badge} itens`}>{badge}</span> : null}
    </button>
  )
  const bn = (t: Tela, label: string, icon: ReactNode) => <button className={`bn${tela === t ? ' on' : ''}`} onClick={() => go(t)}>{icon}{label}</button>

  return (
    <Ctx.Provider value={value}>
      <div className="app" ref={rootRef}>
        {space === 'demo' && (
          <div className="banner" role="status">
            <span><strong>Demonstração.</strong> Dados fictícios, num espaço separado dos seus.</span>
            <button className="btn sm" onClick={() => void switchSpace('pessoal')}>Ir para os meus dados</button>
          </div>
        )}
        <div className="shell">
          <nav className="side" aria-label="Navegação principal">
            <div className="brand"><span className="logo" aria-hidden="true">F</span>FinAI <span className="tag">Web</span></div>
            <button className="btn pri" style={{ marginBottom: 8 }} onClick={() => setModal({ kind: 'lancar' })}>+ Lançar</button>
            {nav('hoje', 'Hoje', I.hoje)}
            {nav('agenda', 'Agenda', I.agenda)}
            {nav('gastos', 'Gastos', I.gastos)}
            {nav('planos', 'Planos', I.planos)}
            {nav('arquivos', 'Arquivos', I.arquivos)}
            <div className="sep" />
            {nav('caixa', 'Caixa', I.caixa, cx)}
            <button className="nav-i" onClick={() => setAgentOpen(!agentOpen)} aria-expanded={agentOpen}>{I.agente}Agente</button>
            {nav('config', 'Configurações', I.config)}
            <div className="side-foot">
              <span><strong>{fullDate(today)}</strong></span>
              <span>{space === 'demo' ? 'Demonstração (dados fictícios)' : s.meta.origemBackup ? `Dados do backup Android exportado em ${new Date(s.meta.origemBackup.exportedAt).toLocaleDateString('pt-BR')}` : 'Dados guardados neste navegador'}</span>
            </div>
          </nav>
          <div className="mainwrap">
            <header className="topm">
              <span className="logo" aria-hidden="true">F</span>
              <strong style={{ flex: 1, fontFamily: "'Space Grotesk', sans-serif", fontSize: 17 }}>FinAI</strong>
              <button className="ic" onClick={() => go('arquivos')} aria-label="Arquivos">{I.arquivos}</button>
              <button className="ic" onClick={() => go('caixa')} aria-label="Caixa">{I.caixa}{cx ? <span className="badge">{cx}</span> : null}</button>
              <button className="ic" onClick={() => setAgentOpen(true)} aria-label="Abrir o agente">{I.agente}</button>
              <button className="ic" onClick={() => go('config')} aria-label="Configurações">{I.config}</button>
            </header>
            <main className="main">
              {tela === 'hoje' && <Hoje />}
              {tela === 'agenda' && <Agenda />}
              {tela === 'gastos' && <Gastos />}
              {tela === 'planos' && <Planos />}
              {tela === 'arquivos' && <Arquivos />}
              {tela === 'caixa' && <Caixa />}
              {tela === 'config' && <Config />}
            </main>
            <nav className="botnav" aria-label="Navegação inferior">
              {bn('hoje', 'Hoje', I.hoje)}
              {bn('agenda', 'Agenda', I.agenda)}
              <button className="bn plus" onClick={() => setModal({ kind: 'lancar' })}><span className="pl" aria-hidden="true">+</span>Lançar</button>
              {bn('gastos', 'Gastos', I.gastos)}
              {bn('planos', 'Planos', I.planos)}
            </nav>
          </div>
          {agentOpen && <AgentPanel />}
        </div>
        {backToAgent && !agentOpen && !modal && (
          <div className="backbar"><button className="btn pri sm" onClick={() => { setModal(null); setAgentOpen(true) }}>← Voltar ao agente</button></div>
        )}
        {modal && <Modal state={modal} />}
        {toast && (
          <div className="toast" role="status">
            <span>{toast.text}</span>
            {toast.acaoId && <button className="link" onClick={() => void undo(toast.acaoId!)}>Desfazer</button>}
            <button className="link" onClick={() => setToast(null)} aria-label="Fechar aviso">Fechar</button>
          </div>
        )}
      </div>
    </Ctx.Provider>
  )
}
