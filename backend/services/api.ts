
import { User, Service, Review, Booking, DashboardStats, UserStatus, AuditEntry } from '../types';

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
    if (!SAFE.has(method)) headers.set('X-CSRF-Token', readCookie(CSRF_COOKIE));
    const res = await fetch(url, { ...init, method, headers, credentials: 'same-origin' });
    if (res.status === 401) onSessionExpired();
    return res;
}

export async function checkAdminSession(): Promise<boolean> {
    try {
        const res = await fetch(`${BASE_URL}/auth/admin-session`, { credentials: 'same-origin' });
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

    async approveUser(id: string) {
        try {
            const res = await adminFetch(`${BASE_URL}/users/${id}/approve`, {
                method: 'PUT'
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
        try {
            const res = await adminFetch(`${BASE_URL}/users`);
            if (res.ok) {
                const rows = await res.json();
                return rows.map((r: any) => ({ ...r, createdAt: r.created_at, isTest: !!r.is_test }));
            }
        } catch { }
        return [];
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

    async getServices(): Promise<Service[]> {
        try {
            const res = await adminFetch(`${BASE_URL}/services`);
            if (res.ok) return await res.json();
        } catch { }
        return [];
    },

    async getBookings(): Promise<Booking[]> {
        try {
            const res = await adminFetch(`${BASE_URL}/bookings`);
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

    async getFeedback(status?: 'new' | 'read' | 'done'): Promise<any[]> {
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
        return [];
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

    async getAuditLog(): Promise<AuditEntry[]> {
        try {
            const res = await adminFetch(`${BASE_URL}/admin/audit-log`);
            if (res.ok) return (await res.json()).entries || [];
        } catch { }
        return [];
    },

    // ── Trust & Safety ────────────────────────────────────────────────────────

    async getReports(status?: string): Promise<any[]> {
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
        return [];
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

    async getFlaggedUsers(): Promise<any[]> {
        try {
            const res = await adminFetch(`${BASE_URL}/admin/flagged-users`);
            if (res.ok) {
                const data = await res.json();
                return data.users || [];
            }
        } catch { }
        return [];
    },

    async getBlocks(): Promise<any[]> {
        try {
            const res = await adminFetch(`${BASE_URL}/admin/blocks`);
            if (res.ok) {
                const data = await res.json();
                return data.blocks || [];
            }
        } catch { }
        return [];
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

    async getReviews(): Promise<Review[]> {
        try {
            const res = await adminFetch(`${BASE_URL}/admin/reviews?status=all`);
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
                        date: new Date(r.created_at).toLocaleDateString('en-US', {
                            month: 'short', day: 'numeric', year: 'numeric'
                        })
                    }));
                }
            }
        } catch { }
        return [];
    }
};
