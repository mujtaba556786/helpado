import { describe, it, expect } from 'vitest';
import { purgeStaleTokens, STALE_TOKEN_KEYS } from '../../services/storageCleanup';

describe('purgeStaleTokens', () => {
  it('removes every old token key and keeps unrelated settings', () => {
    localStorage.clear();
    localStorage.setItem('helpmate_token', 'old-access');
    localStorage.setItem('helphub_refresh_token', 'old-refresh');
    localStorage.setItem('helpado_refresh_token', 'pre-cookie-refresh');
    localStorage.setItem('helpado_lang', 'de');
    localStorage.setItem('helpado_admin_include_test', '1');
    expect(purgeStaleTokens()).toBe(3);
    for (const k of STALE_TOKEN_KEYS) expect(localStorage.getItem(k)).toBeNull();
    expect(localStorage.getItem('helpado_lang')).toBe('de');
    expect(localStorage.getItem('helpado_admin_include_test')).toBe('1');
  });

  it('is idempotent and survives unavailable storage', () => {
    expect(purgeStaleTokens()).toBe(0);
    const broken = { getItem: () => { throw new Error('denied'); }, removeItem: () => { throw new Error('denied'); } };
    expect(purgeStaleTokens(broken)).toBe(0);
  });

  it('the panel never writes a token to storage itself', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const src = fs.readFileSync(path.join(__dirname, '../../services/api.ts'), 'utf8');
    expect(src).not.toMatch(/localStorage\.setItem|sessionStorage\.setItem/);
  });
});
