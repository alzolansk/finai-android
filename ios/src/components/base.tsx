/**
 * Componentes base do FinAI iOS, espelhando os do Android (`ui/components/Common.kt`,
 * `screens/home/HomeScreen.kt`: V2Panel, V2Button, SectionHeader, MoneyRow, ProgressTrack).
 * Cor só por `useColors()`, texto só pela escala de `theme/type.ts`.
 */
import { SymbolView, type SymbolViewProps } from 'expo-symbols'
import type { ReactNode } from 'react'
import { Pressable, StyleSheet, Text, View, type StyleProp, type TextProps, type TextStyle, type ViewStyle } from 'react-native'

import type { Colors } from '@/theme/colors'
import { useColors } from '@/theme/theme'
import { radius, space, type, type TypeName } from '@/theme/type'

// ── texto ────────────────────────────────────────────────────────────────

export function Txt({ t = 'body', color = 'textPrimary', style, ...rest }: TextProps & { t?: TypeName; color?: keyof Colors; style?: StyleProp<TextStyle> }) {
  const c = useColors()
  return <Text {...rest} style={[type[t], { color: c[color] }, style]} />
}

// ── ícone: SF Symbol no iPhone, Material no navegador ───────────────────

/** Nome do SF Symbol (iPhone) e do Material Symbol (navegador, para conferir no Windows). */
type IconName = { ios: string; web: string }

export function Icon({ name, size = 22, color }: { name: IconName; size?: number; color: string }) {
  return (
    <SymbolView
      name={{ ios: name.ios, android: name.web, web: name.web } as unknown as SymbolViewProps['name']}
      size={size}
      tintColor={color}
      resizeMode="scaleAspectFit"
      style={{ width: size, height: size }}
    />
  )
}

export const icons = {
  home: { ios: 'house.fill', web: 'home' },
  agenda: { ios: 'calendar', web: 'calendar_today' },
  gastos: { ios: 'chart.pie', web: 'pie_chart' },
  planos: { ios: 'target', web: 'adjust' },
  plus: { ios: 'plus', web: 'add' },
  caixa: { ios: 'tray', web: 'inbox' },
  sparkles: { ios: 'sparkles', web: 'auto_awesome' },
  settings: { ios: 'gearshape', web: 'settings' },
  back: { ios: 'chevron.left', web: 'chevron_left' },
  close: { ios: 'xmark', web: 'close' },
  check: { ios: 'checkmark', web: 'check' },
} satisfies Record<string, IconName>

// ── superfícies ──────────────────────────────────────────────────────────

/** O painel branco de 22 de raio com borda fina (V2Panel). */
export function Panel({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = useColors()
  return (
    <View style={[styles.panel, { backgroundColor: c.surface, borderColor: c.borderHairline }, style]}>{children}</View>
  )
}

export function Divider() {
  const c = useColors()
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.borderSubtle }} />
}

// ── ações ────────────────────────────────────────────────────────────────

/** Botão de 48 de altura: preto (primário) ou cinza (V2Button). */
export function Button({ label, onPress, primary = false, disabled = false }: { label: string; onPress?: () => void; primary?: boolean; disabled?: boolean }) {
  const c = useColors()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: primary ? c.inkStrong : c.surfaceMuted, opacity: pressed ? 0.75 : 1 },
      ]}>
      <Txt t="button" color={disabled ? 'textDisabled' : primary ? 'onInkStrong' : 'textPrimary'}>{label}</Txt>
    </Pressable>
  )
}

/** Link verde de texto ("Planos ›", "Por quê ›"). */
export function TextAction({ label, onPress }: { label: string; onPress?: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} hitSlop={8} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1, minHeight: 32, justifyContent: 'center' })}>
      <Txt t="smallStrong" color="emeraldDark">{label}</Txt>
    </Pressable>
  )
}

export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.sectionHeader}>
      <Txt t="subtitle" style={{ flex: 1 }}>{title}</Txt>
      {action ? <TextAction label={action} onPress={onAction} /> : null}
    </View>
  )
}

// ── dados ────────────────────────────────────────────────────────────────

export function ProgressTrack({ progress, color }: { progress: number; color?: string }) {
  const c = useColors()
  const p = Math.max(0, Math.min(1, progress))
  return (
    <View style={[styles.track, { backgroundColor: c.surfaceMuted }]}>
      <View style={{ width: `${p * 100}%`, height: '100%', backgroundColor: color ?? c.emerald, borderRadius: radius.xs }} />
    </View>
  )
}

export type RowState = 'plain' | 'pending' | 'paid' | 'received' | 'late'

/** Linha de dinheiro: monograma, título, subtítulo e valor (MoneyRow do Android). */
export function MoneyRow({ title, subtitle, value, income = false, state = 'plain', onPress }: {
  title: string; subtitle?: string; value: string; income?: boolean; state?: RowState; onPress?: () => void
}) {
  const c = useColors()
  const mono = title.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2).toUpperCase()
  const done = state === 'paid' || state === 'received'
  return (
    <Pressable accessibilityRole={onPress ? 'button' : undefined} onPress={onPress} disabled={!onPress} style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}>
      <View style={[styles.mono, { backgroundColor: income ? c.emeraldSoftBg : c.surfaceMuted }]}>
        <Txt t="smallStrong" color={income ? 'emeraldDark' : 'textStrong'}>{mono}</Txt>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt t="titleSmall" numberOfLines={1} color={done ? 'textMuted' : 'textPrimary'}>{title}</Txt>
        {subtitle ? <Txt t="small" color={state === 'late' ? 'roseDark' : 'textMuted'} numberOfLines={1}>{subtitle}</Txt> : null}
      </View>
      <Txt t="bodyStrong" color={income ? 'emeraldDark' : done ? 'textMuted' : 'textPrimary'} style={styles.num}>
        {income ? '+ ' : ''}{value}
      </Txt>
    </Pressable>
  )
}

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: 'neutral' | 'good' | 'warn' | 'bad' }) {
  const c = useColors()
  const bg = { neutral: c.surfaceMuted, good: c.emeraldSoftBg, warn: c.amberSoftBg, bad: c.roseSoftBg }[tone]
  const fg = ({ neutral: 'textStrong', good: 'emeraldDark', warn: 'amberDark', bad: 'roseDark' } as const)[tone]
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Txt t="smallStrong" color={fg}>{label}</Txt>
    </View>
  )
}

export function EmptyState({ text, action, onAction }: { text: string; action?: string; onAction?: () => void }) {
  return (
    <Panel style={{ alignItems: 'flex-start', gap: 8 }}>
      <Txt t="support" color="textSecondary">{text}</Txt>
      {action ? <TextAction label={action} onPress={onAction} /> : null}
    </Panel>
  )
}

const styles = StyleSheet.create({
  panel: { borderRadius: radius.panel, borderWidth: StyleSheet.hairlineWidth, padding: space.panel },
  button: { minHeight: 48, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 12, alignItems: 'center', justifyContent: 'center' },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', minHeight: 36, marginBottom: 8 },
  track: { height: 8, borderRadius: radius.xs, overflow: 'hidden', marginTop: 6, marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 8 },
  mono: { width: 40, height: 40, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  num: { fontVariant: ['tabular-nums'] },
  badge: { borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4, alignSelf: 'flex-start' },
})
