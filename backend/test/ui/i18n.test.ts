import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { en } from '../../i18n/en';
import { de } from '../../i18n/de';
import { resolveLang } from '../../i18n';

// Every leaf key path of a strings object ("users.sort.newest", ...).
function keys(o: any, prefix = ''): string[] {
  return Object.entries(o).flatMap(([k, v]) =>
    v && typeof v === 'object' ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`]);
}

describe('admin i18n (English + German)', () => {
  it('German has exactly the English keys', () => {
    expect(keys(de).sort()).toEqual(keys(en).sort());
  });

  it('no German string is left empty or identical by accident for whole sentences', () => {
    const flat = (o: any, p = ''): [string, any][] => Object.entries(o).flatMap(([k, v]) =>
      v && typeof v === 'object' ? flat(v, `${p}${k}.`) : [[`${p}${k}`, v]]);
    const enMap = new Map(flat(en));
    for (const [k, v] of flat(de)) {
      if (typeof v === 'function') { expect(typeof enMap.get(k)).toBe('function'); continue; }
      expect(String(v).length, k).toBeGreaterThan(0);
      if (String(enMap.get(k)).split(' ').length > 3) expect(v, k).not.toBe(enMap.get(k));
    }
  });

  it('function strings take the same arguments in both languages', () => {
    expect(de.dashboard.reviews(1)).toBe('1 Bewertung');
    expect(de.dashboard.reviews(23)).toBe('23 Bewertungen');
    expect(en.dashboard.reviews(23)).toBe('23 reviews');
    expect(de.users.count(3, 10)).toBe('3 von 10 Nutzern');
  });

  it('language: stored choice wins, else the browser language, else English', () => {
    expect(resolveLang('de', 'en-US')).toBe('de');
    expect(resolveLang('en', 'de-DE')).toBe('en');
    expect(resolveLang(null, 'de-AT')).toBe('de');
    expect(resolveLang(null, 'fr-FR')).toBe('en');
    expect(resolveLang('xx', undefined)).toBe('en');
  });

  it('components carry no hard-coded English UI sentences (they use t.*)', () => {
    const dir = path.join(__dirname, '../../components');
    const offenders: string[] = [];
    const known = ['Active Chat', 'Moderation Queue', 'Protect the community', 'View Analytics', 'Endpoint Diagnostics',
      'Loading reports', 'No reports found', 'Mark Reviewed', 'Total Impressions', 'Sign In to Console',
      'Enterprise Administration', 'No bookings to show', 'Customer message', 'Are you sure you want to',
      'Ad Impressions', 'Avg User Rating', 'User Engagement'];
    for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.tsx'))) {
      // Comments may mention old labels; only code counts.
      const src = fs.readFileSync(path.join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
      for (const s of known) if (src.includes(s)) offenders.push(`${f}: ${s}`);
      if (/window\.confirm\(/.test(src)) offenders.push(`${f}: window.confirm (not translatable)`);
    }
    expect(offenders).toEqual([]);
  });
});
