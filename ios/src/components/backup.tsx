/**
 * Prévia de um backup antes de aplicar (mesmas informações do FinAI Web): de onde veio, quando
 * foi exportado, o que tem, o que fica guardado sem tela e o que vai ser substituído.
 */
import { useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import type { DecodedBackup } from '@domain/backup'
import { dmy } from '@domain/civil'

import { Badge, Button, Icon, icons, Panel, Txt } from '@/components/base'
import { Notice } from '@/components/form'
import { useColors } from '@/theme/theme'
import { radius } from '@/theme/type'

function when(ms: number): string {
  if (!ms) return 'data não informada'
  return new Date(ms).toLocaleString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export function BackupPreview({ decoded, replaces, busy, onApply, onCancel }: {
  decoded: DecodedBackup
  /** Texto do que será apagado, quando a base pessoal já tem dados. A pessoa precisa marcar que leu. */
  replaces?: string | null
  busy?: boolean
  onApply: () => void
  onCancel: () => void
}) {
  const { summary } = decoded
  const c = useColors()
  const [ok, setOk] = useState(!replaces)
  return (
    <Panel style={{ gap: 12 }}>
      <Txt t="subtitle">Backup · {summary.arquivo}</Txt>
      <Txt t="support" color="textSecondary">
        Origem: {summary.deWeb ? 'FinAI Web ou iPhone' : 'app Android'} · exportado em {when(summary.exportedAt)} · schema {summary.schemaVersion}
      </Txt>
      {summary.primeiraData && summary.ultimaData
        ? <Txt t="support" color="textSecondary">Lançamentos de {dmy(summary.primeiraData)} a {dmy(summary.ultimaData)}.</Txt>
        : null}
      <View style={styles.wrap}>
        {summary.counts.map((x) => <Badge key={x.rotulo} label={`${x.rotulo}: ${x.n}`} />)}
        {summary.counts.length === 0 ? <Badge tone="warn" label="Nenhum dado financeiro no arquivo" /> : null}
      </View>
      {summary.preservados.length > 0
        ? <Txt t="small" color="textMuted">Guardados para voltar na exportação, ainda sem tela no iPhone: {summary.preservados.map((p) => `${p.n} ${p.rotulo}`).join(', ')}.</Txt>
        : null}
      {summary.avisos.map((a) => <Notice key={a} tone="warn" text={a} />)}
      <Notice tone="info" text="Vai para a base pessoal deste iPhone. O backup não traz chaves de IA. Nada é enviado a servidor." />
      {replaces ? (
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: ok }} onPress={() => setOk(!ok)}
          style={[styles.check, { backgroundColor: c.amberSoftBg }]}>
          <View style={[styles.box, { borderColor: c.amberDark, backgroundColor: ok ? c.amberDark : 'transparent' }]}>
            {ok ? <Icon name={icons.check} size={14} color={c.surface} /> : null}
          </View>
          <Txt t="support" color="amberDark" style={{ flex: 1 }}>{replaces}</Txt>
        </Pressable>
      ) : null}
      <Button primary label={busy ? 'Aplicando…' : 'Aplicar esta cópia'} disabled={!ok || busy} onPress={ok && !busy ? onApply : undefined} />
      <Button label="Cancelar" disabled={busy} onPress={busy ? undefined : onCancel} />
    </Panel>
  )
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  check: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', borderRadius: radius.md, padding: 12 },
  box: { width: 20, height: 20, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
})
