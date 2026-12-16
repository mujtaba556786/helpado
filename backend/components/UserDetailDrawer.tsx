import React, { useCallback, useEffect, useState } from 'react';
import { UserDetail } from '../types';
import { apiService } from '../services/api';
import { t, fmtDate } from '../i18n';
import Avatar from './Avatar';
import { StatusPill } from './UserManagement';
import { Dialog, ErrorState, Skeleton } from './ui';

/**
 * Everything the admin needs to judge one account: profile, bookings, reviews,
 * reports and the admin history. No chat content (that is only reachable
 * through a report in Trust & Safety).
 */
const UserDetailDrawer: React.FC<{ userId: string; onClose: () => void }> = ({ userId, onClose }) => {
  const [data, setData] = useState<UserDetail | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');

  const load = useCallback(async () => {
    setState('loading');
    const d = await apiService.getUserDetail(userId);
    setData(d);
    setState(d ? 'ready' : 'error');
  }, [userId]);
  useEffect(() => { load(); }, [load]);

  const p = data?.profile;
  const deleted = p?.status === 'Deleted';
  const name = deleted ? t.users.deletedUser : (p?.name || t.common.unknown);

  return (
    <Dialog side title={t.drawer.title} onClose={onClose}>
      {state === 'loading' && <div className="space-y-4" role="status" aria-label={t.common.loading}>
        <Skeleton className="h-14 w-full" /><Skeleton className="h-24 w-full" /><Skeleton className="h-24 w-full" />
      </div>}
      {state === 'error' && <ErrorState onRetry={load} />}
      {state === 'ready' && data && p && (
        <div className="space-y-7" data-testid="user-detail">
          <section aria-labelledby="d-profile">
            <h3 id="d-profile" className="sr-only">{t.drawer.profile}</h3>
            <div className="flex items-center gap-3">
              <Avatar name={name} src={p.avatar || undefined} />
              <div className="min-w-0">
                <p className="truncate text-base font-bold text-slate-900">{name}</p>
                {p.email && <p className="truncate text-sm text-slate-600">{p.email}</p>}
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">{t.role[p.role] || p.role}</span>
              <StatusPill status={p.status} />
              {p.isTest && <span className="rounded-full bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-800 ring-1 ring-inset ring-violet-200">{t.users.testBadge}</span>}
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              <Fact label={t.drawer.lastSeen} value={fmtDate(p.created_at)} />
              <Fact label={t.drawer.city} value={[p.city, p.country].filter(Boolean).join(', ') || t.common.none} />
              <Fact label={t.drawer.categories} value={p.service_categories && p.service_categories !== 'None' ? p.service_categories.split(',').join(', ') : t.common.none} />
              <Fact label={t.drawer.trustScore} value={p.trust_score ?? t.common.none} />
            </dl>
            {p.bio && <p className="mt-3 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{p.bio}</p>}
          </section>

          <Section title={t.drawer.bookings} count={data.bookings.length} empty={t.drawer.noBookings}>
            {data.bookings.map(b => (
              <li key={b.id} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900" title={b.service}>{b.service}</p>
                  <p className="truncate text-xs text-slate-600">
                    {b.role === 'customer' ? `${t.drawer.asCustomer} · ${b.provider_name || t.common.unknown}` : `${t.drawer.asHelper} · ${b.customer_name || t.common.unknown}`}
                    {' · '}{fmtDate(b.created_at)}
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">{t.bookings.status[b.status] || b.status}</span>
              </li>
            ))}
          </Section>

          <Section title={t.drawer.reviews} count={data.reviews.length} empty={t.drawer.noReviews}>
            {data.reviews.map(r => (
              <li key={r.id} className="py-2">
                <p className="text-sm text-slate-900">
                  <span aria-label={t.reviews.stars(r.stars)} className="font-semibold text-amber-700">{'★'.repeat(r.stars)}{'☆'.repeat(5 - r.stars)}</span>
                  <span className="ml-2 text-xs text-slate-600">
                    {r.direction === 'given' ? `${t.drawer.given} → ${r.provider_name || t.common.unknown}` : `${t.drawer.received} ← ${r.author_name || t.common.unknown}`}
                    {' · '}{t.reviews.status[cap(r.status)] || r.status}{' · '}{fmtDate(r.created_at)}
                  </span>
                </p>
                {r.comment && <p className="mt-1 line-clamp-3 text-sm text-slate-700" title={r.comment}>{r.comment}</p>}
              </li>
            ))}
          </Section>

          <Section title={t.drawer.reports} count={data.reports.length} empty={t.drawer.noReports}>
            {data.reports.map(r => (
              <li key={r.id} className="py-2">
                <p className="text-sm text-slate-900">
                  <span className="font-semibold">{t.trust.category[r.category] || r.category}</span>
                  <span className="ml-2 text-xs text-slate-600">
                    {r.direction === 'against' ? `${t.drawer.against} · ${r.reporter_name || t.common.unknown}` : `${t.drawer.by} → ${r.reported_name || t.common.unknown}`}
                    {' · '}{t.trust.filter[r.status] || r.status}{' · '}{fmtDate(r.created_at)}
                  </span>
                </p>
                {r.description && <p className="mt-1 line-clamp-3 text-sm text-slate-700" title={r.description}>{r.description}</p>}
              </li>
            ))}
          </Section>

          <Section title={t.drawer.history} count={data.history.length} empty={t.drawer.noHistory}>
            {data.history.map(h => (
              <li key={h.id} className="py-2 text-sm">
                <p className="font-semibold text-slate-900">{t.audit.actions[h.action] || h.action}</p>
                <p className="text-xs text-slate-600">
                  {fmtDate(h.created_at, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                  {h.details?.reason ? ` · „${h.details.reason}“` : h.details?.status ? ` · ${t.status[h.details.status] || h.details.status}` : ''}
                </p>
              </li>
            ))}
          </Section>
        </div>
      )}
    </Dialog>
  );
};

const cap = (s: string) => s ? s[0].toUpperCase() + s.slice(1) : s;

const Fact: React.FC<{ label: string; value: React.ReactNode }> = ({ label, value }) => (
  <div className="min-w-0"><dt className="text-xs text-slate-600">{label}</dt><dd className="truncate text-slate-900">{value}</dd></div>
);

const Section: React.FC<{ title: string; count: number; empty: string; children: React.ReactNode }> = ({ title, count, empty, children }) => {
  const id = `d-${title.replace(/\W+/g, '-').toLowerCase()}`;
  return (
    <section aria-labelledby={id}>
      <h3 id={id} className="mb-1 text-sm font-bold uppercase tracking-wide text-slate-700">{title} <span className="font-normal text-slate-600">({count})</span></h3>
      {count === 0 ? <p className="text-sm text-slate-600">{empty}</p> : <ul className="divide-y divide-slate-100">{children}</ul>}
    </section>
  );
};

export default UserDetailDrawer;
