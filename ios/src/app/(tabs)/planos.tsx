import { View } from 'react-native'

import { dmy } from '@domain/civil'
import { count } from '@domain/money'

import { Badge, EmptyState, Panel, ProgressTrack, SectionHeader, Txt } from '@/components/base'
import { TabScreen } from '@/components/chrome'
import { money } from '@/format'
import { useFinance } from '@/state/finance'

/** Planos: metas e compromissos (Fase 7 completa: ritmo dos aportes, guardar, parcelas). */
export default function Planos() {
  const f = useFinance()
  return (
    <TabScreen title="Planos" subtitle="Metas e compromissos">
      <View>
        <SectionHeader title="Metas" />
        <View style={{ gap: 12 }}>
          {f.snapshot.objetivos.length === 0 ? <EmptyState text="Nenhuma meta ainda." /> : null}
          {f.snapshot.objetivos.map((g) => {
            const progress = g.valorAlvoCentavos > 0 ? g.valorGuardadoCentavos / g.valorAlvoCentavos : 0
            return (
              <Panel key={g.id}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Txt t="subtitle" style={{ flex: 1 }}>{g.nome}</Txt>
                  <Badge label={`${Math.floor(progress * 100)}%`} tone="good" />
                </View>
                <ProgressTrack progress={progress} />
                <Txt t="small" color="textMuted">{money(g.valorGuardadoCentavos)} de {money(g.valorAlvoCentavos)} · até {dmy(g.prazo)}</Txt>
              </Panel>
            )
          })}
        </View>
      </View>
      <View>
        <SectionHeader title="Compromissos" />
        <View style={{ gap: 12 }}>
          {f.snapshot.dividas.length === 0 ? <EmptyState text="Nenhuma dívida ou parcelamento." /> : null}
          {f.snapshot.dividas.map((d) => (
            <Panel key={d.id}>
              <Txt t="subtitle">{d.nome}</Txt>
              <ProgressTrack progress={1 - d.parcelasRestantes / Math.max(1, d.parcelasTotais)} />
              <Txt t="small" color="textMuted">
                Faltam {d.parcelasRestantes} de {count(d.parcelasTotais, 'parcela', 'parcelas')} de {money(d.valorParcelaCentavos)} · próxima {d.proximoVencimento ? dmy(d.proximoVencimento) : '—'}
              </Txt>
            </Panel>
          ))}
        </View>
      </View>
    </TabScreen>
  )
}
