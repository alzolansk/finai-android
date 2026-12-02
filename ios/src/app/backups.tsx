/**
 * Perfil › Backup automático (Fase 10): uma cópia por dia na pasta do app, as 7 mais recentes,
 * visível em Arquivos › No meu iPhone › FinAI › Backups. App vazio e demonstração não gravam.
 * Cada cópia abre a folha de compartilhar (iCloud Drive, AirDrop, mandar ao Android).
 */
import { useState } from 'react'
import { Platform, Pressable, StyleSheet, Switch, View } from 'react-native'

import { dayMonthLong } from '@domain/civil'

import { Button, Divider, Panel, SectionHeader, Txt } from '@/components/base'
import { Notice } from '@/components/form'
import { Sheet } from '@/components/sheet'
import { KEEP_COPIES } from '@/data/auto-backup-rules'
import { listCopies, runAutoBackup, shareCopy } from '@/data/auto-backup'
import { errorMessage, useApp } from '@/state/app'
import { useDevice } from '@/state/device'
import { useTheme } from '@/theme/theme'

function size(bytes: number | null): string {
  if (bytes == null) return ''
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`
}

export default function Backups() {
  const { colors } = useTheme()
  const device = useDevice()
  const space = useApp((s) => s.space)
  const [copies, setCopies] = useState(listCopies)
  const [msg, setMsg] = useState<{ text: string; tone: 'info' | 'bad' } | null>(null)
  const [busy, setBusy] = useState(false)

  const now = async () => {
    setBusy(true)
    setMsg(null)
    const { snapshot } = useApp.getState()
    const name = await runAutoBackup(snapshot, space)
    setCopies(listCopies())
    setBusy(false)
    setMsg(name ? { tone: 'info', text: `Cópia de hoje gravada: ${name}.` }
      : { tone: 'bad', text: space === 'demo' ? 'A demonstração não vira backup.' : Platform.OS === 'web' ? 'No navegador não há pasta do app; use "Exportar backup".' : 'Nada gravado: o app está sem dados.' })
  }

  return (
    <Sheet title="Backup automático" size="large">
      <Panel style={{ paddingVertical: 4 }}>
        <View style={styles.row}>
          <View style={{ flex: 1, gap: 2 }}>
            <Txt t="bodyStrong">Cópia diária</Txt>
            <Txt t="small" color="textMuted">Ao abrir e ao sair do app, no máximo uma por dia (a de hoje é trocada pela mais nova).</Txt>
          </View>
          <Switch accessibilityLabel="Cópia diária" value={device.backupAuto} onValueChange={device.setBackupAuto}
            trackColor={{ true: colors.iris, false: colors.borderSubtle }} ios_backgroundColor={colors.borderSubtle} />
        </View>
      </Panel>
      <Panel style={{ gap: 6 }}>
        <Txt t="smallStrong" color="textSecondary">Onde fica</Txt>
        <Txt t="small" color="textSecondary">Arquivos › No meu iPhone › FinAI › Backups. Ficam as {KEEP_COPIES} mais recentes.</Txt>
        <Txt t="small" color="textSecondary">A pasta entra no backup do iPhone no iCloud, se ele estiver ligado nos Ajustes. Para guardar fora do aparelho, toque numa cópia e mande para o iCloud Drive.</Txt>
        <Txt t="small" color="textSecondary">App sem dados não grava, para não trocar uma cópia boa por uma vazia. O arquivo é o mesmo do Android.</Txt>
      </Panel>

      <View>
        <SectionHeader title="Cópias" />
        <Panel style={{ paddingVertical: 2 }}>
          {copies.length === 0 ? <Txt t="support" color="textMuted" style={{ paddingVertical: 12 }}>Nenhuma cópia ainda.</Txt> : null}
          {copies.map((c, i) => (
            <View key={c.name}>
              {i > 0 ? <Divider /> : null}
              <Pressable accessibilityRole="button" accessibilityLabel={`Cópia de ${dayMonthLong(c.date)}. Compartilhar`}
                onPress={() => void shareCopy(c).catch((e) => setMsg({ tone: 'bad', text: errorMessage(e) }))} style={styles.copy}>
                <View style={{ flex: 1 }}>
                  <Txt>{dayMonthLong(c.date)}</Txt>
                  <Txt t="small" color="textMuted">{c.name}{c.bytes ? ` · ${size(c.bytes)}` : ''}</Txt>
                </View>
                <Txt t="smallStrong" color="iris">Compartilhar</Txt>
              </Pressable>
            </View>
          ))}
        </Panel>
      </View>
      {msg ? <Notice tone={msg.tone} text={msg.text} /> : null}
      <Button primary disabled={busy} label={busy ? 'Gravando…' : 'Fazer a cópia de hoje agora'} onPress={() => void now()} />
    </Sheet>
  )
}

const styles = StyleSheet.create({
  row: { minHeight: 52, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 10 },
  copy: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 8 },
})
