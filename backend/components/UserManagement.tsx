import React, { useState } from 'react';
import { User, UserStatus } from '../types';
import { ICONS } from '../constants';
import { apiService } from '../services/api';
import { t } from '../i18n';
import Avatar from './Avatar';
import EraseUserDialog from './EraseUserDialog';
import { DEFAULT_FILTERS, UserFilters, filterUsers, SETTABLE_STATUSES, StatusFilter, TestFilter } from './userFilters';

interface UserManagementProps {
  users: User[];
  setUsers: React.Dispatch<React.SetStateAction<User[]>>;
}

const STATUS_STYLE: Record<string, string> = {
  [UserStatus.ACTIVE]: 'bg-green-100 text-green-700',
  [UserStatus.PENDING_APPROVAL]: 'bg-amber-100 text-amber-700',
  [UserStatus.SUSPENDED]: 'bg-orange-100 text-orange-700',
  [UserStatus.BLOCKED]: 'bg-red-100 text-red-700',
  [UserStatus.DELETED]: 'bg-slate-200 text-slate-600',
};

// An erased account keeps a stored placeholder name; the panel shows its own label.
const displayName = (u: User) => (u.status === UserStatus.DELETED ? t.users.deletedUser : u.name);
const formatDate = (iso?: string) => {
  const d = iso ? new Date(iso) : null;
  return d && !isNaN(d.getTime()) ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
};

const StatusPill: React.FC<{ status: string }> = ({ status }) => (
  <span className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${STATUS_STYLE[status] || 'bg-slate-100 text-slate-600'}`}>
    {t.status[status] || status}
  </span>
);

const TestBadge: React.FC = () => (
  <span className="inline-block rounded-full bg-violet-100 px-2.5 py-0.5 text-[10px] font-bold uppercase text-violet-700">{t.users.testBadge}</span>
);

const UserManagementView: React.FC<UserManagementProps> = ({ users, setUsers }) => {
  const [filters, setFilters] = useState<UserFilters>(DEFAULT_FILTERS);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [erasingUser, setErasingUser] = useState<User | null>(null);
  const [form, setForm] = useState<{ name: string; bio: string; status: UserStatus; isTest: boolean }>({
    name: '', bio: '', status: UserStatus.ACTIVE, isTest: false,
  });
  const [saveError, setSaveError] = useState('');

  const shown = filterUsers(users, filters);
  const pendingCount = users.filter(u => u.status === UserStatus.PENDING_APPROVAL).length;
  const roles = Array.from(new Set(users.map(u => String(u.role)))).sort();
  const setF = (patch: Partial<UserFilters>) => setFilters(f => ({ ...f, ...patch }));

  const handleApprove = async (id: string) => {
    if (await apiService.approveUser(id)) {
      setUsers(prev => prev.map(u => (u.id === id ? { ...u, status: UserStatus.ACTIVE } : u)));
    }
  };

  const handleReject = async (id: string) => {
    if (await apiService.updateUserStatus(id, UserStatus.BLOCKED)) {
      setUsers(prev => prev.map(u => (u.id === id ? { ...u, status: UserStatus.BLOCKED } : u)));
    }
  };

  const openManage = (user: User) => {
    setSaveError('');
    setEditingUser(user);
    setForm({ name: user.name || '', bio: user.bio || '', status: user.status, isTest: !!user.isTest });
  };

  // Each field goes to the endpoint that actually stores it; the old form sent
  // role/email/status to PUT /users/:id, which silently ignored them.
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
    if (results.every(Boolean)) setEditingUser(null);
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
    }
    return ok;
  };

  const actions = (user: User) => (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {user.status === UserStatus.PENDING_APPROVAL && (
        <>
          <button onClick={() => handleReject(user.id)} className="rounded-xl bg-slate-100 px-3 py-2 text-[10px] font-black uppercase text-slate-600 hover:bg-red-50 hover:text-red-600">{t.users.reject}</button>
          <button onClick={() => handleApprove(user.id)} className="rounded-xl bg-emerald-600 px-3 py-2 text-[10px] font-black uppercase text-white hover:bg-emerald-700">{t.users.approve}</button>
        </>
      )}
      {user.status !== UserStatus.DELETED && (
        <button onClick={() => openManage(user)} title={t.users.manage}
                className="flex items-center gap-2 rounded-xl bg-slate-100 px-3 py-2 text-indigo-600 hover:bg-indigo-600 hover:text-white">
          <ICONS.Settings className="h-4 w-4" />
          <span className="text-[10px] font-black uppercase tracking-widest">{t.users.manage}</span>
        </button>
      )}
    </div>
  );

  const identity = (user: User) => (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar name={displayName(user)} src={user.avatar} />
      <div className="min-w-0">
        <p className="truncate text-sm font-black text-slate-900">{displayName(user)}</p>
        {user.email && <p className="truncate text-xs text-slate-400">{user.email}</p>}
      </div>
    </div>
  );

  // Activity: facts only. No "bio not configured" placeholder when there is none.
  const activity = (user: User) => (
    <div className="space-y-1">
      {user.createdAt && <p className="text-xs text-slate-500">{t.users.joined} {formatDate(user.createdAt)}</p>}
      {user.bio && <p className="line-clamp-2 text-xs italic text-slate-500">{user.bio}</p>}
    </div>
  );

  const select = 'rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 outline-none focus:ring-2 focus:ring-[#4FB584]';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex rounded-2xl bg-slate-200 p-1">
          <button onClick={() => setF({ pendingOnly: false })}
                  className={`rounded-xl px-4 py-2 text-xs font-black uppercase tracking-widest ${!filters.pendingOnly ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500'}`}>
            {t.users.allTab}
          </button>
          <button onClick={() => setF({ pendingOnly: true })}
                  className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-black uppercase tracking-widest ${filters.pendingOnly ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500'}`}>
            <span>{t.users.pendingTab}</span>
            {pendingCount > 0 && <span className="flex h-5 w-5 items-center justify-center rounded-full bg-red-500 text-[10px] text-white">{pendingCount}</span>}
          </button>
        </div>

        <div className="relative min-w-[12rem] flex-1">
          <ICONS.Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input placeholder={t.users.search} aria-label={t.users.search} value={filters.search} onChange={e => setF({ search: e.target.value })}
                 className="w-full rounded-2xl border border-slate-200 bg-white py-2 pl-9 pr-4 outline-none focus:ring-2 focus:ring-[#4FB584]" />
        </div>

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
      </div>

      <p className="text-xs font-bold text-slate-400">{t.users.count(shown.length, users.length)}</p>

      <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        {/* Table from md up; Activity only from lg, so ~780px fits without scrolling. */}
        <table className="hidden w-full table-fixed text-left md:table">
          <thead className="border-b border-slate-200 bg-slate-50">
            <tr>
              <th className="w-[45%] px-5 py-4 text-[10px] font-black uppercase tracking-widest text-slate-500 lg:w-[34%]">{t.users.colUser}</th>
              <th className="w-[20%] px-5 py-4 text-[10px] font-black uppercase tracking-widest text-slate-500 lg:w-[16%]">{t.users.colRole}</th>
              <th className="hidden px-5 py-4 text-[10px] font-black uppercase tracking-widest text-slate-500 lg:table-cell">{t.users.colActivity}</th>
              <th className="w-[35%] px-5 py-4 text-right text-[10px] font-black uppercase tracking-widest text-slate-500 lg:w-[26%]">{t.users.colActions}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {shown.map(user => (
              <tr key={user.id} data-testid="user-row" className="hover:bg-slate-50/50">
                <td className="px-5 py-4">{identity(user)}</td>
                <td className="px-5 py-4">
                  <div className="flex flex-col items-start gap-1">
                    <span className="text-[10px] font-black uppercase text-indigo-600">{t.role[user.role] || user.role}</span>
                    <StatusPill status={user.status} />
                    {user.isTest && <TestBadge />}
                  </div>
                </td>
                <td className="hidden px-5 py-4 lg:table-cell">{activity(user)}</td>
                <td className="px-5 py-4">{actions(user)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Cards below md. */}
        <ul className="divide-y divide-slate-100 md:hidden">
          {shown.map(user => (
            <li key={user.id} className="space-y-3 p-4">
              {identity(user)}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-black uppercase text-indigo-600">{t.role[user.role] || user.role}</span>
                <StatusPill status={user.status} />
                {user.isTest && <TestBadge />}
              </div>
              {activity(user)}
              {actions(user)}
            </li>
          ))}
        </ul>

        {shown.length === 0 && (
          <div className="p-16 text-center">
            <ICONS.Users className="mx-auto mb-4 h-12 w-12 text-slate-200" />
            <p className="font-bold text-slate-500">{t.users.noMatches}</p>
            <button onClick={() => setFilters(DEFAULT_FILTERS)} className="mt-4 text-xs font-black uppercase tracking-widest text-indigo-600 hover:underline">{t.users.clearFilters}</button>
          </div>
        )}
      </div>

      {editingUser && (
        <div role="dialog" aria-modal="true" aria-labelledby="manage-title"
             className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-slate-900/60 p-4">
          <div className="w-full max-w-xl overflow-hidden rounded-3xl bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-indigo-600 p-6 text-white">
              <div className="flex min-w-0 items-center gap-3">
                <Avatar name={editingUser.name} src={editingUser.avatar} />
                <div className="min-w-0">
                  <h3 id="manage-title" className="text-xl font-black">{t.manage.title}</h3>
                  <p className="truncate text-xs text-indigo-200">{editingUser.id}</p>
                </div>
              </div>
              <button onClick={() => setEditingUser(null)} aria-label={t.manage.cancel} className="rounded-xl bg-white/10 p-2 hover:bg-white/20">
                <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-5 p-6">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="text-xs font-bold text-slate-500">{t.manage.name}</span>
                  <input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })}
                         className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 font-medium outline-none focus:border-indigo-600" />
                </label>
                <div className="space-y-1">
                  <span className="text-xs font-bold text-slate-500">{t.manage.email}</span>
                  <p className="truncate rounded-2xl bg-slate-50 px-4 py-3 text-slate-700">{editingUser.email}</p>
                  <p className="text-[11px] text-slate-400">{t.manage.emailHint}</p>
                </div>
                <div className="space-y-1">
                  <span className="text-xs font-bold text-slate-500">{t.manage.role}</span>
                  <p className="rounded-2xl bg-slate-50 px-4 py-3 text-slate-700">{t.role[editingUser.role] || editingUser.role}</p>
                  <p className="text-[11px] text-slate-400">{t.manage.roleHint}</p>
                </div>
                <label className="block space-y-1">
                  <span className="text-xs font-bold text-slate-500">{t.manage.status}</span>
                  <select value={form.status} onChange={e => setForm({ ...form, status: e.target.value as UserStatus })}
                          className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 font-medium outline-none focus:border-indigo-600">
                    {SETTABLE_STATUSES.map(s => <option key={s} value={s}>{t.status[s] || s}</option>)}
                  </select>
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-bold text-slate-500">{t.manage.bio}</span>
                <textarea value={form.bio} onChange={e => setForm({ ...form, bio: e.target.value })}
                          className="h-24 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-700 outline-none focus:border-indigo-600" />
              </label>

              <label className="flex items-center gap-3">
                <input type="checkbox" checked={form.isTest} onChange={e => setForm({ ...form, isTest: e.target.checked })} className="h-4 w-4" />
                <span className="text-sm font-medium text-slate-700">{t.manage.testAccount}</span>
              </label>

              {saveError && <p role="alert" className="text-sm font-bold text-rose-600">{saveError}</p>}

              <div className="flex justify-end gap-3">
                <button type="button" onClick={() => setEditingUser(null)} className="rounded-2xl bg-slate-100 px-5 py-3 font-bold text-slate-700 hover:bg-slate-200">{t.manage.cancel}</button>
                <button type="submit" className="rounded-2xl bg-indigo-600 px-5 py-3 font-black text-white hover:bg-indigo-700">{t.manage.save}</button>
              </div>

              <div className="space-y-2 rounded-2xl border border-rose-200 bg-rose-50 p-4">
                <p className="text-sm font-black text-rose-700">{t.manage.dangerZone}</p>
                <p className="text-xs text-rose-700/80">{t.manage.dangerText}</p>
                <button type="button" onClick={() => setErasingUser(editingUser)}
                        className="rounded-xl bg-white px-4 py-2 text-xs font-black text-rose-600 ring-1 ring-rose-200 hover:bg-rose-600 hover:text-white">
                  {t.manage.deleteButton}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {erasingUser && (
        <EraseUserDialog user={erasingUser} onConfirm={handleErase} onCancel={() => setErasingUser(null)} />
      )}
    </div>
  );
};

export default UserManagementView;
