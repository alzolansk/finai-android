import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { PROVIDERS, type ProviderConfig } from '../agent/provider'
import { loadProviderConfig } from './provider-config'
import { dm } from '../domain/civil'
import { useApp } from './context'

const EXEMPLOS = ['Quanto tenho livre?', 'O que vence nos próximos 15 dias?', 'Quanto gastei em transporte este mês?', 'Quanto posso guardar?']

export function AgentPanel() {
  const app = useApp()
  const { agent, s, today, ctx } = app
  useSyncExternalStore(agent.subscribe, agent.getVersion)
  const [input, setInput] = useState('')
  const [provider, setProvider] = useState<ProviderConfig | null>(null)
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => {
    void loadProviderConfig().then(setProvider)
  }, [app.tela])
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [agent.version])

  const fatura = ctx.faturaId != null ? s.faturas.find((f) => f.id === ctx.faturaId) : null
  const send = (text: string, rotulo?: string) => {
    if (!text.trim() || agent.busy) return
    setInput('')
    void agent.send(text, ctx, today, undefined, rotulo)
  }
  const exemplos = fatura ? ['Quanto dessa fatura foi transporte?', 'Quanto dessa fatura foi alimentação?', ...EXEMPLOS.slice(0, 2)] : EXEMPLOS
  const temProvedor = provider && provider.provedor !== 'nenhum' && (provider.provedor === 'local' ? !!provider.modelo : !!provider.chave)
  const last = agent.messages[agent.messages.length - 1]

  return (
    <aside className="agent" aria-label="Agente financeiro">
      <div className="ag-h">
        <div className="between">
          <div><strong style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 16 }}>Agente</strong> <span className={`tag ${temProvedor ? 'em' : ''}`}>{temProvedor ? PROVIDERS[provider!.provedor as keyof typeof PROVIDERS].nome : 'Interpretação local'}</span></div>
          <button className="btn sm" onClick={() => app.setAgentOpen(false)}>Voltar</button>
        </div>
        <div className="note">
          {temProvedor ? 'O modelo só escolhe a ferramenta; recebe sua mensagem e nomes de contas, cartões e metas, nunca valores ou arquivos.' : 'Sem provedor configurado: entendo pedidos diretos, sem rede. Dá para ligar um modelo em Configurações.'} O código calcula o dinheiro e autoriza cada mudança.
        </div>
        <div className="note">
          Contexto: tela {app.tela}{fatura ? <> · fatura {fatura.referencia} de {dm(fatura.vencimento)} <button className="link" onClick={() => app.setFatura(null)}>tirar</button></> : null}{ctx.dia ? ` · dia ${dm(ctx.dia)}` : ''}
        </div>
        <div className="row wrap">
          <button className="btn sm" onClick={() => { agent.novoChat(); app.setFatura(null) }}>Novo chat</button>
          <button className="btn sm" onClick={() => app.setModal({ kind: 'memoria' })}>Sei sobre você</button>
        </div>
      </div>
      <div className="ag-msgs" aria-live="polite">
        {agent.messages.length === 0 && <div className="msg ai"><div className="mt">Pergunte sobre o seu dinheiro ou peça um lançamento. Cada número vem com a origem e abre o registro usado.</div></div>}
        {agent.messages.map((m) => {
          if (m.papel === 'usuario') return <div key={m.id} className="msg user">{m.texto}</div>
          const r = m.reply
          const p = r?.proposal
          const desfeita = r?.acaoId ? s.acoes.find((a) => a.id === r.acaoId)?.desfeitaEm != null : false
          const ultima = m === last
          return (
            <div key={m.id} className="msg ai">
              <div className="mt">{m.texto}</div>
              {r?.nota && <div className="note" style={{ marginTop: 6 }}>{r.nota}</div>}
              {r?.tool && <div className="tool">ferramenta: {r.tool}{m.via === 'provedor' ? ' · interpretado pelo modelo' : ''}</div>}
              {m.aviso && <div className="note" style={{ marginTop: 6 }}>{m.aviso}</div>}
              {r && r.sources.length > 0 && (
                <>
                  <div className="note" style={{ marginTop: 8 }}>Fontes</div>
                  <div className="srcs" style={{ marginTop: 4 }}>{r.sources.map((x, i) => <button key={i} className="src" onClick={() => app.open(x.target, 'agente')}>{x.label}</button>)}</div>
                </>
              )}
              {r?.opcoes && ultima && <div className="srcs">{r.opcoes.map((o, i) => <button key={i} className="src" disabled={agent.busy} onClick={() => send(o.enviar, o.rotulo)}>{o.rotulo}</button>)}</div>}
              {p && p.estado === 'pendente' && (
                <div className="srcs">
                  {p.variantes.length
                    ? p.variantes.map((v) => <button key={v.valor} className="src act" disabled={agent.busy} onClick={() => void agent.confirm(p.id, v.valor, ctx, today)}>{v.rotulo}</button>)
                    : <button className="src act" disabled={agent.busy} onClick={() => void agent.confirm(p.id, null, ctx, today)}>Confirmar</button>}
                  <button className="src" disabled={agent.busy} onClick={() => agent.cancel(p.id)}>Cancelar</button>
                </div>
              )}
              {p && p.estado !== 'pendente' && <div className="note" style={{ marginTop: 6 }}>{p.estado === 'aplicada' ? 'Proposta confirmada.' : p.estado === 'cancelada' ? 'Proposta cancelada: não vale mais.' : 'Proposta sem efeito: o registro mudou.'}</div>}
              {r?.acaoId && (
                <div className="srcs">
                  {desfeita ? <span className="note">Ação desfeita.</span> : <button className="src" disabled={agent.busy} onClick={() => void agent.undo(r.acaoId!, ctx, today)}>Desfazer</button>}
                </div>
              )}
            </div>
          )
        })}
        {agent.busy && <div className="typing">Calculando…</div>}
        <div ref={end} />
      </div>
      <div style={{ padding: '8px 12px 0' }} className="row wrap">{(agent.messages.length ? exemplos.slice(0, 2) : exemplos).map((t) => <button key={t} className="src" disabled={agent.busy} onClick={() => send(t)}>{t}</button>)}</div>
      <form className="ag-f" onSubmit={(e) => { e.preventDefault(); send(input) }}>
        <label htmlFor="ag-in" className="sr">Pergunte ao agente</label>
        <input id="ag-in" className="in" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Pergunte ou peça uma ação" autoComplete="off" />
        <button className="btn pri" type="submit" disabled={agent.busy || !input.trim()}>Enviar</button>
      </form>
    </aside>
  )
}
