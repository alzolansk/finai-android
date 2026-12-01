/**
 * Novo lançamento (Fase 6): saída, entrada e transferência, pelo teclado de valor ou por uma
 * frase ("35,90 de farmácia hoje no pix", intérprete local, sem rede). Cartão de 1 a 24 parcelas
 * com a primeira e a última fatura; Repetir (todo mês ou por alguns meses); "vou pagar" vira
 * conta a pagar. O efeito no livre aparece antes do sim. Também abre para Editar e Duplicar
 * (`editar` / `duplicar` + `mes`), com a conta já escolhida (`conta`) e com a compra do simulador
 * (`valor`, `descricao`, `parcelas`, `data`), que só grava no sim do botão de salvar.
 */
import { router, useLocalSearchParams } from 'expo-router'
import { useMemo, useState } from 'react'
import { Keyboard, StyleSheet, View } from 'react-native'

import { dateIn, parseEntryPhrase } from '@agent/interpret'
import { addBill, addCardPurchase, addEntry, editEntry } from '@data/commands'
import type { Draft } from '@data/draft'
import { addDays, dm, dmy, fullDate, isValidDate, ymAdd, ymLong, ymOf, type ISODate, type YM } from '@domain/civil'
import { brl, count } from '@domain/money'
import { isRecurringSeries, type EditScope } from '@domain/series'
import { accountChoices, occurrence, suggestCategory } from '@domain/transactions'
import { CATEGORIAS, TIPO, type Snapshot, type Transacao } from '@domain/types'
import { outsideFree, resolveInvoice, wallet } from '@domain/wallet'

import { applyAmountKey } from '@/components/amount-entry'
import { AmountKeys } from '@/components/amount-keys'
import { Button, HeroAmount, IconButton, icons, Panel, TextAction, Txt } from '@/components/base'
import { Choices } from '@/components/controls'
import { Field, Notice } from '@/components/form'
import { Sheet } from '@/components/sheet'
import { FreeEffect, useWrite } from '@/components/wallet'
import { useApp } from '@/state/app'
import { useToday } from '@/state/finance'

const KINDS = ['Saída', 'Entrada', 'Transferência'] as const
type Kind = (typeof KINDS)[number]
const DATE_MODES = ['Hoje', 'Ontem', 'Outra data'] as const
const REPEAT = ['Uma vez', 'Todo mês', 'Por alguns meses'] as const
const QUICK_PARCELS = [1, 2, 3, 6, 10, 12, 24]
const MAX_PARCELS = 24
const SCOPES = ['Só esta', 'Esta e as próximas'] as const
const INCOME_CATEGORY = 'Renda'
/** Compra vinda do simulador sem categoria sugerida pelo nome (a mesma do simulador do Android). */
const PURCHASE_CATEGORY = 'Compras'

const kindOf = (t: Transacao): Kind => (t.tipo === TIPO.Receita ? 'Entrada' : t.tipo === TIPO.Transferencia ? 'Transferência' : 'Saída')
const stripParcel = (text: string) => text.replace(/\s·\sparcela\s\d+\/\d+$/, '')

interface Initial {
  mode: 'novo' | 'editar' | 'duplicar'
  stored: Transacao | null
  month: YM | null
  kind: Kind
  cents: number
  descricao: string
  categoria: string | null
  pagoCom: string
  destino: string
  parcelas: number
  data: ISODate
}

type Params = { editar?: string; duplicar?: string; mes?: string; conta?: string; valor?: string; descricao?: string; parcelas?: string; data?: string }

function initialFrom(s: Snapshot, today: ISODate, p: Params): Initial {
  const { contas, cartoes } = accountChoices(s)
  const spendable = contas.filter((n) => !wallet(s).contas.find((c) => c.nome === n && outsideFree(c.tipo)))
  const first = p.conta && [...contas, ...cartoes].includes(p.conta) ? p.conta : spendable[0] ?? contas[0] ?? 'Conta principal'
  const other = contas.find((n) => n !== first) ?? ''
  const base: Initial = { mode: 'novo', stored: null, month: null, kind: 'Saída', cents: 0, descricao: '', categoria: null, pagoCom: first, destino: other, parcelas: 1, data: today }
  const id = Number(p.editar ?? p.duplicar)
  const stored = Number.isFinite(id) ? s.transacoes.find((t) => t.id === id) ?? null : null
  if (!stored) return presetFrom(s, today, base, p)
  const month = (p.mes ?? ymOf(stored.data)) as YM
  const t = occurrence(s, stored.id, month) ?? stored
  const card = t.faturaId != null
  const total = card ? t.parcelasTotal ?? 1 : 1
  return {
    mode: p.editar ? 'editar' : 'duplicar', stored, month, kind: kindOf(t),
    cents: p.duplicar && card ? t.valorCentavos * total : t.valorCentavos,
    descricao: p.duplicar ? stripParcel(t.descricao) : t.descricao,
    categoria: t.tipo === TIPO.Gasto ? t.categoria : null,
    pagoCom: t.contaOrigem, destino: t.contaDestino ?? other, parcelas: p.duplicar ? total : 1,
    data: p.editar ? t.data : today,
  }
}

/** A compra que veio do simulador ("Fiz a compra: lançar"): valor, descrição, cartão, parcelas e dia. */
function presetFrom(s: Snapshot, today: ISODate, base: Initial, p: Params): Initial {
  const cents = Number(p.valor)
  if (!Number.isSafeInteger(cents) || cents <= 0) return base
  const descricao = p.descricao?.trim() ?? ''
  const parcelas = Number(p.parcelas)
  return {
    ...base, cents, descricao, categoria: (descricao ? suggestCategory(s, descricao)?.categoria : null) ?? PURCHASE_CATEGORY,
    parcelas: Number.isInteger(parcelas) && parcelas >= 1 ? Math.min(MAX_PARCELS, parcelas) : 1,
    data: isValidDate(p.data) && p.data >= today ? p.data : today,
  }
}

export default function Lancar() {
  const params = useLocalSearchParams<Params>()
  const snapshot = useApp((s) => s.snapshot)
  const today = useToday()
  // O formulário começa do registro uma vez; gravar fecha a folha.
  const [init] = useState(() => initialFrom(snapshot, today, params))
  const editing = init.mode === 'editar'
  const { contas, cartoes } = useMemo(() => accountChoices(snapshot), [snapshot])
  const series = !!init.stored && isRecurringSeries(init.stored)
  const editingCard = editing && init.stored?.faturaId != null

  const [kind, setKind] = useState<Kind>(init.kind)
  const [cents, setCents] = useState(init.cents)
  const [editAmount, setEditAmount] = useState(init.cents === 0)
  const [descricao, setDescricao] = useState(init.descricao)
  const [categoria, setCategoria] = useState<string>(init.categoria ?? CATEGORIAS[0])
  const [categoriaHint, setCategoriaHint] = useState<string | null>(null)
  const [categoriaTouched, setCategoriaTouched] = useState(init.categoria != null)
  const [pagoCom, setPagoCom] = useState(init.pagoCom)
  const [destino, setDestino] = useState(init.destino)
  const [parcelas, setParcelas] = useState(init.parcelas)
  const [dateMode, setDateMode] = useState<(typeof DATE_MODES)[number]>(init.data === today ? 'Hoje' : init.data === addDays(today, -1) ? 'Ontem' : 'Outra data')
  const [otherDate, setOtherDate] = useState(init.data === today || init.data === addDays(today, -1) ? '' : dm(init.data) + '/' + init.data.slice(0, 4))
  const [repeat, setRepeat] = useState<(typeof REPEAT)[number]>('Uma vez')
  const [months, setMonths] = useState(3)
  const [later, setLater] = useState(false)
  const [scope, setScope] = useState<(typeof SCOPES)[number]>('Só esta')
  const [phrase, setPhrase] = useState('')
  const [phraseNote, setPhraseNote] = useState<string | null>(null)
  const [focused, setFocused] = useState(false)
  const { busy, error, write } = useWrite()

  const isCard = kind === 'Saída' && cartoes.includes(pagoCom)
  const data: ISODate | null = dateMode === 'Hoje' ? today : dateMode === 'Ontem' ? addDays(today, -1) : dateIn(otherDate, today)
  const canRepeat = !editing && kind !== 'Transferência' && !isCard
  const canLater = !editing && kind !== 'Transferência' && !isCard
  const payOptions = kind === 'Saída' && !editing ? [...contas, ...cartoes] : editingCard ? [pagoCom] : contas
  const fields = { onFocus: () => setFocused(true), onBlur: () => setFocused(false) }

  const changeDescricao = (text: string) => {
    setDescricao(text)
    if (categoriaTouched) return
    const s = suggestCategory(snapshot, text)
    if (s) {
      setCategoria(s.categoria)
      setCategoriaHint(s.fonte === 'aprendida' ? 'Categoria da sua regra para este lugar.' : 'Categoria sugerida pelo nome.')
    } else setCategoriaHint(null)
  }

  const fillFromPhrase = () => {
    const p = parseEntryPhrase(phrase, { categorias: CATEGORIAS, contas, cartoes, metas: [] }, today)
    const k: Kind = p.tipo === 'Receita' ? 'Entrada' : p.tipo === 'Transferencia' ? 'Transferência' : 'Saída'
    setKind(k)
    if (p.valorCentavos != null && p.valorCentavos > 0) { setCents(p.valorCentavos); setEditAmount(false) }
    if (p.descricao) setDescricao(p.descricao)
    const cat = p.categoria ?? (p.descricao ? suggestCategory(snapshot, p.descricao)?.categoria ?? null : null)
    if (cat && k === 'Saída') { setCategoria(cat); setCategoriaTouched(true); setCategoriaHint(null) }
    if (k === 'Saída' && p.noCartao && cartoes.length) {
      setPagoCom(p.cartao ?? cartoes[0])
      setParcelas(Math.min(MAX_PARCELS, Math.max(1, p.parcelas)))
    } else if (p.conta) setPagoCom(p.conta)
    if (p.data) {
      if (p.data === today) setDateMode('Hoje')
      else if (p.data === addDays(today, -1)) setDateMode('Ontem')
      else { setDateMode('Outra data'); setOtherDate(`${dm(p.data)}/${p.data.slice(0, 4)}`) }
    }
    const missing = [p.valorCentavos == null ? 'o valor' : null, !p.descricao ? 'a descrição' : null].filter(Boolean)
    setPhraseNote(missing.length ? `Preenchi o que entendi; falta ${missing.join(' e ')}. Confira antes de salvar.` : 'Preenchi os campos. Confira antes de salvar: nada foi gravado.')
    Keyboard.dismiss()
  }

  const name = descricao.trim() || (kind === 'Entrada' ? 'Entrada' : kind === 'Transferência' ? 'Transferência' : categoria)
  const run = useMemo((): ((d: Draft) => unknown) | null => {
    if (cents <= 0 || !data) return null
    if (editing && init.stored) {
      const stored = init.stored
      const change = { data, valorCentavos: cents, descricao: name, categoria: kind === 'Saída' ? categoria : stored.categoria, contaOrigem: pagoCom }
      const editScope: EditScope | null = series ? (scope === 'Só esta' ? 'so_esta' : 'esta_e_proximas') : null
      return (d: Draft) => editEntry(d, { id: stored.id, rev: stored.rev, month: init.month ?? undefined, scope: editScope, change })
    }
    if (isCard) return (d: Draft) => addCardPurchase(d, { data, descricao: name, valorCentavos: cents, categoria, cartao: pagoCom, parcelas })
    if (later && canLater) {
      return (d: Draft) => addBill(d, { nome: name, valorCentavos: cents, vencimento: data, tipo: kind === 'Entrada' ? 'a_receber' : 'a_pagar', recorrente: repeat === 'Todo mês' })
    }
    const recorrente = canRepeat && repeat !== 'Uma vez'
    const recorrenteAte = recorrente && repeat === 'Por alguns meses' ? ymAdd(ymOf(data), months - 1) : null
    const tipo = kind === 'Entrada' ? TIPO.Receita : kind === 'Transferência' ? TIPO.Transferencia : TIPO.Gasto
    return (d: Draft) => addEntry(d, {
      tipo, data, descricao: name, valorCentavos: cents, categoria: kind === 'Entrada' ? INCOME_CATEGORY : kind === 'Transferência' ? 'Transferência' : categoria,
      conta: pagoCom, contaDestino: kind === 'Transferência' ? destino : null, recorrente, recorrenteAte,
    })
  }, [cents, data, editing, init, name, kind, categoria, pagoCom, series, scope, isCard, parcelas, later, canLater, repeat, canRepeat, months, destino])

  const cardCycle = useMemo(() => {
    if (!isCard || !data) return null
    const first = resolveInvoice(snapshot, pagoCom, data, 0)
    const last = parcelas > 1 ? resolveInvoice(snapshot, pagoCom, data, parcelas - 1) : first
    return first && last ? { first: first.vencimento, last: last.vencimento } : null
  }, [isCard, data, snapshot, pagoCom, parcelas])

  const verb = editing ? 'Salvar alteração' : later && canLater ? (kind === 'Entrada' ? 'Salvar a receber' : 'Salvar conta a pagar') : isCard && parcelas > 1 ? `Salvar compra em ${parcelas}x` : `Salvar ${kind.toLowerCase()}`
  const title = editing ? 'Editar lançamento' : init.mode === 'duplicar' ? 'Duplicar lançamento' : 'Novo lançamento'

  return (
    <Sheet title={title} size="large" keyboardFocused={focused}>
      {!editing ? (
        <>
          <Choices label="Tipo" options={KINDS} selected={kind} onChange={(k) => { setKind(k); if (k !== 'Saída' && cartoes.includes(pagoCom)) setPagoCom(contas[0] ?? '') }} segmented />
          {init.mode === 'novo' ? (
            <Panel style={{ gap: 8 }}>
              <Field label="Escrever numa frase" value={phrase} onChangeText={setPhrase} placeholder="Ex.: 35,90 de farmácia hoje no pix" returnKeyType="done" {...fields} />
              <TextAction label="Preencher com a frase" onPress={fillFromPhrase} />
              {phraseNote ? <Txt t="small" color="textSecondary">{phraseNote}</Txt> : null}
            </Panel>
          ) : null}
        </>
      ) : null}

      <Panel style={{ gap: 4 }}>
        <View style={styles.between}>
          <View style={{ flex: 1 }}>
            <Txt t="label" color="textSecondary">{isCard && parcelas > 1 ? 'VALOR TOTAL DA COMPRA' : 'VALOR'}</Txt>
            <HeroAmount cents={cents} color={kind === 'Entrada' ? 'income' : 'textPrimary'} />
          </View>
          <TextAction label={editAmount ? 'Concluir valor' : 'Editar valor'} onPress={() => { Keyboard.dismiss(); setEditAmount(!editAmount) }} />
        </View>
        {editAmount ? <AmountKeys onKey={(key) => setCents((value) => applyAmountKey(value, key))} /> : null}
      </Panel>

      <Panel style={{ gap: 10 }}>
        <Field label="Descrição" value={descricao} onChangeText={changeDescricao} placeholder={kind === 'Entrada' ? 'Ex.: Freela' : 'Ex.: Uber'} returnKeyType="done" {...fields} />
        {kind === 'Saída' ? (
          <Group title="Categoria" hint={categoriaHint}>
            <Choices label="Categoria" options={CATEGORIAS} selected={categoria} onChange={(c) => { setCategoria(c); setCategoriaTouched(true); setCategoriaHint(null) }} />
          </Group>
        ) : null}
        <Group title={kind === 'Saída' ? 'Pago com' : kind === 'Entrada' ? 'Entrou em' : 'De'}>
          <Choices label={kind === 'Saída' ? 'Pago com' : kind === 'Entrada' ? 'Conta' : 'Conta de origem'} options={payOptions.length ? payOptions : ['Conta principal']}
            selected={pagoCom} onChange={(v) => { setPagoCom(v); if (v === destino) setDestino(contas.find((c) => c !== v) ?? '') }} />
        </Group>
        {kind === 'Transferência' ? (
          <Group title="Para">
            <Choices label="Conta de destino" options={contas.filter((c) => c !== pagoCom)} selected={destino} onChange={setDestino} />
            {contas.length < 2 ? <Txt t="small" color="textSecondary">Cadastre outra conta na Carteira para transferir.</Txt> : null}
          </Group>
        ) : null}
        {isCard && !editing ? (
          <Group title="Parcelas">
            <View style={styles.stepper}>
              <IconButton label="Uma parcela a menos" icon={icons.down} onPress={() => setParcelas((n) => Math.max(1, n - 1))} />
              <Txt t="subtitle" accessibilityLiveRegion="polite" style={{ minWidth: 92, textAlign: 'center' }}>{parcelas === 1 ? 'À vista' : `${parcelas}x`}</Txt>
              <IconButton label="Uma parcela a mais" icon={icons.up} onPress={() => setParcelas((n) => Math.min(MAX_PARCELS, n + 1))} />
            </View>
            <Choices label="Parcelas rápidas" options={QUICK_PARCELS.map((n) => (n === 1 ? 'À vista' : `${n}x`))}
              selected={parcelas === 1 ? 'À vista' : `${parcelas}x`} onChange={(v) => setParcelas(v === 'À vista' ? 1 : Number(v.replace('x', '')))} />
            {cents > 0 ? (
              <Txt t="small" color="textSecondary" financial>
                {parcelas > 1 ? `${parcelas}x de ${brl(Math.trunc(cents / parcelas))}${cents % parcelas ? ' (a diferença de centavos vai nas primeiras)' : ''}. ` : ''}
                {cardCycle ? (parcelas > 1 ? `Primeira fatura vence ${dmy(cardCycle.first)}, última ${dmy(cardCycle.last)}.` : `Entra na fatura que vence ${dmy(cardCycle.first)}.`) : ''}
              </Txt>
            ) : null}
            {!cardCycle ? (
              <TextAction label={`Informar o fechamento e o vencimento do ${pagoCom}`} onPress={() => router.push({ pathname: '/editar-cartao', params: { nome: pagoCom } })} />
            ) : null}
          </Group>
        ) : null}
        <Group title="Data">
          <Choices label="Data" options={DATE_MODES} selected={dateMode} onChange={setDateMode} />
          {dateMode === 'Outra data' ? (
            <Field label="Dia (dd/mm ou dd/mm/aaaa)" value={otherDate} onChangeText={setOtherDate} placeholder="Ex.: 12/11" keyboardType="numbers-and-punctuation" returnKeyType="done" {...fields} />
          ) : null}
          {data ? <Txt t="small" color="textSecondary">{fullDate(data)}</Txt> : <Txt t="small" color="error">Digite um dia válido.</Txt>}
        </Group>
        {canLater ? (
          <Group title={kind === 'Entrada' ? 'Já entrou?' : 'Já saiu da conta?'}>
            <Choices label="Situação" options={kind === 'Entrada' ? ['Já entrou', 'Vou receber'] : ['Já saiu', 'Vou pagar']}
              selected={later ? (kind === 'Entrada' ? 'Vou receber' : 'Vou pagar') : kind === 'Entrada' ? 'Já entrou' : 'Já saiu'}
              onChange={(v) => setLater(v === 'Vou pagar' || v === 'Vou receber')} segmented />
            {later ? <Txt t="small" color="textSecondary">Vira conta {kind === 'Entrada' ? 'a receber' : 'a pagar'} com vencimento no dia escolhido; você confirma quando {kind === 'Entrada' ? 'receber' : 'pagar'}.</Txt> : null}
          </Group>
        ) : null}
        {canRepeat ? (
          <Group title="Repetir">
            <Choices label="Repetir" options={later ? REPEAT.slice(0, 2) : REPEAT} selected={later && repeat === 'Por alguns meses' ? 'Uma vez' : repeat} onChange={setRepeat} />
            {repeat === 'Por alguns meses' && !later ? (
              <View style={styles.stepper}>
                <IconButton label="Um mês a menos" icon={icons.down} onPress={() => setMonths((n) => Math.max(2, n - 1))} />
                <Txt t="titleSmall" style={{ minWidth: 92, textAlign: 'center' }}>{count(months, 'mês', 'meses')}</Txt>
                <IconButton label="Um mês a mais" icon={icons.up} onPress={() => setMonths((n) => Math.min(60, n + 1))} />
              </View>
            ) : null}
            {repeat !== 'Uma vez' && data ? (
              <Txt t="small" color="textSecondary">
                {repeat === 'Todo mês' ? `Todo mês, a partir de ${ymLong(ymOf(data))}.` : `De ${ymLong(ymOf(data))} a ${ymLong(ymAdd(ymOf(data), months - 1))}.`} Entra na previsão dos próximos meses.
              </Txt>
            ) : null}
          </Group>
        ) : null}
        {editing && series ? (
          <Group title="Vale para">
            <Choices label="Alcance da mudança" options={SCOPES} selected={scope} onChange={setScope} segmented />
          </Group>
        ) : null}
      </Panel>

      {run ? <FreeEffect run={run} /> : null}
      {error ? <Notice text={error} /> : null}
      <Button primary label={cents > 0 ? `${verb} · ${brl(cents)}` : verb} disabled={busy || !run || (kind === 'Transferência' && !destino)}
        onPress={() => run && void write({ tipo: editing ? 'editar_lancamento' : isCard ? 'compra_cartao' : 'lancamento', resumo: `${name}: ${brl(cents)}`, run })} />
    </Sheet>
  )
}

function Group({ title, hint, children }: { title: string; hint?: string | null; children: React.ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <Txt t="smallStrong">{title}</Txt>
      {children}
      {hint ? <Txt t="small" color="textMuted">{hint}</Txt> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 10 },
})
