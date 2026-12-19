/**
 * Simulador de compra (Fase 7, conselho de 19/12): valor, à vista ou no cartão em até 24 parcelas,
 * o dia e a categoria. O veredito (Confortável, Apertado, Não recomendado) junta o fluxo lançado
 * dos próximos 6 meses, o dia a dia que ainda vai sair, o que as metas pedem e o limite da
 * categoria (`purchaseAdvice`), com cada motivo escrito. Embaixo, o menor saldo de cada mês com e
 * sem a compra, as parcelas, o livre, o comprometimento da renda e a primeira data que cabe pelo
 * fluxo. Nada é gravado aqui: "Fiz a compra: lançar" abre o formulário preenchido, e o sim é o
 * botão de salvar dele. A lista de desejos fica embaixo.
 */
import { router, useLocalSearchParams } from 'expo-router'
import { useMemo, useState } from 'react'
import { Keyboard, StyleSheet, View } from 'react-native'

import { dateIn } from '@agent/interpret'
import { dm, dmy, fullDate, ymLong, type ISODate } from '@domain/civil'
import { brl } from '@domain/money'
import { MAX_SIM_PARCELS, percent, purchaseAdvice, SIM_HORIZON_MONTHS, wishlistPlan, type AdviceLevel, type PurchaseSimulation, type ReasonTone } from '@domain/plan'
import { accountChoices, suggestCategory } from '@domain/transactions'
import { CATEGORIAS } from '@domain/types'

import { applyAmountKey } from '@/components/amount-entry'
import { AmountKeys } from '@/components/amount-keys'
import { Badge, Button, Divider, HeroAmount, Icon, IconButton, icons, Panel, SectionHeader, TextAction, Txt } from '@/components/base'
import { Choices } from '@/components/controls'
import { Field } from '@/components/form'
import { MonthLowsChart } from '@/components/plan'
import { Sheet } from '@/components/sheet'
import { useApp } from '@/state/app'
import { useToday } from '@/state/finance'
import { useWishlist } from '@/state/plan'
import { useColors } from '@/theme/theme'

const AT_ONCE = 'À vista'
const DATE_MODES = ['Hoje', 'Outra data'] as const
const QUICK = [1, 2, 3, 6, 10, 12, 24]
const PURCHASE_CATEGORY = 'Compras'
const TONE: Record<AdviceLevel, 'accent' | 'warn' | 'bad'> = { Confortável: 'accent', Apertado: 'warn', 'Não recomendado': 'bad' }
const AUTO = 'Automática'
const monthOf = (ym: string) => ymLong(ym).replace(/ de \d{4}$/, '').toLowerCase()

export default function Simular() {
  const params = useLocalSearchParams<{ valor?: string; descricao?: string; parcelas?: string; cartao?: string }>()
  const snapshot = useApp((s) => s.snapshot)
  const today = useToday()
  const { cartoes } = useMemo(() => accountChoices(snapshot), [snapshot])
  const initial = Number(params.valor)
  const [cents, setCents] = useState(Number.isSafeInteger(initial) && initial > 0 ? initial : 0)
  const [editAmount, setEditAmount] = useState(!(initial > 0))
  const [descricao, setDescricao] = useState(params.descricao ?? '')
  // Do Intelligence ("Abrir no simulador"): o cartão e as parcelas da pergunta.
  const [method, setMethod] = useState(params.cartao && cartoes.includes(params.cartao) ? params.cartao : AT_ONCE)
  const [parcelas, setParcelas] = useState(() => {
    const n = Number(params.parcelas)
    return Number.isInteger(n) && n >= 1 ? Math.min(24, n) : 1
  })
  const [dateMode, setDateMode] = useState<(typeof DATE_MODES)[number]>('Hoje')
  const [otherDate, setOtherDate] = useState('')
  const [focused, setFocused] = useState(false)
  const [saved, setSaved] = useState<string | null>(null)
  // A categoria decide o limite que pesa no conselho; sem escolha, a sugerida pela descrição.
  const [catChoice, setCatChoice] = useState<string>(AUTO)
  const wish = useWishlist()

  const card = method === AT_ONCE ? null : method
  const data: ISODate | null = dateMode === 'Hoje' ? today : dateIn(otherDate, today)
  const past = data != null && data < today
  const name = descricao.trim() || 'Compra'
  const suggested = useMemo(() => suggestCategory(snapshot, descricao)?.categoria ?? PURCHASE_CATEGORY, [snapshot, descricao])
  const categoria = catChoice === AUTO ? suggested : catChoice
  const advice = useMemo(() => (cents > 0 && data && !past
    ? purchaseAdvice(snapshot, today, { valorCentavos: cents, data, cartao: card, parcelas: card ? parcelas : 1, categoria }, name)
    : null), [snapshot, today, cents, data, past, card, parcelas, name, categoria])
  const sim = advice?.sim ?? null
  const wishes = useMemo(() => wishlistPlan(snapshot, today, wish.items), [snapshot, today, wish.items])
  const fields = { onFocus: () => setFocused(true), onBlur: () => setFocused(false) }

  const setDate = (d: ISODate) => {
    if (d === today) setDateMode('Hoje')
    else { setDateMode('Outra data'); setOtherDate(dmy(d)) }
  }
  const launch = () => {
    if (!sim) return
    router.replace({ pathname: '/lancar', params: {
      valor: String(cents), descricao: name, data: sim.input.data, categoria,
      ...(card ? { conta: card, parcelas: String(parcelas) } : {}),
    } })
  }

  return (
    <Sheet title="Posso comprar?" size="large" keyboardFocused={focused}>
      <Panel style={{ gap: 4 }}>
        <View style={styles.between}>
          <View style={{ flex: 1 }}>
            <Txt t="label" color="textSecondary">{card && parcelas > 1 ? 'VALOR TOTAL DA COMPRA' : 'VALOR DA COMPRA'}</Txt>
            <HeroAmount cents={cents} />
          </View>
          <TextAction label={editAmount ? 'Concluir valor' : 'Editar valor'} onPress={() => { Keyboard.dismiss(); setEditAmount(!editAmount) }} />
        </View>
        {editAmount ? <AmountKeys onKey={(key) => { setSaved(null); setCents((value) => applyAmountKey(value, key)) }} /> : null}
      </Panel>

      <Panel style={{ gap: 10 }}>
        <Field label="O que é" value={descricao} onChangeText={(t) => { setSaved(null); setDescricao(t) }} placeholder="Ex.: Fone novo" returnKeyType="done" {...fields} />
        <Group title="Pagamento">
          <Choices label="Pagamento" options={[AT_ONCE, ...cartoes]} selected={method} onChange={(m) => { setMethod(m); if (m === AT_ONCE) setParcelas(1) }} />
          {!card ? <Txt t="small" color="textSecondary">PIX ou débito: sai da conta no dia da compra.</Txt> : null}
        </Group>
        {card ? (
          <Group title="Parcelas">
            <View style={styles.stepper}>
              <IconButton label="Uma parcela a menos" icon={icons.down} onPress={() => setParcelas((n) => Math.max(1, n - 1))} />
              <Txt t="subtitle" accessibilityLiveRegion="polite" style={{ minWidth: 92, textAlign: 'center' }}>{parcelas === 1 ? 'Uma vez' : `${parcelas}x`}</Txt>
              <IconButton label="Uma parcela a mais" icon={icons.up} onPress={() => setParcelas((n) => Math.min(MAX_SIM_PARCELS, n + 1))} />
            </View>
            <Choices label="Parcelas rápidas" options={QUICK.map((n) => (n === 1 ? 'Uma vez' : `${n}x`))}
              selected={parcelas === 1 ? 'Uma vez' : `${parcelas}x`} onChange={(v) => setParcelas(v === 'Uma vez' ? 1 : Number(v.replace('x', '')))} />
          </Group>
        ) : null}
        <Group title="Quando">
          <Choices label="Dia da compra" options={DATE_MODES} selected={dateMode} onChange={setDateMode} segmented />
          {dateMode === 'Outra data' ? (
            <Field label="Dia (dd/mm ou dd/mm/aaaa)" value={otherDate} onChangeText={setOtherDate} placeholder="Ex.: 20/12" keyboardType="numbers-and-punctuation" returnKeyType="done" {...fields} />
          ) : null}
          {data && !past ? <Txt t="small" color="textSecondary">{fullDate(data)}</Txt>
            : <Txt t="small" color="error">{past ? 'Escolha hoje ou um dia à frente.' : 'Digite um dia válido.'}</Txt>}
        </Group>
        <Group title="Categoria">
          <Choices label="Categoria da compra" options={[AUTO, ...CATEGORIAS]} selected={catChoice} onChange={setCatChoice} scroll />
          <Txt t="small" color="textSecondary">{catChoice === AUTO ? `${suggested}, pela descrição. ` : ''}O limite da categoria entra no conselho.</Txt>
        </Group>
      </Panel>

      {!advice || !sim ? (
        cents > 0 ? null : <Txt t="support" color="textSecondary">Digite o valor para ver se a compra cabe nos próximos {SIM_HORIZON_MONTHS} meses, com o dia a dia, as metas e o limite.</Txt>
      ) : (
        <>
          <Panel style={{ gap: 8 }}>
            <View style={styles.between}>
              <Txt t="titleSmall" style={{ flex: 1 }}>Posso comprar?</Txt>
              <Badge label={advice.level} tone={TONE[advice.level]} />
            </View>
            <Txt t="support" accessibilityLiveRegion="polite">{advice.sentence}</Txt>
            <View style={{ gap: 6 }}>
              {advice.reasons.map((r) => <Reason key={r.topic} tone={r.tone} text={r.text} />)}
            </View>
            {sim.verdict === 'Não cabe' ? (
              sim.firstViable ? (
                <View style={{ gap: 2 }}>
                  <Txt t="small" financial>Pelo que está lançado, mantendo a margem de segurança, a primeira data em que cabe é {dmy(sim.firstViable)}.</Txt>
                  <TextAction label={`Simular em ${dm(sim.firstViable)}`} onPress={() => setDate(sim.firstViable!)} />
                </View>
              ) : <Txt t="small">Pelo que está lançado, mantendo a margem de segurança, não cabe nos próximos 6 meses.</Txt>
            ) : null}
            <Txt t="small" color="textMuted">
              Só aqui entram a estimativa do dia a dia, o que as metas pedem e o limite da categoria. O que já foi lançado não é contado de novo.
            </Txt>
          </Panel>
          <Panel style={{ gap: 8 }}>
            <View style={styles.between}>
              <Txt t="titleSmall" style={{ flex: 1 }}>Pelo que está lançado</Txt>
              <Txt t="small" color="textSecondary">{SIM_HORIZON_MONTHS} meses</Txt>
            </View>
            <Txt t="support" financial>{sim.sentence}</Txt>
            <Divider />
            <Facts sim={sim} card={card} />
            <MonthLowsChart months={sim.months} marginCents={sim.marginCents} />
            {sim.months.map((m) => (
              <View key={m.month} style={styles.between}>
                <Txt t="small" color="textSecondary" style={{ flex: 1 }}>{ymLong(m.month)}</Txt>
                <Txt t="small" financial color="textMuted">{brl(m.withoutCents)}</Txt>
                <Txt t="smallStrong" financial color={m.withCents < sim.marginCents ? 'error' : 'textPrimary'} style={{ minWidth: 104, textAlign: 'right' }}>{brl(m.withCents)}</Txt>
              </View>
            ))}
            <Txt t="small" color="textMuted">Menor saldo de cada mês, sem e com a compra, sem estimativa. Fonte: Agenda · simulação: nada foi registrado.</Txt>
          </Panel>
          <Button primary label="Fiz a compra: lançar" onPress={launch} />
          <Button label={saved ?? 'Guardar na lista de desejos'} disabled={saved != null}
            onPress={() => { wish.add(name, cents); setSaved('Guardado na lista de desejos') }} />
        </>
      )}

      <View style={{ gap: 8 }}>
        <SectionHeader title="Lista de desejos" />
        <Txt t="small" color="textSecondary">A ordem importa: cada item usa o que sobrou depois dos anteriores, à vista. É uma simulação: nada é registrado.</Txt>
        {wishes.linhas.length === 0 ? (
          <Panel><Txt t="small" color="textSecondary">Guarde uma compra simulada para ver quando ela cabe.</Txt></Panel>
        ) : wishes.linhas.map(({ desejo, quando, soUsandoMargem, menor }, i) => (
          <Panel key={desejo.id} style={{ gap: 6 }}>
            <View style={styles.between}>
              <Txt t="titleSmall" style={{ flex: 1 }}>{i + 1}. {desejo.nome}</Txt>
              <Txt t="bodyStrong" financial>{brl(desejo.valorCentavos)}</Txt>
            </View>
            <View style={{ flexDirection: 'row' }}>
              <Badge tone={quando === today ? 'accent' : quando ? 'neutral' : 'warn'}
                label={quando === today ? 'Cabe hoje' : quando ? `Cabe a partir de ${dmy(quando)}` : soUsandoMargem ? `Só usando a margem, em ${dmy(soUsandoMargem)}` : 'Não cabe em 6 meses'} />
            </View>
            {quando && menor ? <Txt t="small" color="textSecondary" financial>Menor saldo previsto depois dela: {brl(menor.cents)} em {dm(menor.date)}.</Txt> : null}
            <View style={styles.actions}>
              <IconButton label={`Subir ${desejo.nome} na ordem`} icon={icons.up} onPress={() => wish.move(desejo.id, -1)} />
              <IconButton label={`Descer ${desejo.nome} na ordem`} icon={icons.down} onPress={() => wish.move(desejo.id, 1)} />
              <View style={{ flex: 1 }} />
              <TextAction label="Simular" onPress={() => {
                setCents(desejo.valorCentavos); setDescricao(desejo.nome); setMethod(AT_ONCE); setParcelas(1); setEditAmount(false); setSaved(null); setCatChoice(AUTO)
                setDate(quando ?? today)
              }} />
              <TextAction label="Remover" onPress={() => wish.remove(desejo.id)} />
            </View>
          </Panel>
        ))}
      </View>
    </Sheet>
  )
}

function Facts({ sim, card }: { sim: PurchaseSimulation; card: string | null }) {
  const { payments } = sim.schedule
  const first = payments[0], last = payments[payments.length - 1]
  const { before, after } = sim.free
  const freeText = (f: NonNullable<typeof before>) => (f.shortfall ? `falta de ${brl(f.shortfall.cents)} em ${dm(f.shortfall.date)}` : brl(f.freeCents))
  const sameFree = before && after && before.freeCents === after.freeCents && (before.shortfall?.cents ?? 0) === (after.shortfall?.cents ?? 0)
  return (
    <View style={{ gap: 6 }}>
      <Fact title={card ? (payments.length > 1 ? 'Parcelas' : 'Fatura') : 'Pagamento'}>
        {card
          ? payments.length > 1
            ? `${payments.length}x de ${brl(last.cents)}${first.cents !== last.cents ? ' (a diferença de centavos vai nas primeiras)' : ''}. A primeira vence em ${dmy(first.date)}, a última em ${dmy(last.date)}.`
            : `Entra na fatura do ${card} que vence em ${dmy(first.date)}.`
          : `Sai da conta em ${dmy(first.date)}.`}
      </Fact>
      {card && !sim.schedule.certa ? (
        <TextAction label={`Datas estimadas: informar os dias do ${card}`} onPress={() => router.push({ pathname: '/editar-cartao', params: { nome: card } })} />
      ) : null}
      {before && after ? (
        <Fact title={`Livre até ${dm(after.windowEnd)}`}>
          {sameFree ? `Não muda: continua ${freeText(after)}. O pagamento cai depois da véspera da renda.` : `Passa de ${freeText(before)} para ${freeText(after)}.`}
        </Fact>
      ) : null}
      {sim.commitment ? (
        <Fact title="Comprometimento da renda" warn={sim.commitment.after.high}>
          {`Em ${monthOf(sim.commitment.after.month)}, os compromissos passam de ${percent(sim.commitment.before.ratio!)} para ${percent(sim.commitment.after.ratio!)} da renda${sim.commitment.after.high ? ', acima de 60%' : ''}.`}
        </Fact>
      ) : null}
    </View>
  )
}

/** Um motivo do conselho, com o tom: de pé, pede atenção ou não fecha. */
function Reason({ tone, text }: { tone: ReasonTone; text: string }) {
  const c = useColors()
  const look = { ok: { icon: icons.check, color: c.income }, warn: { icon: icons.warning, color: c.warning }, bad: { icon: icons.warning, color: c.error } }[tone]
  return (
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
      <View style={{ paddingTop: 2 }}><Icon name={look.icon} size={14} color={look.color} /></View>
      <Txt t="small" financial color={tone === 'ok' ? 'textSecondary' : tone === 'warn' ? 'warning' : 'error'} style={{ flex: 1 }}>{text}</Txt>
    </View>
  )
}

function Fact({ title, children, warn }: { title: string; children: string; warn?: boolean }) {
  return (
    <View style={{ gap: 1 }}>
      <Txt t="smallStrong" color={warn ? 'warning' : 'textSecondary'}>{title}</Txt>
      <Txt t="small" financial>{children}</Txt>
    </View>
  )
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <Txt t="smallStrong">{title}</Txt>
      {children}
    </View>
  )
}

const styles = StyleSheet.create({
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
})
