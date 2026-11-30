/**
 * Moldura das telas: cabeçalho grande com Caixa, Assistente e Configurações (FinaiPageHeader
 * do Android), cabeçalho das telas internas com voltar, e a barra de abas escura com o "+" no
 * meio (FinaiBottomNav). No redesenho Liquid Glass (Fase 12) a barra vira a nativa do iOS 26.
 */
import { router } from 'expo-router'
import type { TabTriggerSlotProps } from 'expo-router/ui'
import type { ReactNode } from 'react'
import { Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { Icon, icons, Txt } from '@/components/base'
import { useColors } from '@/theme/theme'
import { radius, space } from '@/theme/type'

/** Altura da barra de abas mais o respiro, para o último item ficar visível acima dela. */
export const NAV_BAR_HEIGHT = 64
const NAV_BOTTOM_GAP = 12

// ── telas das abas ───────────────────────────────────────────────────────

export function TabScreen({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  const c = useColors()
  const insets = useSafeAreaInsets()
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{
        paddingHorizontal: space.screen,
        paddingTop: insets.top + 8,
        paddingBottom: insets.bottom + NAV_BAR_HEIGHT + NAV_BOTTOM_GAP + 32,
        gap: space.gap,
      }}>
      <View style={styles.pageHeader}>
        <View style={{ flex: 1 }}>
          <Txt t="headline" accessibilityRole="header">{title}</Txt>
          {subtitle ? <Txt t="support" color="textMuted">{subtitle}</Txt> : null}
        </View>
        <HeaderButton label="Configurações" icon={icons.settings} onPress={() => router.push('/configuracoes')} />
        <HeaderButton label="Caixa" icon={icons.caixa} onPress={() => router.push('/caixa')} />
        <AssistantOrb />
      </View>
      {children}
    </ScrollView>
  )
}

function HeaderButton({ label, icon, onPress }: { label: string; icon: typeof icons.caixa; onPress: () => void }) {
  const c = useColors()
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={4}
      style={({ pressed }) => [styles.headerButton, { backgroundColor: c.surfaceMuted, transform: [{ scale: pressed ? 0.92 : 1 }] }]}>
      <Icon name={icon} size={19} color={c.textPrimary} />
    </Pressable>
  )
}

/** O orbe verde do Assistente (40 de diâmetro, brilho em volta). */
function AssistantOrb() {
  const c = useColors()
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Assistente" onPress={() => router.push('/assistente')} hitSlop={4}
      style={({ pressed }) => [styles.orb, {
        backgroundColor: c.emeraldButton, borderColor: c.assistantLight, shadowColor: c.assistantLight,
        transform: [{ scale: pressed ? 0.92 : 1 }],
      }]}>
      <Icon name={icons.sparkles} size={18} color="#FFFFFF" />
    </Pressable>
  )
}

// ── telas internas (Caixa, Assistente, Configurações, Lançar) ───────────

export function InnerScreen({ title, subtitle, children, modal = false, scroll = true }: {
  title: string; subtitle?: string; children: ReactNode; modal?: boolean; scroll?: boolean
}) {
  const c = useColors()
  const insets = useSafeAreaInsets()
  const top = modal ? 12 : insets.top
  const body = { paddingHorizontal: space.screen, paddingBottom: insets.bottom + 32, gap: space.gap }
  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <View style={[styles.innerHeader, { paddingTop: top + 6, borderBottomColor: c.borderHairline, backgroundColor: c.background }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={modal ? 'Fechar' : 'Voltar'} onPress={() => router.back()} hitSlop={8}
          style={({ pressed }) => [styles.headerButton, { backgroundColor: c.surfaceMuted, opacity: pressed ? 0.6 : 1 }]}>
          <Icon name={modal ? icons.close : icons.back} size={18} color={c.textPrimary} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Txt t="title" accessibilityRole="header">{title}</Txt>
          {subtitle ? <Txt t="small" color="textMuted">{subtitle}</Txt> : null}
        </View>
      </View>
      {scroll
        ? <ScrollView contentContainerStyle={[body, { paddingTop: 16 }]}>{children}</ScrollView>
        : <View style={[body, { flex: 1, paddingTop: 16 }]}>{children}</View>}
    </View>
  )
}

// ── barra de abas ────────────────────────────────────────────────────────

/**
 * A ilha da barra. Os `TabTrigger` precisam ser filhos diretos dela no layout (é assim que o
 * `Tabs` do Expo Router descobre as rotas), então ela só desenha o que recebe.
 */
export function NavShell({ children }: { children?: ReactNode }) {
  const c = useColors()
  const insets = useSafeAreaInsets()
  return (
    <View pointerEvents="box-none" style={[styles.navWrap, { bottom: insets.bottom + NAV_BOTTOM_GAP }]}>
      <View accessibilityRole="tablist" style={[styles.nav, { backgroundColor: c.navBar, borderColor: c.inkBorder }]}>{children}</View>
    </View>
  )
}

/** O "+" não é aba: abre a folha de lançar por cima da tela atual, como no Android. */
export function PlusButton() {
  const c = useColors()
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Lançar" onPress={() => router.push('/lancar')}
      style={({ pressed }) => [styles.plus, { backgroundColor: c.emeraldButton, transform: [{ scale: pressed ? 0.92 : 1 }] }]}>
      <Icon name={icons.plus} size={24} color="#FFFFFF" />
    </Pressable>
  )
}

// `ref` fica de fora: o tipo que o TabTrigger passa não casa com o do Pressable, e a aba não precisa dele.
export function NavTab({ label, icon, isFocused, ref: _ref, ...props }: TabTriggerSlotProps & { label: string; icon: typeof icons.home }) {
  const c = useColors()
  const color = isFocused ? c.navActive : c.navInactive
  return (
    <Pressable {...props} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: !!isFocused }}
      style={({ pressed }) => [styles.tab, isFocused && { backgroundColor: c.navIndicator }, { transform: [{ scale: pressed ? 0.92 : 1 }] }]}>
      <Icon name={icon} size={20} color={color} />
      <Txt t="label" style={{ color, letterSpacing: 0 }}>{label}</Txt>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  pageHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 56 },
  headerButton: { width: 40, height: 40, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  orb: {
    width: 40, height: 40, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', borderWidth: 1,
    shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 0 },
  },
  innerHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: space.screen, paddingBottom: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  navWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  nav: {
    flexDirection: 'row', alignItems: 'center', height: NAV_BAR_HEIGHT, paddingHorizontal: 6, gap: 2, borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth, width: '92%', maxWidth: 400,
    shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 16, shadowOffset: { width: 0, height: 6 },
  },
  tab: { flex: 1, height: NAV_BAR_HEIGHT - 12, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', gap: 2 },
  plus: { width: 52, height: 52, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', marginHorizontal: 4 },
})
