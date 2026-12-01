/**
 * "Sei sobre você" (Fase 9): o que a pessoa pediu ao Intelligence para lembrar ("lembre que eu
 * recebo vale-refeição dia 1"). Vai no prompt só como texto curto, nunca com valores calculados;
 * uma conversa nova não apaga, e excluir é por aqui.
 */
import { StyleSheet, View } from 'react-native'

import { removeMemory } from '@data/commands'
import { dmy, todayLocal } from '@domain/civil'

import { Divider, EmptyState, Panel, TextAction, Txt } from '@/components/base'
import { Notice } from '@/components/form'
import { Sheet } from '@/components/sheet'
import { useWrite } from '@/components/wallet'
import { useApp } from '@/state/app'

export default function Memoria() {
  const memoria = useApp((s) => s.snapshot.memoria)
  const { busy, error, write } = useWrite()
  const list = [...memoria].sort((a, b) => b.criadoEm - a.criadoEm)
  return (
    <Sheet title="Sei sobre você" size="medium">
      <Txt t="support" color="textSecondary">
        O que você pediu para eu lembrar. Uma conversa nova não apaga; o provedor de IA recebe só estes textos, nunca valores.
      </Txt>
      {list.length ? (
        <Panel style={{ paddingVertical: 2 }}>
          {list.map((m, i) => (
            <View key={m.id}>
              {i > 0 ? <Divider /> : null}
              <View style={styles.row}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Txt t="support">{m.texto}</Txt>
                  {m.criadoEm ? <Txt t="small" color="textMuted">Desde {dmy(todayLocal(new Date(m.criadoEm)))}</Txt> : null}
                </View>
                <TextAction label="Excluir" onPress={() => {
                  if (!busy) void write({ tipo: 'esquecer', resumo: `Esquecer: ${m.texto}`, run: (d) => removeMemory(d, m.id) }, () => undefined)
                }} />
              </View>
            </View>
          ))}
        </Panel>
      ) : (
        <EmptyState text="Nada guardado ainda" detail={'Peça no Intelligence: "lembre que eu recebo vale-refeição dia 1".'} />
      )}
      {error ? <Notice text={error} /> : null}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
})
