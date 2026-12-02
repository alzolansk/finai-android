/**
 * Novo lançamento no jeito do formulário do Android: tipo no topo com o indicador que desliza,
 * valor grande no centro com o teclado de valor fixo embaixo, faixa horizontal de categorias com
 * ícone, "Pix ou débito · Cartão" com a barra de parcelas (1 a 24; devagar de uma em uma, rápido
 * pelas quantidades comuns) e pílulas que abrem um painel pequeno (data, conta, descrição,
 * repetir, situação). O efeito no livre aparece antes do sim.
 *
 * "Escrever ou ditar" abre a tela da bolha (`EntryPlayground`): a frase vira os mesmos campos,
 * e Salvar de lá grava pelo mesmo caminho; Ajustar traz os campos para cá. O toque longo no "+"
 * abre direto nela (`modo=dizer`). Também abre para Editar e Duplicar (`editar` / `duplicar` +
 * `mes`), com a conta já escolhida (`conta`) e com a compra do simulador (`valor`, `descricao`,
 * `parcelas`, `data`), que só grava no sim do botão de salvar.
 */
import { router, useLocalSearchParams } from 'expo-router'
import { useCallback, useMemo, useState } from 'react'
import { Keyboard, StyleSheet, View } from 'react-native'
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated'

import { dateIn } from '@agent/interpret'
import { addDays, dm, dmy, fullDate, isValidDate, ymAdd, ymLong, ymOf, type ISODate, type YM } from '@domain/civil'
import { brl, count } from '@domain/money'
import { isRecurringSeries, type EditScope } from '@domain/series'
import { fold } from '@domain/queries'
import { accountChoices, occurrence, suggestCategory } from '@domain/transactions'
import { CATEGORIAS, TIPO, type Snapshot, type Transacao } from '@domain/types'
import { outsideFree, resolveInvoice, wallet } from '@domain/wallet'

import { applyAmountKey } from '@/components/amount-entry'
import { AmountKeys } from '@/components/amount-keys'
import { Button, IconButton, icons, Txt } from '@/components/base'
import { Choices } from '@/components/controls'
import { AmountDisplay, CategoryStrip, EntryPill, entryIcons, OptionRows, ParcelSlider, PhrasePill, PillPanel, Segmented } from '@/components/entry'
import { EntryPlayground } from '@/components/entry-playground'
import { Field, Notice } from '@/components/form'
import { Sheet } from '@/components/sheet'
import { FreeEffect, useWrite } from '@/components/wallet'
import { useApp } from '@/state/app'
import {
  canRepeatEntry, categoriesByRecentUse, entryName, entryRun, isCardEntry, KINDS, MAX_PARCELS, REPEAT, saveVerb,
  type EntryAccounts, type EntryFields, type Kind,
} from '@/state/entry'
import { useToday } from '@/state/finance'

const PAY = ['Pix ou débito', 'Cartão'] as const
const SCOPES = ['Só esta', 'Esta e as próximas'] as const
/** Compra vinda do simulador sem categoria sugerida pelo nome (a mesma do simulador do Android). */
const PURCHASE_CATEGORY = 'Compras'

type PanelName = 'data' | 'conta' | 'para' | 'descricao' | 'repetir' | 'situacao' | 'alcance'

const kindOf = (t: Transacao): Kind => (t.tipo === TIPO.Receita ? 'Entrada' : t.tipo === TIPO.Transferencia ? 'Transferência' : 'Saída')
const stripParcel = (text: string) => text.replace(/\s·\sparcela\s\d+\/\d+$/, '')

interface Initial {
  mode: 'novo' | 'editar' | 'duplicar'
  stored: Transacao | null
  month: YM | null
  fields: EntryFields
  categoriaKnown: boolean
  /** A conta à vista padrão, para voltar a ela ao sair do cartão. */
  account: string
}

type Params = { editar?: string; duplicar?: string; mes?: string; conta?: string; valor?: string; descricao?: string; parcelas?: string; data?: string; modo?: string; categoria?: string; tipo?: string }

/**
 * A conta ou o cartão pedido: igual, ou o nome que contém o outro (a Carteira do iPhone manda
 * "Nubank Ultravioleta" para o cartão "Nubank", pela automação do Atalhos).
 */
function matchAccount(names: string[], wanted: string | undefined): string | null {
  const w = wanted ? fold(wanted) : ''
  if (!w) return null
  return names.find((n) => fold(n) === w) ?? names.find((n) => w.includes(fold(n)) || fold(n).includes(w)) ?? null
}

function initialFrom(s: Snapshot, today: ISODate, p: Params): Initial {
  const { contas, cartoes } = accountChoices(s)
  const spendable = contas.filter((n) => !wallet(s).contas.find((c) => c.nome === n && outsideFree(c.tipo)))
  const account = spendable[0] ?? contas[0] ?? 'Conta principal'
  const first = matchAccount([...contas, ...cartoes], p.conta) ?? account
  const other = contas.find((n) => n !== first) ?? ''
  const fields: EntryFields = {
    kind: 'Saída', cents: 0, descricao: '', categoria: CATEGORIAS[0], pagoCom: first, destino: other,
    parcelas: 1, data: today, repeat: 'Uma vez', months: 3, later: false,
  }
  const base: Initial = { mode: 'novo', stored: null, month: null, fields, categoriaKnown: false, account }
  const id = Number(p.editar ?? p.duplicar)
  const stored = Number.isFinite(id) ? s.transacoes.find((t) => t.id === id) ?? null : null
  if (!stored) return presetFrom(s, today, base, p)
  const month = (p.mes ?? ymOf(stored.data)) as YM
  const t = occurrence(s, stored.id, month) ?? stored
  const card = t.faturaId != null
  const total = card ? t.parcelasTotal ?? 1 : 1
  return {
    ...base, mode: p.editar ? 'editar' : 'duplicar', stored, month, categoriaKnown: t.tipo === TIPO.Gasto,
    fields: {
      ...fields, kind: kindOf(t),
      cents: p.duplicar && card ? t.valorCentavos * total : t.valorCentavos,
      descricao: p.duplicar ? stripParcel(t.descricao) : t.descricao,
      categoria: t.tipo === TIPO.Gasto ? t.categoria : CATEGORIAS[0],
      pagoCom: t.contaOrigem, destino: t.contaDestino ?? other, parcelas: p.duplicar ? total : 1,
      data: p.editar ? t.data : today,
    },
  }
}

/**
 * A compra que veio do simulador ("Fiz a compra: lançar") ou o registro do Intelligence aberto em
 * "Editar": valor, descrição, categoria, conta ou cartão, parcelas, dia e se é entrada.
 */
function presetFrom(s: Snapshot, today: ISODate, base: Initial, p: Params): Initial {
  const cents = Number(p.valor)
  if (!Number.isSafeInteger(cents) || cents <= 0) return base
  const descricao = p.descricao?.trim() ?? ''
  const parcelas = Number(p.parcelas)
  const entrada = p.tipo === 'Receita'
  const categoria = p.categoria && CATEGORIAS.includes(p.categoria) ? p.categoria : null
  return {
    ...base, categoriaKnown: true,
    fields: {
      ...base.fields, cents, descricao, kind: entrada ? 'Entrada' : base.fields.kind,
      categoria: categoria ?? (descricao ? suggestCategory(s, descricao)?.categoria : null) ?? PURCHASE_CATEGORY,
      parcelas: Number.isInteger(parcelas) && parcelas >= 1 ? Math.min(MAX_PARCELS, parcelas) : 1,
      data: isValidDate(p.data) ? p.data : today,
    },
  }
}

function dateLabel(d: ISODate | null, today: ISODate): string {
  if (!d) return 'Data'
  if (d === today) return 'Hoje'
  if (d === addDays(today, -1)) return 'Ontem'
  if (d === addDays(today, 1)) return 'Amanhã'
  return d.slice(0, 4) === today.slice(0, 4) ? dm(d) : dmy(d)
}

export default function Lancar() {
  const params = useLocalSearchParams<Params>()
  const snapshot = useApp((s) => s.snapshot)
  const today = useToday()
  // O formulário começa do registro uma vez; gravar fecha a folha.
  const [init] = useState(() => initialFrom(snapshot, today, params))
  const editing = init.mode === 'editar'
  const accounts: EntryAccounts = useMemo(() => accountChoices(snapshot), [snapshot])
  const { contas, cartoes } = accounts
  const categories = useMemo(() => categoriesByRecentUse(snapshot), [snapshot])
  const series = !!init.stored && isRecurringSeries(init.stored)
  const editingCard = editing && init.stored?.faturaId != null

  const [f, setF] = useState<EntryFields>(init.fields)
  const set = (patch: Partial<EntryFields>) => setF((prev) => ({ ...prev, ...patch }))
  const [keypad, setKeypad] = useState(init.fields.cents === 0)
  const [panel, setPanel] = useState<PanelName | null>(null)
  const [touched, setTouched] = useState(init.categoriaKnown)
  const [hint, setHint] = useState<string | null>(null)
  const [otherDate, setOtherDate] = useState('')
  const [scope, setScope] = useState<(typeof SCOPES)[number]>('Só esta')
  const [account, setAccount] = useState(cartoes.includes(init.fields.pagoCom) ? init.account : init.fields.pagoCom)
  const [card, setCard] = useState(cartoes.includes(init.fields.pagoCom) ? init.fields.pagoCom : cartoes[0] ?? '')
  const [playground, setPlayground] = useState(init.mode === 'novo' && params.modo === 'dizer')
  const [focused, setFocused] = useState(false)
  const { busy, error, write } = useWrite()

  const isCard = isCardEntry(f, accounts)
  const canRepeat = canRepeatEntry(f, accounts, editing)
  const canLater = canRepeat
  const editScope: EditScope | null = series ? (scope === 'Só esta' ? 'so_esta' : 'esta_e_proximas') : null
  const run = useMemo(
    () => entryRun(f, accounts, editing && init.stored ? { stored: init.stored, month: init.month, scope: editScope } : null),
    [f, accounts, editing, init, editScope],
  )
  const cardCycle = useMemo(() => {
    if (!isCard || !f.data) return null
    const first = resolveInvoice(snapshot, f.pagoCom, f.data, 0)
    const last = f.parcelas > 1 ? resolveInvoice(snapshot, f.pagoCom, f.data, f.parcelas - 1) : first
    return first && last ? { first: first.vencimento, last: last.vencimento } : null
  }, [isCard, f.data, f.pagoCom, f.parcelas, snapshot])

  const changeParcels = useCallback((n: number) => {
    setF((prev) => ({ ...prev, parcelas: n }))
    setKeypad(false)
  }, [])
  const closePanels = () => { setPanel(null); setKeypad(false); Keyboard.dismiss() }
  const toggle = (name: PanelName) => { setKeypad(false); Keyboard.dismiss(); setPanel((p) => (p === name ? null : name)) }

  const changeKind = (k: Kind) => {
    setPanel(null)
    const patch: Partial<EntryFields> = { kind: k }
    if (k !== 'Saída' && cartoes.includes(f.pagoCom)) patch.pagoCom = account
    const origin = patch.pagoCom ?? f.pagoCom
    if (k === 'Transferência' && (!f.destino || f.destino === origin)) patch.destino = contas.find((n) => n !== origin) ?? ''
    set(patch)
  }
  const changePay = (p: (typeof PAY)[number]) => {
    setPanel(null); setKeypad(false)
    set(p === 'Cartão' ? { pagoCom: card || cartoes[0], repeat: 'Uma vez', later: false } : { pagoCom: account, parcelas: 1 })
  }
  const pickAccount = (v: string) => {
    if (cartoes.includes(v)) setCard(v)
    else setAccount(v)
    set({ pagoCom: v, destino: v === f.destino ? contas.find((n) => n !== v) ?? '' : f.destino })
    setPanel(null)
  }
  const pickCategory = (cat: string) => { set({ categoria: cat }); setTouched(true); setHint(null); setKeypad(false); setPanel(null) }
  const changeDescricao = (text: string) => {
    set({ descricao: text })
    if (touched) return
    const s = suggestCategory(snapshot, text)
    if (s) {
      set({ descricao: text, categoria: s.categoria })
      setHint(s.fonte === 'aprendida' ? 'Categoria da sua regra para este lugar.' : 'Categoria sugerida pelo nome.')
    } else setHint(null)
  }
  const adjustFromPhrase = (fields: EntryFields) => {
    setF(fields)
    if (cartoes.includes(fields.pagoCom)) setCard(fields.pagoCom)
    else setAccount(fields.pagoCom)
    if (fields.kind === 'Saída') { setTouched(true); setHint(null) }
    setOtherDate(fields.data && ![today, addDays(today, -1)].includes(fields.data) ? dmy(fields.data) : '')
    setKeypad(fields.cents === 0)
    setPanel(null)
    setPlayground(false)
  }
  const save = (fields: EntryFields, r: typeof run) => {
    if (!r) return
    void write({
      tipo: editing ? 'editar_lancamento' : isCardEntry(fields, accounts) ? 'compra_cartao' : 'lancamento',
      resumo: `${entryName(fields)}: ${brl(fields.cents)}`, run: r,
    })
  }

  const verb = saveVerb(f, accounts, editing)
  const title = editing ? 'Editar lançamento' : init.mode === 'duplicar' ? 'Duplicar lançamento' : 'Novo lançamento'
  const payOptions = editingCard ? [f.pagoCom] : isCard ? cartoes : contas.length ? contas : ['Conta principal']
  const help = isCard && f.parcelas > 1 && f.cents > 0 ? `${f.parcelas}× de ${brl(Math.trunc(f.cents / f.parcelas))}`
    : keypad && f.cents === 0 ? 'Toque nos números abaixo' : !keypad ? 'Toque para editar o valor' : ''
  const repeatLabel = f.repeat === 'Uma vez' ? 'Só desta vez' : f.repeat === 'Todo mês' ? 'Todo mês' : `Por ${count(f.months, 'mês', 'meses')}`
  const laterLabels = f.kind === 'Entrada' ? (['Já entrou', 'Vou receber'] as const) : (['Já saiu', 'Vou pagar'] as const)
  const missingDest = f.kind === 'Transferência' && !f.destino

  return (
    <View style={{ flex: 1 }}>
      <Sheet title={title} size="large" keyboardFocused={focused}
        header={!editing ? <Segmented label="Tipo" options={KINDS} selected={f.kind} onChange={changeKind} /> : null}
        footer={(
          <>
            {keypad && !focused ? (
              <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(120)}>
                <AmountKeys onKey={(key) => set({ cents: applyAmountKey(f.cents, key) })} />
              </Animated.View>
            ) : null}
            {error ? <Notice text={error} /> : null}
            <View style={styles.footerRow}>
              {keypad ? <IconButton label="Concluir valor" icon={icons.check} onPress={() => setKeypad(false)} /> : null}
              <View style={{ flex: 1 }}>
                <Button primary label={f.cents > 0 ? `${verb} · ${brl(f.cents)}` : verb} disabled={busy || !run}
                  onPress={() => save(f, run)} />
              </View>
            </View>
          </>
        )}>
        {init.mode === 'novo' ? <PhrasePill onPress={() => { closePanels(); setPlayground(true) }} /> : null}
        {editing ? (
          <Txt t="small" color="textSecondary">
            {editingCard ? 'Compra no cartão: a fatura e as parcelas continuam as mesmas.' : series && init.month ? `Repetição de ${ymLong(init.month)}.` : `${f.kind} de ${fullDate(f.data ?? today)}.`}
          </Txt>
        ) : null}

        <AmountDisplay cents={f.cents} color={f.kind === 'Entrada' ? 'income' : f.kind === 'Transferência' ? 'iris' : 'textPrimary'}
          help={help} accent={isCard && f.parcelas > 1 && f.cents > 0}
          onPress={() => { Keyboard.dismiss(); setPanel(null); setKeypad((k) => !k) }} />

        {f.kind === 'Saída' ? (
          <View style={{ gap: 4 }}>
            <CategoryStrip categories={categories.includes(f.categoria) ? categories : [f.categoria, ...categories]} selected={f.categoria} onSelect={pickCategory} />
            {hint ? <Txt t="small" color="textMuted">{hint}</Txt> : null}
          </View>
        ) : null}

        {f.kind === 'Saída' && cartoes.length > 0 && !editing ? (
          <Segmented label="Forma de pagamento" options={PAY} selected={isCard ? 'Cartão' : 'Pix ou débito'} onChange={changePay} height={42} />
        ) : null}

        {isCard && !editing ? (
          <ParcelSlider value={f.parcelas} totalCents={f.cents}
            onChange={changeParcels}
            line={cardCycle ? (f.parcelas > 1 ? `Primeira fatura vence ${dmy(cardCycle.first)}, última ${dmy(cardCycle.last)}.` : `Entra na fatura que vence ${dmy(cardCycle.first)}.`) : null}
            lineAction={!cardCycle ? { label: `Informar o fechamento e o vencimento do ${f.pagoCom}`, onPress: () => router.push({ pathname: '/editar-cartao', params: { nome: f.pagoCom } }) } : undefined} />
        ) : null}

        <View style={styles.pills}>
          <EntryPill icon={entryIcons.calendar} label="Data" text={dateLabel(f.data, today)} placeholder={!f.data} active={panel === 'data'} onPress={() => toggle('data')} />
          <EntryPill icon={isCard ? entryIcons.card : entryIcons.wallet} active={panel === 'conta'}
            label={f.kind === 'Saída' ? (isCard ? 'Cartão' : 'Pago com') : f.kind === 'Entrada' ? 'Entrou em' : 'Conta de origem'}
            text={f.kind === 'Transferência' ? `De ${f.pagoCom}` : f.pagoCom} onPress={() => (editingCard ? undefined : toggle('conta'))} />
          {f.kind === 'Transferência' ? (
            <EntryPill icon={entryIcons.arrow} label="Conta de destino" text={f.destino ? `Para ${f.destino}` : 'Para qual conta'} placeholder={!f.destino}
              active={panel === 'para'} onPress={() => toggle('para')} />
          ) : null}
          <EntryPill icon={entryIcons.text} label="Descrição" text={f.descricao.trim() || 'Descrição'} placeholder={!f.descricao.trim()}
            active={panel === 'descricao'} onPress={() => toggle('descricao')} />
          {canRepeat ? (
            <EntryPill icon={entryIcons.repeat} label="Repetir" text={repeatLabel} placeholder={f.repeat === 'Uma vez'}
              active={panel === 'repetir' || f.repeat !== 'Uma vez'} onPress={() => toggle('repetir')} />
          ) : null}
          {canLater ? (
            <EntryPill icon={entryIcons.clock} label="Situação" text={f.later ? laterLabels[1] : laterLabels[0]}
              active={panel === 'situacao' || f.later} onPress={() => toggle('situacao')} />
          ) : null}
          {editing && series ? (
            <EntryPill icon={entryIcons.scope} label="Vale para" text={scope} active={panel === 'alcance'} onPress={() => toggle('alcance')} />
          ) : null}
        </View>

        {panel === 'data' ? (
          <PillPanel title="Data">
            <Choices label="Data" options={['Hoje', 'Ontem', 'Outra data'] as const}
              selected={f.data === today && !otherDate ? 'Hoje' : f.data === addDays(today, -1) && !otherDate ? 'Ontem' : 'Outra data'}
              onChange={(v) => {
                if (v === 'Outra data') { setOtherDate(f.data ? dmy(f.data) : ''); return }
                setOtherDate(''); set({ data: v === 'Hoje' ? today : addDays(today, -1) }); setPanel(null)
              }} />
            {otherDate !== '' || ![today, addDays(today, -1)].includes(f.data ?? '') ? (
              <Field label="Dia (dd/mm ou dd/mm/aaaa)" value={otherDate} placeholder="Ex.: 12/11" keyboardType="numbers-and-punctuation" returnKeyType="done"
                onChangeText={(v) => { setOtherDate(v); set({ data: dateIn(v, today) }) }}
                onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} />
            ) : null}
            {f.data ? <Txt t="small" color="textSecondary">{fullDate(f.data)}</Txt> : <Txt t="small" color="error">Digite um dia válido.</Txt>}
          </PillPanel>
        ) : null}
        {panel === 'conta' ? (
          <PillPanel title={isCard ? 'Cartão' : f.kind === 'Entrada' ? 'Entrou em' : f.kind === 'Transferência' ? 'Sai de' : 'Pago com'}>
            <OptionRows options={payOptions} selected={f.pagoCom} icon={isCard ? entryIcons.card : entryIcons.wallet} onPick={pickAccount} />
          </PillPanel>
        ) : null}
        {panel === 'para' ? (
          <PillPanel title="Para">
            {contas.filter((n) => n !== f.pagoCom).length ? (
              <OptionRows options={contas.filter((n) => n !== f.pagoCom)} selected={f.destino} icon={entryIcons.wallet}
                onPick={(v) => { set({ destino: v }); setPanel(null) }} />
            ) : <Txt t="small" color="textSecondary">Cadastre outra conta na Carteira para transferir.</Txt>}
          </PillPanel>
        ) : null}
        {panel === 'descricao' ? (
          <PillPanel title="Descrição">
            <Field label="O que foi" value={f.descricao} onChangeText={changeDescricao} placeholder={f.kind === 'Entrada' ? 'Ex.: Freela' : 'Ex.: Uber'}
              returnKeyType="done" onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} />
            {!f.descricao.trim() ? <Txt t="small" color="textMuted">Sem descrição, o lançamento leva o nome {f.kind === 'Saída' ? 'da categoria' : 'do tipo'}.</Txt> : null}
          </PillPanel>
        ) : null}
        {panel === 'repetir' ? (
          <PillPanel title="Repetir">
            <Choices label="Repetir" options={f.later ? REPEAT.slice(0, 2) : REPEAT} selected={f.later && f.repeat === 'Por alguns meses' ? 'Uma vez' : f.repeat}
              onChange={(v) => set({ repeat: v })} />
            {f.repeat === 'Por alguns meses' && !f.later ? (
              <View style={styles.stepper}>
                <IconButton label="Um mês a menos" icon={icons.down} onPress={() => set({ months: Math.max(2, f.months - 1) })} />
                <Txt t="titleSmall" style={{ minWidth: 92, textAlign: 'center' }}>{count(f.months, 'mês', 'meses')}</Txt>
                <IconButton label="Um mês a mais" icon={icons.up} onPress={() => set({ months: Math.min(60, f.months + 1) })} />
              </View>
            ) : null}
            {f.repeat !== 'Uma vez' && f.data ? (
              <Txt t="small" color="textSecondary">
                {f.repeat === 'Todo mês' ? `Todo mês, a partir de ${ymLong(ymOf(f.data))}.` : `De ${ymLong(ymOf(f.data))} a ${ymLong(ymAdd(ymOf(f.data), f.months - 1))}.`} Entra na previsão dos próximos meses.
              </Txt>
            ) : null}
          </PillPanel>
        ) : null}
        {panel === 'situacao' ? (
          <PillPanel title={f.kind === 'Entrada' ? 'Já entrou?' : 'Já saiu da conta?'}>
            <Choices label="Situação" options={laterLabels} selected={f.later ? laterLabels[1] : laterLabels[0]} segmented
              onChange={(v) => set({ later: v === laterLabels[1] })} />
            {f.later ? <Txt t="small" color="textSecondary">Vira conta {f.kind === 'Entrada' ? 'a receber' : 'a pagar'} com vencimento no dia escolhido; você confirma quando {f.kind === 'Entrada' ? 'receber' : 'pagar'}.</Txt> : null}
          </PillPanel>
        ) : null}
        {panel === 'alcance' ? (
          <PillPanel title="Vale para">
            <Choices label="Alcance da mudança" options={SCOPES} selected={scope} onChange={(v) => { setScope(v); setPanel(null) }} segmented />
          </PillPanel>
        ) : null}

        {missingDest ? <Notice tone="warn" text="Escolha a conta de destino da transferência." /> : null}
        {run ? <FreeEffect run={run} /> : null}
      </Sheet>

      {playground ? (
        <EntryPlayground snapshot={snapshot} today={today} accounts={accounts} base={f} busy={busy} error={error}
          onClose={() => (init.mode === 'novo' && params.modo === 'dizer' && f.cents === 0 ? router.back() : setPlayground(false))}
          onAdjust={adjustFromPhrase}
          onSave={(fields) => save(fields, entryRun(fields, accounts))} />
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  pills: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  footerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
})
