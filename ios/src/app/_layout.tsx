import { useFonts } from 'expo-font'
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { useEffect } from 'react'

import { FinaiThemeProvider, useTheme } from '@/theme/theme'
import { fontFiles } from '@/theme/type'

SplashScreen.preventAutoHideAsync().catch(() => {})

export default function RootLayout() {
  const [loaded, error] = useFonts(fontFiles)
  useEffect(() => {
    if (loaded || error) SplashScreen.hideAsync().catch(() => {})
  }, [loaded, error])
  // Sem a Inter (erro ao carregar) o app abre com a fonte do sistema em vez de ficar parado.
  if (!loaded && !error) return null
  return (
    <FinaiThemeProvider>
      <Navigation />
    </FinaiThemeProvider>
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
    </ThemeProvider>
  )
}
