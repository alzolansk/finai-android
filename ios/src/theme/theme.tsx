import AsyncStorage from '@react-native-async-storage/async-storage'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { AccessibilityInfo, Platform, useColorScheme } from 'react-native'

import { palettes, type Colors } from './colors'

export type ThemePref = 'system' | 'light' | 'dark'
const THEME_KEY = 'finai:tema'
const PRIVACY_KEY = 'finai:abrir-com-valores-ocultos'

interface ThemeState {
  ready: boolean
  pref: ThemePref
  setPref: (pref: ThemePref) => void
  scheme: 'light' | 'dark'
  colors: Colors
  reducedMotion: boolean
  reducedTransparency: boolean
  hideOnOpen: boolean
  setHideOnOpen: (hidden: boolean) => void
  valuesHidden: boolean
  toggleValues: () => void
}

const ThemeContext = createContext<ThemeState | null>(null)

export function FinaiThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme()
  const [ready, setReady] = useState(false)
  const [pref, setPref] = useState<ThemePref>('system')
  const [hideOnOpen, setHideOnOpen] = useState(false)
  const [valuesHidden, setValuesHidden] = useState(false)
  const [reducedMotion, setReducedMotion] = useState(() =>
    Platform.OS !== 'web' || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches))
  const [reducedTransparency, setReducedTransparency] = useState(() =>
    Platform.OS === 'ios' || (Platform.OS === 'web' && typeof matchMedia === 'function'
      && matchMedia('(prefers-reduced-transparency: reduce)').matches))

  useEffect(() => {
    let active = true
    AsyncStorage.multiGet([THEME_KEY, PRIVACY_KEY]).then((entries) => {
      if (!active) return
      const settings = new Map(entries)
      const theme = settings.get(THEME_KEY)
      if (theme === 'light' || theme === 'dark') setPref(theme)
      const hidden = settings.get(PRIVACY_KEY) === 'true'
      setHideOnOpen(hidden)
      setValuesHidden(hidden)
    }).catch(() => {}).finally(() => { if (active) setReady(true) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (Platform.OS === 'web') {
      if (typeof matchMedia !== 'function') return
      const motion = matchMedia('(prefers-reduced-motion: reduce)')
      const transparency = matchMedia('(prefers-reduced-transparency: reduce)')
      const update = () => {
        setReducedMotion(motion.matches)
        setReducedTransparency(transparency.matches)
      }
      motion.addEventListener('change', update)
      transparency.addEventListener('change', update)
      return () => {
        motion.removeEventListener('change', update)
        transparency.removeEventListener('change', update)
      }
    }
    let active = true
    let motionChanged = false
    let transparencyChanged = false
    const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      motionChanged = true
      setReducedMotion(enabled)
    })
    AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (active && !motionChanged) setReducedMotion(enabled)
    }).catch(() => {})
    const transparency = Platform.OS === 'ios'
      ? AccessibilityInfo.addEventListener('reduceTransparencyChanged', (enabled) => {
        transparencyChanged = true
        setReducedTransparency(enabled)
      })
      : null
    if (Platform.OS === 'ios') {
      AccessibilityInfo.isReduceTransparencyEnabled().then((enabled) => {
        if (active && !transparencyChanged) setReducedTransparency(enabled)
      }).catch(() => {})
    }
    return () => {
      active = false
      motion.remove()
      transparency?.remove()
    }
  }, [])

  const scheme = pref === 'system' ? (system === 'dark' ? 'dark' : 'light') : pref
  return (
    <ThemeContext.Provider value={{
      ready, pref, scheme, colors: palettes[scheme], reducedMotion, reducedTransparency, hideOnOpen, valuesHidden,
      setPref: (theme) => {
        setPref(theme)
        void AsyncStorage.setItem(THEME_KEY, theme).catch(() => {})
      },
      setHideOnOpen: (hidden) => {
        setHideOnOpen(hidden)
        if (hidden) setValuesHidden(true)
        void AsyncStorage.setItem(PRIVACY_KEY, String(hidden)).catch(() => {})
      },
      toggleValues: () => setValuesHidden((hidden) => !hidden),
    }}>
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme(): ThemeState {
  const theme = useContext(ThemeContext)
  if (!theme) throw new Error('useTheme fora do FinaiThemeProvider')
  return theme
}

export const useColors = (): Colors => useTheme().colors
