/**
 * Peças do "+" no jeito do formulário do Android: seletor com indicador que desliza, valor grande
 * no centro, faixa horizontal de categorias com ícone, barra de parcelas e pílulas que abrem um
 * painel pequeno. Nenhuma regra mora aqui: os campos e a gravação estão em `@/state/entry`.
 */
import { useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react'
import { ScrollView, StyleSheet, View, type LayoutChangeEvent } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, { FadeIn, FadeOut, LinearTransition, ReduceMotion, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

import { brl } from '@domain/money'

import { Icon, Txt, symbol, type IconName } from '@/components/base'
import { GlassSurface } from '@/components/glass'
import { haptic, MotionPressable } from '@/components/motion'
import { dragParcel, flingParcel, isPreset, PARCEL_MARKS, PARCEL_MAX, PARCEL_MIN, xOfParcel } from '@/components/parcel-scale'
import { categoryStyle } from '@/theme/categories'
import { useColors, useTheme } from '@/theme/theme'
import { radius, space } from '@/theme/type'

export const entryIcons = {
  sparkles: symbol('sparkles', 'auto_awesome'),
  mic: symbol('mic', 'mic'),
  calendar: symbol('calendar', 'calendar_today'),
  wallet: symbol('wallet.bifold', 'account_balance_wallet'),
  card: symbol('creditcard', 'credit_card'),
  text: symbol('text.alignleft', 'notes'),
  repeat: symbol('repeat', 'repeat'),
  clock: symbol('clock', 'schedule'),
  arrow: symbol('arrow.right', 'arrow_forward'),
  scope: symbol('square.stack', 'layers'),
  income: symbol('arrow.down.left', 'south_west'),
}

const spring = { damping: 22, stiffness: 260, mass: 0.8 }

/** Abas com o indicador que desliza (Saída · Entrada · Transferência; Pix ou débito · Cartão). */
export function Segmented<T extends string>({ label, options, selected, onChange, height = 46 }: {
  label: string; options: readonly T[]; selected: T; onChange: (value: T) => void; height?: number
}) {
  const { colors: c, reducedMotion, scheme } = useTheme()
  const [width, setWidth] = useState(0)
  const index = Math.max(0, options.indexOf(selected))
  const seg = width > 0 ? (width - 6) / options.length : 0
  const x = useSharedValue(0)
  useEffect(() => {
    x.set(reducedMotion || seg === 0 ? index * seg : withSpring(index * seg, { damping: 20, stiffness: 240 }))
  }, [index, reducedMotion, seg, x])
  const indicator = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }))
  return (
    <View accessibilityRole="tablist" accessibilityLabel={label}
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
      style={[styles.segmented, { height, backgroundColor: c.surfaceMuted }]}>
      {seg > 0 ? (
        <Animated.View pointerEvents="none" style={[styles.indicator, indicator, {
          width: seg, backgroundColor: scheme === 'dark' ? '#3A3B45' : c.surface, shadowColor: c.shadow,
        }]} />
      ) : null}
      {options.map((option) => {
        const active = option === selected
        return (
          <MotionPressable key={option} accessibilityRole="tab" aria-selected={active} feedback="selection"
            onPress={() => onChange(option)} style={styles.segment}>
            <Txt t="button" color={active ? 'textPrimary' : 'textSecondary'} numberOfLines={1} adjustsFontSizeToFit
              style={{ fontWeight: '700' }}>{option}</Txt>
          </MotionPressable>
        )
      })}
    </View>
  )
}

/** A entrada do "Escrever ou ditar", como o campo dos Atalhos. */
export function PhrasePill({ onPress }: { onPress: () => void }) {
  const c = useColors()
  return (
    <MotionPressable accessibilityRole="button" accessibilityLabel="Escrever ou ditar o lançamento"
      accessibilityHint="Abre uma tela para descrever o lançamento numa frase" onPress={onPress}>
      <GlassSurface corner={radius.pill} interactive style={styles.phrasePill}>
        <Icon name={entryIcons.sparkles} size={18} color={c.iris} />
        <Txt t="support" color="textSecondary" numberOfLines={1} style={{ flex: 1 }}>Escreva ou dite: “35,90 de farmácia no pix”</Txt>
        <Icon name={entryIcons.mic} size={18} color={c.textSecondary} />
      </GlassSurface>
    </MotionPressable>
  )
}

/** O valor no centro, como no Android; tocar abre o teclado de valor. */
export function AmountDisplay({ cents, color, help, accent, onPress }: {
  cents: number; color: 'textPrimary' | 'income' | 'iris'; help: string; accent?: boolean; onPress: () => void
}) {
  const value = brl(cents)
  const [whole, decimals] = value.replace('R$ ', '').split(',')
  const empty = cents === 0
  return (
    <MotionPressable accessibilityRole="button" accessibilityLabel={`Valor: ${value}`} accessibilityHint="Toque para editar o valor"
      feedback={false} onPress={onPress} style={styles.amount}>
      <Txt t="hero" financial color={empty ? 'textDisabled' : color} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.45}
        maxFontSizeMultiplier={1.4} style={{ fontSize: 52, letterSpacing: -2, textAlign: 'center' }}>
        <Txt t="title" color={empty ? 'textDisabled' : 'textSecondary'}>R$ </Txt>
        {whole}
        <Txt t="title" color={empty ? 'textDisabled' : 'textSecondary'}>,{decimals}</Txt>
      </Txt>
      <Txt t="small" color={accent ? 'income' : 'textMuted'} style={{ minHeight: 18, fontWeight: accent ? '600' : '400', textAlign: 'center' }}>{help}</Txt>
    </MotionPressable>
  )
}

/** Faixa horizontal de categorias com ícone, de ponta a ponta da folha. */
export function CategoryStrip({ categories, selected, onSelect }: { categories: string[]; selected: string; onSelect: (c: string) => void }) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null)
  const xs = useRef(new Map<string, number>())
  useEffect(() => {
    const x = xs.current.get(selected)
    if (x != null) scroll.current?.scrollTo({ x: Math.max(0, x - 60), animated: true })
  }, [selected])
  return (
    <ScrollView ref={scroll} horizontal showsHorizontalScrollIndicator={false} accessibilityRole="radiogroup" accessibilityLabel="Categoria"
      style={{ marginHorizontal: -space.screen, flexGrow: 0 }} contentContainerStyle={styles.strip}>
      {categories.map((name) => (
        <View key={name} onLayout={(e) => { xs.current.set(name, e.nativeEvent.layout.x) }}>
          <StripTile name={name} selected={name === selected} onPress={() => onSelect(name)} />
        </View>
      ))}
    </ScrollView>
  )
}

function StripTile({ name, selected, onPress, icon }: { name: string; selected: boolean; onPress: () => void; icon?: IconName }) {
  const { colors: c, reducedMotion } = useTheme()
  const cat = categoryStyle(name)
  const scale = useSharedValue(selected ? 1.04 : 1)
  useEffect(() => { scale.set(reducedMotion ? (selected ? 1.04 : 1) : withSpring(selected ? 1.04 : 1, spring)) }, [reducedMotion, scale, selected])
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }))
  return (
    <Animated.View style={style}>
      <MotionPressable accessibilityRole="radio" aria-checked={selected} accessibilityLabel={name} feedback="selection" onPress={onPress}
        style={[styles.tile, {
          backgroundColor: selected ? cat.background : c.surfaceMuted,
          borderColor: selected ? cat.color + '66' : 'transparent',
        }]}>
        <View style={[styles.tileIcon, { backgroundColor: selected ? cat.color : cat.background }]}>
          <Icon name={icon ?? cat.icon} size={20} color={selected ? '#FFFFFF' : cat.color} />
        </View>
        <Txt t="label" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}
          style={{ fontSize: 11.5, fontWeight: '700', color: selected ? cat.color : c.textPrimary, textAlign: 'center' }}>{name}</Txt>
      </MotionPressable>
    </Animated.View>
  )
}

/**
 * "6× de R$ 100,00": barra de 1 (à vista) a 24. Devagar anda de uma em uma; rápido pula entre
 * 3, 6, 10, 12, 18 e 24; o polegar vai até o número com mola, e cada passo dá um toque leve.
 */
export function ParcelSlider({ value, totalCents, line, lineAction, onChange }: {
  value: number; totalCents: number; line: string | null; lineAction?: { label: string; onPress: () => void }
  onChange: (n: number) => void
}) {
  const { colors: c, reducedMotion } = useTheme()
  const [width, setWidth] = useState(0)
  const track = width - THUMB
  const current = useSharedValue(value)
  const thumbX = useSharedValue(0)
  const pressed = useSharedValue(0)
  useEffect(() => {
    current.set(value)
    const target = xOfParcel(value, Math.max(0, track))
    thumbX.set(reducedMotion || track <= 0 ? target : withSpring(target, { damping: 18, stiffness: 300, mass: 0.6 }))
  }, [current, reducedMotion, thumbX, track, value])

  // `onChange` precisa ser estável (useCallback): trocar o gesto no meio do arrasto o cancelaria.
  const gesture = useMemo(() => {
    const emit = (n: number) => {
      haptic(isPreset(n) ? 'light' : 'selection')
      onChange(n)
    }
    const pan = Gesture.Pan()
      .activeOffsetX([-4, 4])
      .failOffsetY([-14, 14])
      .onBegin(() => { pressed.set(withTiming(1, { duration: 120, reduceMotion: ReduceMotion.System })) })
      .onUpdate((e) => {
        const n = dragParcel(e.x - THUMB / 2, track, e.velocityX)
        if (n !== current.value) { current.set(n); scheduleOnRN(emit, n) }
      })
      .onEnd((e) => {
        const n = flingParcel(current.value, e.x - THUMB / 2, track, e.velocityX)
        if (n !== current.value) { current.set(n); scheduleOnRN(emit, n) }
      })
      .onFinalize(() => { pressed.set(withTiming(0, { duration: 180, reduceMotion: ReduceMotion.System })) })
    const tap = Gesture.Tap().onEnd((e) => {
      const n = dragParcel(e.x - THUMB / 2, track, 0)
      if (n !== current.value) { current.set(n); scheduleOnRN(emit, n) }
    })
    return Gesture.Exclusive(pan, tap)
  }, [track, current, pressed, onChange])

  const fill = useAnimatedStyle(() => ({ width: thumbX.value }))
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: thumbX.value }, { scale: 1 + pressed.value * 0.12 }] }))
  const base = value > 1 ? Math.trunc(totalCents / value) : totalCents
  const headline = value === 1 ? 'À vista' : totalCents > 0 ? `${value}× de ${brl(base)}` : `${value}×`
  const spoken = value === 1 ? 'À vista' : `${value} parcelas`

  return (
    <View style={[styles.parcelCard, { backgroundColor: c.surfaceMuted }]}>
      <View style={styles.between}>
        <Txt t="title" financial numberOfLines={1} adjustsFontSizeToFit style={{ flex: 1 }}>{headline}</Txt>
        {totalCents > 0 && value > 1 ? <Txt t="small" color="textMuted" financial>total {brl(totalCents)}</Txt> : null}
      </View>
      <GestureDetector gesture={gesture}>
        <View collapsable={false} accessible accessibilityRole="adjustable" accessibilityLabel="Parcelas" accessibilityValue={{ text: spoken }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) => onChange(Math.min(PARCEL_MAX, Math.max(PARCEL_MIN, value + (e.nativeEvent.actionName === 'increment' ? 1 : -1))))}
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={styles.sliderHit}>
          <View style={[styles.track, { backgroundColor: c.borderSubtle }]}>
            <Animated.View style={[styles.trackFill, fill, { backgroundColor: c.iris }]} />
          </View>
          <Animated.View pointerEvents="none" style={[styles.thumbHalo, thumb, { backgroundColor: c.iris + '47' }]}>
            <View style={[styles.thumb, { shadowColor: c.shadow }]} />
          </Animated.View>
        </View>
      </GestureDetector>
      <View style={{ height: 16 }} accessible={false} importantForAccessibility="no-hide-descendants">
        {track > 0 ? PARCEL_MARKS.map((m) => (
          <Txt key={m} t="label" color={m === value ? 'iris' : 'textMuted'}
            style={[styles.mark, { left: xOfParcel(m, track) + THUMB / 2 - 15, fontWeight: m === value ? '700' : '500' }]}>{m}×</Txt>
        )) : null}
      </View>
      {value > 1 && totalCents % value ? <Txt t="small" color="textMuted">A diferença de centavos vai nas primeiras parcelas.</Txt> : null}
      {line ? <Txt t="small" color="textSecondary">{line}</Txt> : null}
      {lineAction ? (
        <MotionPressable accessibilityRole="button" onPress={lineAction.onPress} style={{ minHeight: 36, justifyContent: 'center' }}>
          <Txt t="button" color="iris">{lineAction.label}</Txt>
        </MotionPressable>
      ) : null}
    </View>
  )
}
const THUMB = 28

/** Pílula de 38 pt (toque de 44) que abre um painel; ativa quando o painel dela está aberto. */
export function EntryPill({ icon, text, label, placeholder, active, onPress }: {
  icon: IconName; text: string; label: string; placeholder?: boolean; active?: boolean; onPress: () => void
}) {
  const c = useColors()
  const fg = active ? c.iris : placeholder ? c.textMuted : c.textPrimary
  return (
    <MotionPressable accessibilityRole="button" accessibilityLabel={`${label}: ${text}`} accessibilityState={{ expanded: !!active }}
      feedback="selection" onPress={onPress} style={styles.pillHit}>
      <View style={[styles.pill, { backgroundColor: active ? c.irisSoft : c.surfaceMuted }]}>
        <Icon name={icon} size={15} color={fg} />
        <Txt t="smallStrong" numberOfLines={1} style={{ color: fg, maxWidth: 190 }}>{text}</Txt>
      </View>
    </MotionPressable>
  )
}

/** O painel de uma pílula, logo abaixo da fileira. */
export function PillPanel({ title, children }: { title: string; children: ReactNode }) {
  const { colors: c, reducedMotion } = useTheme()
  return (
    <Animated.View entering={reducedMotion ? undefined : FadeIn.duration(180)} exiting={reducedMotion ? undefined : FadeOut.duration(120)}
      layout={reducedMotion ? undefined : LinearTransition.springify().damping(22)}
      style={[styles.panel, { backgroundColor: c.surface, borderColor: c.borderHairline }]}>
      <Txt t="smallStrong" color="textSecondary">{title}</Txt>
      {children}
    </Animated.View>
  )
}

/** Lista de opções de um painel (contas, cartões), com a marcada em destaque. */
export function OptionRows({ options, selected, icon, onPick }: { options: string[]; selected: string; icon: IconName; onPick: (v: string) => void }) {
  const c = useColors()
  return (
    <View accessibilityRole="radiogroup" style={{ gap: 4 }}>
      {options.map((o) => {
        const active = o === selected
        return (
          <MotionPressable key={o} accessibilityRole="radio" aria-checked={active} feedback="selection" onPress={() => onPick(o)}
            style={[styles.option, { backgroundColor: active ? c.irisSoft : 'transparent' }]}>
            <Icon name={icon} size={17} color={active ? c.iris : c.textSecondary} />
            <Txt t="bodyStrong" color={active ? 'iris' : 'textPrimary'} style={{ flex: 1 }}>{o}</Txt>
            {active ? <Icon name={symbol('checkmark', 'check')} size={15} color={c.iris} /> : null}
          </MotionPressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  segmented: { borderRadius: radius.pill, padding: 3, flexDirection: 'row' },
  indicator: { position: 'absolute', top: 3, bottom: 3, left: 3, borderRadius: radius.pill, shadowOpacity: 0.12, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } },
  segment: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  phrasePill: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16 },
  amount: { alignItems: 'center', paddingTop: 6, paddingBottom: 2, gap: 2 },
  strip: { gap: 8, paddingHorizontal: space.screen, paddingVertical: 6 },
  tile: { width: 76, minHeight: 84, borderRadius: 18, borderWidth: 1, alignItems: 'center', paddingTop: 10, paddingBottom: 8, paddingHorizontal: 4, gap: 7 },
  tileIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  parcelCard: { borderRadius: 20, padding: 16, gap: 4 },
  between: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sliderHit: { height: 44, justifyContent: 'center' },
  track: { height: 6, borderRadius: 3, marginHorizontal: THUMB / 2, overflow: 'hidden' },
  trackFill: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 3 },
  thumbHalo: { position: 'absolute', left: 0, width: THUMB, height: THUMB, borderRadius: THUMB / 2, alignItems: 'center', justifyContent: 'center' },
  thumb: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#FFFFFF', shadowOpacity: 0.25, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } },
  mark: { position: 'absolute', width: 30, textAlign: 'center' },
  pillHit: { minHeight: 44, justifyContent: 'center' },
  pill: { height: 38, borderRadius: radius.pill, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14 },
  panel: { borderRadius: radius.panel, borderWidth: StyleSheet.hairlineWidth, padding: space.panel, gap: 10 },
  option: { minHeight: 44, borderRadius: radius.sm, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10 },
})
