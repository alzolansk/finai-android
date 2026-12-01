import { useEffect, useMemo, useState } from 'react'
import { NO_PROVIDER, PROVIDERS, httpProvider, type ProviderConfig, type ProviderId } from '../agent/provider'
import { loadProviderConfig, saveProviderConfig } from './provider-config'
import { contribute, editEntry, payDebtInstallment, saveGoal, saveLimit, setWatchState } from '../data/commands'
import { demoSnapshot } from '../data/demo'
import { installmentInMonth, salariesOf } from '../domain/cashflow'
import { type ISODate, addDays, addMonths, dm, dmy, ymAdd, ymAtDay, ymEnd, ymLong, ymOf } from '../domain/civil'
import { normalizeMerchant } from '../domain/importer/analyze'
import { brl, count, moneyInput, parseMoney } from '../domain/money'
import { accountsOf, byCategory, cardsOf, consumption, fold, goalAsk, goalRhythm, overview, upcoming } from '../domain/queries'
import { isRecurringSeries, occurrenceFor } from '../domain/series'
import { emptySnapshot, type Snapshot } from '../domain/types'
import { useApp } from './context'
import { exportar } from './arquivos'

// ── Gastos ──────────────────────────────────────────────────────────────

type Periodo = 'mes' | 'anterior' | 'tres' | 'ano'

export function Gastos() {
  const app = useApp()
  const { s, today } = app
  const [periodo, setPeriodo] = useState<Periodo>('mes')
  const [busca, setBusca] = useState('')
  const [cat, setCat] = useState<string | null>(null)
  const [limEd, setLimEd] = useState<{ cat: string; val: string } | null>(null)
  const cur = ymOf(today)
  const [de, ate, rotulo] = periodo === 'mes' ? [ymAtDay(cur, 1), today, ymLong(cur)]
    : periodo === 'anterior' ? [ymAtDay(ymAdd(cur, -1), 1), ymEnd(ymAdd(cur, -1)), ymLong(ymAdd(cur, -1))]
    : periodo === 'tres' ? [ymAtDay(ymAdd(cur, -2), 1), today, 'Últimos 3 meses']
    : [`${today.slice(0, 4)}-01-01`, today, `Ano de ${today.slice(0, 4)}`]
  const all = useMemo(() => consumption(s.transacoes, de, ate), [s.transacoes, de, ate])
  const q = fold(busca).trim()
  const found = q ? all.filter((t) => fold(`${t.descricao} ${t.categoria} ${t.contaOrigem}`).includes(q)) : all
  const cats = byCategory(found)
  const list = cat ? found.filter((t) => t.categoria === cat) : found
  const total = found.reduce((a, t) => a + t.valorCentavos, 0)
  const max = Math.max(1, ...cats.map((c) => c.cents))
  const merchants = useMemo(() => {
    const map = new Map<string, { nome: string; cents: number }>()
    for (const t of found.filter((x) => x.valorCentavos > 0)) {
      const k = normalizeMerchant(t.descricaoOriginal ?? t.descricao.replace(/ · parcela .*/, '')) || fold(t.descricao)
      const cur2 = map.get(k) ?? { nome: t.descricao.replace(/ · parcela .*/, ''), cents: 0 }
      map.set(k, { nome: cur2.nome, cents: cur2.cents + t.valorCentavos })
    }
    return [...map.values()].sort((a, b) => b.cents - a.cents).slice(0, 6)
  }, [found])
  const monthSpent = byCategory(consumption(s.transacoes, ymAtDay(cur, 1), today))
  const limits = s.orcamentos.filter((o) => o.mesReferencia === cur)
  return (
    <>
      <div className="page-h"><div><h1>Gastos</h1><div className="sub">Cartão conta pela data da compra; pagar a fatura não vira um segundo gasto</div></div></div>
      <div className="card stack" style={{ marginBottom: 16 }}>
        <div className="tabs">
          {([['mes', 'Este mês'], ['anterior', 'Mês passado'], ['tres', '3 meses'], ['ano', 'Ano']] as [Periodo, string][]).map(([k, l]) => <button key={k} className={`pill${periodo === k ? ' on' : ''}`} onClick={() => { setPeriodo(k); setCat(null) }}>{l}</button>)}
        </div>
        <label className="field">Buscar por lançamento, categoria ou estabelecimento<input className="in" type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Ex.: uber, mercado, Transporte" /></label>
      </div>
      <div className="split">
        <div className="stack" style={{ gap: 16 }}>
          <section className="card">
            <div className="note">Total no período · {rotulo}</div>
            <div style={{ font: "700 28px 'Space Grotesk', sans-serif" }} className="num">{brl(total)}</div>
            <div className="note">{count(found.length, 'lançamento', 'lançamentos')} de {dm(de)} a {dm(ate)}{q ? ` com "${busca}"` : ''}</div>
            <h3 style={{ margin: '14px 0 6px' }}>Por categoria</h3>
            <div className="stack" style={{ gap: 2 }}>
              {cats.map((c) => (
                <button key={c.categoria} className={`hb${cat === c.categoria ? ' on' : ''}`} onClick={() => setCat(cat === c.categoria ? null : c.categoria)} aria-label={`${c.categoria}: ${brl(c.cents)}`}>
                  <span className="trunc">{c.categoria}</span><span className="bar"><span style={{ width: `${Math.max(0, Math.round((c.cents / max) * 100))}%` }} /></span><span className="num r">{brl(c.cents)}</span>
                </button>
              ))}
              {cats.length === 0 && <p className="note">Nenhum gasto neste período.</p>}
            </div>
            {cats.some((c) => c.cents < 0) && <p className="note">Categorias com valor negativo são estornos: reduzem o consumo.</p>}
          </section>
          <section className="card">
            <div className="between wrap"><h2 style={{ margin: 0 }}>Lançamentos{cat ? <> · {cat} <span className="num">{brl(list.reduce((a, t) => a + t.valorCentavos, 0))}</span></> : null}</h2>{cat && <button className="btn sm" onClick={() => setCat(null)}>Todas as categorias</button>}</div>
            <div className="list" style={{ marginTop: 8 }}>
              {list.slice(0, 60).map((t) => (
                <button key={`${t.id}:${t.data}`} className="li-btn" onClick={() => app.open(t.faturaId != null ? { kind: 'fatura', id: t.faturaId, destaque: [t.id] } : { kind: 'transacao', id: t.id, month: ymOf(t.data) })}>
                  <span className="tag">{dm(t.data)}</span>
                  <span className="grow"><span className="trunc" style={{ display: 'block' }}>{t.descricao}</span><span className="note">{t.categoria} · {t.faturaId != null ? `cartão ${t.contaOrigem}` : t.contaOrigem}{t.origem === 'importado' ? ' · importado' : ''}</span></span>
                  <span className="num">{brl(t.valorCentavos)}</span>
                </button>
              ))}
            </div>
            {list.length > 60 && <p className="note">Mostrando os 60 mais recentes de {list.length}. Use a busca para achar os outros.</p>}
          </section>
        </div>
        <div className="stack" style={{ gap: 16 }}>
          <section className="card"><h2>Maiores estabelecimentos</h2><div className="list">
            {merchants.map((x) => <button key={x.nome} className="li-btn" onClick={() => setBusca(x.nome)}><span className="grow trunc">{x.nome}</span><span className="num">{brl(x.cents)}</span></button>)}
            {merchants.length === 0 && <p className="note">Sem gastos no período.</p>}
          </div></section>
          <section className="card stack"><h2 style={{ margin: 0 }}>Limites de {ymLong(cur)}</h2>
            {limits.map((l) => {
              const spent = monthSpent.find((c) => c.categoria === l.categoria)?.cents ?? 0
              const pct = Math.round((spent / l.limiteMensalCentavos) * 100)
              return (
                <div className="stack" style={{ gap: 4 }} key={l.id}>
                  <div className="between"><strong>{l.categoria}</strong><span className="num note">{brl(spent)} de {brl(l.limiteMensalCentavos)} · {pct}%</span></div>
                  <div className={`bar${pct >= 100 ? ' ng' : pct >= 80 ? ' wa' : ''}`}><span style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} /></div>
                  <div><button className="btn sm ghost" onClick={() => setLimEd({ cat: l.categoria, val: moneyInput(l.limiteMensalCentavos) })}>Editar</button></div>
                </div>
              )
            })}
            {limits.length === 0 && <p className="note" style={{ margin: 0 }}>Nenhum limite neste mês.</p>}
            {limEd ? (
              <div className="box stack">
                <label className="field">Categoria<select className="in" value={limEd.cat} onChange={(e) => setLimEd({ ...limEd, cat: e.target.value })}>{[...new Set([...monthSpent.map((c) => c.categoria), ...limits.map((l) => l.categoria), 'Alimentação', 'Transporte', 'Lazer', 'Compras'])].map((c) => <option key={c}>{c}</option>)}</select></label>
                <label className="field">Limite mensal<input className="in num" inputMode="decimal" value={limEd.val} onChange={(e) => setLimEd({ ...limEd, val: e.target.value })} /></label>
                <div className="row"><button className="btn sm pri" onClick={() => void app.run({ tipo: 'limite', resumo: `Limite de ${limEd.cat}: ${brl(parseMoney(limEd.val) ?? 0)}`, run: (d) => saveLimit(d, limEd.cat, cur, parseMoney(limEd.val) ?? 0) }).then((ok) => ok && setLimEd(null))}>Salvar limite</button><button className="btn sm" onClick={() => setLimEd(null)}>Cancelar</button></div>
              </div>
            ) : <div><button className="btn sm" onClick={() => setLimEd({ cat: 'Alimentação', val: '' })}>+ Limite</button></div>}
          </section>
          {s.assinaturas.length > 0 && (
            <section className="card"><h2>Assinaturas</h2><div className="list">
              {s.assinaturas.map((a) => <div className="li" key={a.id}><span className="grow"><strong>{a.nome}</strong> <span className="num">{brl(a.valorCentavos)}</span></span><span className={`tag ${a.status === 'ativa' ? 'em' : ''}`}>{a.status}</span></div>)}
            </div></section>
          )}
        </div>
      </div>
    </>
  )
}

// ── Planos ──────────────────────────────────────────────────────────────

export function Planos() {
  const app = useApp()
  const { s, today } = app
  const [tab, setTab] = useState<'metas' | 'comp'>('metas')
  const [vals, setVals] = useState<Record<number, string>>({})
  const [nova, setNova] = useState<{ nome: string; alvo: string; prazo: string } | null>(null)
  const o = overview(s, today)
  const conta = o.mainAccount || accountsOf(s)[0]
  return (
    <>
      <div className="page-h"><div><h1>Planos</h1><div className="sub">Metas, compromissos e dívidas</div></div>
        <div className="tabs"><button className={`pill${tab === 'metas' ? ' on' : ''}`} onClick={() => setTab('metas')}>Metas</button><button className={`pill${tab === 'comp' ? ' on' : ''}`} onClick={() => setTab('comp')}>Compromissos</button></div>
      </div>
      {tab === 'metas' && (
        <div className="stack" style={{ gap: 16 }}>
          <div className="grid g2">
            {s.objetivos.map((g) => {
              const r = goalRhythm(s, g, today)
              const pct = g.valorAlvoCentavos > 0 ? Math.min(100, Math.round((g.valorGuardadoCentavos / g.valorAlvoCentavos) * 100)) : 0
              const ask = goalAsk(g, today)
              return (
                <section className="card stack" key={g.id}>
                  <div className="between"><h2 style={{ margin: 0 }}>{g.nome}</h2><span className={`tag ${r.tom}`}>{r.selo}</span></div>
                  <div className="between"><span className="num" style={{ font: "700 22px 'Space Grotesk', sans-serif" }}>{brl(g.valorGuardadoCentavos)}</span>{g.valorAlvoCentavos > 0 && <span className="note num">de {brl(g.valorAlvoCentavos)} · {pct}%</span>}</div>
                  <div className="bar"><span style={{ width: `${pct}%` }} /></div>
                  <div className="note">{g.valorAlvoCentavos > 0 ? `Prazo ${dmy(g.prazo)} · pede ${brl(ask)} por mês` : 'Reserva contínua'}</div>
                  <div className="note">{r.ultimo ? `Último aporte em ${dmy(r.ultimo)} · média recente de ${brl(r.mensalCents)} por mês` : 'Nenhum aporte registrado ainda'}</div>
                  <form className="row" style={{ alignItems: 'flex-end' }} onSubmit={(e) => {
                    e.preventDefault()
                    const cents = parseMoney(vals[g.id] ?? '')
                    if (!cents || cents <= 0) return app.toast({ text: 'Informe quanto guardar.', erro: true })
                    void app.run({ tipo: 'guardar_meta', resumo: `Aporte de ${brl(cents)} em ${g.nome}`, run: (d) => contribute(d, g.id, cents, conta, today, g.rev) }).then((ok) => ok && setVals({ ...vals, [g.id]: '' }))
                  }}>
                    <label className="field grow">Guardar agora<input className="in num" inputMode="decimal" value={vals[g.id] ?? ''} onChange={(e) => setVals({ ...vals, [g.id]: e.target.value })} placeholder="R$ 0,00" /></label>
                    <button className="btn pri" type="submit">Guardar</button>
                  </form>
                </section>
              )
            })}
          </div>
          {s.objetivos.length === 0 && <p className="note">Nenhuma meta ainda.</p>}
          <p className="note" style={{ margin: 0 }}>Guardar registra um aporte: sai da conta {conta}, entra na meta e o livre diminui. Livre hoje: {brl(o.free?.freeCents ?? 0)}.</p>
          {nova ? (
            <section className="card stack"><h2 style={{ margin: 0 }}>Nova meta</h2>
              <div className="grid g3">
                <label className="field">Nome<input className="in" value={nova.nome} onChange={(e) => setNova({ ...nova, nome: e.target.value })} /></label>
                <label className="field">Valor alvo<input className="in num" inputMode="decimal" value={nova.alvo} onChange={(e) => setNova({ ...nova, alvo: e.target.value })} placeholder="R$ 0,00" /></label>
                <label className="field">Prazo<input className="in" type="date" value={nova.prazo} onChange={(e) => setNova({ ...nova, prazo: e.target.value })} /></label>
              </div>
              <div className="row"><button className="btn pri" onClick={() => void app.run({ tipo: 'nova_meta', resumo: `Meta criada: ${nova.nome}`, run: (d) => saveGoal(d, { nome: nova.nome, valorAlvoCentavos: parseMoney(nova.alvo) ?? 0, prazo: nova.prazo }) }).then((ok) => ok && setNova(null))}>Criar meta</button><button className="btn" onClick={() => setNova(null)}>Cancelar</button></div>
            </section>
          ) : <div><button className="btn" onClick={() => setNova({ nome: '', alvo: '', prazo: addMonths(today, 12) })}>+ Nova meta</button></div>}
        </div>
      )}
      {tab === 'comp' && (
        <div className="split">
          <section className="card stack"><h2 style={{ margin: 0 }}>Dívidas, da mais cara para a mais barata</h2>
            {[...s.dividas].filter((d) => d.parcelasRestantes > 0).sort((a, b) => b.taxaJurosMensalBasisPoints - a.taxaJurosMensalBasisPoints).map((x) => {
              const p = installmentInMonth(x, x.proximoVencimento ? ymOf(x.proximoVencimento) : ymOf(today), today)
              return (
                <div className="box stack" style={{ gap: 4 }} key={x.id}>
                  <div className="between"><strong>{x.nome}</strong><span className="tag wa">{(x.taxaJurosMensalBasisPoints / 100).toFixed(2).replace('.', ',')}% ao mês</span></div>
                  <div className="note">Parcela <span className="num">{brl(x.valorParcelaCentavos)}</span> · faltam {x.parcelasRestantes} · em aberto {brl(x.valorAbertoCentavos)}{p?.vencimento ? ` · próxima em ${dmy(p.vencimento)}${p.atrasada ? ' (atrasada)' : ''}` : ''}</div>
                  {p && <div><button className="btn sm" onClick={() => void app.run({ tipo: 'pagar_parcela', resumo: `Parcela de ${x.nome} paga (${brl(p.valorCentavos)})`, run: (d) => payDebtInstallment(d, x.id, conta, today, x.rev) })}>Registrar parcela de {brl(p.valorCentavos)}</button></div>}
                </div>
              )
            })}
            {s.dividas.filter((d) => d.parcelasRestantes > 0).length === 0 && <p className="note" style={{ margin: 0 }}>Nenhuma dívida em aberto.</p>}
          </section>
          <div className="stack" style={{ gap: 16 }}>
            <section className="card"><h2>Próximos 60 dias</h2><div className="list">
              {upcoming(s, today, 60, 12).map((m, i) => <div className="li" key={i}><span className="tag">{dm(m.date)}</span><span className="grow trunc">{m.descricao}</span><span className="num neg">{brl(-m.cents)}</span></div>)}
            </div></section>
            <section className="card"><h2>Compras parceladas no cartão</h2><div className="list">
              {parceladas(s, today).map((f) => <div className="li" key={f.nome} style={{ alignItems: 'flex-start' }}><span className="grow"><strong>{f.nome}</strong><br /><span className="note">{f.txt}</span></span></div>)}
              {parceladas(s, today).length === 0 && <p className="note">Nenhuma compra parcelada em aberto.</p>}
            </div></section>
          </div>
        </div>
      )}
    </>
  )
}

function parceladas(s: Snapshot, today: ISODate): { nome: string; txt: string }[] {
  const groups = new Map<string, { nome: string; total: number; restantes: number; cents: number; ultima: ISODate }>()
  for (const t of s.transacoes) {
    if (!t.compraId || t.parcelasTotal == null || t.parcelasTotal < 2 || t.faturaId == null) continue
    const f = s.faturas.find((x) => x.id === t.faturaId)
    if (!f) continue
    const g = groups.get(t.compraId) ?? { nome: t.descricao.replace(/ · parcela .*/, ''), total: t.parcelasTotal, restantes: 0, cents: t.valorCentavos, ultima: f.vencimento }
    if (f.vencimento >= today) g.restantes++
    if (f.vencimento > g.ultima) g.ultima = f.vencimento
    groups.set(t.compraId, g)
  }
  return [...groups.values()].filter((g) => g.restantes > 0).map((g) => ({ nome: g.nome, txt: `${g.restantes} de ${g.total} parcelas de ${brl(g.cents)} ainda por vencer · libera depois de ${dmy(g.ultima)}` }))
}

// ── Caixa ───────────────────────────────────────────────────────────────

interface Aviso { id: string; tag: string; tom: string; titulo: string; texto: string; abrir: () => void }

function avisos(s: Snapshot, today: ISODate, open: ReturnType<typeof useApp>['open'] | null): Aviso[] {
  const out: Aviso[] = []
  const o = overview(s, today)
  if (o.free?.shortfall) out.push({ id: 'falta', tag: 'Falta prevista', tom: 'ng', titulo: `Faltam ${brl(o.free.shortfall.cents)} a partir de ${dm(o.free.shortfall.date)}`, texto: o.free.shortfall.causa ? `O saldo previsto fica negativo com ${o.free.shortfall.causa}.` : 'O saldo previsto fica negativo antes da próxima renda.', abrir: () => open?.({ kind: 'dia', date: o.free!.shortfall!.date }) })
  else if (o.free?.insideMargin) out.push({ id: 'margem', tag: 'Margem em uso', tom: 'wa', titulo: 'O saldo previsto entra na margem de segurança', texto: `Menor saldo previsto: ${brl(o.free.lowest.cents)} em ${dm(o.free.lowest.date)}.`, abrir: () => open?.({ kind: 'dia', date: o.free!.lowest.date }) })
  for (const c of s.contas) {
    if (c.status === 'pago') continue
    const f = s.faturas.find((x) => x.contaId === c.id)
    const abrir = () => open?.(f ? { kind: 'fatura', id: f.id } : { kind: 'conta', id: c.id })
    if (c.vencimento < today) out.push({ id: `c${c.id}`, tag: c.tipo === 'a_receber' ? 'Entrada atrasada' : 'Conta atrasada', tom: 'ng', titulo: `${c.nome}: ${brl(c.valorCentavos)}`, texto: `Venceu em ${dmy(c.vencimento)}. ${c.tipo === 'a_receber' ? 'Não conta no livre enquanto não for marcada como recebida.' : 'Sai do saldo previsto hoje, até ser paga.'}`, abrir })
    else if (c.vencimento === today) out.push({ id: `c${c.id}`, tag: 'Vence hoje', tom: 'wa', titulo: `${c.nome}: ${brl(c.valorCentavos)}`, texto: 'Marque como paga quando pagar: o saldo muda no dia do pagamento.', abrir })
    else if (c.vencimento <= addDays(today, 3) && c.tipo === 'a_pagar') out.push({ id: `c${c.id}`, tag: 'Vence em breve', tom: 'bl', titulo: `${c.nome}: ${brl(c.valorCentavos)}`, texto: `Vence em ${dmy(c.vencimento)}.`, abrir })
  }
  return out
}

/** Quantos itens pedem atenção: avisos de hoje e acompanhamentos cuja condição ficou verdadeira. */
export function caixaCount(s: Snapshot, today: ISODate): number {
  const livre = overview(s, today).free?.freeCents ?? 0
  return avisos(s, today, null).filter((a) => a.tom !== 'bl').length + s.acompanhamentos.filter((a) => a.estado === 'ativo' && livre >= a.valorCentavos && a.valorCentavos > 0).length
}

export function Caixa() {
  const app = useApp()
  const { s, today } = app
  const [tab, setTab] = useState<'avisos' | 'acomp'>('avisos')
  const list = avisos(s, today, app.open)
  const livre = overview(s, today).free?.freeCents ?? 0
  return (
    <>
      <div className="page-h"><div><h1>Caixa</h1><div className="sub">Avisos e acompanhamentos</div></div>
        <div className="tabs"><button className={`pill${tab === 'avisos' ? ' on' : ''}`} onClick={() => setTab('avisos')}>Avisos ({list.length})</button><button className={`pill${tab === 'acomp' ? ' on' : ''}`} onClick={() => setTab('acomp')}>Acompanhamentos ({s.acompanhamentos.filter((a) => a.estado === 'ativo').length})</button></div>
      </div>
      {tab === 'avisos' && (
        <div className="stack">
          {list.map((i) => (
            <section className="card stack" style={{ gap: 6 }} key={i.id}>
              <span className={`tag ${i.tom}`} style={{ alignSelf: 'flex-start' }}>{i.tag}</span>
              <strong>{i.titulo}</strong><span className="note">{i.texto}</span>
              <div><button className="btn sm pri" onClick={i.abrir}>Abrir o registro</button></div>
            </section>
          ))}
          {list.length === 0 && <p className="note">Nada pedindo atenção hoje.</p>}
          <p className="note">Os avisos são recalculados dos seus registros cada vez que você abre. Sugestões de lançamento por notificação bancária existem só no Android; na web elas chegam prontas pelo backup, como lançamentos.</p>
        </div>
      )}
      {tab === 'acomp' && (
        <div className="stack">
          {s.acompanhamentos.map((a) => {
            const ok = a.valorCentavos > 0 && livre >= a.valorCentavos
            return (
              <section className="card stack" style={{ gap: 6 }} key={a.id}>
                <div className="between"><strong>{a.descricao}</strong><span className={`tag ${a.estado !== 'ativo' ? '' : ok ? 'em' : 'wa'}`}>{a.estado !== 'ativo' ? 'Encerrado' : ok ? 'Condição verdadeira hoje' : 'Ainda não'}</span></div>
                <span className="note">Condição: livre de pelo menos {brl(a.valorCentavos)}. Livre hoje: {brl(livre)}.</span>
                {a.estado === 'ativo' && <div className="row"><button className="btn sm" onClick={() => app.go('hoje')}>Ver o livre</button><button className="btn sm ghost" onClick={() => void app.run({ tipo: 'encerrar_acompanhamento', resumo: `Acompanhamento encerrado: ${a.descricao}`, run: (d) => { setWatchState(d, a.id, 'cancelado', null, today); return true } })}>Cancelar acompanhamento</button></div>}
              </section>
            )
          })}
          {s.acompanhamentos.length === 0 && <p className="note">Nenhum acompanhamento. Peça ao agente: "Me avise quando couber guardar R$ 200".</p>}
        </div>
      )}
    </>
  )
}

// ── Configurações ───────────────────────────────────────────────────────

export function Config() {
  const app = useApp()
  const { s, today, store, space } = app
  const o = overview(s, today)
  const salario = salariesOf(s.transacoes).find((t) => isRecurringSeries(t)) ?? null
  const atual = salario ? occurrenceFor(salario, ymOf(today)) ?? salario : null
  const [valor, setValor] = useState(atual ? moneyInput(atual.valorCentavos) : '')
  const [diaPg, setDiaPg] = useState(atual ? String(Number(atual.data.slice(8, 10))) : '5')
  const [confirmZero, setConfirmZero] = useState(false)
  const setMargin = (delta: number) => void store.updateMeta({ margemCentavos: Math.max(0, s.meta.margemCentavos + delta) })

  const salvarRenda = () => {
    const cents = parseMoney(valor)
    const day = Number(diaPg)
    if (!cents || cents <= 0 || !(day >= 1 && day <= 31)) return app.toast({ text: 'Confira o valor e o dia do pagamento.', erro: true })
    if (salario) {
      // Vale da próxima ocorrência em diante: o que já foi recebido não muda.
      const proxMes = (occurrenceFor(salario, ymOf(today))?.data ?? '') > today ? ymOf(today) : ymAdd(ymOf(today), 1)
      const data = ymAtDay(proxMes, Math.min(day, Number(ymEnd(proxMes).slice(8, 10))))
      void app.run({ tipo: 'renda', resumo: `Renda: ${brl(cents)} no dia ${day}, a partir de ${dmy(data)}`, run: (d) => editEntry(d, { id: salario.id, rev: salario.rev, month: proxMes, scope: 'esta_e_proximas', change: { data, valorCentavos: cents, descricao: salario.descricao, categoria: salario.categoria, contaOrigem: salario.contaOrigem } }) })
    } else {
      let data = ymAtDay(ymOf(today), Math.min(day, Number(ymEnd(ymOf(today)).slice(8, 10))))
      if (data <= today) data = ymAtDay(ymAdd(ymOf(today), 1), Math.min(day, 28))
      void app.run({
        tipo: 'renda', resumo: `Renda cadastrada: ${brl(cents)} no dia ${day}`,
        run: (d) => d.put('transacoes', { ...emptyIncome(data, cents, o.mainAccount || accountsOf(s)[0], day) }),
      })
    }
  }

  return (
    <>
      <div className="page-h"><div><h1>Configurações</h1><div className="sub">{space === 'demo' ? 'Demonstração: dados fictícios, separados dos seus' : 'Base pessoal, guardada neste navegador'}</div></div></div>
      <div className="grid g2">
        <section className="card"><h2>Contas e cartões</h2><div className="list">
          {o.accounts.map((c) => <div className="li" key={c.account}><span className="grow">{c.account} <span className="note">· conta{c.account === o.mainAccount ? ' principal' : ''}</span></span><span className="num">{brl(c.cents)}</span></div>)}
          {cardsOf(s).map((c) => <div className="li" key={c}><span className="grow">{c}</span><span className="note">cartão · {s.faturas.filter((f) => fold(f.referencia) === fold(c)).length} fatura(s)</span></div>)}
        </div><p className="note">Contas e cartões nascem dos lançamentos: use um nome novo no "+ Lançar" ou na importação de fatura.</p></section>

        <section className="card stack"><h2 style={{ margin: 0 }}>Minha renda</h2>
          {salario ? <div className="note">{salario.descricao}: {brl(atual!.valorCentavos)} todo dia {Number(atual!.data.slice(8, 10))}, na conta {salario.contaOrigem}.{salario.rendaGrupo ? ' Salário dividido em adiantamento e saldo: a divisão se altera no Android.' : ''}</div> : <div className="note">Nenhuma renda recorrente cadastrada. Sem ela não há "livre até".</div>}
          <div className="grid g2">
            <label className="field">Valor{salario?.rendaGrupo ? ' desta parte' : ' total'}<input className="in num" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} /></label>
            <label className="field">Dia do pagamento<input className="in" inputMode="numeric" value={diaPg} onChange={(e) => setDiaPg(e.target.value.replace(/\D/g, ''))} /></label>
          </div>
          <div><button className="btn pri" onClick={salvarRenda}>Salvar renda</button></div>
          <p className="note" style={{ margin: 0 }}>Vale do próximo recebimento em diante. Uma ocorrência isolada se altera pela Agenda (clique no recebimento).</p>
        </section>

        <section className="card stack"><h2 style={{ margin: 0 }}>Margem de segurança</h2>
          <div className="row"><button className="btn sm" onClick={() => setMargin(-5000)} aria-label="Diminuir margem">−</button><strong className="num">{brl(s.meta.margemCentavos)}</strong><button className="btn sm" onClick={() => setMargin(5000)} aria-label="Aumentar margem">+</button></div>
          <p className="note" style={{ margin: 0 }}>O padrão do Android é R$ 300. O livre é o menor saldo previsto menos esta margem.</p>
        </section>

        <Provedor />

        <section className="card stack"><h2 style={{ margin: 0 }}>Privacidade e dados</h2>
          <p className="note" style={{ margin: 0 }}>Tudo fica no IndexedDB deste navegador ({count(s.transacoes.length, 'lançamento', 'lançamentos')}, {count(s.acoes.length, 'ação registrada', 'ações registradas')}). {s.meta.origemBackup ? `Origem: backup "${s.meta.origemBackup.arquivo}", exportado em ${new Date(s.meta.origemBackup.exportedAt).toLocaleString('pt-BR')}, datas pelo ${s.meta.origemBackup.fuso}.` : ''} Limpar os dados do navegador apaga esta base: exporte de vez em quando.</p>
          <div className="row wrap">
            <button className="btn" onClick={() => exportar(s)}>Exportar meus dados</button>
            <button className="btn" onClick={() => app.go('arquivos')}>Restaurar de um arquivo</button>
            <button className="btn" onClick={() => app.setModal({ kind: 'memoria' })}>Sei sobre você</button>
          </div>
          <div className="row wrap">
            {space === 'pessoal' ? <button className="btn" onClick={() => void (async () => { const probe = new (store.constructor as typeof import('../data/store').Store)(); await probe.open('demo'); if (probe.isEmpty) await probe.replaceAll(demoSnapshot(today, Date.now())); probe.close(); await app.switchSpace('demo') })()}>Abrir a demonstração</button>
              : <><button className="btn" onClick={() => void app.switchSpace('pessoal')}>Ir para os meus dados</button><button className="btn" onClick={() => void store.replaceAll(demoSnapshot(today, Date.now())).then(() => app.agent.novoChat())}>Reiniciar demonstração</button></>}
            {!confirmZero && <button className="btn danger" onClick={() => setConfirmZero(true)}>Apagar tudo deste espaço</button>}
          </div>
          {confirmZero && <div className="box ng stack"><span>Apaga todos os dados {space === 'demo' ? 'da demonstração' : 'da base pessoal'} neste navegador, inclusive o histórico de ações. Não dá para desfazer; exporte antes se quiser guardar.</span><div className="row"><button className="btn danger" onClick={() => void store.replaceAll(emptySnapshot(Date.now())).then(() => { app.agent.novoChat(); app.files.reset(); setConfirmZero(false); app.go('hoje') })}>Apagar e começar do zero</button><button className="btn" onClick={() => setConfirmZero(false)}>Cancelar</button></div></div>}
        </section>

        <section className="card stack"><h2 style={{ margin: 0 }}>Só no Android</h2>
          <p className="note" style={{ margin: 0 }}>Captura de notificações bancárias, widget "Livre até o salário", bloqueio por biometria e backup automático diário são capacidades do aparelho. A sincronização direta com o celular ainda não existe: a troca é pelo arquivo de backup, em Arquivos.</p>
        </section>
      </div>
    </>
  )
}

function emptyIncome(data: ISODate, cents: number, conta: string, day: number) {
  return {
    id: 0, data, descricao: 'Salário', valorCentavos: cents, categoria: 'Renda', contaOrigem: conta, recorrente: true, tipo: 'Receita', origem: 'manual',
    faturaId: null, extra: false, rendaPrincipal: true, compraId: null, parcelaNumero: null, parcelasTotal: null, objetivoId: null, contaDestino: null,
    recorrenteAte: null, diaRecorrencia: day, excecoes: '', serieId: null, competenciaDeslocamento: 0, rendaGrupo: null, rendaParte: null, rendaDivisao: null, rev: 0,
  }
}

function Provedor() {
  const app = useApp()
  const [cfg, setCfg] = useState<ProviderConfig>(NO_PROVIDER)
  const [status, setStatus] = useState<string | null>(null)
  useEffect(() => {
    void loadProviderConfig().then(setCfg)
  }, [])
  const def = cfg.provedor !== 'nenhum' ? PROVIDERS[cfg.provedor] : null
  const salvar = async () => {
    await saveProviderConfig(cfg)
    app.toast({ text: cfg.provedor === 'nenhum' ? 'Agente em interpretação local.' : `Provedor salvo: ${def!.nome}.` })
  }
  const testar = async () => {
    setStatus('Testando…')
    const p = httpProvider(cfg)
    if (!p) return setStatus(cfg.provedor === 'local' ? 'Informe o modelo do servidor local.' : 'Informe a chave.')
    try {
      // Teste sem nenhum dado financeiro: só confirma que o provedor responde.
      const out = await p.complete([{ role: 'system', content: 'Responda apenas com a palavra: ok' }, { role: 'user', content: 'teste' }])
      setStatus(`Respondeu: "${out.trim().slice(0, 40)}". Conexão funcionando.`)
    } catch (e) {
      setStatus((e as Error).message)
    }
  }
  return (
    <section className="card stack"><h2 style={{ margin: 0 }}>Provedor de IA do agente</h2>
      <p className="note" style={{ margin: 0 }}>Opcional. Sem provedor o agente entende pedidos diretos, sem rede. Com provedor, o modelo só escolhe a ferramenta: recebe a sua mensagem, a data, a tela aberta e os nomes de categorias, contas, cartões, metas e o que está em "Sei sobre você". Nunca valores, lançamentos, arquivos ou backup.</p>
      <label className="field">Provedor
        <select className="in" value={cfg.provedor} onChange={(e) => { setCfg({ ...cfg, provedor: e.target.value as ProviderId }); setStatus(null) }}>
          <option value="nenhum">Nenhum (interpretação local)</option>
          {(Object.keys(PROVIDERS) as Exclude<ProviderId, 'nenhum'>[]).map((k) => <option key={k} value={k}>{PROVIDERS[k].nome}</option>)}
        </select>
      </label>
      {def && cfg.provedor !== 'local' && (
        <>
          <label className="field">Chave de API<input className="in" type="password" autoComplete="off" value={cfg.chave} onChange={(e) => setCfg({ ...cfg, chave: e.target.value })} placeholder={`Crie em ${def.ondeCriarChave}`} /></label>
          <div className="note">Modelo gratuito fixo, o mesmo do Android: <code>{def.modelo}</code>. Se o provedor falhar, o agente usa a interpretação local; não troca para modelo pago.</div>
        </>
      )}
      {cfg.provedor === 'local' && (
        <div className="grid g2">
          <label className="field">Endereço<input className="in" value={cfg.baseUrl} onChange={(e) => setCfg({ ...cfg, baseUrl: e.target.value })} placeholder={PROVIDERS.local.endpoint} /></label>
          <label className="field">Modelo<input className="in" value={cfg.modelo} onChange={(e) => setCfg({ ...cfg, modelo: e.target.value })} placeholder="ex.: llama3.1" /></label>
        </div>
      )}
      <div className="row wrap"><button className="btn pri" onClick={() => void salvar()}>Salvar</button>{cfg.provedor !== 'nenhum' && <button className="btn" onClick={() => void testar()}>Testar conexão</button>}</div>
      {status && <div className="box" role="status">{status}</div>}
      <p className="note" style={{ margin: 0 }}>A chave fica só neste navegador, num armazenamento separado dos dados: não entra em exportação, backup nem no histórico de ações. Quem usa este computador com o seu perfil do navegador tem acesso a ela.</p>
    </section>
  )
}
