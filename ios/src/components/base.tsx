import { SymbolView, type SymbolViewProps } from 'expo-symbols'
import type { ReactNode } from 'react'
import { StyleSheet, Text, View, type StyleProp, type TextProps, type TextStyle, type ViewStyle } from 'react-native'

import { brl, brlSpoken } from '@domain/money'

import { MotionPressable } from '@/components/motion'
import { speakMoney } from '@/speak'
import type { Colors } from '@/theme/colors'
import { useColors, useTheme } from '@/theme/theme'
import { maxFontSizeMultiplier, radius, space, type, type TypeName } from '@/theme/type'

type FinaiTextProps = TextProps & {
  t?: TypeName
  color?: keyof Colors
  style?: StyleProp<TextStyle>
  financial?: boolean
}

export function Txt({ t = 'body', color = 'textPrimary', style, children, financial, ...props }: FinaiTextProps) {
  const { colors, valuesHidden } = useTheme()
  const hidden = financial && valuesHidden
  // Valor em texto simples é lido por extenso; texto composto (com outros Txt dentro) passa a própria label.
  const spoken = financial && !hidden && props.accessibilityLabel == null && typeof children === 'string' ? speakMoney(children) : props.accessibilityLabel
  return (
    <Text maxFontSizeMultiplier={maxFontSizeMultiplier} {...props}
      accessibilityLabel={hidden ? 'valor oculto' : spoken}
      style={[type[t], { color: colors[color] }, financial && styles.amount, style]}>
      {hidden ? '••••' : children}
    </Text>
  )
}

export function HeroAmount({ cents, color = 'textPrimary' }: { cents: number; color?: keyof Colors }) {
  const value = brl(cents)
  const [whole, decimals] = value.replace('R$ ', '').split(',')
  return (
    <Txt t="hero" color={color} financial accessibilityLabel={brlSpoken(cents)}
      maxFontSizeMultiplier={1.55} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.45}>
      <Txt t="titleSmall" color="textSecondary">R$ </Txt>
      {whole}
      <Txt t="title" color="textSecondary" style={styles.amount}>,{decimals}</Txt>
    </Txt>
  )
}

export type IconName = { ios: string; web: string }
export const symbol = (ios: string, web: string): IconName => ({ ios, web })

export function Icon({ name, size = 18, color }: { name: IconName; size?: number; color: string }) {
  return (
    <SymbolView name={{ ios: name.ios, android: name.web, web: name.web } as SymbolViewProps['name']}
      size={size} tintColor={color} resizeMode="scaleAspectFit" accessible={false} style={{ width: size, height: size }} />
  )
}

export const icons = {
  home: symbol('house', 'home'),
  transactions: symbol('list.bullet.rectangle', 'receipt_long'),
  plan: symbol('chart.line.uptrend.xyaxis', 'monitoring'),
  plus: symbol('plus', 'add'),
  sparkles: symbol('sparkles', 'auto_awesome'),
  profile: symbol('person.crop.circle', 'account_circle'),
  back: symbol('chevron.left', 'chevron_left'),
  close: symbol('xmark', 'close'),
  check: symbol('checkmark', 'check'),
  eye: symbol('eye', 'visibility'),
  eyeOff: symbol('eye.slash', 'visibility_off'),
  wallet: symbol('wallet.bifold', 'account_balance_wallet'),
  filters: symbol('line.3.horizontal.decrease', 'filter_list'),
  import: symbol('arrow.down.to.line', 'download'),
  search: symbol('magnifyingglass', 'search'),
  calculator: symbol('function', 'calculate'),
  chevron: symbol('chevron.right', 'chevron_right'),
  down: symbol('chevron.down', 'expand_more'),
  up: symbol('chevron.up', 'expand_less'),
  keyboardDown: symbol('keyboard.chevron.compact.down', 'keyboard_hide'),
  erase: symbol('delete.left', 'backspace'),
  warning: symbol('exclamationmark.circle', 'error'),
  send: symbol('arrow.up.circle.fill', 'arrow_circle_up'),
  bank: symbol('building.columns', 'account_balance'),
  transfer: symbol('arrow.left.arrow.right', 'swap_horiz'),
  card: symbol('creditcard', 'credit_card'),
  cash: symbol('banknote', 'payments'),
  meal: symbol('fork.knife', 'restaurant'),
  invest: symbol('chart.line.uptrend.xyaxis', 'monitoring'),
  edit: symbol('pencil', 'edit'),
  scale: symbol('checkmark.circle', 'check_circle'),
  bag: symbol('bag', 'shopping_bag'),
  target: symbol('target', 'track_changes'),
  trend: symbol('chart.line.uptrend.xyaxis', 'trending_up'),
  gear: symbol('gearshape', 'settings'),
  memory: symbol('person.text.rectangle', 'badge'),
  arrowUp: symbol('arrow.up', 'arrow_upward'),
  key: symbol('key', 'key'),
  trash: symbol('trash', 'delete'),
  doc: symbol('doc.text', 'description'),
  camera: symbol('camera', 'photo_camera'),
  photo: symbol('photo', 'image'),
  voice: symbol('waveform', 'graphic_eq'),
  watch: symbol('applewatch', 'watch'),
  widget: symbol('square.grid.2x2', 'widgets'),
  chip: symbol('cpu', 'memory'),
  live: symbol('dot.radiowaves.left.and.right', 'sensors'),
  info: symbol('info.circle', 'info'),
}

export function Panel({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = useColors()
  return <View style={[styles.panel, { backgroundColor: c.surface }, style]}>{children}</View>
}

export function Divider() {
  const c = useColors()
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.borderHairline }} />
}

export function Button({ label, onPress, primary = false, disabled = false }: {
  label: string; onPress?: () => void; primary?: boolean; disabled?: boolean
}) {
  const c = useColors()
  return (
    <MotionPressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled}
      onPress={onPress} style={[styles.button, { backgroundColor: primary && !disabled ? c.iris : c.surfaceMuted }]}>
      <Txt t="button" color={disabled ? 'textDisabled' : primary ? 'onIris' : 'iris'} style={{ textAlign: 'center' }}>{label}</Txt>
    </MotionPressable>
  )
}

export function TextAction({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <MotionPressable accessibilityRole="button" onPress={onPress} style={styles.textAction}>
      <Txt t="button" color="iris" style={{ textAlign: 'right' }}>{label}</Txt>
    </MotionPressable>
  )
}

export function IconButton({ label, icon, onPress }: { label: string; icon: IconName; onPress: () => void }) {
  const c = useColors()
  return (
    <MotionPressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      hitSlop={4} style={[styles.iconButton, { backgroundColor: c.surface }]}>
      <Icon name={icon} size={16} color={c.textSecondary} />
    </MotionPressable>
  )
}

export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.sectionHeader}>
      <Txt t="subtitle" accessibilityRole="header" style={{ flex: 1 }}>{title}</Txt>
      {action && onAction ? <TextAction label={action} onPress={onAction} /> : null}
    </View>
  )
}

export function ProgressTrack({ progress, color }: { progress: number; color?: string }) {
  const { colors, valuesHidden } = useTheme()
  const p = Math.max(0, Math.min(1, progress))
  return (
    <View accessible={false} style={[styles.track, { backgroundColor: colors.surfaceMuted }]}>
      <View style={{ width: valuesHidden ? '0%' : `${p * 100}%`, height: '100%', backgroundColor: color ?? colors.iris, borderRadius: radius.xs }} />
    </View>
  )
}

export type RowState = 'plain' | 'pending' | 'paid' | 'received' | 'late'

export function MoneyRow({ title, subtitle, cents, transfer, dateMark, category, state = 'plain', badges, onPress }: {
  title: string
  subtitle?: string
  /** Selos pequenos embaixo do subtítulo ("Importado", "Repetição"). */
  badges?: string[]
  cents: number
  transfer?: boolean
  dateMark?: { day: string; weekday: string }
  category?: { icon: IconName; color: string; background: string }
  state?: RowState
  onPress?: () => void
}) {
  const { colors: c, valuesHidden } = useTheme()
  const income = cents > 0 && !transfer
  const amount = (income ? '+ ' : '') + brl(cents)
  const contents = (
    <>
      {dateMark ? (
        <View style={[styles.mono, { backgroundColor: c.surfaceMuted }]} accessible={false}>
          <Txt t="label" color="textMuted" style={{ fontSize: 10, lineHeight: 12 }}>{dateMark.weekday}</Txt>
          <Txt t="smallStrong" style={{ lineHeight: 16 }}>{dateMark.day}</Txt>
        </View>
      ) : (
        <View style={[styles.mono, { backgroundColor: category?.background ?? c.irisSoft }]} accessible={false}>
          <Icon name={category?.icon ?? icons.wallet} color={category?.color ?? c.iris} size={15} />
        </View>
      )}
      <View style={styles.rowText}>
        <Txt t="body" style={{ fontWeight: '500' }} numberOfLines={2}>{title}</Txt>
        {subtitle || badges?.length ? (
          <Txt t="small" color={state === 'late' ? 'error' : 'textMuted'} numberOfLines={1}>{[subtitle, ...(badges ?? [])].filter(Boolean).join(' · ')}</Txt>
        ) : null}
      </View>
      <Txt t="body" financial color={income ? 'income' : 'textPrimary'} style={[styles.rowAmount, { fontWeight: '600' }]}>
        {amount}
      </Txt>
      {onPress ? <Icon name={icons.chevron} size={11} color={c.textDisabled} /> : null}
    </>
  )
  return onPress ? (
    <MotionPressable accessibilityRole="button"
      accessibilityLabel={[title, subtitle, ...(badges ?? []), valuesHidden ? 'valor oculto' : amount].filter(Boolean).join(', ')}
      onPress={onPress} style={styles.row}>{contents}</MotionPressable>
  ) : <View style={styles.row}>{contents}</View>
}

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: 'neutral' | 'accent' | 'warn' | 'bad' }) {
  const c = useColors()
  const bg = { neutral: c.surfaceMuted, accent: c.irisSoft, warn: c.warningSoft, bad: c.errorSoft }[tone]
  const fg = ({ neutral: 'textSecondary', accent: 'iris', warn: 'warning', bad: 'error' } as const)[tone]
  return <View style={[styles.badge, { backgroundColor: bg }]}><Txt t="label" color={fg}>{label}</Txt></View>
}

export function EmptyState({ text, detail, action, onAction }: { text: string; detail?: string; action?: string; onAction?: () => void }) {
  return (
    <Panel style={styles.state}>
      <Txt t="titleSmall">{text}</Txt>
      {detail ? <Txt t="support" color="textSecondary">{detail}</Txt> : null}
      {action && onAction ? <TextAction label={action} onPress={onAction} /> : null}
    </Panel>
  )
}

export function ErrorState({ title, detail, retry }: { title: string; detail: string; retry: () => void }) {
  const c = useColors()
  return (
    <Panel style={styles.state}>
      <Icon name={icons.warning} color={c.error} />
      <Txt t="subtitle" accessibilityRole="alert">{title}</Txt>
      <Txt t="support" color="textSecondary">{detail}</Txt>
      <Button primary label="Tentar de novo" onPress={retry} />
    </Panel>
  )
}

export function LoadingState() {
  const c = useColors()
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel="Carregando seus dados" style={styles.skeleton}>
      <View style={[styles.skeletonLine, { width: '32%', height: 30, backgroundColor: c.surfaceMuted }]} />
      <Panel style={{ gap: 14 }}>
        <View style={[styles.skeletonLine, { width: '45%', backgroundColor: c.surfaceMuted }]} />
        <View style={[styles.skeletonLine, { width: '72%', height: 50, backgroundColor: c.surfaceMuted }]} />
        <View style={[styles.skeletonLine, { width: '34%', backgroundColor: c.surfaceMuted }]} />
      </Panel>
      <Panel style={{ gap: 18 }}>
        {['94%', '78%', '86%'].map((width) => (
          <View key={width} style={[styles.skeletonLine, { width: width as `${number}%`, height: 34, backgroundColor: c.surfaceMuted }]} />
        ))}
      </Panel>
    </View>
  )
}

const styles = StyleSheet.create({
  amount: { fontVariant: ['tabular-nums'] },
  panel: { borderRadius: radius.panel, padding: space.panel },
  button: { minHeight: 44, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 9, alignItems: 'center', justifyContent: 'center' },
  textAction: { minHeight: 44, justifyContent: 'center', flexShrink: 1 },
  iconButton: { width: 38, height: 38, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', minHeight: 32, marginBottom: 6, gap: 8 },
  track: { height: 6, borderRadius: radius.xs, overflow: 'hidden', marginVertical: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.row, minHeight: 52, paddingVertical: 7 },
  rowText: { flex: 1, gap: 2 },
  rowAmount: { flexShrink: 1, maxWidth: '43%', textAlign: 'right' },
  mono: { width: 32, height: 32, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  badge: { borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 3, alignSelf: 'flex-start' },
  state: { alignItems: 'flex-start', gap: 8 },
  skeleton: { flex: 1, padding: space.screen, paddingTop: 90, gap: space.section },
  skeletonLine: { height: 14, borderRadius: radius.sm },
})
