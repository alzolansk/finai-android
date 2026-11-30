import { useEffect, useMemo, useState } from 'react'
import { type ExtraMovement, type Movement, monthLows, paymentWindow, project } from '../domain/cashflow'
import { type ISODate, addDays, dm, dmy, fullDate, weekday, ymAdd, ymAtDay, ymEnd, ymLong, ymOf, ymShort } from '../domain/civil'
import { brl, brlSigned, parseMoney } from '../domain/money'
import { agenda, movementKind, overview } from '../domain/queries'
import { newId } from '../data/store'
import { useApp } from './context'
import { targetOf } from './modais'

interface Desejo { id: string; nome: string; valorCentavos: number }

export function Agenda() {
  const app = useApp()
  const { s, today } = app
  const [view, setView] = useState<'mes' | 'seq'>('mes')
  const mes = app.agenda.mes
  const dia = app.agenda.dia
  const [desejos, setDesejos] = useState<Desejo[]>([])
  useEffect(() => {
    void app.store.kvGet<Desejo[]>('desejos').then((d) => setDesejos(d ?? []))
  }, [app.store, app.space])
  const saveDesejos = (next: Desejo[]) => {
    setDesejos(next)
    void app.store.kvSet('desejos', next)
  }

  // Cenário: cada desejo entra na primeira data em que cabe, depois dos anteriores. Só na memória.
  const horizon = addDays(today, 183)
  const cenario = useMemo(() => {
    const extras: ExtraMovement[] = []
    const linhas = desejos.map((w) => {
      const p = project(s.contas, s.transacoes, s.dividas, today, horizon, extras)
      const win = paymentWindow(p, w.valorCentavos, s.meta.margemCentavos)
      const quando = win.firstWithMargin
      if (quando) extras.push({ date: quando, cents: -w.valorCentavos, label: w.nome })
      return { w, quando, soComMargem: !quando && win.firstViable ? win.firstViable : null, menor: win.lowestAfter }
    })
    return { extras, linhas }
  }, [desejos, s, today, horizon])

  const first = ymAtDay(mes, 1)
  const gridStart = addDays(first, -weekday(first))
  const gridEnd = addDays(ymEnd(mes), 6 - weekday(ymEnd(mes)))
  const days = useMemo(() => agenda(s, today, gridStart, gridEnd, cenario.extras), [s, today, gridStart, gridEnd, cenario.extras])
  const cells: ISODate[] = []
  for (let d = gridStart; d <= gridEnd; d = addDays(d, 1)) cells.push(d)
  const free = overview(s, today).free
  const lowest = free?.lowest.date
  const sel = days.get(dia) ?? agenda(s, today, dia, dia, cenario.extras).get(dia)!
  const openMovement = (m: Movement) => {
    const t = targetOf(s, m)
    if (t) app.open(t)
  }
  const chipCls = (m: Movement) => (m.source == null ? 'chip sim' : m.status === 'Realizado' || m.status === 'Pago' || m.status === 'Recebido' ? 'chip paid' : m.cents > 0 ? 'chip inc' : 'chip outc')
  const dotCls = (m: Movement) => (m.source == null ? 'dot sim' : m.cents > 0 ? 'dot inc' : 'dot outc')

  // Entre recebimentos: do dia de hoje até a véspera da próxima renda.
  const seq = free ? free.movements : []
  const realizados = sel.movements.filter((m) => m.status === 'Realizado' || m.status === 'Pago' || m.status === 'Recebido')
  const previstos = sel.movements.filter((m) => !realizados.includes(m))

  return (
    <>
      <div className="page-h">
        <div><h1>Agenda</h1><div className="sub">Saldo depois de cada evento, pela data efetiva</div></div>
        <div className="tabs">
          <button className={`pill${view === 'mes' ? ' on' : ''}`} onClick={() => setView('mes')}>Mês</button>
          <button className={`pill${view === 'seq' ? ' on' : ''}`} onClick={() => setView('seq')}>Entre recebimentos</button>
        </div>
      </div>
      <div className="split">
        <div className="stack" style={{ gap: 16 }}>
          {view === 'mes' && (
            <section className="card">
              <div className="between" style={{ marginBottom: 8 }}>
                <button className="btn sm" onClick={() => app.setAgenda(ymAtDay(ymAdd(mes, -1), 1))} aria-label="Mês anterior">‹</button>
                <h2 style={{ margin: 0 }}>{ymLong(mes)}</h2>
                <div className="row"><button className="btn sm" onClick={() => app.setAgenda(today)}>Hoje</button><button className="btn sm" onClick={() => app.setAgenda(ymAtDay(ymAdd(mes, 1), 1))} aria-label="Próximo mês">›</button></div>
              </div>
              <div className="cal" role="grid" aria-label="Calendário">
                {['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'].map((w) => <span key={w} className="wd">{w}</span>)}
                {cells.map((d) => {
                  const day = days.get(d)!
                  const cls = ['cell', ymOf(d) !== mes ? 'out' : '', d === today ? 'today' : '', d === dia ? 'sel' : '', d === lowest ? 'low' : ''].filter(Boolean).join(' ')
                  return (
                    <button key={d} className={cls} onClick={() => app.setAgenda(d)} aria-label={`${fullDate(d)}: ${day.movements.length} movimento(s)${day.balanceCents != null ? `, saldo ${brl(day.balanceCents)}` : ''}`}>
                      <span className="dn">{Number(d.slice(8, 10))}</span>
                      {day.movements.slice(0, 2).map((m, i) => <span key={i} className={chipCls(m)}>{m.cents > 0 ? '+' : '−'} {m.descricao}</span>)}
                      {day.emAberto.slice(0, 1).map((m, i) => <span key={`a${i}`} className="chip outc">! {m.descricao}</span>)}
                      {day.movements.length > 2 && <span className="note" style={{ fontSize: 10 }}>+{day.movements.length - 2}</span>}
                      <span className="dots">{day.movements.slice(0, 4).map((m, i) => <span key={i} className={dotCls(m)} />)}</span>
                      <span className="cb num">{day.balanceCents != null ? brl(day.balanceCents).replace('R$ ', '') : ''}</span>
                    </button>
                  )
                })}
              </div>
              <div className="row wrap note" style={{ marginTop: 8 }}><span className="chip inc">+ entrada</span><span className="chip outc">− saída prevista</span><span className="chip sim">simulação</span><span className="chip paid">realizado</span><span>Valor no rodapé: saldo ao fim do dia</span></div>
            </section>
          )}
          {view === 'seq' && (
            <section className="card">
              <h2>{free ? `De hoje até ${dm(free.windowEnd)}, véspera do próximo recebimento` : 'Sem renda cadastrada'}</h2>
              <div className="list">
                {free && <div className="li"><span className="tag">{dm(today)}</span><span className="grow">Saldo em conta hoje</span><span className="num">{brl(free.accountCents)}</span></div>}
                {seq.map((m, i) => (
                  <button key={i} className="li-btn" onClick={() => openMovement(m)}>
                    <span className={`tag${m.date === lowest ? ' wa' : ''}`}>{dm(m.date)}</span>
                    <span className="grow"><span className="trunc" style={{ display: 'block' }}>{m.descricao}</span><span className="note">{movementKind(s, m)}{m.movedFrom ? ` · venceu ${dm(m.movedFrom)}` : ''} · saldo depois <span className="num">{brl(m.balanceAfterCents ?? 0)}</span></span></span>
                    <span className={`num ${m.cents < 0 ? 'neg' : 'pos'}`}>{brlSigned(m.cents)}</span>
                  </button>
                ))}
                {free && seq.length === 0 && <p className="note">Nada previsto até lá.</p>}
                {!free && <p className="note">Cadastre a renda em Configurações para ver o período entre recebimentos.</p>}
              </div>
            </section>
          )}
          <section className="card stack" aria-label="Posso comprar?">
            <h2 style={{ margin: 0 }}>Posso comprar?</h2>
            <p className="note" style={{ margin: 0 }}>Lista de desejos. A ordem importa: cada item usa o que sobrou depois dos anteriores. É uma simulação: nada é registrado sem você pedir.</p>
            {cenario.linhas.map(({ w, quando, soComMargem, menor }, i) => (
              <div className="box stack" key={w.id}>
                <div className="between wrap">
                  <strong>{i + 1}. {w.nome} · <span className="num">{brl(w.valorCentavos)}</span></strong>
                  <span className={`tag ${quando === today ? 'em' : quando ? 'bl' : 'wa'}`}>{quando === today ? 'Cabe hoje' : quando ? `Cabe a partir de ${dmy(quando)}` : soComMargem ? `Só usando a margem, em ${dmy(soComMargem)}` : 'Não cabe em 6 meses'}</span>
                </div>
                {quando && menor && <span className="note">Menor saldo previsto depois da compra: {brl(menor.cents)} em {dm(menor.date)}, mantendo a margem de {brl(s.meta.margemCentavos)}.</span>}
                <div className="row wrap">
                  <button className="btn sm" disabled={i === 0} onClick={() => { const n = [...desejos]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; saveDesejos(n) }} aria-label={`Subir ${w.nome} na ordem`}>↑</button>
                  <button className="btn sm" disabled={i === desejos.length - 1} onClick={() => { const n = [...desejos]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; saveDesejos(n) }} aria-label={`Descer ${w.nome} na ordem`}>↓</button>
                  {quando && <button className="btn sm" onClick={() => app.setAgenda(quando)}>Ver o dia</button>}
                  {quando === today && <button className="btn sm pri" onClick={() => app.setModal({ kind: 'lancar', preset: { descricao: w.nome, valorCentavos: w.valorCentavos } })}>Registrar compra</button>}
                  <button className="btn sm ghost" onClick={() => saveDesejos(desejos.filter((x) => x.id !== w.id))}>Remover</button>
                </div>
              </div>
            ))}
            {cenario.linhas.length > 0 && <MonthLows extras={cenario.extras} horizon={horizon} />}
            <NovoDesejo onAdd={(nome, valorCentavos) => saveDesejos([...desejos, { id: newId(), nome, valorCentavos }])} />
          </section>
        </div>
        <div className="stack" style={{ gap: 16 }}>
          <section className="card stack" aria-label="Detalhe do dia">
            <h2 style={{ margin: 0 }}>{fullDate(dia)}</h2>
            {sel.balanceCents != null && <div className="note">Saldo {dia >= today ? 'previsto ' : ''}ao fim do dia: <strong className="num">{brl(sel.balanceCents)}</strong></div>}
            {realizados.length > 0 && (
              <>
                <h3>Realizado</h3>
                <div className="list">{realizados.map((m, i) => (
                  <button key={i} className="li-btn" onClick={() => openMovement(m)}><span className="grow"><span className="trunc" style={{ display: 'block' }}>{m.descricao}</span><span className="note">{movementKind(s, m)} · {m.status}{m.movedFrom ? ` · vencimento ${dm(m.movedFrom)}` : ''}</span></span><span className={`num ${m.cents < 0 ? 'neg' : 'pos'}`}>{brlSigned(m.cents)}</span></button>
                ))}</div>
              </>
            )}
            {previstos.length > 0 && (
              <>
                <h3>Previsto</h3>
                <div className="list">{previstos.map((m, i) => (
                  <button key={i} className="li-btn" onClick={() => openMovement(m)} disabled={m.source == null}><span className="grow"><span className="trunc" style={{ display: 'block' }}>{m.descricao}</span><span className="note">{m.source == null ? 'Simulação da lista de desejos' : movementKind(s, m)} · {m.status}{m.movedFrom ? ` · venceu ${dm(m.movedFrom)}` : ''}{m.balanceAfterCents != null ? <> · saldo depois <span className="num">{brl(m.balanceAfterCents)}</span></> : null}</span></span><span className={`num ${m.cents < 0 ? 'neg' : 'pos'}`}>{brlSigned(m.cents)}</span></button>
                ))}</div>
              </>
            )}
            {sel.emAberto.length > 0 && (
              <>
                <h3>Venceu neste dia e está em aberto</h3>
                <div className="list">{sel.emAberto.map((m, i) => (
                  <button key={i} className="li-btn" onClick={() => openMovement(m)}><span className="grow"><span className="trunc" style={{ display: 'block' }}>{m.descricao}</span><span className="note">{movementKind(s, m)} · atrasado: sai do saldo previsto de hoje, até ser pago</span></span><span className="num neg">{brlSigned(m.cents)}</span></button>
                ))}</div>
              </>
            )}
            {sel.movements.length === 0 && sel.emAberto.length === 0 && <p className="note">Nada neste dia.</p>}
            <div className="row wrap">
              <button className="btn sm" onClick={() => app.setModal({ kind: 'lancar', preset: { data: dia } })}>+ Lançar neste dia</button>
              <button className="btn sm" onClick={() => app.setModal({ kind: 'nova_conta', data: dia })}>+ Conta a pagar ou a receber</button>
            </div>
          </section>
          <Totais />
        </div>
      </div>
    </>
  )
}

function MonthLows({ extras, horizon }: { extras: ExtraMovement[]; horizon: ISODate }) {
  const { s, today } = useApp()
  const antes = monthLows(project(s.contas, s.transacoes, s.dividas, today, horizon))
  const depois = monthLows(project(s.contas, s.transacoes, s.dividas, today, horizon, extras))
  return (
    <div className="list">
      <div className="li note"><span className="grow">Pior saldo do mês</span><span style={{ width: 110 }} className="r">sem a lista</span><span style={{ width: 110 }} className="r">com a lista</span></div>
      {antes.slice(0, 4).map((a, i) => (
        <div className="li" key={a.month}><span className="grow">{ymShort(a.month)}</span><span className="num r" style={{ width: 110 }}>{brl(a.low.cents)}</span><span className={`num r ${depois[i].low.cents < s.meta.margemCentavos ? 'neg' : ''}`} style={{ width: 110 }}>{brl(depois[i].low.cents)}</span></div>
      ))}
    </div>
  )
}

function NovoDesejo({ onAdd }: { onAdd: (nome: string, cents: number) => void }) {
  const [nome, setNome] = useState('')
  const [valor, setValor] = useState('')
  const cents = parseMoney(valor)
  return (
    <form className="row wrap" style={{ alignItems: 'flex-end' }} onSubmit={(e) => { e.preventDefault(); if (nome.trim() && cents && cents > 0) { onAdd(nome.trim(), cents); setNome(''); setValor('') } }}>
      <label className="field grow">Novo desejo<input className="in" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Fone" /></label>
      <label className="field" style={{ width: 140 }}>Valor<input className="in num" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="R$ 0,00" /></label>
      <button className="btn" type="submit" disabled={!nome.trim() || !cents || cents <= 0}>Adicionar</button>
    </form>
  )
}

function Totais() {
  const { s, today, agenda: sel } = useApp()
  const days = agenda(s, today, ymAtDay(sel.mes, 1), ymEnd(sel.mes))
  let entra = 0, sai = 0
  for (const d of days.values()) for (const m of d.movements) if (m.cents > 0) entra += m.cents; else sai -= m.cents
  return (
    <section className="card">
      <h2>{ymLong(sel.mes)}</h2>
      <div className="list">
        <div className="li"><span className="grow">Entra</span><span className="num pos">{brl(entra)}</span></div>
        <div className="li"><span className="grow">Sai</span><span className="num neg">{brl(sai)}</span></div>
        <div className="li"><strong className="grow">Diferença do mês</strong><strong className="num">{brlSigned(entra - sai)}</strong></div>
      </div>
      <p className="note">Pela data efetiva: conta paga entra no dia do pagamento, atrasada sai hoje. Compras no cartão entram pela fatura; transferência entre contas não conta.</p>
    </section>
  )
}
