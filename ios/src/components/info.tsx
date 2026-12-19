/**
 * Explicação sob demanda (refinamento de 19/12): o texto que antes ficava fixo embaixo dos números
 * agora abre num ⓘ (`InfoButton`, um cartão por cima da tela) ou numa área que expande
 * (`Expandable`). A tela mostra os valores; o porquê fica a um toque.
 */
import { useState, type ReactNode } from 'react'
import { Modal, Pressable, StyleSheet, View } from 'react-native'

import { Icon, icons, Panel, TextAction, Txt } from '@/components/base'
import { MotionPressable } from '@/components/motion'
import { useColors } from '@/theme/theme'
import { radius } from '@/theme/type'

/** ⓘ que abre um cartão com o título e a explicação. */
export function InfoButton({ title, text, size = 14 }: { title: string; text: string | string[]; size?: number }) {
  const c = useColors()
  const [open, setOpen] = useState(false)
  const lines = Array.isArray(text) ? text : [text]
  return (
    <>
      <MotionPressable accessibilityRole="button" accessibilityLabel={`O que é: ${title}`} hitSlop={10} onPress={() => setOpen(true)} style={styles.dot}>
        <Icon name={icons.info} size={size} color={c.textMuted} />
      </MotionPressable>
      <Modal transparent animationType="fade" visible={open} onRequestClose={() => setOpen(false)}>
        <Pressable accessibilityLabel="Fechar a explicação" onPress={() => setOpen(false)} style={[styles.scrim, { backgroundColor: c.scrim }]}>
          <Pressable onPress={() => undefined} style={styles.card} accessibilityViewIsModal>
            <Panel style={{ gap: 8 }}>
              <Txt t="titleSmall" accessibilityRole="header">{title}</Txt>
              {lines.map((l) => <Txt key={l} t="support" color="textSecondary" financial>{l}</Txt>)}
              <TextAction label="Entendi" onPress={() => setOpen(false)} />
            </Panel>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  )
}

/** Um rótulo com o ⓘ ao lado. */
export function InfoLabel({ label, title, text, t = 'label', color = 'textSecondary' }: {
  label: string; title?: string; text: string | string[]; t?: 'label' | 'support' | 'small' | 'titleSmall'; color?: 'textSecondary' | 'textPrimary' | 'textMuted'
}) {
  return (
    <View style={styles.row}>
      <Txt t={t} color={color}>{label}</Txt>
      <InfoButton title={title ?? label} text={text} />
    </View>
  )
}

/** Área que abre e fecha ("Ver a conta"). */
export function Expandable({ label, openLabel, children, initial = false }: { label: string; openLabel?: string; children: ReactNode; initial?: boolean }) {
  const c = useColors()
  const [open, setOpen] = useState(initial)
  return (
    <View style={{ gap: 8 }}>
      <MotionPressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={styles.toggle}>
        <Txt t="button" color="iris">{open ? openLabel ?? label : label}</Txt>
        <Icon name={open ? icons.up : icons.down} size={11} color={c.iris} />
      </MotionPressable>
      {open ? children : null}
    </View>
  )
}

const styles = StyleSheet.create({
  dot: { padding: 2, borderRadius: radius.pill },
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  scrim: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { width: '100%', maxWidth: 420 },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingVertical: 2 },
})
