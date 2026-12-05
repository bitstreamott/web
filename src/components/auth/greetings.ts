/**
 * The rotating welcome line above "Bitstream" on the auth panel.
 * Literal strings, not i18n keys: each one is shown in its own language.
 * The phrase sits on its own line above the brand, so languages that put the
 * brand first (Turkish, Japanese, Korean, Hindi) use their standalone greeting.
 */
export interface Greeting {
  lang: string
  text: string
  dir?: 'rtl'
}

export const GREETINGS: Greeting[] = [
  { lang: 'en', text: 'Welcome to' },
  { lang: 'pt-BR', text: 'Bem-vindo ao' },
  { lang: 'es', text: 'Bienvenido a' },
  { lang: 'fr', text: 'Bienvenue sur' },
  { lang: 'de', text: 'Willkommen bei' },
  { lang: 'it', text: 'Benvenuto su' },
  { lang: 'nl', text: 'Welkom bij' },
  { lang: 'pl', text: 'Witamy w' },
  { lang: 'tr', text: 'Hoş geldiniz' },
  { lang: 'ja', text: 'ようこそ' },
  { lang: 'ko', text: '환영합니다' },
  { lang: 'zh', text: '欢迎来到' },
  { lang: 'ar', text: 'مرحبًا بك في', dir: 'rtl' },
  { lang: 'hi', text: 'आपका स्वागत है' },
  { lang: 'ru', text: 'Добро пожаловать в' },
  { lang: 'el', text: 'Καλώς ήρθατε στο' },
]
