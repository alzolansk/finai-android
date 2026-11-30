import { useFonts } from 'expo-font'
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { useEffect } from 'react'
import { ActivityIndicator, View } from 'react-native'

import { Button, Txt } from '@/components/base'
import { Notice } from '@/components/form'
import { UndoBar } from '@/components/undo'
import { Welcome } from '@/components/welcome'
import { useApp } from '@/state/app'
import { FinaiThemeProvider, useTheme } from '@/theme/theme'
import { fontFiles } from '@/theme/type'

SplashScreen.preventAutoHideAsync().catch(() => {})

export default function RootLayout() {
  const [loaded, error] = useFonts(fontFiles)
  const status = useApp((s) => s.status)
  useEffect(() => {
    void useApp.getState().boot()
  }, [])
  useEffect(() => {
    if ((loaded || error) && status !== 'loading') SplashScreen.hideAsync().catch(() => {})
  }, [loaded, error, status])
  // Sem a Inter (erro ao carregar) o app abre com a fonte do sistema em vez de ficar parado.
  if (!loaded && !error) return null
  return (
    <FinaiThemeProvider>
      <Gate />
    </FinaiThemeProvider>
  )
}

/** Os dados abrem antes das telas: carregando, primeiro uso, erro ou o app. */
function Gate() {
  const status = useApp((s) => s.status)
  const error = useApp((s) => s.error)
  const { colors } = useTheme()
  if (status === 'ready') return <Navigation />
  if (status === 'welcome') return <Welcome />
  return (
    <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: 'center', padding: 24, gap: 16 }}>
      {status === 'loading' ? <ActivityIndicator color={colors.textMuted} /> : (
        <>
          <Txt t="headline">Os dados não abriram</Txt>
          <Notice text={error ?? 'Erro desconhecido.'} />
          <Txt t="support" color="textMuted">Nada foi apagado. Feche e abra o app de novo; se continuar, instale a versão mais nova.</Txt>
          <Button label="Tentar de novo" onPress={() => void useApp.getState().boot()} />
        </>
      )}
    </View>
  )
}

function Navigation() {
  const { scheme, colors } = useTheme()
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme
  const navTheme = { ...base, colors: { ...base.colors, background: colors.background, card: colors.background, text: colors.textPrimary, border: colors.borderSubtle, primary: colors.emeraldDark } }
  return (
    <ThemeProvider value={navTheme}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="caixa" />
        <Stack.Screen name="assistente" />
        <Stack.Screen name="configuracoes" />
        <Stack.Screen name="lancar" options={{ presentation: 'modal' }} />
      </Stack>
      <UndoBar />
    </ThemeProvider>
  )
}
