import { useMemo, useState } from 'react'
import { addBill, reconcile } from '../data/commands'
import { incomeNoun, variableProvision, type Movement } from '../domain/cashflow'
import { addDays, dayMonthLong, dm, fullDate, isValidDate, ymAtDay, ymOf } from '../domain/civil'
import { brl, brlSigned, moneyInput, parseMoney } from '../domain/money'
import { explainChange, movementKind, overview, upcoming } from '../domain/queries'
import { novaTransacao } from '../domain/types'
import { useApp } from './context'
import { targetOf } from './modais'

export function Hoje() {
  const app = useApp()
  const { s, today, store } = app
  const o = useMemo(() => overview(s, today), [s, today])
  const [showComp, setShowComp] = useState(false)
  const [showMudou, setShowMudou] = useState(false)
  const [refKind, setRefKind] = useState<'inicio' | 'recente'>('recente')

  const header = (
    <div className="page-h">
      <div><h1>Hoje</h1><div className="sub">{fullDate(today)}</div></div>
      <div className="row wrap"><button className="btn pri" onClick={() => app.setModal({ kind: 'lancar' })}>+ Lançar</button></div>
    </div>
  )
  if (store.isEmpty) return <>{header}<Onboarding /></>
  const free = o.free
  if (!free) {
    return (
      <>
        {header}
        <section className="card stack" style={{ marginBottom: 16 }}>
          <h2>Saldo em conta: <span className="num">{brl(o.accountCents)}</span></h2>
          <p className="note" style={{ margin: 0 }}>Sem uma próxima renda cadastrada não dá para dizer quanto está livre nem quando o dinheiro aperta.</p>
          <div><button className="btn pri" onClick={() => app.go('config')}>Cadastrar minha renda</button></div>
        </section>
        <Lateral />
      </>
    )
  }

  const comp = free.movements.filter((m) => m.date <= free.lowest.date)
  const openMovement = (m: Movement) => {
    const t = targetOf(s, m)
    if (t) app.open(t)
  }
  const sameCycle = app.refs.filter((r) => r.date < today && r.nextIncomeDate === free.nextIncome.date && r.marginCents === free.marginCents)
  const ref = refKind === 'inicio' ? sameCycle[0] : sameCycle[sameCycle.length - 1]
  const change = ref ? explainChange(ref, s, free) : null

  return (
    <>
      {header}
      <div className="split">
        <div className="stack" style={{ gap: 16 }}>
          <section className="hero" aria-label="Quanto está livre">
            <div className="lbl">Livre até {dayMonthLong(free.windowEnd)}, véspera do {incomeNoun(free.nextIncome)}{free.nextIncome.estimated ? ' (data estimada)' : ''}</div>
            <div className="big num">{brl(free.freeCents)}</div>
            <div className="lbl">cerca de {brl(free.perDayCents)} por dia · margem de segurança de {brl(free.marginCents)} já descontada</div>
            {free.shortfall && <div className="box ng">Falta prevista de {brl(free.shortfall.cents)} a partir de {dm(free.shortfall.date)}{free.shortfall.causa ? ` (${free.shortfall.causa})` : ''}. Não há livre.</div>}
            {free.insideMargin && <div className="box wa">O saldo previsto desce para dentro da margem de segurança: não sobra livre, mas não falta dinheiro.</div>}
            <div className="row wrap">
              <button className="btn sm" onClick={() => setShowComp(!showComp)} aria-expanded={showComp}>De onde vem o livre?</button>
              <button className="btn sm" onClick={() => app.open({ kind: 'dia', date: free.lowest.date })}>Ver o dia mais apertado</button>
            </div>
          </section>
          {showComp && (
            <section className="card" aria-label="Composição do livre">
              <h2>De onde vem o livre</h2>
              <div className="list">
                <div className="li"><span className="grow">Saldo hoje nas contas</span><span className="num">{brl(free.accountCents)}</span></div>
                {comp.map((m, i) => (
                  <button key={i} className="li-btn" onClick={() => openMovement(m)}>
                    <span className="tag">{dm(m.date)}</span>
                    <span className="grow trunc">{m.descricao} <span className="mu">· {movementKind(s, m)}{m.status === 'Atrasado' ? ' atrasado' : ''}</span></span>
                    <span className={`num ${m.cents < 0 ? 'neg' : 'pos'}`}>{brlSigned(m.cents)}</span>
                  </button>
                ))}
                <div className="li"><strong className="grow">Menor saldo previsto ({dm(free.lowest.date)})</strong><strong className="num">{brl(free.lowest.cents)}</strong></div>
                <div className="li"><span className="grow">Margem de segurança</span><span className="num neg">− {brl(free.marginCents)}</span></div>
                <div className="li"><strong className="grow">Livre</strong><strong className="num pos">{brl(free.freeCents)}</strong></div>
              </div>
              <p className="note">Fonte: Agenda, sem a estimativa do dia a dia. Cada linha abre o registro.</p>
            </section>
          )}
          <div className="q3">
            <button className="q" onClick={() => setShowComp(!showComp)}><span className="k">Quanto tenho livre</span><span className="val num">{brl(free.freeCents)}</span><span className="note">até a próxima entrada</span></button>
            <button className="q" onClick={() => app.open({ kind: 'dia', date: free.lowest.date })}><span className="k">Em que dia aperta</span><span className="val num">{dm(free.lowest.date)}</span><span className="note">{dayMonthLong(free.lowest.date)} · saldo {brl(free.lowest.cents)}</span></button>
            <button className="q" onClick={() => app.go('agenda')}><span className="k">E se eu decidir hoje</span><span className="val">Posso comprar?</span><span className="note">Simule na Agenda, antes de gastar</span></button>
          </div>
          <Chart />
          <section className="card">
            <div className="between wrap"><h2>O que mudou no meu dinheiro?</h2>{change && <button className="btn sm" onClick={() => setShowMudou(!showMudou)} aria-expanded={showMudou}>Comparar</button>}</div>
            {!change && <p className="note" style={{ margin: 0 }}>Ainda não há uma referência anterior deste ciclo neste navegador. A comparação aparece a partir de amanhã: o FinAI guarda o livre de cada dia em que você abre.</p>}
            {change && (
              <>
                <p className="note" style={{ margin: 0 }}>Desde {dm(change.de)} o livre foi de <span className="num">{brl(change.livreAntes)}</span> para <span className="num">{brl(change.livreAgora)}</span> (<span className={`num ${change.deltaLivre < 0 ? 'neg' : 'pos'}`}>{brlSigned(change.deltaLivre)}</span>).</p>
                {showMudou && (
                  <>
                    <div className="tabs" style={{ margin: '10px 0' }}>
                      <button className={`pill${refKind === 'inicio' ? ' on' : ''}`} onClick={() => setRefKind('inicio')}>Desde o início do ciclo ({dm(sameCycle[0].date)})</button>
                      <button className={`pill${refKind === 'recente' ? ' on' : ''}`} onClick={() => setRefKind('recente')}>Desde a última visita ({dm(sameCycle[sameCycle.length - 1].date)})</button>
                    </div>
                    <div className="list">
                      {change.linhas.map((l) => (
                        <div key={l.key} className="li"><span className="tag">{dm(l.date)}</span><span className="grow"><span className="trunc" style={{ display: 'block' }}>{l.nome}</span><span className="note">{l.nota}</span></span><span className={`num ${l.efeitoCents < 0 ? 'neg' : l.efeitoCents > 0 ? 'pos' : ''}`}>{brlSigned(l.efeitoCents)}</span></div>
                      ))}
                      {change.linhas.length === 0 && <div className="li note">Nenhum registro mudou o menor saldo previsto.</div>}
                      {change.residuoCents !== 0 && <div className="li"><span className="grow note">Mudança de posição do dia mais apertado</span><span className="num">{brlSigned(change.residuoCents)}</span></div>}
                    </div>
                    <p className="note">Os efeitos são sobre o menor saldo previsto; o livre é esse saldo menos a margem, com piso em zero.</p>
                  </>
                )}
              </>
            )}
            {!change && sameCycle.length === 0 && app.refs.some((r) => r.date < today) && <p className="note">A próxima renda ou a margem mudou desde a última referência: é outro ciclo, e a comparação recomeça dele.</p>}
          </section>
        </div>
        <Lateral />
      </div>
    </>
  )
}

function Chart() {
  const { s, today } = useApp()
  const free = overview(s, today).free
  if (!free || free.series.length < 2) return null
  const values = free.series.map((d) => d.cents)
  const max = Math.max(...values, free.marginCents, 1), min = Math.min(...values, 0)
  const x = (i: number) => (i / (values.length - 1)) * 600
  const y = (v: number) => 130 - ((v - min) / (max - min || 1)) * 120
  const path = values.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  const low = free.series.findIndex((d) => d.date === free.lowest.date)
  return (
    <section className="card">
      <div className="between"><h2>Projeção até a próxima entrada</h2><span className="note">{dm(today)} → {dm(free.windowEnd)}</span></div>
      <svg className="chart" viewBox="0 0 600 140" preserveAspectRatio="none" role="img" aria-label={`Saldo previsto de ${dm(today)} a ${dm(free.windowEnd)}: começa em ${brl(values[0])}, menor valor ${brl(free.lowest.cents)} em ${dm(free.lowest.date)}`}>
        <path d={`${path} L600,140 L0,140 Z`} fill="#E1F2E9" />
        <path d={path} fill="none" stroke="#0A7553" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
        <line x1="0" x2="600" y1={y(free.marginCents)} y2={y(free.marginCents)} stroke="#8A4600" strokeWidth="1.5" strokeDasharray="6 5" vectorEffect="non-scaling-stroke" />
        <circle cx={x(low)} cy={y(free.lowest.cents)} r="5" fill="#B42318" />
      </svg>
      <div className="row wrap note"><span><span style={{ color: '#0A7553' }}>━</span> saldo previsto</span><span><span style={{ color: '#8A4600' }}>┅</span> margem de segurança ({brl(free.marginCents)})</span><span><span style={{ color: '#B42318' }}>●</span> dia mais apertado ({dm(free.lowest.date)})</span></div>
    </section>
  )
}

function Lateral() {
  const app = useApp()
  const { s, today, store } = app
  const o = overview(s, today)
  const [conta, setConta] = useState<string | null>(null)
  const [digits, setDigits] = useState('')
  const picked = conta ?? o.mainAccount ?? o.accounts[0]?.account ?? ''
  const registered = o.accounts.find((a) => a.account === picked)?.cents ?? o.accountCents
  // O campo guarda só os dígitos; a máscara é desenhada por cima (mesma decisão do Android).
  const bank = digits ? Number(digits.replace('-', '')) * (digits.startsWith('-') ? -1 : 1) : null
  const diff = bank == null ? null : bank - registered
  const next = upcoming(s, today, 45, 6)
  const provision = variableProvision(s.contas, s.transacoes, s.dividas, today)
  const setMargin = (delta: number) => void store.updateMeta({ margemCentavos: Math.max(0, s.meta.margemCentavos + delta) })
  return (
    <div className="stack" style={{ gap: 16 }}>
      <section className="card">
        <h2>Saldo em conta</h2>
        <div className="list">
          {o.accounts.map((a) => <div key={a.account} className="li"><span className="grow">{a.account}</span><span className="num">{brl(a.cents)}</span></div>)}
          <div className="li"><strong className="grow">Total</strong><strong className="num">{brl(o.accountCents)}</strong></div>
        </div>
        {o.accounts.length > 1 && <p className="note">Conta a pagar, fatura e parcela não guardam de qual conta saíram: ficam em {o.mainAccount}.</p>}
        <div className="between" style={{ marginTop: 10 }}>
          <span className="note">Margem de segurança</span>
          <div className="row"><button className="btn sm" onClick={() => setMargin(-5000)} aria-label="Diminuir margem em R$ 50">−</button><strong className="num">{brl(s.meta.margemCentavos)}</strong><button className="btn sm" onClick={() => setMargin(5000)} aria-label="Aumentar margem em R$ 50">+</button></div>
        </div>
      </section>
      <section className="card stack">
        <h2>Conferir com o banco</h2>
        <div className="tabs">{o.accounts.map((a) => <button key={a.account} className={`pill${a.account === picked ? ' on' : ''}`} onClick={() => { setConta(a.account); setDigits('') }}>{a.account}</button>)}</div>
        <div className="note">Registrado no FinAI para {picked}: <span className="num">{brl(registered)}</span></div>
        <label className="field">Saldo que o banco mostra
          <input className="in num" inputMode="numeric" placeholder="R$ 0,00" value={digits ? brl(bank!) : ''}
            onChange={(e) => { const neg = e.target.value.trim().startsWith('-') || e.target.value.includes('−'); const d = e.target.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 11); setDigits(d ? (neg ? '-' : '') + d : '') }} />
        </label>
        {diff === 0 && <div className="box em">Bate com o registrado.</div>}
        {diff != null && diff !== 0 && (
          <>
            <div className="box wa">Diferença de <span className="num">{brlSigned(diff)}</span>. {diff < 0 ? 'O banco tem menos do que o FinAI registrou: pode ser um gasto não lançado ou uma tarifa.' : 'O banco tem mais do que o FinAI registrou: pode ser uma entrada não lançada.'} O ajuste entra como lançamento separado e não altera os outros.</div>
            <button className="btn" onClick={() => void app.run({ tipo: 'conciliar', resumo: `Ajuste de saldo de ${brlSigned(diff)} em ${picked}`, run: (d) => reconcile(d, picked, diff, today) }).then(() => setDigits(''))}>Lançar ajuste de {brlSigned(diff)}</button>
          </>
        )}
      </section>
      <section className="card">
        <h2>Próximos vencimentos</h2>
        <div className="list">
          {next.map((m, i) => (
            <button key={i} className="li-btn" onClick={() => { const t = targetOf(s, m); if (t) app.open(t) }}>
              <span className={`tag${m.status === 'Atrasado' ? ' ng' : m.status === 'Vence hoje' ? ' wa' : ''}`}>{m.status === 'Atrasado' ? 'Atrasado' : dm(m.date)}</span>
              <span className="grow trunc">{m.descricao}</span><span className="num neg">{brl(-m.cents)}</span>
            </button>
          ))}
          {next.length === 0 && <p className="note">Nada previsto para sair nos próximos 45 dias.</p>}
        </div>
      </section>
      <section className="card stack">
        <h2>Estimativa do dia a dia</h2>
        {provision ? (
          <>
            <div className="row"><span className="grow note">Média dos gastos variáveis dos últimos {provision.sampleMonths} meses fechados</span><span className="num">{brl(provision.monthlyAverageCents)}/mês</span></div>
            <p className="note" style={{ margin: 0 }}>É uma estimativa à parte: não entra no livre, que só usa o que está na Agenda.</p>
          </>
        ) : <p className="note" style={{ margin: 0 }}>Ainda não há dois meses fechados de histórico para estimar. O livre não depende disso: ele só usa o que está na Agenda.</p>}
      </section>
    </div>
  )
}

/** Primeiro acesso de uma base vazia: três perguntas e o FinAI calcula o livre. */
function Onboarding() {
  const app = useApp()
  const { today } = app
  const [saldo, setSaldo] = useState('')
  const [valor, setValor] = useState('')
  const [prox, setProx] = useState('')
  const [contas, setContas] = useState([{ nome: '', valor: '', dia: '' }])
  const set = (i: number, patch: Partial<{ nome: string; valor: string; dia: string }>) => setContas(contas.map((c, j) => (j === i ? { ...c, ...patch } : c)))
  const salvar = () => void app.run({
    tipo: 'cadastro_inicial', resumo: 'Cadastro inicial',
    run: (d) => {
      const conta = 'Conta principal'
      d.s.meta.contasBancarias = [conta]
      const saldoCents = parseMoney(saldo)
      if (saldoCents) d.put('transacoes', novaTransacao({ data: today, descricao: 'Saldo inicial', valorCentavos: saldoCents, categoria: 'Renda', contaOrigem: conta, tipo: 'Receita', extra: true }))
      const rendaCents = parseMoney(valor)
      if (rendaCents && rendaCents > 0) {
        if (!isValidDate(prox) || prox <= today) throw new Error('Informe a data do próximo recebimento (depois de hoje).')
        d.put('transacoes', novaTransacao({ data: prox, descricao: 'Salário', valorCentavos: rendaCents, categoria: 'Renda', contaOrigem: conta, tipo: 'Receita', recorrente: true, rendaPrincipal: true, diaRecorrencia: Number(prox.slice(8, 10)) }))
      }
      for (const c of contas) {
        const cents = parseMoney(c.valor)
        if (!c.nome.trim() || !cents) continue
        const day = Math.min(28, Math.max(1, Number(c.dia) || Number(today.slice(8, 10))))
        let due = ymAtDay(ymOf(today), day)
        if (due < today) due = ymAtDay(ymOf(addDays(ymAtDay(ymOf(today), 28), 7)), day)
        addBill(d, { nome: c.nome, valorCentavos: cents, vencimento: due, tipo: 'a_pagar' })
      }
      if (d.changes.size === 0) throw new Error('Preencha pelo menos o saldo ou a renda.')
    },
  }, 'Cadastro salvo. O livre já está calculado.')
  return (
    <section className="card stack" aria-label="Primeiro acesso" style={{ marginBottom: 16 }}>
      <h2>Comece pela sua renda</h2>
      <p className="note" style={{ margin: 0 }}>Três perguntas e o FinAI calcula o livre. Dá para pular e trazer o backup do Android em Arquivos.</p>
      <div className="grid g3">
        <label className="field">Saldo em conta hoje<input className="in num" inputMode="decimal" value={saldo} onChange={(e) => setSaldo(e.target.value)} placeholder="R$ 0,00" /></label>
        <label className="field">Renda principal (valor)<input className="in num" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="R$ 0,00" /></label>
        <label className="field">Próximo recebimento<input className="in" type="date" value={prox} onChange={(e) => setProx(e.target.value)} /></label>
      </div>
      <h3>Contas desta semana</h3>
      {contas.map((c, i) => (
        <div className="grid g3" key={i}>
          <label className="field">Nome<input className="in" value={c.nome} onChange={(e) => set(i, { nome: e.target.value })} placeholder="Ex.: Aluguel" /></label>
          <label className="field">Valor<input className="in num" inputMode="decimal" value={c.valor} onChange={(e) => set(i, { valor: e.target.value })} placeholder="R$ 0,00" /></label>
          <label className="field">Dia do vencimento<input className="in" inputMode="numeric" value={c.dia} onChange={(e) => set(i, { dia: e.target.value })} placeholder="25" /></label>
        </div>
      ))}
      <div className="row wrap"><button className="btn sm" onClick={() => setContas([...contas, { nome: '', valor: '', dia: '' }])}>+ Outra conta</button></div>
      <div className="row wrap">
        <button className="btn pri" onClick={salvar}>Salvar e calcular o livre</button>
        <button className="btn" onClick={() => app.go('arquivos')}>Importar backup do Android</button>
      </div>
      <p className="note" style={{ margin: 0 }}>Valores como {moneyInput(123456)} ou 1234,56.</p>
    </section>
  )
}
