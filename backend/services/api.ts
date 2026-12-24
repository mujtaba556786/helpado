
import { User, Service, Review, Booking, DashboardStats, UserStatus, AuditEntry, Overview, UserDetail } from '../types';

// Live data only — the panel shows real marketplace content or an empty state.
export const EMPTY_STATS: DashboardStats = {
    totalUsers: 0,
    adImpressions: 0,
    adClicks: 0,
    pendingInquiries: 0,
    averageRating: 0,
    engagementData: [],
    categoryData: []
};

// Same-origin: in production the panel is served by Express under /admin and the
// API lives at /api on the same host; in dev the Vite server proxies /api → :3000.
const BASE_URL = '/api';

// Admin auth is an httpOnly session cookie set by POST /api/auth/admin-login.
// Scripts cannot read it, and nothing is kept in localStorage/sessionStorage.
// Calls that change data also send the CSRF token from the readable
// helpado_admin_csrf cookie (double submit, bound to the session server-side).
const CSRF_COOKIE = 'helpado_admin_csrf';
const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

export function readCookie(name: string, cookieString: string = typeof document !== 'undefined' ? document.cookie : ''): string {
    for (const part of cookieString.split(';')) {
        const i = part.indexOf('=');
        if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
    }
    return '';
}

let onSessionExpired: () => void = () => {};
export function setSessionExpiredHandler(fn: () => void) { onSessionExpired = fn; }

export async function adminFetch(url: string, init: RequestInit = {}): Promise<Response> {
    const method = (init.method || 'GET').toUpperCase();
    const headers = new Headers(init.headers || {});
    // Marks the request as the panel's own: the server only honours the admin
    // cookie when this header is present (the customer app shares the origin).
    headers.set('X-Helpado-Client', 'admin');
    if (!SAFE.has(method)) headers.set('X-CSRF-Token', readCookie(CSRF_COOKIE));
    const res = await fetch(url, { ...init, method, headers, credentials: 'same-origin' });
    if (res.status === 401) onSessionExpired();
    return res;
}

export async function checkAdminSession(): Promise<boolean> {
    try {
        const res = await fetch(`${BASE_URL}/auth/admin-session`, { credentials: 'same-origin', headers: { 'X-Helpado-Client': 'admin' } });
        return res.ok && (await res.json()).authenticated === true;
    } catch { return false; }
}

export async function adminLogout(): Promise<void> {
    try { await adminFetch(`${BASE_URL}/auth/admin-logout`, { method: 'POST' }); } catch { /* ignore */ }
}

function capitalizeFirst(s: string): string {
    return s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : s;
}

export const apiService = {
    // Admin password login. On success the server sets the session cookies.
    async adminLogin(password: string): Promise<boolean> {
        try {
            const res = await fetch(`${BASE_URL}/auth/admin-login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ password }),
                credentials: 'same-origin'
            });
            if (res.ok) {
                const data = await res.json();
                return data.success === true;
            }
        } catch (e) {
            console.warn('Admin login request failed', e);
        }
        return false;
    },

    async updateUser(id: string, userData: Partial<User>): Promise<boolean> {
        try {
            const res = await adminFetch(`${BASE_URL}/users/${id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(userData)
            });
            return res.ok;
        } catch {
            return false;
        }
    },

    // Helper requests: a reason is required both ways. Approve records it in
    // the audit log; decline also emails it to the person.
    async decideHelper(id: string, decision: 'approve' | 'reject', reason: string): Promise<boolean> {
        try {
            const res = await adminFetch(`${BASE_URL}/admin/users/${encodeURIComponent(id)}/${decision}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ reason })
            });
            return res.ok;
        } catch { return false; }
    },

    async getUserDetail(id: string): Promise<UserDetail | null> {
        try {
            const res = await adminFetch(`${BASE_URL}/admin/users/${encodeURIComponent(id)}/detail`);
            if (res.ok) return await res.json();
        } catch { }
        return null;
    },

    async logUserExport(count: number, filters: Record<string, string | boolean | number>): Promise<boolean> {
        try {
            const res = await adminFetch(`${BASE_URL}/admin/users/export`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ count, filters })
            });
            return res.ok;
        } catch { return false; }
    },

    async updateUserStatus(id: string, status: UserStatus) {
        try {
            const res = await adminFetch(`${BASE_URL}/users/${id}/status`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ status })
            });
            return res.ok;
        } catch { return false; }
    },

    async moderateReview(id: string, status: 'Approved' | 'Rejected') {
        try {
            const action = status === 'Approved' ? 'approve' : 'reject';
            const res = await adminFetch(`${BASE_URL}/admin/reviews/${id}/${action}`, {
                method: 'PUT'
            });
            return res.ok;
        } catch {
            return false;
        }
    },

    async deleteReview(id: string): Promise<boolean> {
        try {
            const res = await adminFetch(`${BASE_URL}/admin/reviews/${id}`, {
                method: 'DELETE'
            });
            return res.ok;
        } catch {
            return false;
        }
    },

    async getUsers(): Promise<User[]> {
        return (await apiService.loadUsers()) || [];
    },

    // null = the request failed (the Users page shows an error with Retry).
    async loadUsers(): Promise<User[] | null> {
        try {
            const res = await adminFetch(`${BASE_URL}/users`);
            if (res.ok) {
                const rows = await res.json();
                return rows.map((r: any) => ({ ...r, createdAt: r.created_at, isTest: !!r.is_test }));
            }
        } catch { }
        return null;
    },

    async getHealth(): Promise<boolean> {
        try {
            const res = await fetch(`${BASE_URL}/health`);
            if (!res.ok) return false;
            const data = await res.json();
            return !!data.success;
        } catch { return false; }
    },

    // Test/QA accounts are excluded by the server unless includeTest is set.
    async getStats(includeTest = false): Promise<DashboardStats> {
        try {
            const res = await adminFetch(`${BASE_URL}/stats${includeTest ? '?includeTest=1' : ''}`);
            if (res.ok) return await res.json();
        } catch { }
        return EMPTY_STATS;
    },

    // Overview KPIs for 7 or 30 days. null = could not load (the page shows
    // an error with Retry), which is different from real zeros.
    async getOverview(period: 7 | 30, includeTest = false): Promise<Overview | null> {
        try {
            const q = `period=${period}${includeTest ? '&includeTest=1' : ''}`;
            const res = await adminFetch(`${BASE_URL}/admin/overview?${q}`);
            if (res.ok) return await res.json();
        } catch { }
        return null;
    },

    async getServices(): Promise<Service[]> {
        try {
            const res = await adminFetch(`${BASE_URL}/services`);
            if (res.ok) return await res.json();
        } catch { }
        return [];
    },

    async getBookings(includeTest = false): Promise<Booking[]> {
        try {
            const res = await adminFetch(`${BASE_URL}/bookings${includeTest ? '?includeTest=1' : ''}`);
            if (res.ok) {
                const data = await res.json();
                return Array.isArray(data) ? data.map((b: any) => ({
                    id: b.id,
                    customerId: b.customer_id,
                    customerName: b.customer_name || 'Unknown',
                    providerId: b.provider_id,
                    providerName: b.provider_name || 'Unknown',
                    serviceName: b.service || 'General',
                    date: b.scheduled_date || b.created_at?.split('T')[0] || '',
                    time: b.scheduled_time || '',
                    status: (b.status?.charAt(0).toUpperCase() + b.status?.slice(1)) as any,
                    message: b.message || '',
                    createdAt: b.created_at || '',
                    customerAvatar: b.customer_avatar || '',
                    providerAvatar: b.provider_avatar || ''
                })) : [];
            }
        } catch { }
        // Real data only — no mock fallback in the live panel.
        return [];
    },

    // ── Feedback (Settings → Support → "Give feedback" in the app) ────────────

    async getFeedback(status?: 'new' | 'read' | 'done'): Promise<any[] | null> {
        try {
            const url = status
                ? `${BASE_URL}/admin/feedback?status=${status}&limit=100`
                : `${BASE_URL}/admin/feedback?limit=100`;
            const res = await adminFetch(url);
            if (res.ok) {
                const data = await res.json();
                return data.feedback || [];
            }
        } catch { }
        return null;
    },

    async setFeedbackStatus(id: string | number, status: 'new' | 'read' | 'done'): Promise<boolean> {
        try {
            const res = await adminFetch(`${BASE_URL}/admin/feedback/${id}/status`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ status })
            });
            return res.ok;
        } catch { return false; }
    },

    // ── Moderation (report-scoped message access, erasure) ───────────────────

    /** The conversation between a report's reporter and reported user — the only DM access the panel has. */
    async getReportConversation(reportId: string | number): Promise<{ conversation: any; messages: any[] } | null> {
        try {
            const res = await adminFetch(`${BASE_URL}/admin/reports/${reportId}/conversation`);
            if (res.ok) {
                const data = await res.json();
                return { conversation: data.conversation, messages: data.messages || [] };
            }
        } catch { }
        return null;
    },

    async removeMessage(messageId: string): Promise<boolean> {
        try {
            const res = await adminFetch(`${BASE_URL}/admin/messages/${encodeURIComponent(messageId)}/remove`, {
                method: 'PUT'
            });
            return res.ok;
        } catch { return false; }
    },

    /** GDPR erasure: anonymises the row, revokes sessions, removes the user's own content. */
    // The server erases only if confirmEmail matches the user's email.
    async eraseUser(userId: string, confirmEmail: string): Promise<boolean> {
        try {
            const res = await adminFetch(`${BASE_URL}/admin/users/${encodeURIComponent(userId)}`, {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ confirmEmail })
            });
            return res.ok;
        } catch { return false; }
    },

    async setTestFlag(userId: string, isTest: boolean): Promise<boolean> {
        try {
            const res = await adminFetch(`${BASE_URL}/admin/users/${encodeURIComponent(userId)}/test`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ isTest })
            });
            return res.ok;
        } catch { return false; }
    },

    // Are test accounts visible in the public app? null = could not load.
    async getTestVisibility(): Promise<boolean | null> {
        try {
            const res = await adminFetch(`${BASE_URL}/admin/test-accounts`);
            if (res.ok) return (await res.json()).show === true;
        } catch { }
        return null;
    },

    async setTestVisibility(show: boolean): Promise<boolean> {
        try {
            const res = await adminFetch(`${BASE_URL}/admin/test-accounts/visibility`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ show })
            });
            return res.ok;
        } catch { return false; }
    },

    // Adds the dummy helpers and tasks, or refreshes them if they exist.
    // The numbers count only what is new.
    async createDummies(): Promise<{ helpers: number; tasks: number } | null> {
        try {
            const res = await adminFetch(`${BASE_URL}/admin/test-accounts/dummies`, { method: 'POST' });
            if (res.ok) return await res.json();
        } catch { }
        return null;
    },

    async getAuditLog(): Promise<AuditEntry[]> {
        return (await apiService.loadAuditLog()) || [];
    },

    async loadAuditLog(): Promise<AuditEntry[] | null> {
        try {
            const res = await adminFetch(`${BASE_URL}/admin/audit-log`);
            if (res.ok) return (await res.json()).entries || [];
        } catch { }
        return null;
    },

    // ── Trust & Safety ────────────────────────────────────────────────────────

    async getReports(status?: string): Promise<any[] | null> {
        try {
            const url = status
                ? `${BASE_URL}/admin/reports?status=${status}&limit=50`
                : `${BASE_URL}/admin/reports?limit=50`;
            const res = await adminFetch(url);
            if (res.ok) {
                const data = await res.json();
                return data.reports || [];
            }
        } catch { }
        return null;
    },

    async actionReport(id: string, status: 'reviewed' | 'actioned'): Promise<boolean> {
        try {
            const res = await adminFetch(`${BASE_URL}/admin/reports/${id}/action`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ status })
            });
            return res.ok;
        } catch { return false; }
    },

    async getFlaggedUsers(): Promise<any[] | null> {
        try {
            const res = await adminFetch(`${BASE_URL}/admin/flagged-users`);
            if (res.ok) {
                const data = await res.json();
                return data.users || [];
            }
        } catch { }
        return null;
    },

    async getBlocks(): Promise<any[] | null> {
        try {
            const res = await adminFetch(`${BASE_URL}/admin/blocks`);
            if (res.ok) {
                const data = await res.json();
                return data.blocks || [];
            }
        } catch { }
        return null;
    },

    async removeBlock(id: string): Promise<boolean> {
        try {
            const res = await adminFetch(`${BASE_URL}/admin/blocks/${id}`, {
                method: 'DELETE'
            });
            return res.ok;
        } catch { return false; }
    },

    async adminActionUser(id: string, action: 'warn' | 'restrict' | 'ban' | 'clear'): Promise<boolean> {
        try {
            const res = await adminFetch(`${BASE_URL}/admin/users/${id}/action`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action })
            });
            return res.ok;
        } catch { return false; }
    },

    async getReviews(includeTest = false): Promise<Review[]> {
        return (await apiService.loadReviews(includeTest)) || [];
    },

    async loadReviews(includeTest = false): Promise<Review[] | null> {
        try {
            const res = await adminFetch(`${BASE_URL}/admin/reviews?status=all${includeTest ? '&includeTest=1' : ''}`);
            if (res.ok) {
                const data = await res.json();
                if (data.success && Array.isArray(data.reviews)) {
                    return data.reviews.map((r: any) => ({
                        id: String(r.id),
                        customerName: r.reviewer_name || 'Anonymous',
                        providerId: r.provider_id ? String(r.provider_id) : undefined,
                        rating: r.stars || 0,
                        comment: r.comment || '',
                        serviceName: r.provider_name || 'Unknown',
                        status: capitalizeFirst(r.status) as Review['status'],
                        date: r.created_at
                    }));
                }
            }
        } catch { }
        return null;
    }
};
