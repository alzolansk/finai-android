import AsyncStorage from '@react-native-async-storage/async-storage'
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useColorScheme } from 'react-native'

import { palettes, type Colors } from './colors'

/** A escolha mora só em Configurações (regra do projeto): sistema, claro ou escuro. */
export type ThemePref = 'system' | 'light' | 'dark'

const KEY = 'finai:tema'

interface ThemeState {
  pref: ThemePref
  setPref: (p: ThemePref) => void
  scheme: 'light' | 'dark'
  colors: Colors
}

const ThemeContext = createContext<ThemeState | null>(null)

export function FinaiThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme()
  const [pref, setPrefState] = useState<ThemePref>('system')

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((v) => { if (v === 'light' || v === 'dark' || v === 'system') setPrefState(v) })
      .catch(() => {})
  }, [])

  const value = useMemo<ThemeState>(() => {
    const scheme = pref === 'system' ? (system === 'dark' ? 'dark' : 'light') : pref
    return {
      pref,
      scheme,
      colors: palettes[scheme],
      setPref: (p) => {
        setPrefState(p)
        AsyncStorage.setItem(KEY, p).catch(() => {})
      },
    }
  }, [pref, system])

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeState {
  const t = useContext(ThemeContext)
  if (!t) throw new Error('useTheme fora do FinaiThemeProvider')
  return t
}

export const useColors = (): Colors => useTheme().colors
