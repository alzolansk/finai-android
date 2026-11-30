import { useState } from 'react'
import { parseEntryPhrase } from '../agent/interpret'
import type { Target } from '../agent/tools'
import {
  addBill, addCardPurchase, addEntry, deleteBill, deleteEntry, editBill, editEntry, payBill, removeMemory, reopenBill,
} from '../data/commands'
import type { Movement } from '../domain/cashflow'
import { type ISODate, dm, dmy, isValidDate, ymOf } from '../domain/civil'
import { classify } from '../domain/importer/analyze'
import { brl, count, moneyInput, parseMoney } from '../domain/money'
import { accountsOf, cardsOf, invoiceOfConta, invoiceView, nextInvoiceDue, overview } from '../domain/queries'
import { isRecurringSeries, occurrenceFor, type EditScope } from '../domain/series'
import { CATEGORIAS, TIPO, type Snapshot } from '../domain/types'
import { useApp } from './context'

export type ModalState =
  | Extract<Target, { kind: 'transacao' | 'fatura' | 'conta' }>
  | { kind: 'lancar'; preset?: { descricao?: string; valorCentavos?: number; data?: ISODate } }
  | { kind: 'nova_conta'; data?: ISODate }
  | { kind: 'memoria' }

/** O registro por trás de um movimento da Agenda. */
export function targetOf(s: Snapshot, m: Movement): Target | null {
  if (m.source?.kind === 'lancamento') return { kind: 'transacao', id: m.source.t.id, month: ymOf(m.source.t.data) }
  if (m.source?.kind === 'conta') {
    const f = invoiceOfConta(s, m.source.c.id)
    return f ? { kind: 'fatura', id: f.id } : { kind: 'conta', id: m.source.c.id }
  }
  if (m.source?.kind === 'parcela') return { kind: 'divida', id: m.source.p.divida.id }
  return null
}

export function Modal({ state }: { state: ModalState }) {
  const app = useApp()
  const close = () => app.setModal(null)
  return (
    <div className="scrim" onClick={close}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Detalhe" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && close()}>
        <div className="between">{app.voltarAgente ? <button className="btn sm pri" onClick={app.voltarAgente}>← Voltar ao agente</button> : <span />}<button className="btn sm" onClick={close}>Fechar</button></div>
        {state.kind === 'transacao' && <TxModal key={`${state.id}:${state.month}`} id={state.id} month={state.month} />}
        {state.kind === 'fatura' && <FaturaModal id={state.id} destaque={state.destaque ?? []} />}
        {state.kind === 'conta' && <BillModal key={state.id} id={state.id} />}
        {state.kind === 'lancar' && <LancarModal preset={state.preset} />}
        {state.kind === 'nova_conta' && <NovaContaModal data={state.data} />}
        {state.kind === 'memoria' && <MemoriaModal />}
      </div>
    </div>
  )
}

const CategoriaSelect = ({ value, onChange, extra = [] as string[] }: { value: string; onChange: (v: string) => void; extra?: string[] }) => (
  <select className="in" value={value} onChange={(e) => onChange(e.target.value)}>
    {[...new Set([...CATEGORIAS, ...extra, value])].map((c) => <option key={c}>{c}</option>)}
  </select>
)

function TxModal({ id, month }: { id: number; month?: string }) {
  const app = useApp()
  const { s } = app
  const stored = s.transacoes.find((t) => t.id === id)
  const serie = stored ? isRecurringSeries(stored) : false
  const m = month ?? (stored ? ymOf(stored.data) : '')
  const shown = stored ? (serie ? occurrenceFor(stored, m) ?? stored : stored) : null
  const [desc, setDesc] = useState(shown?.descricao ?? '')
  const [val, setVal] = useState(shown ? moneyInput(shown.valorCentavos) : '')
  const [data, setData] = useState(shown?.data ?? '')
  const [cat, setCat] = useState(shown?.categoria ?? '')
  const [scope, setScope] = useState<EditScope>('so_esta')
  const [confirm, setConfirm] = useState(false)
  if (!stored || !shown) return <p className="note">Esse lançamento não existe mais.</p>
  const imp = stored.importacaoId ? s.importacoes.find((i) => i.id === stored.importacaoId) : null
  const fatura = stored.faturaId != null ? s.faturas.find((f) => f.id === stored.faturaId) : null
  const tipo = stored.tipo === TIPO.Receita ? 'Receita' : stored.tipo === TIPO.Transferencia ? (stored.objetivoId != null ? 'Aporte em meta' : 'Transferência') : stored.tipo === TIPO.Ajuste ? 'Ajuste de conciliação' : fatura ? 'Compra no cartão' : 'Gasto'
  const locked = stored.objetivoId != null || stored.origem === 'divida'
  const save = async () => {
    const cents = parseMoney(val)
    if (cents == null || !isValidDate(data)) return app.toast({ text: 'Confira o valor e a data.', erro: true })
    const ok = await app.run({
      tipo: 'editar_lancamento', resumo: `Alterado: ${desc || shown.descricao}`,
      run: (d) => editEntry(d, { id, rev: stored.rev, month: m, scope: serie ? scope : null, change: { data, valorCentavos: cents, descricao: desc, categoria: cat, contaOrigem: shown.contaOrigem } }),
    })
    if (ok != null) app.setModal(null)
  }
  const remove = async () => {
    await app.run({ tipo: 'excluir_lancamento', resumo: `Excluído: ${shown.descricao} (${brl(shown.valorCentavos)})`, run: (d) => { deleteEntry(d, { id, rev: stored.rev, month: m, scope: serie ? scope : null }); return true } })
    app.setModal(null)
  }
  return (
    <>
      <h2>{tipo}</h2>
      <span className="note">{fatura ? `Cartão ${fatura.referencia} · fatura de ${dmy(fatura.vencimento)}` : `Conta ${stored.contaOrigem || '—'}`}{stored.contaDestino ? ` → ${stored.contaDestino}` : ''} · origem: {stored.origem}{imp ? ` (${imp.arquivo})` : ''}</span>
      {stored.descricaoOriginal && <span className="note">Linha original do arquivo: “{stored.descricaoOriginal}”</span>}
      <div className="grid g2">
        <label className="field">Descrição<input className="in" value={desc} onChange={(e) => setDesc(e.target.value)} disabled={locked} /></label>
        <label className="field">Valor<input className="in num" inputMode="decimal" value={val} onChange={(e) => setVal(e.target.value)} disabled={locked} /></label>
        <label className="field">Data<input className="in" type="date" value={data} onChange={(e) => setData(e.target.value)} disabled={locked} /></label>
        <label className="field">Categoria<CategoriaSelect value={cat} onChange={setCat} extra={['Estornos']} /></label>
      </div>
      {stored.parcelasTotal != null && <div className="note">Parcela {stored.parcelaNumero} de {stored.parcelasTotal}.</div>}
      {serie && (
        <>
          <div className="tabs"><button className={`pill${scope === 'so_esta' ? ' on' : ''}`} onClick={() => setScope('so_esta')}>Só esta</button><button className={`pill${scope === 'esta_e_proximas' ? ' on' : ''}`} onClick={() => setScope('esta_e_proximas')}>Esta e as próximas</button></div>
          <div className="box bl">{scope === 'so_esta' ? 'Repete todo mês. A mudança vale só para esta ocorrência; a data precisa ficar no mesmo mês.' : 'A mudança vale desta ocorrência em diante. Os meses anteriores ficam como estão.'}</div>
        </>
      )}
      {locked && <div className="box">Aporte e pagamento de parcela não são editados: exclua e registre de novo.</div>}
      <div className="row wrap">
        {!locked && <button className="btn pri" onClick={() => void save()}>Salvar</button>}
        {fatura && <button className="btn" onClick={() => app.open({ kind: 'fatura', id: fatura.id, destaque: [stored.id] })}>Ver na fatura</button>}
        <button className="btn" onClick={() => app.open({ kind: 'dia', date: shown.data })}>Ver na Agenda</button>
        {!confirm && <button className="btn danger" onClick={() => setConfirm(true)}>Excluir</button>}
      </div>
      {confirm && (
        <div className="box ng stack">
          <span>{serie ? (scope === 'so_esta' ? `Exclui só a ocorrência de ${dmy(shown.data)}; a série continua nos outros meses.` : `Exclui de ${dmy(shown.data)} em diante; os meses anteriores ficam.`) : fatura ? `Exclui a compra e reduz a fatura de ${dmy(fatura.vencimento)} em ${brl(shown.valorCentavos)}.` : stored.objetivoId != null ? `Exclui o aporte e devolve ${brl(shown.valorCentavos)} ao saldo; a meta diminui no mesmo valor.` : `Exclui o lançamento de ${brl(shown.valorCentavos)}. O saldo volta a não contar com ele.`}</span>
          <div className="row"><button className="btn danger" onClick={() => void remove()}>Confirmar exclusão</button><button className="btn" onClick={() => setConfirm(false)}>Manter</button></div>
        </div>
      )}
    </>
  )
}

function FaturaModal({ id, destaque }: { id: number; destaque: number[] }) {
  const app = useApp()
  const { s, today } = app
  const v = invoiceView(s, id)
  if (!v) return <p className="note">Essa fatura não existe mais.</p>
  const paga = v.conta?.status === 'pago'
  const imports = s.importacoes.filter((i) => i.faturaId === id)
  return (
    <>
      <div className="between wrap"><h2 style={{ margin: 0 }}>Fatura {v.fatura.referencia}</h2><span className={`tag ${paga ? 'em' : v.fatura.vencimento < today ? 'ng' : 'wa'}`}>{paga ? `Paga em ${v.conta?.pagoDia ? dm(v.conta.pagoDia) : '—'}` : v.fatura.vencimento < today ? 'Atrasada' : 'Em aberto'}</span></div>
      <div className="note">Vence em {dmy(v.fatura.vencimento)}{v.fatura.fechamento ? ` · fechou em ${dmy(v.fatura.fechamento)}` : ''}{imports.length ? ` · importada de ${imports.map((i) => i.arquivo).join(', ')}` : ''}</div>
      <div className="num" style={{ font: "700 26px 'Space Grotesk', sans-serif" }}>{brl(v.totalCents)}</div>
      <div className="row wrap">{v.categorias.map((c) => <span key={c.categoria} className="tag">{c.categoria} {brl(c.cents)}</span>)}</div>
      <div className="list">
        {v.itens.map((t) => (
          <button key={t.id} className={`li-btn${destaque.includes(t.id) ? ' hl' : ''}`} onClick={() => app.setModal({ kind: 'transacao', id: t.id })}>
            <span className="tag">{dm(t.data)}</span>
            <span className="grow"><span className="trunc" style={{ display: 'block' }}>{t.descricao}</span><span className="note">{t.categoria}{destaque.includes(t.id) ? ' · linha usada na resposta' : ''}</span></span>
            <span className={`num${t.valorCentavos < 0 ? ' pos' : ''}`}>{brl(t.valorCentavos)}</span>
          </button>
        ))}
      </div>
      <div className="row wrap">
        {!paga && v.conta && <button className="btn pri" onClick={() => void app.run({ tipo: 'pagar_conta', resumo: `Fatura ${v.fatura.referencia} paga (${brl(v.totalCents)})`, run: (d) => payBill(d, v.conta!.id, today, v.conta!.rev) })}>Pagar fatura hoje</button>}
        {paga && v.conta && <button className="btn" onClick={() => void app.run({ tipo: 'reabrir_conta', resumo: `Pagamento da fatura ${v.fatura.referencia} reaberto`, run: (d) => reopenBill(d, v.conta!.id, v.conta!.rev) })}>Reabrir pagamento</button>}
        <button className="btn" onClick={() => app.open({ kind: 'dia', date: v.fatura.vencimento })}>Ver o vencimento na Agenda</button>
        <button className="btn ghost" onClick={() => { app.setFatura(id); app.setModal(null); app.setAgentOpen(true) }}>Perguntar ao agente</button>
      </div>
      <p className="note" style={{ margin: 0 }}>As compras contam em Gastos pela data da compra. O saldo muda só no pagamento da fatura.</p>
    </>
  )
}

function BillModal({ id }: { id: number }) {
  const app = useApp()
  const { s, today } = app
  const conta = s.contas.find((c) => c.id === id)
  const [val, setVal] = useState(conta ? moneyInput(conta.valorCentavos) : '')
  const [data, setData] = useState(conta?.vencimento ?? '')
  const [confirm, setConfirm] = useState(false)
  if (!conta) return <p className="note">Essa conta não existe mais.</p>
  const receber = conta.tipo === 'a_receber'
  const pago = conta.status === 'pago'
  return (
    <>
      <div className="between wrap"><h2 style={{ margin: 0 }}>{conta.nome}</h2><span className={`tag ${pago ? 'em' : conta.vencimento < today ? 'ng' : 'wa'}`}>{pago ? (receber ? 'Recebido' : 'Pago') : conta.vencimento < today ? 'Atrasado' : conta.vencimento === today ? 'Vence hoje' : 'Previsto'}</span></div>
      <div className="note">{receber ? 'A receber' : 'A pagar'} · vence {dmy(conta.vencimento)} · <span className="num">{brl(conta.valorCentavos)}</span>{pago && conta.pagoDia ? ` · ${receber ? 'recebido' : 'pago'} em ${dmy(conta.pagoDia)}` : ''}</div>
      <div className="row wrap">
        {!pago && <button className="btn pri" onClick={() => void app.run({ tipo: 'pagar_conta', resumo: `${conta.nome}: ${receber ? 'recebido' : 'pago'} hoje (${brl(conta.valorCentavos)})`, run: (d) => payBill(d, id, today, conta.rev) })}>{receber ? 'Marcar como recebido hoje' : 'Pagar hoje'}</button>}
        {pago && <button className="btn" onClick={() => void app.run({ tipo: 'reabrir_conta', resumo: `${conta.nome} reaberta`, run: (d) => reopenBill(d, id, conta.rev) })}>Reabrir</button>}
        <button className="btn" onClick={() => app.open({ kind: 'dia', date: conta.pagoDia ?? conta.vencimento })}>Ver na Agenda</button>
      </div>
      <h3>Editar</h3>
      <div className="grid g2">
        <label className="field">Valor<input className="in num" inputMode="decimal" value={val} onChange={(e) => setVal(e.target.value)} /></label>
        <label className="field">Vencimento<input className="in" type="date" value={data} onChange={(e) => setData(e.target.value)} /></label>
      </div>
      <div className="row wrap">
        <button className="btn" onClick={() => { const cents = parseMoney(val); if (!cents || !isValidDate(data)) return app.toast({ text: 'Confira o valor e a data.', erro: true }); void app.run({ tipo: 'editar_conta', resumo: `Alterada: ${conta.nome}`, run: (d) => editBill(d, id, { valorCentavos: cents, vencimento: data }, conta.rev) }) }}>Salvar alteração</button>
        {!confirm && <button className="btn danger" onClick={() => setConfirm(true)}>Excluir</button>}
      </div>
      {confirm && <div className="box ng stack"><span>Exclui {conta.nome} de {dmy(conta.vencimento)} ({brl(conta.valorCentavos)}). {pago ? 'Como já estava paga, o saldo volta a contar com esse valor.' : 'Ela deixa de entrar na previsão.'}</span><div className="row"><button className="btn danger" onClick={() => void app.run({ tipo: 'excluir_conta', resumo: `Excluída: ${conta.nome}`, run: (d) => { deleteBill(d, id, conta.rev); return true } }).then(() => app.setModal(null))}>Confirmar exclusão</button><button className="btn" onClick={() => setConfirm(false)}>Manter</button></div></div>}
    </>
  )
}

function LancarModal({ preset }: { preset?: { descricao?: string; valorCentavos?: number; data?: ISODate } }) {
  const app = useApp()
  const { s, today } = app
  const contas = accountsOf(s)
  const cartoes = cardsOf(s)
  const [tipo, setTipo] = useState<'Gasto' | 'Receita' | 'Transferencia'>('Gasto')
  const [frase, setFrase] = useState('')
  const [val, setVal] = useState(preset?.valorCentavos ? moneyInput(preset.valorCentavos) : '')
  const [data, setData] = useState<string>(preset?.data ?? today)
  const [desc, setDesc] = useState(preset?.descricao ?? '')
  const [cat, setCat] = useState('Outros')
  const [catTouched, setCatTouched] = useState(false)
  const [conta, setConta] = useState(overview(s, today).mainAccount || contas[0])
  const [novaConta, setNovaConta] = useState('')
  const [para, setPara] = useState(contas.find((c) => c !== conta) ?? '')
  const [forma, setForma] = useState<'conta' | 'cartao'>('conta')
  const [cartao, setCartao] = useState(cartoes[0] ?? '')
  const [parcelas, setParcelas] = useState('1')
  const [venc, setVenc] = useState('')
  const [recorrente, setRecorrente] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const cents = parseMoney(val)
  const contaFinal = novaConta.trim() || conta
  const vencimento = venc || (cartao ? nextInvoiceDue(s, cartao, isValidDate(data) ? data : today) ?? '' : '')
  const n = Math.max(1, Number(parcelas) || 1)
  const autoCat = (d: string) => {
    if (catTouched) return
    const c = classify(d)
    if (c.source === 'regra') setCat(c.categoria)
  }
  const ler = () => {
    const p = parseEntryPhrase(frase, { categorias: CATEGORIAS, contas, cartoes, metas: [] }, today)
    setTipo(p.tipo)
    if (p.valorCentavos) setVal(moneyInput(p.valorCentavos))
    if (p.descricao) setDesc(p.descricao)
    if (p.categoria) setCat(p.categoria)
    if (p.data) setData(p.data)
    if (p.conta) setConta(p.conta)
    if (p.noCartao) {
      setForma('cartao')
      if (p.cartao) setCartao(p.cartao)
      setParcelas(String(p.parcelas))
    }
  }
  const resumo = !cents || cents <= 0 ? 'Informe o valor.'
    : tipo === 'Transferencia' ? `Transferência de ${brl(cents)} de ${contaFinal} para ${para || '—'} em ${isValidDate(data) ? dmy(data) : '—'}. Não muda o saldo total.`
    : tipo === 'Receita' ? `Receita de ${brl(cents)} em ${contaFinal}, ${isValidDate(data) ? dmy(data) : '—'}${recorrente ? ', repetindo todo mês' : ''}.`
    : forma === 'cartao' ? `Compra de ${brl(cents)} no cartão ${cartao || '—'}${n > 1 ? ` em ${n}x de ${brl(Math.trunc(cents / n))}` : ''}; entra na fatura que vence em ${vencimento ? dmy(vencimento) : '—'}. O saldo só muda no pagamento da fatura.`
    : `Gasto de ${brl(cents)} em ${cat}, saindo de ${contaFinal} em ${isValidDate(data) ? dmy(data) : '—'}${recorrente ? ', repetindo todo mês' : ''}.`
  const salvar = async () => {
    setErro(null)
    if (!cents || cents <= 0) return setErro('Informe um valor maior que zero.')
    if (!isValidDate(data)) return setErro('Informe a data.')
    const descricao = desc.trim() || (tipo === 'Transferencia' ? `Transferência para ${para}` : tipo === 'Receita' ? 'Receita' : cat)
    try {
      const done = tipo === 'Gasto' && forma === 'cartao'
        ? await app.store.commit({
            id: crypto.randomUUID(), tipo: 'comprar_cartao', origem: 'tela', resumo: `Compra de ${brl(cents)} no cartão ${cartao} · ${descricao}`,
            run: (d) => addCardPurchase(d, { data, descricao, valorCentavos: cents, categoria: cat, cartao, primeiroVencimento: vencimento, parcelas: n }),
          })
        : await app.store.commit({
            id: crypto.randomUUID(), tipo: 'lancar', origem: 'tela', resumo: `${tipo === 'Receita' ? 'Receita' : tipo === 'Transferencia' ? 'Transferência' : 'Gasto'} de ${brl(cents)} · ${descricao}`,
            run: (d) => addEntry(d, { tipo, data, descricao, valorCentavos: cents, categoria: tipo === 'Receita' ? 'Renda' : cat, conta: contaFinal, contaDestino: para, recorrente }),
          })
      app.toast({ text: done.acao.resumo, acaoId: done.acao.id })
      app.setModal(null)
    } catch (e) {
      setErro((e as Error).message)
    }
  }
  const pill = (on: boolean, label: string, click: () => void) => <button key={label} className={`pill${on ? ' on' : ''}`} onClick={click}>{label}</button>
  return (
    <>
      <h2>Lançar</h2>
      <div className="tabs">{pill(tipo === 'Gasto', 'Gasto', () => setTipo('Gasto'))}{pill(tipo === 'Receita', 'Receita', () => setTipo('Receita'))}{pill(tipo === 'Transferencia', 'Transferência', () => setTipo('Transferencia'))}</div>
      <form className="row" style={{ alignItems: 'flex-end' }} onSubmit={(e) => { e.preventDefault(); ler() }}>
        <label className="field grow">Ou escreva como falaria<input className="in" value={frase} onChange={(e) => setFrase(e.target.value)} placeholder="Ex.: 35,90 de farmácia hoje no pix" /></label>
        <button className="btn" type="submit">Preencher</button>
      </form>
      <div className="grid g2">
        <label className="field">Valor<input className="in num" inputMode="decimal" value={val} onChange={(e) => setVal(e.target.value)} placeholder="R$ 0,00" /></label>
        <label className="field">Data<input className="in" type="date" value={data} onChange={(e) => setData(e.target.value)} /></label>
        {tipo !== 'Transferencia' && <label className="field">Descrição<input className="in" value={desc} onChange={(e) => { setDesc(e.target.value); autoCat(e.target.value) }} /></label>}
        {tipo === 'Gasto' && <label className="field">Categoria<CategoriaSelect value={cat} onChange={(v) => { setCat(v); setCatTouched(true) }} /></label>}
      </div>
      {tipo === 'Gasto' && (
        <>
          <span className="note">Forma de pagamento</span>
          <div className="tabs">{pill(forma === 'conta', 'Pix, débito ou dinheiro', () => setForma('conta'))}{pill(forma === 'cartao', 'Cartão de crédito', () => setForma('cartao'))}</div>
        </>
      )}
      {(tipo !== 'Gasto' || forma === 'conta') && (
        <>
          <span className="note">Conta</span>
          <div className="tabs">{contas.map((c) => pill(!novaConta.trim() && c === conta, c, () => { setConta(c); setNovaConta('') }))}<input className="in" style={{ width: 170, minHeight: 34 }} value={novaConta} onChange={(e) => setNovaConta(e.target.value)} placeholder="Outra conta" aria-label="Outra conta" /></div>
        </>
      )}
      {tipo === 'Transferencia' && (
        <>
          <span className="note">Para</span>
          <div className="tabs">{contas.filter((c) => c !== contaFinal).map((c) => pill(c === para, c, () => setPara(c)))}<input className="in" style={{ width: 170, minHeight: 34 }} value={contas.includes(para) ? '' : para} onChange={(e) => setPara(e.target.value)} placeholder="Outra conta" aria-label="Conta de destino" /></div>
        </>
      )}
      {tipo === 'Gasto' && forma === 'cartao' && (
        <>
          <span className="note">Cartão</span>
          <div className="tabs">{cartoes.map((c) => pill(c === cartao, c, () => setCartao(c)))}<input className="in" style={{ width: 170, minHeight: 34 }} value={cartoes.includes(cartao) ? '' : cartao} onChange={(e) => setCartao(e.target.value)} placeholder="Outro cartão" aria-label="Outro cartão" /></div>
          <div className="grid g2">
            <label className="field">Parcelas<input className="in" inputMode="numeric" value={parcelas} onChange={(e) => setParcelas(e.target.value.replace(/\D/g, ''))} /></label>
            <label className="field">Vencimento da primeira fatura<input className="in" type="date" value={vencimento} onChange={(e) => setVenc(e.target.value)} /></label>
          </div>
        </>
      )}
      {tipo !== 'Transferencia' && forma === 'conta' && <label className="row"><input type="checkbox" checked={recorrente} onChange={(e) => setRecorrente(e.target.checked)} style={{ width: 18, height: 18 }} />Repetir todo mês</label>}
      <div className="box">{resumo}</div>
      {erro && <div className="box ng" role="alert">{erro}</div>}
      <div className="row wrap"><button className="btn pri" onClick={() => void salvar()}>Confirmar lançamento</button></div>
      <p className="note" style={{ margin: 0 }}>Voz e captura de notificações ficam no Android. Na web, use a frase acima ou o agente.</p>
    </>
  )
}

function NovaContaModal({ data }: { data?: ISODate }) {
  const app = useApp()
  const [nome, setNome] = useState('')
  const [val, setVal] = useState('')
  const [venc, setVenc] = useState<string>(data ?? app.today)
  const [tipo, setTipo] = useState<'a_pagar' | 'a_receber'>('a_pagar')
  return (
    <>
      <h2>Conta a pagar ou a receber</h2>
      <div className="tabs"><button className={`pill${tipo === 'a_pagar' ? ' on' : ''}`} onClick={() => setTipo('a_pagar')}>A pagar</button><button className={`pill${tipo === 'a_receber' ? ' on' : ''}`} onClick={() => setTipo('a_receber')}>A receber</button></div>
      <div className="grid g3">
        <label className="field">Nome<input className="in" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Conta de luz" /></label>
        <label className="field">Valor<input className="in num" inputMode="decimal" value={val} onChange={(e) => setVal(e.target.value)} placeholder="R$ 0,00" /></label>
        <label className="field">Vencimento<input className="in" type="date" value={venc} onChange={(e) => setVenc(e.target.value)} /></label>
      </div>
      <div><button className="btn pri" onClick={() => void app.run({ tipo: 'nova_conta', resumo: `${tipo === 'a_pagar' ? 'Conta a pagar' : 'A receber'}: ${nome} (${brl(parseMoney(val) ?? 0)})`, run: (d) => addBill(d, { nome, valorCentavos: parseMoney(val) ?? 0, vencimento: venc, tipo }) }).then((ok) => ok && app.setModal(null))}>Salvar</button></div>
      <p className="note" style={{ margin: 0 }}>Só entra no saldo quando você marcar como {tipo === 'a_pagar' ? 'paga' : 'recebida'}. Até lá conta na previsão.</p>
    </>
  )
}

function MemoriaModal() {
  const app = useApp()
  const { s } = app
  return (
    <>
      <h2>Sei sobre você</h2>
      <p className="note" style={{ margin: 0 }}>Só o que você pediu para lembrar. Um chat novo não apaga esta lista; {count(s.memoria.length, 'fato guardado', 'fatos guardados')}.</p>
      <div className="list">
        {s.memoria.map((m) => (
          <div className="li" key={m.id}>
            <span className="grow">{m.texto}<br /><span className="note">{m.origem === 'chat' ? 'Pedido no chat' : `Origem: ${m.origem || 'Android'}`}{m.criadoEm ? ` · ${new Date(m.criadoEm).toLocaleDateString('pt-BR')}` : ''}</span></span>
            <button className="btn sm danger" onClick={() => void app.run({ tipo: 'esquecer', resumo: `Apagado de "Sei sobre você": ${m.texto}`, run: (d) => { removeMemory(d, m.id); return true } })}>Apagar</button>
          </div>
        ))}
      </div>
      {s.memoria.length === 0 && <p className="note">Nada guardado. Peça no chat: "lembre que eu recebo no dia 5".</p>}
    </>
  )
}
