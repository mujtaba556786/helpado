import React from 'react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { DashboardStats } from '../types';
import { t } from '../i18n';

interface TrafficPerformanceViewProps {
  stats: DashboardStats;
}

// There are no ads yet. The figures behind this page are bookings, and the
// page now says so instead of calling them impressions and clicks.
const TrafficPerformanceView: React.FC<TrafficPerformanceViewProps> = ({ stats }) => {
  const rate = stats.adImpressions > 0 ? `${((stats.adClicks / stats.adImpressions) * 100).toFixed(1)}%` : '—';

  return (
    <div className="space-y-6">
      <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{t.revenue.note}</p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <MetricCard title={t.revenue.impressions} value={stats.adImpressions.toLocaleString(t.common.dateLocale)} subtitle={t.revenue.impressionsSub} />
        <MetricCard title={t.revenue.rate} value={rate} subtitle={t.revenue.rateSub} />
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5" aria-labelledby="vol-title">
        <h3 id="vol-title" className="mb-4 text-base font-bold text-slate-900">{t.revenue.volume}</h3>
        {stats.engagementData.length === 0 ? (
          <div className="flex h-64 items-center justify-center rounded-xl border border-dashed border-slate-300 text-sm font-medium text-slate-600">{t.revenue.empty}</div>
        ) : (
          <div className="h-64 w-full" role="img" aria-label={t.revenue.volume}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={stats.engagementData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: '#475569', fontSize: 12 }} />
                <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: '#475569', fontSize: 12 }} width={32} />
                <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0' }} />
                <Area type="monotone" dataKey="value" name={t.revenue.impressions} stroke="#2F855A" strokeWidth={2.5} fill="#2F855A" fillOpacity={0.12} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>
    </div>
  );
};

const MetricCard: React.FC<{ title: string; value: string; subtitle: string }> = ({ title, value, subtitle }) => (
  <div className="rounded-2xl border border-slate-200 bg-white p-5">
    <p className="text-sm font-medium text-slate-600">{title}</p>
    <p className="mt-1 text-3xl font-bold tabular-nums text-slate-900">{value}</p>
    <p className="mt-1 text-xs text-slate-600">{subtitle}</p>
  </div>
);

export default TrafficPerformanceView;
