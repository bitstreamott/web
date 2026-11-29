import { createI18n } from 'vue-i18n'
import type en from '@/locales/en/common.json'

// Each feature area keeps its strings in src/locales/<lang>/<area>.json so
// teams can work on different areas without touching the same file.
// Files are deep-merged per language; keys must not collide across files.
const files = import.meta.glob<{ default: Record<string, unknown> }>('../locales/*/*.json', { eager: true })

function merge(into: Record<string, unknown>, from: Record<string, unknown>) {
  for (const [k, v] of Object.entries(from)) {
    const cur = into[k]
    if (v && typeof v === 'object' && cur && typeof cur === 'object') merge(cur as Record<string, unknown>, v as Record<string, unknown>)
    else into[k] = v
  }
  return into
}

function messagesFor(lang: string) {
  const out: Record<string, unknown> = {}
  for (const [path, mod] of Object.entries(files)) if (path.split('/')[2] === lang) merge(out, mod.default)
  return out as typeof en
}

export const LOCALES = [
  { code: 'en', label: 'English' },
  { code: 'pt-BR', label: 'Português (Brasil)' },
  { code: 'es', label: 'Español' },
] as const

export type Locale = (typeof LOCALES)[number]['code']
export type MessageSchema = typeof en

const STORAGE_KEY = 'bs-locale'

function isLocale(v: unknown): v is Locale {
  return LOCALES.some((l) => l.code === v)
}

function initialLocale(): Locale {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (isLocale(saved)) return saved
  } catch {
    // storage blocked, fall through to the browser language
  }
  for (const lang of navigator.languages ?? [navigator.language]) {
    if (lang.toLowerCase().startsWith('pt')) return 'pt-BR'
    if (lang.toLowerCase().startsWith('es')) return 'es'
    if (lang.toLowerCase().startsWith('en')) return 'en'
  }
  return 'en'
}

// ponytail: all three locales ship in the main bundle (~15 KB gz each). Lazy load them if more languages arrive.
export const i18n = createI18n<[MessageSchema], Locale, false>({
  legacy: false,
  locale: initialLocale(),
  fallbackLocale: 'en',
  messages: { en: messagesFor('en'), 'pt-BR': messagesFor('pt-BR'), es: messagesFor('es') },
})

export function setLocale(locale: Locale) {
  i18n.global.locale.value = locale
  document.documentElement.lang = locale
  try {
    localStorage.setItem(STORAGE_KEY, locale)
  } catch {
    // not persisted, still applied for this session
  }
}

document.documentElement.lang = i18n.global.locale.value
