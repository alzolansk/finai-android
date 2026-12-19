/**
 * As respostas do Intelligence em cartões (design Liquid Glass): livre, registro com Confirmar /
 * Editar / Cancelar, compra parcelada, metas e gastos que subiram com "Avisar aos 80%". Todo
 * número vem do `card` da resposta, calculado pelo motor; o texto completo fica para o VoiceOver e
 * para o que não tem cartão. "Ver a conta" mostra a origem, o período e a ferramenta usada.
 */
import { router } from 'expo-router'
import { useState, type ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import Svg, { Circle } from 'react-native-svg'

import type { ChatMessage } from '@agent/agent'
import type { Card, Proposal, Reply, Target } from '@agent/tools'
import { dm, dmy, MONTHS_PT, todayLocal, weekday, type ISODate, type YM } from '@domain/civil'
import { brl } from '@domain/money'
import type { Snapshot } from '@domain/types'

import { Badge, Divider, Icon, icons, Txt } from '@/components/base'
import { MotionPressable } from '@/components/motion'
import { agent, CHAT_CONTEXT, sendToAgent } from '@/state/intelligence'
import { categoryStyle } from '@/theme/categories'
import { useColors, useTheme } from '@/theme/theme'
import { radius } from '@/theme/type'
import { speakMoney } from '@/speak'

const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const dayLabel = (d: ISODate) => (d === todayLocal() ? `hoje, ${dm(d)}` : `${WEEKDAYS[weekday(d)]}, ${dm(d)}`)
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
const shortMonth = (ym: YM) => MONTHS_PT[Number(ym.slice(5, 7)) - 1].slice(0, 3)

/** Com "Ocultar valores", o texto da resposta também esconde os reais. */
export function maskMoney(text: string, hidden: boolean): string {
  return hidden ? text.replace(/(− )?R\$ [\d.]+(,\d{2})?/g, 'R$ ••••') : text
}

// ── para onde cada fonte leva ───────────────────────────────────────────

export function openTarget(target: Target, s: Snapshot) {
  switch (target.kind) {
    case 'transacao':
      return router.push({ pathname: '/lancamento', params: { id: String(target.id), ...(target.month ? { mes: target.month } : {}) } })
    case 'fatura': {
      const f = s.faturas.find((x) => x.id === target.id)
      return f ? router.push({ pathname: '/cartao', params: { nome: f.referencia } }) : router.navigate({ pathname: '/planejar', params: { secao: 'Fluxo' } })
    }
    case 'dia':
      return router.navigate({ pathname: '/planejar', params: { secao: 'Fluxo', dia: target.date } })
    case 'conta':
      return router.navigate({ pathname: '/planejar', params: { secao: 'Fluxo' } })
    case 'meta':
    case 'divida':
      return router.navigate({ pathname: '/planejar', params: { secao: 'Metas' } })
    case 'tela': {
      const [tela, ...rest] = target.tela.split(':')
      if (tela === 'limite') return router.push({ pathname: '/limite', params: { categoria: rest.join(':') } })
      if (tela === 'simular') {
        const [valor, parcelas, cartao] = rest
        return router.push({ pathname: '/simular', params: { valor, parcelas, ...(cartao ? { cartao } : {}) } })
      }
      if (tela === 'gastos') return router.navigate('/transacoes')
      if (tela === 'planos') return router.navigate({ pathname: '/planejar', params: { secao: 'Metas' } })
      if (tela === 'orcamento') return router.navigate({ pathname: '/planejar', params: { secao: 'Orçamento' } })
      if (tela === 'agenda') return router.navigate({ pathname: '/planejar', params: { secao: 'Fluxo' } })
      if (tela === 'config') return router.navigate('/perfil')
      if (tela === 'arquivos') return router.push('/importar')
      return router.navigate('/')
    }
  }
}

// ── peças ───────────────────────────────────────────────────────────────

function Pill({ label, onPress, primary = false, disabled = false }: { label: string; onPress: () => void; primary?: boolean; disabled?: boolean }) {
  const c = useColors()
  return (
    <MotionPressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      style={[styles.pill, { backgroundColor: primary && !disabled ? c.iris : c.surfaceMuted }]}>
      <Txt t="button" color={disabled ? 'textDisabled' : primary ? 'onIris' : 'iris'}>{label}</Txt>
    </MotionPressable>
  )
}

function Actions({ children }: { children: ReactNode }) {
  return <View style={styles.actions}>{children}</View>
}

function Kv({ k, v, financial = true, strong = false }: { k: string; v: string; financial?: boolean; strong?: boolean }) {
  return (
    <View style={styles.kv}>
      <Txt t="support" color="textSecondary" style={{ flexShrink: 1 }}>{k}</Txt>
      <Txt t={strong ? 'bodyStrong' : 'support'} financial={financial} style={{ textAlign: 'right', flexShrink: 1 }}>{v}</Txt>
    </View>
  )
}

function Source({ text }: { text: string }) {
  const c = useColors()
  return (
    <View style={styles.source}>
      <Icon name={icons.check} size={12} color={c.textMuted} />
      <Txt t="small" color="textMuted" style={{ flex: 1 }}>{text}</Txt>
    </View>
  )
}

/** "Ver a conta": de onde vem o número, o período e a ferramenta (regra do Android). */
function ShowMath({ m }: { m: ChatMessage }) {
  const c = useColors()
  const [open, setOpen] = useState(false)
  const r = m.reply
  const lines = [
    r?.nota,
    r?.tool ? `Ferramenta: ${r.tool}` : null,
    m.via === 'provedor' ? 'Pedido interpretado pelo provedor de IA; as contas foram feitas no iPhone.' : m.via === 'local' ? 'Pedido interpretado no iPhone, sem rede.' : null,
    m.aviso,
  ].filter((x): x is string => !!x)
  if (!r?.nota && !r?.tool && !m.aviso) return null
  return (
    <View>
      <MotionPressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} feedback="selection" style={styles.math}>
        <Txt t="smallStrong" color="iris">{open ? 'Esconder a conta' : 'Ver a conta'}</Txt>
        <Icon name={open ? icons.up : icons.down} size={12} color={c.iris} />
      </MotionPressable>
      {open ? <View style={{ gap: 4 }}>{lines.map((l) => <Txt key={l} t="small" color="textSecondary">{l}</Txt>)}</View> : null}
    </View>
  )
}

// ── cartões ─────────────────────────────────────────────────────────────

function FreeCard({ card }: { card: Extract<Card, { kind: 'livre' }> }) {
  const c = useColors()
  const { valuesHidden } = useTheme()
  const [int, cents] = brl(card.freeCents).replace('R$ ', '').split(',')
  const total = Math.max(1, card.accountCents)
  const committed = Math.max(0, card.accountCents - card.lowest.cents)
  const parts = [
    { w: Math.max(0, card.freeCents) / total, color: c.iris },
    { w: Math.min(card.marginCents, Math.max(0, card.lowest.cents)) / total, color: c.warning },
    { w: committed / total, color: c.surfaceMuted },
  ]
  const tight = card.saidas.find((s) => s.date === card.lowest.date)
  return (
    <View style={{ gap: 4 }}>
      <Txt t="small" color="textSecondary">{card.shortfall ? 'Sem livre até o salário' : `Livre para gastar até ${dayLabel(card.windowEnd)}`}</Txt>
      {card.shortfall ? (
        <Txt t="support">O saldo previsto fica negativo em <Txt t="bodyStrong" financial>{brl(card.shortfall.cents)}</Txt> a partir de {dm(card.shortfall.date)}{card.shortfall.causa ? `, quando sai ${card.shortfall.causa}` : ''}.</Txt>
      ) : (
        <>
          <Txt t="hero" financial accessibilityLabel={brl(card.freeCents)} style={{ fontSize: 42, lineHeight: 48 }} numberOfLines={1} adjustsFontSizeToFit>
            <Txt t="titleSmall" color="textSecondary">R$ </Txt>{int}<Txt t="title" color="textSecondary">,{cents}</Txt>
          </Txt>
          <Txt t="support" color="textSecondary">
            Dá cerca de <Txt t="smallStrong" financial>{brl(card.perDayCents)} por dia</Txt> nos próximos {card.days} {card.days === 1 ? 'dia' : 'dias'}.
            {' '}O dia mais apertado é {dayLabel(card.lowest.date)}{tight ? `, quando sai ${tight.label}` : ''}.
          </Txt>
        </>
      )}
      {!valuesHidden && card.accountCents > 0 ? (
        <View accessible={false} style={[styles.runway, { backgroundColor: c.surfaceMuted }]}>
          {parts.map((p, i) => <View key={i} style={{ flex: Math.max(0, p.w), backgroundColor: p.color }} />)}
        </View>
      ) : null}
      <View style={{ marginTop: 6 }}>
        <Kv k="Saldo hoje" v={brl(card.accountCents)} />
        {card.saidas.map((s) => <Kv key={`${s.label}-${s.date}`} k={`${s.label} · ${dm(s.date)}`} v={brl(s.cents)} />)}
        <Kv k="Margem de segurança" v={brl(-card.marginCents)} />
      </View>
      <Source text={`Fonte: Agenda · sem a estimativa do dia a dia${card.estimateDayCents != null && !valuesHidden ? ` (~${brl(card.estimateDayCents).replace(/,\d{2}$/, '')}/dia)` : ''}`} />
      <Actions>
        <Pill label="Ver o fluxo" onPress={() => router.navigate({ pathname: '/planejar', params: { secao: 'Fluxo', dia: card.lowest.date } })} />
        <Pill label="Simular compra" onPress={() => router.push('/simular')} />
      </Actions>
    </View>
  )
}

function RegisterCard({ card, proposal, busy }: { card: Extract<Card, { kind: 'registro' }>; proposal: Proposal | undefined; busy: boolean }) {
  const c = useColors()
  const cat = categoryStyle(card.tipo === 'Receita' ? 'Receita' : card.categoria)
  const state = proposal?.estado ?? 'aplicada'
  const today = todayLocal()
  const edit = () => {
    if (proposal) agent.cancel(proposal.id, true)
    router.push({ pathname: '/lancar', params: {
      valor: String(card.valorCentavos), descricao: card.descricao, data: card.data, conta: card.conta, categoria: card.categoria,
      ...(card.tipo === 'Receita' ? { tipo: 'Receita' } : {}), ...(card.noCartao ? { parcelas: String(card.parcelas) } : {}),
    } })
  }
  return (
    <View style={{ gap: 10 }}>
      <Txt t="support">{state === 'aplicada' ? 'Pronto, lancei assim:' : card.tipo === 'Receita' ? 'Vou registrar esta entrada. Confere?' : 'Vou registrar esta saída. Confere?'}</Txt>
      <View style={[styles.inner, { backgroundColor: c.surfaceMuted }]}>
        <View style={styles.regHead}>
          <View style={[styles.catIcon, { backgroundColor: cat.background }]}><Icon name={cat.icon} size={18} color={cat.color} /></View>
          <View style={{ flex: 1 }}>
            <Txt t="bodyStrong" numberOfLines={2}>{card.descricao}</Txt>
            <Txt t="small" color="textSecondary">{card.tipo === 'Receita' ? 'Entrada' : card.categoria}{card.parcelas > 1 ? ` · ${card.parcelas}x de ${brl(Math.trunc(card.valorCentavos / card.parcelas))}` : ''}</Txt>
          </View>
          <Txt t="subtitle" financial color={card.tipo === 'Receita' ? 'income' : 'textPrimary'}>{card.tipo === 'Receita' ? '+ ' : ''}{brl(card.tipo === 'Receita' ? card.valorCentavos : -card.valorCentavos)}</Txt>
        </View>
        <Kv k={card.noCartao ? 'Cartão' : 'Conta'} v={card.conta} financial={false} />
        <Kv k="Data" v={card.data === today ? `Hoje, ${dm(card.data)}` : dmy(card.data)} financial={false} />
        <View style={[styles.kv, { alignItems: 'flex-start' }]}>
          <Txt t="support" color="textSecondary">Efeito</Txt>
          <Txt t="support" financial style={{ flex: 1, textAlign: 'right', fontWeight: '500' }}>{card.efeito}</Txt>
        </View>
      </View>
      {state === 'pendente' && proposal ? (
        <View style={styles.buttons}>
          <View style={{ flex: 1 }}><Pill primary label="Confirmar" disabled={busy} onPress={() => void agent.confirm(proposal.id, null, CHAT_CONTEXT, todayLocal())} /></View>
          <View style={{ flex: 1 }}><Pill label="Editar" disabled={busy} onPress={edit} /></View>
          <View style={{ flex: 1 }}><Pill label="Cancelar" disabled={busy} onPress={() => agent.cancel(proposal.id, true)} /></View>
        </View>
      ) : state === 'aplicada' ? (
        <Note tone="good" text="Registrado. Já aparece em Transações." />
      ) : state === 'cancelada' ? (
        <Note tone="warn" text="Cancelado. Nada foi gravado." />
      ) : <Note tone="warn" text="Proposta sem efeito: os dados mudaram. Peça de novo." />}
    </View>
  )
}

function Note({ text, tone }: { text: string; tone: 'good' | 'warn' }) {
  const c = useColors()
  return (
    <View style={[styles.note, { backgroundColor: tone === 'good' ? c.incomeSoft : c.warningSoft }]}>
      {tone === 'good' ? <Icon name={icons.check} size={14} color={c.income} /> : null}
      <Txt t="small" color={tone === 'good' ? 'income' : 'warning'} style={{ flex: 1 }}>{text}</Txt>
    </View>
  )
}

const VERDICT_TONE = { Confortável: 'accent', Apertado: 'warn', 'Não recomendado': 'bad' } as const

function BuyCard({ card, text }: { card: Extract<Card, { kind: 'compra' }>; text: string }) {
  const c = useColors()
  const { valuesHidden } = useTheme()
  const max = Math.max(1, ...card.meses.flatMap((m) => [m.withoutCents, m.withCents]))
  const H = 72
  const h = (v: number) => (valuesHidden ? 0 : Math.max(2, Math.round((Math.max(0, v) / max) * H)))
  // O texto traz o veredito e os motivos; o cartão mostra o veredito no selo e os motivos embaixo.
  const body = text.split('\n\n')[0].replace(/^(Confortável|Apertado|Não recomendado)\.\s*/, '').split(card.reasons.find((r) => r.tone !== 'ok')?.text ?? '\u0000')[0].trim()
  return (
    <View style={{ gap: 8 }}>
      <View style={styles.between}>
        <Badge label={card.verdict} tone={VERDICT_TONE[card.verdict]} />
        <Txt t="small" color="textSecondary" financial>{card.parcelas > 1 ? `${card.parcelas}x de ${brl(card.parcelaCentavos)}` : `À vista, ${brl(card.valorCentavos)}`}</Txt>
      </View>
      <Txt t="support">{maskMoney(body, valuesHidden)}</Txt>
      <View accessible accessibilityLabel={speakMoney(`Menor saldo de cada mês, com e sem a compra. ${card.meses.map((m) => `${shortMonth(m.month)}: ${brl(m.withCents)}`).join('; ')}`, valuesHidden)}
        style={styles.bars}>
        {card.meses.map((m) => (
          <View key={m.month} style={styles.barCol}>
            <View style={styles.barPair}>
              <View style={[styles.bar, { height: h(m.withoutCents), backgroundColor: c.surfaceMuted }]} />
              <View style={[styles.bar, { height: h(m.withCents), backgroundColor: m.withCents < 0 ? c.error : m.withCents < m.withoutCents ? c.warning : c.iris }]} />
            </View>
            <Txt t="label" color="textSecondary">{shortMonth(m.month)}</Txt>
          </View>
        ))}
      </View>
      <View style={styles.legend}>
        <View style={styles.legendItem}><View style={[styles.dot, { backgroundColor: c.surfaceMuted }]} /><Txt t="small" color="textSecondary">Menor saldo previsto</Txt></View>
        <View style={styles.legendItem}><View style={[styles.dot, { backgroundColor: c.warning }]} /><Txt t="small" color="textSecondary">Com a compra</Txt></View>
      </View>
      {card.reasons.filter((r) => r.tone !== 'ok').map((r) => (
        <Txt key={r.text} t="small" color={r.tone === 'bad' ? 'error' : 'warning'}>{maskMoney(r.text, valuesHidden)}</Txt>
      ))}
      <Source text={`${card.cartao ? `Parcelas nos vencimentos do ${card.cartao}${card.firstDue ? `, a primeira em ${dm(card.firstDue)}` : ''}` : 'Compra à vista hoje'} · Agenda, dia a dia, metas e limite`} />
      <Actions>
        <Pill primary label="Abrir no simulador" onPress={() => router.push({ pathname: '/simular', params: {
          valor: String(card.valorCentavos), descricao: card.descricao, parcelas: String(card.parcelas), ...(card.cartao ? { cartao: card.cartao } : {}),
        } })} />
      </Actions>
    </View>
  )
}

function Ring({ progress, color }: { progress: number; color: string }) {
  const c = useColors()
  const r = 15
  const len = 2 * Math.PI * r
  return (
    <Svg width={38} height={38} viewBox="0 0 38 38">
      <Circle cx={19} cy={19} r={r} stroke={c.surfaceMuted} strokeWidth={4} fill="none" />
      <Circle cx={19} cy={19} r={r} stroke={color} strokeWidth={4} fill="none" strokeLinecap="round"
        strokeDasharray={`${len * Math.max(0.02, progress)} ${len}`} transform="rotate(-90 19 19)" />
    </Svg>
  )
}

function GoalsCard({ card, text }: { card: Extract<Card, { kind: 'metas' }>; text: string }) {
  const c = useColors()
  const { valuesHidden } = useTheme()
  const tone = { good: c.income, warn: c.warning, info: c.iris }
  return (
    <View style={{ gap: 6 }}>
      <Txt t="support">{maskMoney(text.split('\n\n')[0], valuesHidden)}</Txt>
      {card.metas.map((g, i) => (
        <View key={g.id}>
          {i > 0 ? <Divider /> : null}
          <View style={styles.goal}>
            <Ring progress={valuesHidden ? 0 : g.seal === 'Contínua' ? 1 : g.progress} color={tone[g.tone]} />
            <View style={{ flex: 1, gap: 2 }}>
              <View style={styles.goalHead}>
                <Txt t="bodyStrong" style={{ flexShrink: 1 }}>{g.nome}</Txt>
                {g.seal !== 'Contínua' ? <Txt t="small" color="textSecondary" financial>{Math.round(g.progress * 100)}%</Txt> : null}
                <Badge label={g.seal} tone={g.tone === 'good' ? 'accent' : g.tone === 'warn' ? 'warn' : 'neutral'} />
              </View>
              <Txt t="small" color="textSecondary">{maskMoney(g.linha, valuesHidden)}</Txt>
            </View>
          </View>
        </View>
      ))}
      <Actions>
        <Pill primary label="Abrir metas" onPress={() => router.navigate({ pathname: '/planejar', params: { secao: 'Metas' } })} />
        <Pill label="Quanto posso guardar?" onPress={() => void sendToAgent('Quanto posso guardar?')} />
      </Actions>
    </View>
  )
}

function IncreaseCard({ card, text, busy }: { card: Extract<Card, { kind: 'subiram' }>; text: string; busy: boolean }) {
  const c = useColors()
  const { valuesHidden } = useTheme()
  const reais = (v: number) => (valuesHidden ? '••••' : Math.round(v / 100).toLocaleString('pt-BR'))
  const pct = (p: number | null) => (p == null ? 'novo' : `${p >= 0 ? '+' : '−'}${Math.abs(p).toFixed(1).replace('.', ',')}%`)
  const a = card.aviso
  return (
    <View style={{ gap: 8 }}>
      <Txt t="support">{maskMoney(text.split('\n\n')[0], valuesHidden)}</Txt>
      <View style={[styles.inner, { backgroundColor: c.surfaceMuted, paddingVertical: 6 }]}>
        <View style={styles.tr}>
          <Txt t="label" color="textSecondary" style={styles.tdName}>CATEGORIA</Txt>
          <Txt t="label" color="textSecondary" style={styles.td}>{shortMonth(card.previous).toUpperCase()}</Txt>
          <Txt t="label" color="textSecondary" style={styles.td}>{shortMonth(card.month).toUpperCase()}</Txt>
          <Txt t="label" color="textSecondary" style={styles.td}>VAR.</Txt>
        </View>
        {card.linhas.map((l) => (
          <View key={l.categoria} style={styles.tr} accessible accessibilityLabel={speakMoney(`${l.categoria}: ${brl(l.beforeCents)} em ${MONTHS_PT[Number(card.previous.slice(5, 7)) - 1]}, ${brl(l.nowCents)} agora`, valuesHidden)}>
            <Txt t="smallStrong" style={styles.tdName} numberOfLines={1}>{l.categoria}</Txt>
            <Txt t="small" color="textSecondary" style={styles.td}>{reais(l.beforeCents)}</Txt>
            <Txt t="small" style={styles.td}>{reais(l.nowCents)}</Txt>
            <Txt t="smallStrong" color={l.percent == null || l.percent > 10 ? 'error' : l.percent < 0 ? 'income' : 'textSecondary'} style={styles.td}>{pct(l.percent)}</Txt>
          </View>
        ))}
      </View>
      <Source text={card.fechado
        ? `${cap(MONTHS_PT[Number(card.month.slice(5, 7)) - 1])} inteiro contra ${MONTHS_PT[Number(card.previous.slice(5, 7)) - 1]}: o mês atual começou há poucos dias`
        : `Comparado com ${MONTHS_PT[Number(card.previous.slice(5, 7)) - 1]} até o dia ${card.day}, mesmo número de dias`} />
      <Actions>
        {a && a.avisoCentavos != null && !a.ativo ? (
          <Pill primary disabled={busy} label={`Avisar aos 80% de ${a.categoria}`}
            onPress={() => void sendToAgent(`#ferramenta avisar_categoria ${JSON.stringify({ categoria: a.categoria, porcento: 80 })}`, `Avisar aos 80% de ${a.categoria}`)} />
        ) : a && a.limiteCentavos == null ? (
          <Pill primary label={`Definir limite de ${a.categoria}`} onPress={() => router.push({ pathname: '/limite', params: { categoria: a.categoria } })} />
        ) : null}
        <Pill label="Orçamento" onPress={() => router.navigate({ pathname: '/planejar', params: { secao: 'Orçamento' } })} />
      </Actions>
      {a?.ativo ? <Txt t="small" color="textSecondary">O aviso de {a.categoria} já está ligado.</Txt> : null}
    </View>
  )
}

// ── a resposta ──────────────────────────────────────────────────────────

function TextReply({ m, last, busy, snapshot }: { m: ChatMessage; last: boolean; busy: boolean; snapshot: Snapshot }) {
  const { valuesHidden } = useTheme()
  const r = m.reply
  const p = r?.proposal
  return (
    <View style={{ gap: 8 }}>
      <Txt t="support">{maskMoney(m.texto, valuesHidden)}</Txt>
      {r?.opcoes && last ? <Actions>{r.opcoes.map((o) => <Pill key={o.enviar} label={o.rotulo} disabled={busy} onPress={() => void sendToAgent(o.enviar, o.rotulo)} />)}</Actions> : null}
      {p && p.estado === 'pendente' ? (
        <Actions>
          {p.variantes.length
            ? p.variantes.map((v) => <Pill key={v.valor} primary label={v.rotulo} disabled={busy} onPress={() => void agent.confirm(p.id, v.valor, CHAT_CONTEXT, todayLocal())} />)
            : <Pill primary label="Confirmar" disabled={busy} onPress={() => void agent.confirm(p.id, null, CHAT_CONTEXT, todayLocal())} />}
          <Pill label="Cancelar" disabled={busy} onPress={() => agent.cancel(p.id)} />
        </Actions>
      ) : p ? <Txt t="small" color="textSecondary">{p.estado === 'aplicada' ? 'Proposta confirmada.' : p.estado === 'cancelada' ? 'Proposta cancelada: não vale mais.' : 'Proposta sem efeito: o registro mudou.'}</Txt> : null}
      {r && r.sources.length ? <Sources reply={r} snapshot={snapshot} /> : null}
    </View>
  )
}

function Sources({ reply, snapshot }: { reply: Reply; snapshot: Snapshot }) {
  const { colors: c, valuesHidden } = useTheme()
  return (
    <View style={styles.chips}>
      {reply.sources.slice(0, 6).map((x, i) => (
        <MotionPressable key={`${x.label}-${i}`} accessibilityRole="link" onPress={() => openTarget(x.target, snapshot)} feedback="selection" style={[styles.chip, { backgroundColor: c.irisSoft }]}>
          <Txt t="small" color="iris" numberOfLines={1}>{maskMoney(x.label, valuesHidden)}</Txt>
        </MotionPressable>
      ))}
    </View>
  )
}

export function AgentAnswer({ m, last, busy, snapshot }: { m: ChatMessage; last: boolean; busy: boolean; snapshot: Snapshot }) {
  const c = useColors()
  const r = m.reply
  const card = r?.card
  const undone = r?.acaoId ? snapshot.acoes.find((a) => a.id === r.acaoId)?.desfeitaEm != null : false
  let body: ReactNode
  if (card?.kind === 'livre') body = <FreeCard card={card} />
  else if (card?.kind === 'registro') body = <RegisterCard card={card} proposal={r?.proposal} busy={busy} />
  else if (card?.kind === 'compra') body = <BuyCard card={card} text={m.texto} />
  else if (card?.kind === 'metas') body = <GoalsCard card={card} text={m.texto} />
  else if (card?.kind === 'subiram') body = <IncreaseCard card={card} text={m.texto} busy={busy} />
  else body = <TextReply m={m} last={last} busy={busy} snapshot={snapshot} />
  return (
    <View style={[styles.answer, { backgroundColor: c.surface, borderColor: c.borderHairline }]} accessibilityLabel={card ? m.texto : undefined}>
      <AnswerHeader />
      {body}
      {r?.acaoId ? (
        undone ? <Txt t="small" color="textSecondary">Ação desfeita.</Txt>
          : <Actions><Pill label="Desfazer" disabled={busy} onPress={() => void agent.undo(r.acaoId!, CHAT_CONTEXT, todayLocal())} /></Actions>
      ) : null}
      <ShowMath m={m} />
    </View>
  )
}

export function AnswerHeader({ thinking = false }: { thinking?: boolean }) {
  const c = useColors()
  return (
    <View style={styles.answerHead}>
      <View style={[styles.lensSmall, { backgroundColor: c.irisSoft, borderColor: c.iris }]} />
      <Txt t="label" color="textSecondary" style={{ letterSpacing: 0.6 }}>{thinking ? 'CALCULANDO COM OS SEUS DADOS…' : 'FINAI INTELLIGENCE'}</Txt>
    </View>
  )
}

export function Question({ text }: { text: string }) {
  const c = useColors()
  const { valuesHidden } = useTheme()
  return (
    <View style={[styles.question, { backgroundColor: c.iris }]}>
      <Txt t="support" color="onIris">{maskMoney(text, valuesHidden)}</Txt>
    </View>
  )
}

const styles = StyleSheet.create({
  answer: { borderRadius: radius.panel, borderWidth: StyleSheet.hairlineWidth, padding: 14, gap: 10 },
  answerHead: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  lensSmall: { width: 12, height: 12, borderRadius: 6, borderWidth: 1.5 },
  question: { alignSelf: 'flex-end', maxWidth: '86%', borderRadius: radius.lg, borderBottomRightRadius: 6, paddingHorizontal: 13, paddingVertical: 9 },
  pill: { minHeight: 36, borderRadius: radius.pill, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  buttons: { flexDirection: 'row', gap: 8 },
  kv: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 4 },
  source: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  runway: { flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', marginTop: 10 },
  inner: { borderRadius: radius.lg, paddingHorizontal: 12, paddingVertical: 4 },
  regHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  catIcon: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  note: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: radius.sm, paddingHorizontal: 10, paddingVertical: 8 },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  bars: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', height: 96, marginTop: 4 },
  barCol: { alignItems: 'center', gap: 4, flex: 1 },
  barPair: { flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 72 },
  bar: { width: 9, borderRadius: 3 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  goal: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9 },
  goalHead: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  tr: { flexDirection: 'row', alignItems: 'center', paddingVertical: 5, gap: 6 },
  tdName: { flex: 1.6 },
  td: { flex: 1, textAlign: 'right' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 6, maxWidth: '100%' },
  math: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4, alignSelf: 'flex-start' },
})
