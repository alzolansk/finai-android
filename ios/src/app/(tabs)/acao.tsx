/**
 * O círculo de vidro ao lado da barra nativa do iOS (Lançar ou Simular compra). Na barra nativa ele
 * é uma aba própria, então ao ser escolhido volta para a aba de onde a pessoa veio e abre a folha.
 * Nos outros sistemas o círculo é um botão da barra desenhada e esta rota não aparece.
 */
import { router, useFocusEffect } from 'expo-router'
import { useCallback } from 'react'
import { View } from 'react-native'

import { lastTab } from '@/state/tabs'
import { useColors } from '@/theme/theme'

export default function Acao() {
  const c = useColors()
  useFocusEffect(useCallback(() => {
    const tab = lastTab()
    router.navigate(tab.path as '/')
    router.push(tab.action === 'simular' ? '/simular' : '/lancar')
  }, []))
  return <View style={{ flex: 1, backgroundColor: c.background }} />
}
