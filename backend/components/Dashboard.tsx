import React, { useCallback, useEffect, useState } from 'react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { Booking, Overview } from '../types';
import { apiService } from '../services/api';
import { t, fmtDate } from '../i18n';
import { trendLabel, pointsLabel, trendTone, TONE_CLASS, ratingLabel, pctLabel, readPeriod, writePeriod, Tone } from './kpi';
import { Skeleton, ErrorState, EmptyState, btn } from './ui';

interface DashboardProps {
  bookings: Booking[];
  includeTest: boolean;
  onIncludeTestChange: (v: boolean) => void;
  onOpenUser: (userId: string) => void;
  onGoBookings: () => void;
}

const DashboardView: React.FC<DashboardProps> = ({ bookings, includeTest, onIncludeTestChange, onOpenUser, onGoBookings }) => {
  const [period, setPeriod] = useState<7 | 30>(readPeriod());
  const [data, setData] = useState<Overview | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');

  const load = useCallback(async () => {
    setState('loading');
    const o = await apiService.getOverview(period, includeTest);
    setData(o);
    setState(o ? 'ready' : 'error');
  }, [period, includeTest]);
  useEffect(() => { load(); }, [load]);

  const choosePeriod = (p: 7 | 30) => { setPeriod(p); writePeriod(p); };
  const vs = t.dashboard.vsPrevious(period);
  const recent = bookings.slice(0, 6);

  return (
    <div className="space-y-6">
      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="radiogroup" aria-label={t.dashboard.period} className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
          {([7, 30] as const).map(p => (
            <button key={p} role="radio" aria-checked={period === p} onClick={() => choosePeriod(p)}
              className={`rounded-md px-3.5 py-1.5 text-sm font-semibold ${btn.focus} ${period === p ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-50'}`}>
              {t.dashboard.days(p)}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
          <input type="checkbox" checked={includeTest} onChange={e => onIncludeTestChange(e.target.checked)}
            className={`h-4 w-4 accent-[#2F855A] ${btn.focus}`} />
          {t.dashboard.includeTest}
        </label>
      </div>

      {state === 'error' && <ErrorState onRetry={load} />}

      {state !== 'error' && (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(13.5rem,1fr))] gap-4" aria-busy={state === 'loading'}>
          {state === 'loading' || !data ? Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="rounded-2xl border border-slate-200 bg-white p-5"><Skeleton className="mb-3 h-3 w-24" /><Skeleton className="h-7 w-16" /></div>
          )) : (<>
            <Kpi label={t.dashboard.totalUsers} value={data.totalUsers} sub={t.dashboard.totalUsersHint} />
            <Kpi label={t.dashboard.newCustomers} value={data.signups.customers.value} badge={trendLabel(data.signups.customers.trend)} tone={trendTone(data.signups.customers.trend)} sub={vs} />
            <Kpi label={t.dashboard.newHelpers} value={data.signups.helpers.value} badge={trendLabel(data.signups.helpers.trend)} tone={trendTone(data.signups.helpers.trend)} sub={vs} />
            <Kpi label={t.dashboard.helpersPending} value={data.helpersPending} tone={data.helpersPending > 0 ? 'bad' : 'neutral'} />
            <Kpi label={t.dashboard.bookingsCreated} value={data.bookings.created.value} badge={trendLabel(data.bookings.created.trend)} tone={trendTone(data.bookings.created.trend)} sub={vs} />
            <Kpi label={t.dashboard.bookingsCompleted} value={data.bookings.completed.value} badge={trendLabel(data.bookings.completed.trend)} tone={trendTone(data.bookings.completed.trend)} sub={vs} />
            <Kpi label={t.dashboard.bookingsCancelled} value={data.bookings.cancelled.value} badge={trendLabel(data.bookings.cancelled.trend)} tone={trendTone(data.bookings.cancelled.trend)} sub={vs} />
            <Kpi label={t.dashboard.conversion} value={pctLabel(data.conversion.rate)} badge={pointsLabel(data.conversion.trend, t.dashboard.points)} tone={trendTone(data.conversion.trend)}
              sub={t.dashboard.conversionHint(data.conversion.booked, data.conversion.conversations)} />
            <Kpi label={t.dashboard.openReports} value={data.reports.open} badge={trendLabel(data.reports.new.trend)} tone={trendTone(data.reports.new.trend)}
              sub={t.dashboard.newReports(data.reports.new.value)} />
            {(() => { const r = ratingLabel(data.rating.average, data.rating.count, t.dashboard.reviews);
              return <Kpi label={t.dashboard.rating} value={r.sub ? `${r.value} · ${r.sub}` : r.value} sub={r.sub ? undefined : t.dashboard.noReviews} testId="kpi-rating" />; })()}
          </>)}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {/* Messages per day */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 xl:col-span-2" aria-labelledby="msg-title">
          <h3 id="msg-title" className="text-base font-bold text-slate-900">{t.dashboard.messagesTitle}</h3>
          <p className="mb-4 text-sm text-slate-600">{t.dashboard.messagesHint}</p>
          {state === 'loading' ? <Skeleton className="h-56 w-full" /> :
           !data || data.messagesTotal === 0 ? (
            <div className="flex h-56 items-center justify-center rounded-xl border border-dashed border-slate-300 text-sm font-medium text-slate-600" data-testid="messages-empty">
              {t.dashboard.messagesEmpty}
            </div>
          ) : (
            <div className="h-56 w-full" role="img" aria-label={`${t.dashboard.messagesTitle}: ${data.messagesTotal}`}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.messagesPerDay.map(d => ({ ...d, label: fmtDate(d.day, { day: 'numeric', month: 'short' }) }))}>
                  <defs>
                    <linearGradient id="msgFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2F855A" stopOpacity={0.18} />
                      <stop offset="95%" stopColor="#2F855A" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: '#475569', fontSize: 12 }} minTickGap={16} />
                  <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: '#475569', fontSize: 12 }} width={32} />
                  <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0' }} />
                  <Area type="monotone" dataKey="value" name={t.dashboard.messagesTitle} stroke="#2F855A" strokeWidth={2.5} fill="url(#msgFill)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* Recent bookings (rows open the customer's detail drawer, never a chat) */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5" aria-labelledby="recent-title">
          <h3 id="recent-title" className="mb-3 text-base font-bold text-slate-900">{t.dashboard.recentBookings}</h3>
          {recent.length === 0 ? <EmptyState title={t.dashboard.recentEmpty} /> : (
            <ul className="divide-y divide-slate-100" data-testid="recent-bookings">
              {recent.map(b => {
                const status = t.bookings.status[String(b.status).toLowerCase()] || b.status;
                return (
                  <li key={b.id}>
                    <button onClick={() => onOpenUser(b.customerId)} aria-label={t.drawer.open(b.customerName)}
                      className={`flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left hover:bg-slate-50 ${btn.focus}`}>
                      <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-sm font-bold text-emerald-800">
                        {(b.serviceName || '?')[0].toUpperCase()}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-slate-900" title={`${b.customerName} → ${b.providerName}`}>
                          {b.customerName} <span className="text-slate-500">→</span> {b.providerName}
                        </span>
                        <span className="mt-0.5 flex min-w-0 items-center gap-1.5">
                          <span className="truncate rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700" title={b.serviceName}>{b.serviceName}</span>
                          <span className="shrink-0 text-xs text-slate-600">{fmtDate(b.createdAt || b.date, { day: 'numeric', month: 'short' })}</span>
                        </span>
                      </span>
                      <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">{status}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <button onClick={onGoBookings} className={`mt-3 w-full ${btn.ghost}`}>{t.dashboard.viewAllBookings}</button>
        </section>
      </div>
    </div>
  );
};

const Kpi: React.FC<{ label: string; value: number | string; badge?: string; tone?: Tone; sub?: string; testId?: string }> = ({ label, value, badge, tone = 'neutral', sub, testId }) => (
  <div className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-5" data-testid={testId || 'kpi'}>
    <div className="flex items-start justify-between gap-2">
      <p className="text-sm font-medium text-slate-600">{label}</p>
      {badge !== undefined && (
        <span data-tone={tone} className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ring-1 ring-inset ${TONE_CLASS[tone]}`}>
          {badge}
        </span>
      )}
    </div>
    <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">{typeof value === 'number' ? value.toLocaleString(t.common.dateLocale) : value}</p>
    {sub && <p className="mt-1 text-xs text-slate-600">{sub}</p>}
  </div>
);

export default DashboardView;
