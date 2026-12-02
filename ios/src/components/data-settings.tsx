/**
 * Configurações › Seus dados: em que espaço o app está, exportar e importar o backup (a ponte
 * com o Android) e o histórico das ações com "Desfazer".
 */
import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { BackupError, type DecodedBackup } from '@domain/backup'
import { count } from '@domain/money'

import { Button, Divider, Panel, SectionHeader, Txt } from '@/components/base'
import { BackupPreview } from '@/components/backup'
import { Notice } from '@/components/form'
import { shareCsv } from '@/data/auto-backup'
import { pickBackup, shareBackup } from '@/data/backup-files'
import { errorMessage, useApp } from '@/state/app'
import { useTheme } from '@/theme/theme'

function when(ms: number): string {
  return new Date(ms).toLocaleString('pt-BR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

export function DataSettings() {
  const { valuesHidden } = useTheme()
  const space = useApp((s) => s.space)
  const snapshot = useApp((s) => s.snapshot)
  const { openSpace, restorePersonal, undo } = useApp.getState()
  const [decoded, setDecoded] = useState<DecodedBackup | null>(null)
  const [msg, setMsg] = useState<{ text: string; tone: 'bad' | 'info' } | null>(null)
  const [busy, setBusy] = useState(false)
  const [showAll, setShowAll] = useState(false)

  const run = async (task: () => Promise<string | void>) => {
    setBusy(true)
    setMsg(null)
    try {
      const text = await task()
      if (text) setMsg({ text, tone: 'info' })
    } catch (e) {
      setMsg({ text: e instanceof BackupError ? e.message : errorMessage(e), tone: 'bad' })
    } finally {
      setBusy(false)
    }
  }

  const origem = snapshot.meta.origemBackup
  const acoes = [...snapshot.acoes].reverse()
  const visible = showAll ? acoes.slice(0, 50) : acoes.slice(0, 5)
  // Só a base pessoal recebe backup; com dados nela, a pessoa confirma que vai substituir.
  // Na demonstração não dá para ver a base pessoal daqui, então o aviso vem sempre.
  const replaces = space === 'demo'
    ? 'Isto substitui o que houver na base pessoal (a demonstração fica como está). Se a base pessoal tem dados, saia da demonstração e exporte antes.'
    : snapshot.transacoes.length + snapshot.contas.length > 0
      ? `Isto substitui os dados atuais da base pessoal (${count(snapshot.transacoes.length, 'lançamento', 'lançamentos')}, ${count(snapshot.contas.length, 'conta', 'contas')}). Exporte antes se quiser guardar o estado de agora.`
      : null

  return (
    <View>
      <SectionHeader title="Seus dados" />
      <View style={{ gap: 12 }}>
        <Panel style={{ gap: 10 }}>
          <Txt t="bodyStrong">{space === 'demo' ? 'Demonstração (dados fictícios)' : 'Base pessoal'}</Txt>
          <Txt t="small" color="textMuted">
            {space === 'demo'
              ? 'Nada daqui se mistura com a sua base. Sair volta para a base pessoal como estava.'
              : origem
                ? `Veio do backup ${origem.arquivo}, exportado em ${when(origem.exportedAt)}. Fica só neste iPhone.`
                : 'Fica só neste iPhone, num banco SQLite do app.'}
          </Txt>
          {space === 'demo'
            ? <Button label="Sair da demonstração" disabled={busy} onPress={() => void run(() => openSpace('pessoal'))} />
            : <Button label="Ver demonstração" disabled={busy} onPress={() => void run(() => openSpace('demo'))} />}
        </Panel>

        {decoded ? (
          <BackupPreview decoded={decoded} busy={busy} replaces={replaces}
            onCancel={() => setDecoded(null)}
            onApply={() => void run(async () => {
              await restorePersonal(decoded.snapshot)
              setDecoded(null)
              return 'Backup aplicado na base pessoal.'
            })} />
        ) : (
          <Panel style={{ gap: 10 }}>
            <Txt t="bodyStrong">Backup</Txt>
            <Txt t="small" color="textMuted">O mesmo arquivo do Android, nos dois sentidos. Exportar abre a folha de compartilhar (Arquivos, AirDrop, iCloud Drive).</Txt>
            <Button primary label="Exportar backup" disabled={busy}
              onPress={() => void run(async () => `Backup gerado: ${await shareBackup(snapshot)}.`)} />
            <Button label="Importar backup do Android" disabled={busy}
              onPress={() => void run(async () => { const d = await pickBackup(); if (d) setDecoded(d) })} />
          </Panel>
        )}
        {decoded ? null : (
          <Panel style={{ gap: 10 }}>
            <Txt t="bodyStrong">Planilha</Txt>
            <Txt t="small" color="textMuted">Os lançamentos em CSV, para abrir no Numbers, no Excel ou no Google Planilhas. Não volta para o app: para isso, use o backup.</Txt>
            <Button label="Exportar CSV" disabled={busy || snapshot.transacoes.length === 0}
              onPress={() => void run(async () => `Planilha gerada: ${await shareCsv(snapshot)}.`)} />
          </Panel>
        )}
        {msg ? <Notice text={valuesHidden ? (msg.tone === 'bad' ? 'Não foi possível concluir a ação.' : 'Ação concluída.') : msg.text} tone={msg.tone} /> : null}

        <Panel style={{ paddingVertical: 4 }}>
          <View style={{ paddingVertical: 10 }}>
            <Txt t="bodyStrong">Histórico</Txt>
            <Txt t="small" color="textMuted">Cada gravação pode ser desfeita inteira. Se o registro mudou depois, o app recusa em vez de apagar a mudança.</Txt>
          </View>
          {visible.length === 0 ? <Txt t="support" color="textMuted" style={{ paddingBottom: 12 }}>Nenhuma ação gravada ainda.</Txt> : null}
          {visible.map((a) => (
            <View key={a.id}>
              <Divider />
              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Txt t="body" numberOfLines={2} financial color={a.desfeitaEm ? 'textMuted' : 'textPrimary'}>{a.resumo}</Txt>
                  <Txt t="small" color="textMuted">{when(a.criadoEm)}{a.desfeitaEm ? ' · desfeita' : ''}</Txt>
                </View>
                {a.desfeitaEm == null ? (
                  <Pressable accessibilityRole="button" accessibilityLabel={valuesHidden ? 'Desfazer ação' : `Desfazer ${a.resumo}`} disabled={busy} hitSlop={8}
                    onPress={() => void run(async () => { await undo(a.id); return `Desfeito: ${a.resumo}.` })}>
                    <Txt t="smallStrong" color="iris">Desfazer</Txt>
                  </Pressable>
                ) : null}
              </View>
            </View>
          ))}
          {acoes.length > 5 ? (
            <>
              <Divider />
              <Pressable accessibilityRole="button" onPress={() => setShowAll(!showAll)} style={{ paddingVertical: 12 }}>
                <Txt t="smallStrong" color="iris">{showAll ? 'Mostrar menos' : `Ver todas (${acoes.length})`}</Txt>
              </Pressable>
            </>
          ) : null}
        </Panel>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 8 },
})
