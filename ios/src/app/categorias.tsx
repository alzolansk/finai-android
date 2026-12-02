/**
 * Perfil › Categorias e orçamentos (Fase 10): a lista do Android (D2), cada uma com a cor e o
 * ícone do design, o gasto do mês e o limite. Tocar abre o limite da categoria; a lista não muda
 * (categoria nova não existe no Android, e o backup precisa voltar igual).
 */
import { router } from 'expo-router'
import { StyleSheet, View } from 'react-native'

import { budgetMonth } from '@domain/budget'
import { ymLong } from '@domain/civil'
import { brl, brlSpoken } from '@domain/money'
import { CATEGORIAS } from '@domain/types'

import { Badge, Divider, Icon, icons, Panel, TextAction, Txt } from '@/components/base'
import { MotionPressable } from '@/components/motion'
import { Sheet } from '@/components/sheet'
import { useFinance } from '@/state/finance'
import { categoryStyle } from '@/theme/categories'
import { useTheme } from '@/theme/theme'

export default function Categorias() {
  const { snapshot: s, today } = useFinance()
  const { colors, valuesHidden } = useTheme()
  const month = budgetMonth(s, today)
  const byName = new Map(month.categories.map((c) => [c.categoria, c]))
  return (
    <Sheet title="Categorias e orçamentos" size="large">
      <Txt t="support" color="textSecondary">
        As mesmas categorias do app Android, para o backup ir e voltar igual. O limite vale para {ymLong(month.month).toLowerCase()}; em Planejar › Orçamento dá para repetir os do mês passado.
      </Txt>
      <Panel style={{ paddingVertical: 2 }}>
        {CATEGORIAS.map((name, i) => {
          const c = byName.get(name)
          const st = categoryStyle(name)
          const spent = c?.cents ?? 0
          const limit = c?.limitCents ?? null
          const value = valuesHidden ? 'valor oculto' : limit != null ? `${brlSpoken(spent)} de ${brlSpoken(limit)}` : `${brlSpoken(spent)} gastos, sem limite`
          return (
            <View key={name}>
              {i > 0 ? <Divider /> : null}
              <MotionPressable accessibilityRole="button" accessibilityLabel={`${name}: ${value}`} accessibilityHint={limit != null ? 'Editar o limite' : 'Dar um limite'}
                onPress={() => router.push({ pathname: '/limite', params: { categoria: name } })} style={styles.row}>
                <View style={[styles.icon, { backgroundColor: st.background }]}><Icon name={st.icon} size={18} color={st.color} /></View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Txt>{name}</Txt>
                  <Txt t="small" color="textSecondary" financial>{limit != null ? `${brl(spent)} de ${brl(limit)}` : `${brl(spent)} no mês`}</Txt>
                </View>
                {c?.seal ? <Badge label={c.seal} tone={c.tone === 'over' ? 'bad' : c.tone === 'warn' ? 'warn' : 'accent'} /> : <Txt t="small" color="iris">Dar limite</Txt>}
                <Icon name={icons.chevron} size={14} color={colors.textSecondary} />
              </MotionPressable>
            </View>
          )
        })}
      </Panel>
      <TextAction label="Abrir o Orçamento" onPress={() => router.navigate({ pathname: '/planejar', params: { secao: 'Orçamento' } })} />
    </Sheet>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 8 },
  icon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
})
