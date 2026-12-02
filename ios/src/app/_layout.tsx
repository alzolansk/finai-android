import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { useEffect } from 'react'
import { View } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'

import { AppLock } from '@/components/app-lock'
import { ErrorState, LoadingState } from '@/components/base'
import { Welcome } from '@/components/welcome'
import { useNotificationRouting } from '@/data/notifications'
import { useApp } from '@/state/app'
import { useDevice } from '@/state/device'
import { useBackgroundWork } from '@/state/lifecycle'
import { FinaiThemeProvider, useTheme } from '@/theme/theme'

export const unstable_settings = { anchor: '(tabs)' }
const sheetOptions = { presentation: 'transparentModal', animation: 'none', gestureEnabled: false, contentStyle: { backgroundColor: 'transparent' } } as const

SplashScreen.preventAutoHideAsync().catch(() => {})

export default function RootLayout() {
  useEffect(() => {
    void useDevice.getState().load()
    void useApp.getState().boot()
  }, [])
  return <GestureHandlerRootView style={{ flex: 1 }}><FinaiThemeProvider><Gate /></FinaiThemeProvider></GestureHandlerRootView>
}

function Gate() {
  const status = useApp((s) => s.status)
  const { ready, scheme, colors } = useTheme()

  useEffect(() => { void SplashScreen.hideAsync().catch(() => {}) }, [])
  useBackgroundWork()
  useNotificationRouting(status === 'ready')

  const base = scheme === 'dark' ? DarkTheme : DefaultTheme
  const navTheme = { ...base, colors: {
    ...base.colors, background: colors.background, card: colors.surface,
    text: colors.textPrimary, border: colors.borderSubtle, primary: colors.iris,
  } }
  return (
    <ThemeProvider value={navTheme}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <AppLock>
        {!ready || status === 'loading' ? (
          <View style={{ flex: 1, backgroundColor: colors.background }}><LoadingState /></View>
        ) : status === 'welcome' ? (
          <Welcome />
        ) : status === 'ready' ? (
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="carteira" />
            <Stack.Screen name="perfil" />
            <Stack.Screen name="conta" />
            <Stack.Screen name="cartao" />
            <Stack.Screen name="lancar" options={sheetOptions} />
            <Stack.Screen name="simular" options={sheetOptions} />
            <Stack.Screen name="lancamento" options={sheetOptions} />
            <Stack.Screen name="filtros" options={sheetOptions} />
            <Stack.Screen name="importar" options={sheetOptions} />
            <Stack.Screen name="transferir" options={sheetOptions} />
            <Stack.Screen name="pagar-fatura" options={sheetOptions} />
            <Stack.Screen name="conferir-saldo" options={sheetOptions} />
            <Stack.Screen name="editar-conta" options={sheetOptions} />
            <Stack.Screen name="editar-cartao" options={sheetOptions} />
            <Stack.Screen name="limite" options={sheetOptions} />
            <Stack.Screen name="assinatura" options={sheetOptions} />
            <Stack.Screen name="meta" options={sheetOptions} />
            <Stack.Screen name="guardar" options={sheetOptions} />
            <Stack.Screen name="divida" options={sheetOptions} />
            <Stack.Screen name="pagar-parcela" options={sheetOptions} />
            <Stack.Screen name="ia" options={sheetOptions} />
            <Stack.Screen name="memoria" options={sheetOptions} />
            <Stack.Screen name="renda" options={sheetOptions} />
            <Stack.Screen name="categorias" options={sheetOptions} />
            <Stack.Screen name="notificacoes" options={sheetOptions} />
            <Stack.Screen name="backups" options={sheetOptions} />
          </Stack>
        ) : (
          <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: 'center', padding: 20 }}>
            <ErrorState title="Os dados não abriram" detail="Tente abrir a base novamente." retry={() => void useApp.getState().boot()} />
          </View>
        )}
      </AppLock>
    </ThemeProvider>
  )
}
