/**
 * "Escrever ou ditar": a pessoa descreve o lançamento (digitando ou pelo microfone do teclado),
 * a bolha pensa com o texto dentro e, no fim, mostra como ficou o lançamento. Hoje quem entende
 * a frase é o intérprete local do web (`parseEntryPhrase`, sem rede, sem chave); a Fase 9 liga
 * os provedores de IA no mesmo lugar. Nada é gravado sem o toque em Salvar, e "Ajustar" leva
 * os campos para o formulário.
 */
import { useEffect, useRef, useState, type ComponentRef } from 'react'
import { Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native'
import Animated, { FadeIn, FadeInDown, FadeOut, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { dmy, fullDate, ymAdd, ymLong, ymOf, type ISODate } from '@domain/civil'
import { brl, count } from '@domain/money'
import type { Snapshot } from '@domain/types'
import { resolveInvoice } from '@domain/wallet'

import { Icon, icons, Txt, type IconName } from '@/components/base'
import { ThoughtBubble, type BubbleMode } from '@/components/bubble'
import { entryIcons } from '@/components/entry'
import { Notice } from '@/components/form'
import { GlassSurface } from '@/components/glass'
import { haptic, MotionPressable } from '@/components/motion'
import { FreeEffect } from '@/components/wallet'
import { entryName, entryRun, fieldsFromPhrase, isCardEntry, saveVerb, type EntryAccounts, type EntryFields, type PhraseResult } from '@/state/entry'
import { categoryStyle } from '@/theme/categories'
import { useTheme } from '@/theme/theme'
import { maxFontSizeMultiplier, radius, space, type } from '@/theme/type'

type Stage = 'input' | 'thinking' | 'result'
const THINK_MS = 1500

export function EntryPlayground({ snapshot, today, accounts, base, busy, error, onClose, onAdjust, onSave }: {
  snapshot: Snapshot
  today: ISODate
  accounts: EntryAccounts
  base: EntryFields
  busy: boolean
  error: string | null
  onClose: () => void
  onAdjust: (fields: EntryFields) => void
  onSave: (fields: EntryFields) => void
}) {
  const { colors: c, reducedMotion } = useTheme()
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  const [text, setText] = useState('')
  const [stage, setStage] = useState<Stage>('input')
  const [result, setResult] = useState<PhraseResult | null>(null)
  const [focused, setFocused] = useState(false)
  const input = useRef<ComponentRef<typeof TextInput>>(null)
  const size = Math.min(width * 0.6, height * 0.3, 270)

  const lift = useSharedValue(0)
  useEffect(() => {
    const target = stage === 'result' ? 1 : 0
    lift.set(reducedMotion ? target : withSpring(target, { damping: 20, stiffness: 170, mass: 0.9 }))
  }, [lift, reducedMotion, stage])
  const bubbleStyle = useAnimatedStyle(() => ({
    // Encolhe para metade e sobe até o topo do espaço que sobra, sem cobrir o cartão.
    transform: [{ translateY: -lift.value * size * 1.5 * 0.25 }, { scale: 1 - lift.value * 0.5 }],
    marginBottom: -lift.value * size * 1.5 * 0.5,
  }))

  useEffect(() => {
    if (stage !== 'thinking') return
    const timer = setTimeout(() => {
      setResult(fieldsFromPhrase(snapshot, text, base, accounts, today))
      setStage('result')
      haptic('success')
    }, reducedMotion ? 300 : THINK_MS)
    return () => clearTimeout(timer)
  }, [accounts, base, reducedMotion, snapshot, stage, text, today])

  const submit = () => {
    if (!text.trim() || stage === 'thinking') return
    Keyboard.dismiss()
    haptic('medium')
    setStage('thinking')
  }
  const again = () => {
    setStage('input')
    setResult(null)
    setTimeout(() => input.current?.focus(), 250)
  }

  const mode: BubbleMode = stage === 'thinking' ? 'thinking' : stage === 'result' ? 'done' : focused || text ? 'typing' : 'idle'
  const examples = [
    '35,90 de farmácia hoje no pix',
    accounts.cartoes[0] ? `tênis 600 em 6x no ${accounts.cartoes[0]}` : 'mercado 210 ontem',
    'recebi 1.200 de freela',
    'conta de luz 180 dia 10 todo mês',
  ]

  return (
    <Animated.View entering={reducedMotion ? undefined : FadeIn.duration(260)} exiting={reducedMotion ? undefined : FadeOut.duration(200)}
      accessibilityViewIsModal style={[StyleSheet.absoluteFill, { backgroundColor: c.background }]}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, paddingTop: insets.top + 8 }}>
        <View style={styles.top}>
          <GlassButton label="Fechar" icon={icons.close} onPress={onClose} />
          <Txt t="titleSmall" accessibilityRole="header" style={{ flex: 1, textAlign: 'center' }}>Escrever ou ditar</Txt>
          <View style={{ width: 44 }} />
        </View>

        <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.middle, stage === 'result' && { justifyContent: 'flex-start' }]}>
          <Animated.View style={[{ alignItems: 'center' }, bubbleStyle]}>
            <ThoughtBubble size={size} mode={mode} text={text}
              placeholder={stage === 'input' ? 'O que você quer lançar?' : ''}
              onPress={stage === 'result' ? again : stage === 'input' ? () => input.current?.focus() : undefined} />
          </Animated.View>
          {stage === 'thinking' ? (
            <Animated.View entering={reducedMotion ? undefined : FadeIn.delay(200)} exiting={FadeOut.duration(120)}>
              <Txt t="support" color="textSecondary" accessibilityLiveRegion="polite" style={{ textAlign: 'center' }}>Entendendo o lançamento…</Txt>
            </Animated.View>
          ) : null}
          {stage === 'result' && result ? (
            <Animated.View entering={reducedMotion ? undefined : FadeInDown.springify().damping(20).delay(120)} style={{ alignSelf: 'stretch', gap: 12 }}>
              <ResultCard snapshot={snapshot} result={result} accounts={accounts} />
              {error ? <Notice text={error} /> : null}
            </Animated.View>
          ) : null}
        </ScrollView>

        {stage === 'input' ? (
          <View style={[styles.bottom, { paddingBottom: focused ? 10 : Math.max(insets.bottom, 12) }]}>
            {!text ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ gap: 8, paddingHorizontal: space.screen }}>
                {examples.map((e) => (
                  <MotionPressable key={e} accessibilityRole="button" accessibilityLabel={`Exemplo: ${e}`} feedback="selection"
                    onPress={() => { setText(e); input.current?.focus() }}>
                    <GlassSurface corner={radius.pill} interactive style={styles.example}>
                      <Txt t="small" color="textSecondary">{e}</Txt>
                    </GlassSurface>
                  </MotionPressable>
                ))}
              </ScrollView>
            ) : null}
            <View style={styles.inputRow}>
              <GlassSurface corner={radius.pill} strong interactive style={styles.inputShell}>
                <TextInput ref={input} value={text} onChangeText={setText} autoFocus={!reducedMotion}
                  placeholder="Descreva o lançamento" placeholderTextColor={c.textMuted} returnKeyType="send"
                  onSubmitEditing={submit} submitBehavior="submit" multiline maxLength={240}
                  onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
                  accessibilityLabel="Descreva o lançamento" accessibilityHint="Use o microfone do teclado para ditar"
                  maxFontSizeMultiplier={maxFontSizeMultiplier} style={[type.body, styles.input, { color: c.textPrimary }]} />
                {text.trim() ? (
                  <MotionPressable accessibilityRole="button" accessibilityLabel="Enviar" feedback={false} onPress={submit} style={styles.send}>
                    <Icon name={icons.send} size={30} color={c.iris} />
                  </MotionPressable>
                ) : (
                  <View accessible={false} style={styles.send}><Icon name={entryIcons.mic} size={20} color={c.textMuted} /></View>
                )}
              </GlassSurface>
            </View>
            {!text ? <Txt t="small" color="textMuted" style={{ textAlign: 'center' }}>Para ditar, toque no microfone do teclado.</Txt> : null}
          </View>
        ) : null}

        {stage === 'result' && result ? (
          <Animated.View entering={reducedMotion ? undefined : FadeIn.delay(220)}
            style={[styles.actions, { paddingBottom: Math.max(insets.bottom, 12) }]}>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <PillButton label="Ajustar" onPress={() => onAdjust(result.fields)} />
              <PillButton primary disabled={busy || !entryRun(result.fields, accounts)}
                label={saveVerb(result.fields, accounts, false)}
                onPress={() => onSave(result.fields)} />
            </View>
            <MotionPressable accessibilityRole="button" onPress={again} style={{ minHeight: 40, justifyContent: 'center', alignSelf: 'center' }}>
              <Txt t="button" color="iris">Descrever de novo</Txt>
            </MotionPressable>
          </Animated.View>
        ) : null}
      </KeyboardAvoidingView>
    </Animated.View>
  )
}

/** Como ficou o lançamento: o que entendi, o que falta e o efeito no livre. Nada gravado. */
function ResultCard({ snapshot, result, accounts }: { snapshot: Snapshot; result: PhraseResult; accounts: EntryAccounts }) {
  const { colors: c } = useTheme()
  const f = result.fields
  const card = isCardEntry(f, accounts)
  const cat = categoryStyle(f.kind === 'Saída' ? f.categoria : f.kind === 'Entrada' ? 'Receita' : 'Transferencia')
  const rows: { icon: IconName; label: string; value: string; tint?: string }[] = []
  rows.push({ icon: entryIcons.text, label: 'Descrição', value: entryName(f) })
  if (f.kind === 'Saída') {
    const fonte = { dita: 'você disse', aprendida: 'sua regra para este lugar', nome: 'pelo nome', padrao: 'não reconheci pelo nome; troque em Ajustar' }[result.categoriaFonte]
    rows.push({ icon: cat.icon, label: 'Categoria', value: `${f.categoria} · ${fonte}`, tint: cat.color })
  }
  if (f.kind === 'Transferência') rows.push({ icon: entryIcons.arrow, label: 'De → para', value: `${f.pagoCom} → ${f.destino || 'falta a conta'}` })
  else rows.push({ icon: card ? entryIcons.card : entryIcons.wallet, label: f.kind === 'Entrada' ? 'Entrou em' : card ? 'Cartão' : 'Pago com', value: f.pagoCom })
  if (card && f.data) {
    const first = resolveInvoice(snapshot, f.pagoCom, f.data, 0)
    const last = f.parcelas > 1 ? resolveInvoice(snapshot, f.pagoCom, f.data, f.parcelas - 1) : first
    const parc = f.parcelas > 1 ? `${f.parcelas}× de ${brl(Math.trunc(f.cents / f.parcelas))}` : 'À vista'
    const due = first && last ? (f.parcelas > 1 ? `; faturas de ${dmy(first.vencimento)} a ${dmy(last.vencimento)}` : `; fatura de ${dmy(first.vencimento)}`) : ''
    rows.push({ icon: entryIcons.card, label: 'Parcelas', value: parc + due })
  }
  if (f.data) rows.push({ icon: entryIcons.calendar, label: f.later ? 'Vence' : 'Data', value: fullDate(f.data) })
  if (f.later) rows.push({ icon: entryIcons.clock, label: 'Situação', value: f.kind === 'Entrada' ? 'Vira conta a receber; você confirma quando receber.' : 'Vira conta a pagar; você confirma quando pagar.' })
  if (f.repeat !== 'Uma vez' && f.data) {
    rows.push({ icon: entryIcons.repeat, label: 'Repetir', value: f.repeat === 'Todo mês' ? `Todo mês, a partir de ${ymLong(ymOf(f.data))}` : `${count(f.months, 'mês', 'meses')}, até ${ymLong(ymAdd(ymOf(f.data), f.months - 1))}` })
  }
  const run = entryRun(f, accounts)
  const kindLabel = f.later ? (f.kind === 'Entrada' ? 'A receber' : 'A pagar') : card && f.parcelas > 1 ? 'Compra parcelada' : f.kind

  return (
    <>
      <GlassSurface corner={26} strong elevated style={styles.card}>
        <View style={styles.cardHead}>
          <View style={[styles.cardIcon, { backgroundColor: cat.background }]}><Icon name={cat.icon} size={20} color={cat.color} /></View>
          <View style={{ flex: 1 }}>
            <Txt t="small" color="textSecondary">Entendi assim</Txt>
            <Txt t="smallStrong" color="iris">{kindLabel}</Txt>
          </View>
        </View>
        <Txt t="hero" financial numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}
          color={f.cents === 0 ? 'textDisabled' : f.kind === 'Entrada' ? 'income' : 'textPrimary'} style={{ fontSize: 40 }}>
          {brl(f.cents)}
        </Txt>
        <View style={{ gap: 10 }}>
          {rows.map((r) => (
            <View key={r.label} style={styles.row} accessible accessibilityLabel={`${r.label}: ${r.value}`}>
              <Icon name={r.icon} size={16} color={r.tint ?? c.textSecondary} />
              <Txt t="small" color="textSecondary" style={{ width: 82 }}>{r.label}</Txt>
              <Txt t="smallStrong" style={{ flex: 1 }}>{r.value}</Txt>
            </View>
          ))}
        </View>
      </GlassSurface>
      {result.missing.length ? (
        <Notice tone="warn" text={`Falta ${result.missing.join(' e ')}. Toque em Ajustar para completar.`} />
      ) : null}
      {run ? <FreeEffect run={run} /> : null}
      <Txt t="small" color="textMuted" style={{ textAlign: 'center' }}>Nada foi gravado ainda.</Txt>
    </>
  )
}

function GlassButton({ label, icon, onPress }: { label: string; icon: IconName; onPress: () => void }) {
  const { colors: c } = useTheme()
  return (
    <MotionPressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}>
      <GlassSurface corner={22} interactive style={styles.glassButton}>
        <Icon name={icon} size={18} color={c.textPrimary} />
      </GlassSurface>
    </MotionPressable>
  )
}

function PillButton({ label, onPress, primary, disabled }: { label: string; onPress: () => void; primary?: boolean; disabled?: boolean }) {
  const { colors: c } = useTheme()
  const content = (
    <Txt t="button" numberOfLines={1} adjustsFontSizeToFit color={disabled ? 'textDisabled' : primary ? 'onIris' : 'textPrimary'} style={{ textAlign: 'center' }}>{label}</Txt>
  )
  return (
    <MotionPressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      style={{ flex: primary ? 2 : 1 }}>
      {primary ? (
        <View style={[styles.pillButton, { backgroundColor: disabled ? c.surfaceMuted : c.iris }]}>{content}</View>
      ) : (
        <GlassSurface corner={radius.pill} interactive style={styles.pillButton}>{content}</GlassSurface>
      )}
    </MotionPressable>
  )
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.screen, gap: 8 },
  middle: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: space.screen, paddingVertical: 12, gap: 8 },
  bottom: { gap: 10, paddingTop: 6 },
  example: { paddingHorizontal: 14, minHeight: 36, justifyContent: 'center' },
  inputRow: { paddingHorizontal: space.screen },
  inputShell: { minHeight: 54, flexDirection: 'row', alignItems: 'center', paddingLeft: 18, paddingRight: 8 },
  input: { flex: 1, minHeight: 50, maxHeight: 120, paddingTop: 14, paddingBottom: 14, position: 'relative', outlineWidth: 0 },
  send: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  actions: { paddingHorizontal: space.screen, paddingTop: 8, gap: 4 },
  card: { padding: 18, gap: 12 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  glassButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  pillButton: { minHeight: 52, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
})
