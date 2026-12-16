// Token keys that earlier builds of the customer app (same origin) left in
// localStorage: the HelpMate/HelpHub-era names and the helpado_* names used
// before the web app moved to httpOnly cookies. The panel itself never stores
// a token. Removing them here means opening /admin alone also clears them.
export const STALE_TOKEN_KEYS = [
    'helpmate_token', 'helphub_refresh_token',
    'helpado_access_token', 'helpado_refresh_token'
] as const;

/** Removes every stale token key; returns how many were present. */
export function purgeStaleTokens(storage: Pick<Storage, 'getItem' | 'removeItem'> = window.localStorage): number {
    let n = 0;
    for (const k of STALE_TOKEN_KEYS) {
        try {
            if (storage.getItem(k) !== null) n++;
            storage.removeItem(k);
        } catch { /* storage unavailable: nothing to clean */ }
    }
    return n;
}
