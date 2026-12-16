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

export function filterUsers(users: User[], f: UserFilters): User[] {
  const q = f.search.trim().toLowerCase();
  return users.filter(u => {
    if (f.pendingOnly && u.status !== UserStatus.PENDING_APPROVAL) return false;
    if (f.status === 'ALL_BUT_DELETED' && u.status === UserStatus.DELETED) return false;
    if (f.status !== 'ALL' && f.status !== 'ALL_BUT_DELETED' && u.status !== f.status) return false;
    if (f.role !== 'ALL' && String(u.role).toLowerCase() !== String(f.role).toLowerCase()) return false;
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
