/**
 * Intelligence (Fase 9): a conversa com o agente compartilhado. Sem chave de IA ele entende pedidos
 * diretos no próprio iPhone; com chave, o provedor só escolhe a ferramenta (recebe a mensagem e
 * nomes, nunca valores). Toda conta é do motor, e nada grava sem o sim: o registro chega como
 * cartão com Confirmar, Editar e Cancelar. O ditado é o microfone do teclado do iPhone.
 */
import { router } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { Keyboard, Platform, ScrollView, StyleSheet, TextInput, View, type ScrollViewInstance } from 'react-native'
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { PROVIDERS } from '@agent/provider'

import { Icon, IconButton, icons, Txt, type IconName } from '@/components/base'
import { GlassSurface } from '@/components/glass'
import { AgentAnswer, AnswerHeader, Question } from '@/components/intelligence'
import { MotionPressable } from '@/components/motion'
import { NAV_BAR_HEIGHT, NAV_BOTTOM_GAP } from '@/components/navigation'
import { loadKeys, onKeysChange, type AiKeys, type CloudProvider } from '@/data/ai-keys'
import { longToday } from '@/format'
import { useApp } from '@/state/app'
import { useToday } from '@/state/finance'
import { sendToAgent, useAgent } from '@/state/intelligence'
import { useTheme } from '@/theme/theme'
import { radius, space } from '@/theme/type'

const SUGGESTIONS: { text: string; icon: IconName }[] = [
  { text: 'Quanto posso gastar até o próximo salário?', icon: icons.wallet },
  { text: 'Registre 45 reais de Uber no meu cartão', icon: icons.plus },
  { text: 'Posso comprar um produto de R$ 2.000 em 10 parcelas?', icon: icons.bag },
  { text: 'Como estão meus objetivos financeiros?', icon: icons.target },
  { text: 'Quais gastos aumentaram neste mês?', icon: icons.trend },
]

function useKeyboardHeight(): number {
  const [h, setH] = useState(0)
  useEffect(() => {
    const show = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow'
    const hide = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide'
    const a = Keyboard.addListener(show, (e) => setH(e.endCoordinates.height))
    const b = Keyboard.addListener(hide, () => setH(0))
    return () => { a.remove(); b.remove() }
  }, [])
  return h
}

function useKeys(): AiKeys | null {
  const [keys, setKeys] = useState<AiKeys | null>(null)
  useEffect(() => {
    const read = () => void loadKeys().then(setKeys)
    read()
    return onKeysChange(read)
  }, [])
  return keys
}

/** A esfera da tela vazia: pulsa devagar; com "Reduzir movimento", fica parada. */
function Orb() {
  const { colors: c, reducedMotion } = useTheme()
  const pulse = useSharedValue(0)
  useEffect(() => {
    if (reducedMotion) return
    pulse.set(withRepeat(withTiming(1, { duration: 2600, easing: Easing.inOut(Easing.sin), reduceMotion: ReduceMotion.System }), -1, true))
  }, [pulse, reducedMotion])
  const outer = useAnimatedStyle(() => ({ transform: [{ scale: 1 + pulse.value * 0.06 }], opacity: 0.55 + pulse.value * 0.2 }))
  return (
    <View accessible={false} style={styles.orbWrap}>
      <Animated.View style={[styles.orbOuter, { backgroundColor: c.irisSoft }, outer]} />
      <View style={[styles.orbMid, { backgroundColor: c.irisSoft, borderColor: c.iris }]} />
      <View style={[styles.orbCore, { backgroundColor: c.iris }]}><Icon name={icons.sparkles} size={26} color={c.onIris} /></View>
    </View>
  )
}

function Thinking() {
  const { colors: c, reducedMotion } = useTheme()
  const shimmer = useSharedValue(0)
  useEffect(() => {
    if (reducedMotion) return
    shimmer.set(withRepeat(withTiming(1, { duration: 900, reduceMotion: ReduceMotion.System }), -1, true))
  }, [shimmer, reducedMotion])
  const fade = useAnimatedStyle(() => ({ opacity: 0.45 + shimmer.value * 0.4 }))
  return (
    <View accessibilityLiveRegion="polite" accessibilityLabel="Calculando com os seus dados"
      style={[styles.answer, { backgroundColor: c.surface, borderColor: c.borderHairline }]}>
      <AnswerHeader thinking />
      {(['78%', '92%', '54%'] as const).map((w) => (
        <Animated.View key={w} style={[styles.shim, { width: w, backgroundColor: c.surfaceMuted }, fade]} />
      ))}
    </View>
  )
}

export default function Intelligence() {
  const { colors: c } = useTheme()
  const insets = useSafeAreaInsets()
  const agent = useAgent()
  const snapshot = useApp((s) => s.snapshot)
  const today = useToday()
  const keys = useKeys()
  const keyboard = useKeyboardHeight()
  const scroll = useRef<ScrollViewInstance>(null)
  const [input, setInput] = useState('')
  const [composerHeight, setComposerHeight] = useState(56)

  const messages = agent.messages
  const empty = messages.length === 0 && !agent.busy
  const configured = keys ? (Object.keys(keys) as CloudProvider[]) : []
  const lastAgent = [...messages].reverse().find((m) => m.papel === 'agente')
  const bottom = keyboard > 0 ? keyboard + 8 : insets.bottom + NAV_BAR_HEIGHT + NAV_BOTTOM_GAP + 10

  const count = messages.length + (agent.busy ? 1 : 0)
  useEffect(() => {
    // Só com conversa: a tela vazia abre do topo, com as sugestões e o composer à vista.
    if (!count) return
    const t = setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 60)
    return () => clearTimeout(t)
  }, [agent.version, count, keyboard])

  const send = (text: string, rotulo?: string) => {
    if (!text.trim() || agent.busy) return
    setInput('')
    void sendToAgent(text, rotulo)
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" style={{ flex: 1 }}
        contentContainerStyle={{
          width: '100%', maxWidth: 620, alignSelf: 'center', paddingHorizontal: space.screen,
          paddingTop: insets.top + 8, paddingBottom: bottom + composerHeight + 16, gap: 12,
        }}>
        <View style={styles.header}>
          <View style={[styles.lens, { backgroundColor: c.irisSoft, borderColor: c.iris }]}><Icon name={icons.sparkles} size={16} color={c.iris} /></View>
          <View style={{ flex: 1 }}>
            <Txt t="headline" accessibilityRole="header">Intelligence</Txt>
            <Txt t="small" color="textSecondary">Calcula no aparelho, explica em português</Txt>
          </View>
          <IconButton label="Sei sobre você" icon={icons.memory} onPress={() => router.push('/memoria')} />
          {messages.length ? (
            <MotionPressable accessibilityRole="button" accessibilityLabel="Nova conversa" onPress={() => agent.novoChat()}
              style={[styles.newChat, { backgroundColor: c.surfaceMuted }]}>
              <Txt t="button" color="iris">Nova</Txt>
            </MotionPressable>
          ) : null}
        </View>

        <MotionPressable accessibilityRole="button" onPress={() => router.push('/ia')} feedback="selection"
          style={[styles.status, { backgroundColor: c.surfaceMuted }]}>
          <View style={[styles.statusDot, { backgroundColor: configured.length ? c.income : c.textMuted }]} />
          <Txt t="small" color="textSecondary" style={{ flex: 1 }}>
            {keys == null ? 'Lendo os provedores…' : configured.length
              ? `Interpretação por ${configured.map((id) => PROVIDERS[id].nome.replace('Google ', '')).join(', ')} · o modelo nunca recebe valores`
              : 'Sem chave de IA: entendo pedidos diretos aqui no iPhone, sem rede'}
          </Txt>
          <Icon name={icons.chevron} size={12} color={c.textMuted} />
        </MotionPressable>

        {empty ? (
          <View style={{ paddingTop: 18, gap: 18 }}>
            <Orb />
            <View style={{ alignItems: 'center', gap: 4 }}>
              <Txt t="small" color="textSecondary">{longToday(today)}</Txt>
              <Txt t="title" style={{ textAlign: 'center' }}>O que você quer saber{'\n'}sobre o seu dinheiro?</Txt>
            </View>
            <View style={{ gap: 8 }}>
              {SUGGESTIONS.map((s) => (
                <MotionPressable key={s.text} accessibilityRole="button" onPress={() => send(s.text)}>
                  <GlassSurface corner={radius.lg} strong style={styles.suggestion}>
                    <Icon name={s.icon} size={18} color={c.iris} />
                    <Txt t="support" style={{ flex: 1 }}>{s.text}</Txt>
                  </GlassSurface>
                </MotionPressable>
              ))}
            </View>
            <Txt t="small" color="textMuted" style={{ textAlign: 'center', paddingHorizontal: 20 }}>
              Nada é gravado sem a sua confirmação. Contas e saldos são calculados no iPhone.
            </Txt>
          </View>
        ) : null}

        {messages.map((m) => (m.papel === 'usuario'
          ? <Question key={m.id} text={m.texto} />
          : <AgentAnswer key={m.id} m={m} last={m === lastAgent} busy={agent.busy} snapshot={snapshot} />))}
        {agent.busy ? <Thinking /> : null}
      </ScrollView>

      <View pointerEvents="box-none" onLayout={(e) => setComposerHeight(e.nativeEvent.layout.height)}
        style={[styles.composerWrap, { bottom }]}>
        <GlassSurface corner={radius.pill} strong elevated style={styles.composer}>
          <View style={styles.field}>
          <TextInput value={input} onChangeText={setInput} placeholder={agent.busy ? 'Calculando…' : 'Pergunte ou registre um gasto'}
            placeholderTextColor={c.textMuted} style={[styles.input, { color: c.textPrimary }]} returnKeyType="send"
            onSubmitEditing={() => send(input)} submitBehavior="submit" maxLength={500}
            accessibilityLabel="Mensagem para o FinAI Intelligence" accessibilityHint="Para ditar, toque no microfone do teclado." />
          </View>
          <MotionPressable accessibilityRole="button" accessibilityLabel="Enviar" accessibilityState={{ disabled: !input.trim() || agent.busy }}
            disabled={!input.trim() || agent.busy} onPress={() => send(input)}
            style={[styles.send, { backgroundColor: input.trim() && !agent.busy ? c.iris : c.surfaceMuted }]}>
            <Icon name={icons.arrowUp} size={18} color={input.trim() && !agent.busy ? c.onIris : c.textMuted} />
          </MotionPressable>
        </GlassSurface>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  lens: { width: 34, height: 34, borderRadius: 17, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  newChat: { minHeight: 40, borderRadius: radius.pill, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  status: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 9 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  orbWrap: { alignSelf: 'center', width: 120, height: 120, alignItems: 'center', justifyContent: 'center' },
  orbOuter: { position: 'absolute', width: 120, height: 120, borderRadius: 60 },
  orbMid: { position: 'absolute', width: 86, height: 86, borderRadius: 43, borderWidth: 1 },
  orbCore: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  suggestion: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 50, paddingHorizontal: 14, paddingVertical: 10 },
  answer: { borderRadius: radius.panel, borderWidth: StyleSheet.hairlineWidth, padding: 14, gap: 10 },
  shim: { height: 12, borderRadius: 6 },
  composerWrap: { position: 'absolute', alignSelf: 'center', width: '100%', maxWidth: 560, paddingHorizontal: 12 },
  composer: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 16, paddingRight: 6, paddingVertical: 6, minHeight: 52 },
  // A View própria põe o campo acima do fundo de vidro também no navegador.
  field: { flex: 1 },
  input: { fontSize: 16, minHeight: 40, paddingVertical: 8 },
  send: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
})
