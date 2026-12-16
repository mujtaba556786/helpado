import { en, Strings } from './en';
import { de } from './de';

// The admin panel speaks English or German. The choice is read once at start
// (so `t` stays a plain constant every component can import) and changed with
// setLang(), which stores it and reloads the page.
export type Lang = 'en' | 'de';
export const LANGS: Lang[] = ['en', 'de'];
export const LANG_KEY = 'helpado_admin_lang';
export const dict: Record<Lang, Strings> = { en, de };

export function resolveLang(stored: string | null | undefined, browser: string | undefined): Lang {
  if (stored === 'en' || stored === 'de') return stored;
  return String(browser || '').toLowerCase().startsWith('de') ? 'de' : 'en';
}

function readStored(): string | null {
  try { return window.localStorage.getItem(LANG_KEY); } catch { return null; }
}

export const lang: Lang = resolveLang(
  typeof window !== 'undefined' ? readStored() : null,
  typeof navigator !== 'undefined' ? navigator.language : undefined
);

export const t: Strings = dict[lang];

export function setLang(next: Lang) {
  try { window.localStorage.setItem(LANG_KEY, next); } catch { /* ignore */ }
  window.location.reload();
}

export function fmtDate(iso?: string | null, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!iso) return t.common.none;
  const d = new Date(iso);
  return isNaN(d.getTime()) ? String(iso) : d.toLocaleDateString(t.common.dateLocale, opts);
}
