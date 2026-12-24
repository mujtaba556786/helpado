import React, { useEffect, useMemo, useState } from 'react';
import { User, UserStatus } from '../types';
import TestAccountsCard from './TestAccountsCard';
import { ICONS } from '../constants';
import { apiService } from '../services/api';
import { t, fmtDate } from '../i18n';
import Avatar from './Avatar';
import EraseUserDialog from './EraseUserDialog';
import HelperDecisionDialog from './HelperDecisionDialog';
import { Dialog, EmptyState, ErrorState, SkeletonRows, btn, useToast } from './ui';
import {
  DEFAULT_FILTERS, UserFilters, filterUsers, SETTABLE_STATUSES, StatusFilter, TestFilter,
  SortKey, SORT_KEYS, sortUsers, paginate, usersToCsv, roleKey,
} from './userFilters';

interface UserManagementProps {
  users: User[];
  setUsers: React.Dispatch<React.SetStateAction<User[]>>;
  state?: 'loading' | 'ready' | 'error';
  onRetry?: () => void;
  onOpenUser?: (id: string) => void;
  includeTest?: boolean;
}

const STATUS_STYLE: Record<string, string> = {
  [UserStatus.ACTIVE]: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  [UserStatus.PENDING_APPROVAL]: 'bg-amber-50 text-amber-800 ring-amber-200',
  [UserStatus.SUSPENDED]: 'bg-orange-50 text-orange-800 ring-orange-200',
  [UserStatus.BLOCKED]: 'bg-red-50 text-red-800 ring-red-200',
  [UserStatus.DELETED]: 'bg-slate-100 text-slate-700 ring-slate-200',
};

// An erased account keeps a stored placeholder name; the panel shows its own label.
const displayName = (u: User) => (u.status === UserStatus.DELETED ? t.users.deletedUser : u.name);

export const StatusPill: React.FC<{ status: string }> = ({ status }) => (
  <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${STATUS_STYLE[status] || 'bg-slate-100 text-slate-700 ring-slate-200'}`}>
    {t.status[status] || status}
  </span>
);

const TestBadge: React.FC = () => (
  <span className="inline-block rounded-full bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-800 ring-1 ring-inset ring-violet-200">{t.users.testBadge}</span>
);

const PER_PAGE = [25, 50, 100];

const UserManagementView: React.FC<UserManagementProps> = ({ users, setUsers, state = 'ready', onRetry, onOpenUser, includeTest = true }) => {
  const toast = useToast();
  // The Overview's "include test accounts" choice is the default here too.
  const [filters, setFilters] = useState<UserFilters>({ ...DEFAULT_FILTERS, test: includeTest ? 'SHOW' : 'HIDE' });
  const [sort, setSort] = useState<SortKey>('newest');
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(25);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [erasingUser, setErasingUser] = useState<User | null>(null);
  const [deciding, setDeciding] = useState<{ user: User; decision: 'approve' | 'reject' } | null>(null);
  const [form, setForm] = useState<{ name: string; bio: string; status: UserStatus; isTest: boolean }>({
    name: '', bio: '', status: UserStatus.ACTIVE, isTest: false,
  });
  const [saveError, setSaveError] = useState('');

  useEffect(() => { setFilters(f => ({ ...f, test: includeTest ? 'SHOW' : 'HIDE' })); }, [includeTest]);
  useEffect(() => { setPage(1); }, [filters, sort, perPage]);

  const matching = useMemo(() => sortUsers(filterUsers(users, filters), sort), [users, filters, sort]);
  const view = paginate(matching, page, perPage);
  const pendingCount = users.filter(u => u.status === UserStatus.PENDING_APPROVAL).length;
  const roles = Array.from(new Set(users.map(u => roleKey(u.role)))).sort();
  const setF = (patch: Partial<UserFilters>) => setFilters(f => ({ ...f, ...patch }));

  const decide = async (reason: string): Promise<boolean> => {
    if (!deciding) return false;
    const { user, decision } = deciding;
    const ok = await apiService.decideHelper(user.id, decision, reason);
    if (!ok) return false;
    setUsers(prev => prev.map(u => u.id !== user.id ? u
      : decision === 'approve' ? { ...u, status: UserStatus.ACTIVE }
      : { ...u, status: UserStatus.ACTIVE, role: 'Customer' as any }));
    toast(decision === 'approve' ? t.toast.approved(user.name) : t.toast.rejected(user.name));
    setDeciding(null);
    return true;
  };

  const exportCsv = async () => {
    const csv = usersToCsv(matching);
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `helpado-users-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    await apiService.logUserExport(matching.length, { ...filters, sort });
    toast(t.toast.exported(matching.length));
  };

  const openManage = (user: User) => {
    setSaveError('');
    setEditingUser(user);
    setForm({ name: user.name || '', bio: user.bio || '', status: user.status, isTest: !!user.isTest });
  };

  // Each field goes to the endpoint that actually stores it.
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    const u = editingUser;
    const results: boolean[] = [];
    const patch: Partial<User> = {};
    if (form.name !== (u.name || '') || form.bio !== (u.bio || '')) {
      const ok = await apiService.updateUser(u.id, { name: form.name, bio: form.bio });
      results.push(ok);
      if (ok) Object.assign(patch, { name: form.name, bio: form.bio });
    }
    if (form.status !== u.status) {
      const ok = await apiService.updateUserStatus(u.id, form.status);
      results.push(ok);
      if (ok) patch.status = form.status;
    }
    if (form.isTest !== !!u.isTest) {
      const ok = await apiService.setTestFlag(u.id, form.isTest);
      results.push(ok);
      if (ok) patch.isTest = form.isTest;
    }
    setUsers(prev => prev.map(x => (x.id === u.id ? { ...x, ...patch } : x)));
    if (results.every(Boolean)) { setEditingUser(null); if (results.length) toast(t.toast.saved); }
    else setSaveError(t.manage.saveFailed);
  };

  const handleErase = async (typedEmail: string): Promise<boolean> => {
    if (!erasingUser) return false;
    const ok = await apiService.eraseUser(erasingUser.id, typedEmail);
    if (ok) {
      const id = erasingUser.id;
      setUsers(prev => prev.map(u => (u.id === id ? { ...u, email: '', bio: '', avatar: '', status: UserStatus.DELETED } : u)));
      setErasingUser(null);
      setEditingUser(null);
      toast(t.toast.erased);
    }
    return ok;
  };

  const actions = (user: User) => (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {user.status === UserStatus.PENDING_APPROVAL && (
        <>
          <button onClick={() => setDeciding({ user, decision: 'reject' })} className={btn.secondary}>{t.users.reject}</button>
          <button onClick={() => setDeciding({ user, decision: 'approve' })} className={btn.primary}>{t.users.approve}</button>
        </>
      )}
      {onOpenUser && (
        <button onClick={() => onOpenUser(user.id)} className={btn.ghost} aria-label={t.drawer.open(displayName(user))}>{t.users.details}</button>
      )}
      {user.status !== UserStatus.DELETED && (
        <button onClick={() => openManage(user)} className={`${btn.ghost} gap-1.5`}>
          <ICONS.Settings className="h-4 w-4" aria-hidden="true" />
          <span>{t.users.manage}</span>
        </button>
      )}
    </div>
  );

  const identity = (user: User) => (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar name={displayName(user)} src={user.avatar} />
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-slate-900" title={displayName(user)}>{displayName(user)}</p>
        {user.email && <p className="truncate text-xs text-slate-600" title={user.email}>{user.email}</p>}
      </div>
    </div>
  );

  const testCount = users.filter(u => u.isTest && u.status !== UserStatus.DELETED).length;

  const activity = (user: User) => (
    <div className="space-y-1">
      {user.createdAt && <p className="text-xs text-slate-600">{t.users.joined} {fmtDate(user.createdAt)}</p>}
      {user.bio && <p className="line-clamp-2 text-xs text-slate-600" title={user.bio}>{user.bio}</p>}
    </div>
  );

  const select = `rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 ${btn.focus}`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <div role="tablist" aria-label={t.nav.users} className="flex rounded-lg border border-slate-300 bg-white p-0.5">
          <button role="tab" aria-selected={!filters.pendingOnly} onClick={() => setF({ pendingOnly: false })}
                  className={`rounded-md px-3.5 py-1.5 text-sm font-semibold ${btn.focus} ${!filters.pendingOnly ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-50'}`}>
            {t.users.allTab}
          </button>
          <button role="tab" aria-selected={filters.pendingOnly} onClick={() => setF({ pendingOnly: true })}
                  aria-label={pendingCount ? `${t.users.pendingTab} (${pendingCount})` : t.users.pendingTab}
                  className={`flex items-center gap-2 rounded-md px-3.5 py-1.5 text-sm font-semibold ${btn.focus} ${filters.pendingOnly ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-50'}`}>
            <span>{t.users.pendingTab}</span>
            {pendingCount > 0 && <span aria-hidden="true" className="rounded-full bg-red-700 px-1.5 text-xs font-bold text-white">{pendingCount}</span>}
          </button>
        </div>

        <div className="relative min-w-[12rem] flex-1">
          <ICONS.Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden="true" />
          <input type="search" placeholder={t.users.search} aria-label={t.users.search} value={filters.search} onChange={e => setF({ search: e.target.value })}
                 className={`w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm ${btn.focus}`} />
        </div>
        <button onClick={exportCsv} disabled={!matching.length} title={t.users.exportHint} aria-label={t.users.exportCsv} className={btn.secondary}>{t.users.exportCsv}</button>
      </div>

      {/* New dummies would stay invisible behind the default "hide test accounts" filter. */}
      <TestAccountsCard count={testCount} onCreated={() => { setF({ test: 'SHOW' }); onRetry?.(); }} />

      <div className="flex flex-wrap items-center gap-2">
        <select aria-label={t.users.filterStatus} className={select} value={filters.status} onChange={e => setF({ status: e.target.value as StatusFilter })}>
          <option value="ALL_BUT_DELETED">{t.users.statusAllButDeleted}</option>
          <option value="ALL">{t.users.statusAll}</option>
          {[...SETTABLE_STATUSES, UserStatus.DELETED].map(s => <option key={s} value={s}>{t.status[s] || s}</option>)}
        </select>
        <select aria-label={t.users.filterRole} className={select} value={filters.role} onChange={e => setF({ role: e.target.value })}>
          <option value="ALL">{t.users.roleAll}</option>
          {roles.map(r => <option key={r} value={r}>{t.role[r] || r}</option>)}
        </select>
        <select aria-label={t.users.filterTest} className={select} value={filters.test} onChange={e => setF({ test: e.target.value as TestFilter })}>
          <option value="SHOW">{t.users.filterTest}: {t.users.testShow}</option>
          <option value="HIDE">{t.users.filterTest}: {t.users.testHide}</option>
          <option value="ONLY">{t.users.testOnly}</option>
        </select>
        <select aria-label={t.users.sortBy} className={select} value={sort} onChange={e => setSort(e.target.value as SortKey)}>
          {SORT_KEYS.map(k => <option key={k} value={k}>{t.users.sort[k]}</option>)}
        </select>
        <p className="ml-auto text-sm text-slate-600" aria-live="polite">{t.users.count(matching.length, users.length)}</p>
      </div>

      {state === 'loading' ? <SkeletonRows rows={6} /> : state === 'error' ? <ErrorState onRetry={() => onRetry?.()} /> : (
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {/* Table from lg (1024px) up; cards below, so ~780px gets cards. */}
        <table className="hidden w-full table-fixed text-left lg:table">
          <thead className="border-b border-slate-200 bg-slate-50">
            <tr>
              <th scope="col" className="w-[32%] px-5 py-3 text-xs font-semibold uppercase tracking-wide text-slate-600">{t.users.colUser}</th>
              <th scope="col" className="w-[16%] px-5 py-3 text-xs font-semibold uppercase tracking-wide text-slate-600">{t.users.colRole}</th>
              <th scope="col" className="px-5 py-3 text-xs font-semibold uppercase tracking-wide text-slate-600">{t.users.colActivity}</th>
              <th scope="col" className="w-[30%] px-5 py-3 text-right text-xs font-semibold uppercase tracking-wide text-slate-600">{t.users.colActions}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {view.rows.map(user => (
              <tr key={user.id} data-testid="user-row" className="hover:bg-slate-50/60">
                <td className="px-5 py-3">{identity(user)}</td>
                <td className="px-5 py-3">
                  <div className="flex flex-col items-start gap-1">
                    <span className="text-xs font-semibold text-slate-700">{t.role[roleKey(user.role)] || user.role}</span>
                    <StatusPill status={user.status} />
                    {user.isTest && <TestBadge />}
                  </div>
                </td>
                <td className="px-5 py-3">{activity(user)}</td>
                <td className="px-5 py-3">{actions(user)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Cards below lg: two columns from sm so ~780px uses the width. */}
        <ul className="grid grid-cols-1 gap-px bg-slate-100 sm:grid-cols-2 lg:hidden">
          {view.rows.map(user => (
            <li key={user.id} className="flex flex-col gap-3 bg-white p-4" data-testid="user-card">
              {identity(user)}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-700">{t.role[roleKey(user.role)] || user.role}</span>
                <StatusPill status={user.status} />
                {user.isTest && <TestBadge />}
              </div>
              {activity(user)}
              {actions(user)}
            </li>
          ))}
        </ul>

        {matching.length === 0 && (
          <div className="p-6">
            <EmptyState title={users.length ? t.users.noMatches : t.users.noUsers} icon={<ICONS.Users className="h-10 w-10" />}
              action={users.length ? <button onClick={() => setFilters(DEFAULT_FILTERS)} className={btn.secondary}>{t.users.clearFilters}</button> : undefined} />
          </div>
        )}

        {matching.length > 0 && (
          <nav aria-label={t.common.page(view.page, view.pages)} className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-5 py-3">
            <label className="flex items-center gap-2 text-sm text-slate-700">
              {t.users.perPage}
              <select className={select} value={perPage} onChange={e => setPerPage(Number(e.target.value))}>
                {PER_PAGE.map(n => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <div className="flex items-center gap-2">
              <button className={btn.secondary} disabled={view.page <= 1} onClick={() => setPage(view.page - 1)}>{t.common.prev}</button>
              <span className="text-sm text-slate-700" data-testid="page-indicator">{t.common.page(view.page, view.pages)}</span>
              <button className={btn.secondary} disabled={view.page >= view.pages} onClick={() => setPage(view.page + 1)}>{t.common.next}</button>
            </div>
          </nav>
        )}
      </div>
      )}

      {editingUser && (
        <Dialog title={t.manage.title} onClose={() => setEditingUser(null)}>
          <form onSubmit={handleSave} className="space-y-5">
            <div className="flex min-w-0 items-center gap-3">
              <Avatar name={editingUser.name} src={editingUser.avatar} />
              <p className="truncate text-xs text-slate-600">{editingUser.id}</p>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="text-sm font-medium text-slate-700">{t.manage.name}</span>
                <input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })}
                       className={`w-full rounded-lg border border-slate-300 px-3 py-2 ${btn.focus}`} />
              </label>
              <div className="space-y-1">
                <span className="text-sm font-medium text-slate-700">{t.manage.email}</span>
                <p className="truncate rounded-lg bg-slate-50 px-3 py-2 text-slate-800">{editingUser.email}</p>
                <p className="text-xs text-slate-600">{t.manage.emailHint}</p>
              </div>
              <div className="space-y-1">
                <span className="text-sm font-medium text-slate-700">{t.manage.role}</span>
                <p className="rounded-lg bg-slate-50 px-3 py-2 text-slate-800">{t.role[editingUser.role] || editingUser.role}</p>
                <p className="text-xs text-slate-600">{t.manage.roleHint}</p>
              </div>
              <label className="block space-y-1">
                <span className="text-sm font-medium text-slate-700">{t.manage.status}</span>
                <select value={form.status} onChange={e => setForm({ ...form, status: e.target.value as UserStatus })}
                        className={`w-full rounded-lg border border-slate-300 bg-white px-3 py-2 ${btn.focus}`}>
                  {SETTABLE_STATUSES.map(s => <option key={s} value={s}>{t.status[s] || s}</option>)}
                </select>
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-sm font-medium text-slate-700">{t.manage.bio}</span>
              <textarea value={form.bio} onChange={e => setForm({ ...form, bio: e.target.value })}
                        className={`h-24 w-full rounded-lg border border-slate-300 px-3 py-2 ${btn.focus}`} />
            </label>
            <label className="flex items-center gap-3">
              <input type="checkbox" checked={form.isTest} onChange={e => setForm({ ...form, isTest: e.target.checked })} className={`h-4 w-4 accent-[#2F855A] ${btn.focus}`} />
              <span className="text-sm text-slate-800">{t.manage.testAccount}</span>
            </label>
            {saveError && <p role="alert" className="text-sm font-semibold text-red-700">{saveError}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditingUser(null)} className={btn.secondary}>{t.manage.cancel}</button>
              <button type="submit" className={btn.primary}>{t.manage.save}</button>
            </div>
            <div className="space-y-2 rounded-xl border border-red-200 bg-red-50 p-4">
              <p className="text-sm font-bold text-red-800">{t.manage.dangerZone}</p>
              <p className="text-sm text-red-800">{t.manage.dangerText}</p>
              <button type="button" onClick={() => setErasingUser(editingUser)} className={btn.danger}>{t.manage.deleteButton}</button>
            </div>
          </form>
        </Dialog>
      )}

      {erasingUser && (
        <EraseUserDialog user={erasingUser} onConfirm={handleErase} onCancel={() => setErasingUser(null)} />
      )}

      {deciding && (
        <HelperDecisionDialog user={deciding.user} decision={deciding.decision} onConfirm={decide} onCancel={() => setDeciding(null)} />
      )}
    </div>
  );
};

export default UserManagementView;
