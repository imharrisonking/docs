import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

export type ThemeMode = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'

export const THEME_STORAGE_KEY = 'docs:theme'

/**
 * Inline script executed in <head> before first paint to avoid light/dark flash.
 * Defaults to `system` (`prefers-color-scheme`) unless `docs:theme` is explicitly
 * `"light"` or `"dark"`.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('${THEME_STORAGE_KEY}');var d=t==='dark'||(t!=='light'&&window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',!!d);}catch(e){}})();`

interface ThemeContextValue {
  /** User-selected theme preference (`light` | `dark` | `system`, default `system`). */
  theme: ThemeMode
  /** Effective rendered theme after resolving `system` against `prefers-color-scheme`. */
  resolvedTheme: ResolvedTheme
  setTheme: (next: ThemeMode) => void
  /** Cycles `light -> system -> dark -> light`. */
  cycleTheme: () => void
  /** Toggles directly to the opposite of the currently rendered theme. */
  toggleTheme: () => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

function parseThemeMode(raw: string | null): ThemeMode {
  if (raw === 'light' || raw === 'dark' || raw === 'system') return raw
  return 'system'
}

function getSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || !window.matchMedia) return 'light'
  return window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light'
}

function resolveThemeMode(mode: ThemeMode): ResolvedTheme {
  return mode === 'system' ? getSystemTheme() : mode
}

function applyResolvedTheme(resolved: ResolvedTheme) {
  if (typeof document === 'undefined') return
  document.documentElement.classList.toggle('dark', resolved === 'dark')
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>('system')
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>('light')

  const syncMode = useCallback((mode: ThemeMode) => {
    const resolved = resolveThemeMode(mode)
    setThemeState(mode)
    setResolvedTheme(resolved)
    applyResolvedTheme(resolved)
  }, [])

  // Hydrate persisted preference (defaulting to 'system') on mount
  useEffect(() => {
    try {
      const stored = parseThemeMode(
        window.localStorage.getItem(THEME_STORAGE_KEY),
      )
      syncMode(stored)
    } catch {
      syncMode('system')
    }
  }, [syncMode])

  // Follow OS color-scheme changes live while `theme === 'system'`
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => {
      if (theme !== 'system') return
      const next: ResolvedTheme = media.matches ? 'dark' : 'light'
      setResolvedTheme(next)
      applyResolvedTheme(next)
    }
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [theme])

  const setTheme = useCallback(
    (next: ThemeMode) => {
      syncMode(next)
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next)
      } catch {
        // Ignore storage failures in private browsing.
      }
    },
    [syncMode],
  )

  const cycleTheme = useCallback(() => {
    const order: ThemeMode[] = ['light', 'system', 'dark']
    const next = order[(order.indexOf(theme) + 1) % order.length]!
    setTheme(next)
  }, [theme, setTheme])

  const toggleTheme = useCallback(() => {
    setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')
  }, [resolvedTheme, setTheme])

  // Sync across tabs
  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key !== THEME_STORAGE_KEY) return
      syncMode(parseThemeMode(event.newValue))
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [syncMode])

  const value = useMemo(
    () => ({ theme, resolvedTheme, setTheme, cycleTheme, toggleTheme }),
    [theme, resolvedTheme, setTheme, cycleTheme, toggleTheme],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext)
  if (!ctx) {
    return {
      theme: 'system',
      resolvedTheme: 'light',
      setTheme: () => {},
      cycleTheme: () => {},
      toggleTheme: () => {},
    }
  }
  return ctx
}
