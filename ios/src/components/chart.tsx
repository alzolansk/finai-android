import { View } from 'react-native'
import Svg, { Circle, Line, Path } from 'react-native-svg'

import { Txt } from '@/components/base'
import { useTheme } from '@/theme/theme'

export function PreviewChart({ projection = false }: { projection?: boolean }) {
  const { colors, valuesHidden } = useTheme()
  if (valuesHidden) return <Txt t="small" financial>Valores do gráfico</Txt>

  const historical = 'M 0 29 C 18 29 24 42 45 47 S 85 55 110 68 S 143 72 160 65 S 184 75 206 84'
  const future = 'M 206 84 H 237 V 92 H 261 V 101 H 310'
  const steps = 'M 0 85 H 17 V 96 H 32 V 108 H 64 V 27 H 99 V 39 H 141 V 61 H 173 V 74 H 211 V 24 H 269 V 47 H 310'
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={projection
      ? 'Exemplo de projeção em degraus. O saldo sobe nos dias de entrada. A linha pontilhada indica a margem de segurança.'
      : 'Exemplo de evolução do saldo. O ponto indica hoje e a linha tracejada indica a previsão.'}>
      <Svg width="100%" height={112} viewBox="0 0 310 112" preserveAspectRatio="none" aria-hidden>
        {[22, 55, 89].map((y) => <Line key={y} x1={0} y1={y} x2={310} y2={y} stroke={colors.borderHairline} />)}
        {projection ? (
          <>
            <Line x1={0} y1={105} x2={310} y2={105} stroke={colors.warning} strokeDasharray="4 4" />
            <Path d={steps} fill="none" stroke={colors.iris} strokeWidth={2.5} />
          </>
        ) : (
          <>
            <Path d={historical + ' V 112 H 0 Z'} fill={colors.irisSoft} />
            <Path d={historical} fill="none" stroke={colors.iris} strokeWidth={2.5} />
            <Path d={future} fill="none" stroke={colors.iris} strokeWidth={2.5} strokeDasharray="5 4" />
            <Circle cx={206} cy={84} r={4} fill={colors.iris} />
          </>
        )}
      </Svg>
    </View>
  )
}
