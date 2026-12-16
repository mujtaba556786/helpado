import { User, UserStatus } from '../types';

export type StatusFilter = 'ALL_BUT_DELETED' | 'ALL' | UserStatus;
export type TestFilter = 'SHOW' | 'HIDE' | 'ONLY';

export interface UserFilters {
  search: string;
  status: StatusFilter;
  role: 'ALL' | string;
  test: TestFilter;
  pendingOnly: boolean;
}

// Deleted (GDPR-erased) users are hidden unless asked for.
export const DEFAULT_FILTERS: UserFilters = {
  search: '',
  status: 'ALL_BUT_DELETED',
  role: 'ALL',
  test: 'SHOW',
  pendingOnly: false,
};

// The database holds roles in mixed spellings ('Provider' and 'provider',
// 'Customer' and the older 'user'); the panel treats each pair as one role.
export function roleKey(role: unknown): string {
  const r = String(role || '').trim().toLowerCase();
  if (r === 'user' || r === 'customer') return 'Customer';
  if (r === 'provider' || r === 'helper') return 'Provider';
  if (r === 'admin') return 'Admin';
  return String(role || '');
}

export function filterUsers(users: User[], f: UserFilters): User[] {
  const q = f.search.trim().toLowerCase();
  return users.filter(u => {
    if (f.pendingOnly && u.status !== UserStatus.PENDING_APPROVAL) return false;
    if (f.status === 'ALL_BUT_DELETED' && u.status === UserStatus.DELETED) return false;
    if (f.status !== 'ALL' && f.status !== 'ALL_BUT_DELETED' && u.status !== f.status) return false;
    if (f.role !== 'ALL' && roleKey(u.role) !== roleKey(f.role)) return false;
    if (f.test === 'HIDE' && u.isTest) return false;
    if (f.test === 'ONLY' && !u.isTest) return false;
    if (q && !(String(u.name || '').toLowerCase().includes(q) || String(u.email || '').toLowerCase().includes(q))) return false;
    return true;
  });
}

/** Status values an admin may set from the panel (the server accepts these). */
export const SETTABLE_STATUSES: UserStatus[] = [
  UserStatus.ACTIVE, UserStatus.PENDING_APPROVAL, UserStatus.SUSPENDED, UserStatus.BLOCKED,
];

// ── Sorting, paging, CSV ────────────────────────────────────────────────────
export type SortKey = 'newest' | 'oldest' | 'nameAsc' | 'nameDesc' | 'status';
export const SORT_KEYS: SortKey[] = ['newest', 'oldest', 'nameAsc', 'nameDesc', 'status'];

const time = (u: User) => { const n = Date.parse(u.createdAt || ''); return isNaN(n) ? 0 : n; };
const name = (u: User) => String(u.name || '').toLocaleLowerCase();

export function sortUsers(users: User[], key: SortKey): User[] {
  const out = [...users];
  const byName = (a: User, b: User) => name(a).localeCompare(name(b)) || a.id.localeCompare(b.id);
  switch (key) {
    case 'oldest':   return out.sort((a, b) => time(a) - time(b) || byName(a, b));
    case 'nameAsc':  return out.sort(byName);
    case 'nameDesc': return out.sort((a, b) => byName(b, a));
    case 'status':   return out.sort((a, b) => String(a.status).localeCompare(String(b.status)) || byName(a, b));
    default:         return out.sort((a, b) => time(b) - time(a) || byName(a, b));
  }
}

export function paginate<T>(rows: T[], page: number, perPage: number): { rows: T[]; page: number; pages: number } {
  const pages = Math.max(1, Math.ceil(rows.length / perPage));
  const p = Math.min(Math.max(1, page), pages);
  return { rows: rows.slice((p - 1) * perPage, p * perPage), page: p, pages };
}

// A cell starting with = + - @ (or tab/CR) is run as a formula by Excel and
// Sheets; prefix it with ' so a user-chosen name cannot become a formula.
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const CSV_COLUMNS: (keyof User)[] = ['id', 'name', 'email', 'role', 'status', 'createdAt', 'city', 'isTest'];

export function usersToCsv(users: User[]): string {
  const lines = [CSV_COLUMNS.join(',')];
  for (const u of users) lines.push(CSV_COLUMNS.map(c => csvCell(c === 'isTest' ? (u.isTest ? 'yes' : 'no') : (u as any)[c])).join(','));
  // BOM so Excel opens UTF-8 names (ä, ö, ß) correctly.
  return '﻿' + lines.join('\r\n') + '\r\n';
}
