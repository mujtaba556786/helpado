// Admin API client: cookie session + CSRF, nothing in browser storage.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { adminFetch, readCookie, setSessionExpiredHandler, apiService } from '../../services/api';

describe('readCookie', () => {
  it('finds a cookie by exact name and decodes it', () => {
    expect(readCookie('helpado_admin_csrf', 'a=1; helpado_admin_csrf=x%2By; b=2')).toBe('x+y');
    expect(readCookie('helpado_admin', 'helpado_admin_csrf=zzz')).toBe('');
  });
});

describe('adminFetch', () => {
  let calls: { url: string; init: RequestInit }[];
  beforeEach(() => {
    calls = [];
    document.cookie = 'helpado_admin_csrf=csrf-123; path=/';
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response('{}', { status: 200 });
    }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('sends the CSRF header on state-changing calls only', async () => {
    await adminFetch('/api/x', { method: 'PUT' });
    await adminFetch('/api/x');
    expect(new Headers(calls[0].init.headers).get('X-CSRF-Token')).toBe('csrf-123');
    expect(new Headers(calls[1].init.headers).get('X-CSRF-Token')).toBeNull();
  });

  it('always sends same-origin credentials and never an x-admin-token', async () => {
    await adminFetch('/api/x', { method: 'DELETE' });
    expect(calls[0].init.credentials).toBe('same-origin');
    expect(new Headers(calls[0].init.headers).get('x-admin-token')).toBeNull();
  });

  it('a 401 tells the app the session has ended', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 401 })));
    const onExpired = vi.fn();
    setSessionExpiredHandler(onExpired);
    await adminFetch('/api/x');
    expect(onExpired).toHaveBeenCalledOnce();
  });
});

describe('adminLogin', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('succeeds on {success:true} and stores nothing in web storage', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ success: true }), { status: 200 })));
    localStorage.clear(); sessionStorage.clear();
    expect(await apiService.adminLogin('pw')).toBe(true);
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('fails on 401', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 401 })));
    expect(await apiService.adminLogin('wrong')).toBe(false);
  });
});

describe('status changes report the server result', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('updateUserStatus and decideHelper return false when the server refuses', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 403 })));
    expect(await apiService.updateUserStatus('U1', 'Blocked' as any)).toBe(false);
    expect(await apiService.decideHelper('U1', 'approve', 'checked profile')).toBe(false);
    expect(await apiService.decideHelper('U1', 'reject', 'no categories')).toBe(false);
  });
});
