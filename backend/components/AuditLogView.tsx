import React, { useEffect, useState } from 'react';
import { AuditEntry } from '../types';
import { apiService } from '../services/api';
import { t, fmtDate } from '../i18n';
import { EmptyState, ErrorState, SkeletonRows } from './ui';

const fmt = (iso: string) => fmtDate(iso, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

const detailText = (d: AuditEntry['details']) =>
  d ? Object.entries(d).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : String(v)}`).join(' · ') : '';

/** Admin actions on users (who did what, when). Ids only — no personal data. */
const AuditLogView: React.FC = () => {
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = () => { setEntries(null); setFailed(false); apiService.loadAuditLog().then(e => { if (e) setEntries(e); else setFailed(true); }); };
  useEffect(load, []);

  if (failed) return <ErrorState onRetry={load} />;
  if (entries === null) return <SkeletonRows rows={5} />;
  if (entries.length === 0) return <EmptyState title={t.audit.empty} />;
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      {/* Cards below lg (1024px), table above. */}
      <ul className="divide-y divide-slate-100 lg:hidden">
        {entries.map(e => (
          <li key={e.id} className="space-y-1 p-4 text-sm" data-testid="audit-card">
            <p className="font-bold text-slate-800">{t.audit.actions[e.action] || e.action}</p>
            <p className="text-slate-700">{fmt(e.created_at)}</p>
            {e.target_user_id && <p className="break-all font-mono text-xs text-slate-600">{t.audit.target}: {e.target_user_id}</p>}
            {e.details && <p className="break-words text-slate-700">{detailText(e.details)}</p>}
          </li>
        ))}
      </ul>
      <table className="hidden w-full table-fixed text-left text-sm lg:table">
        <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
          <tr>
            <th scope="col" className="w-[28%] px-5 py-3">{t.audit.when}</th>
            <th scope="col" className="w-[24%] px-5 py-3">{t.audit.action}</th>
            <th scope="col" className="w-[24%] px-5 py-3">{t.audit.target}</th>
            <th scope="col" className="px-5 py-3">{t.audit.details}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {entries.map(e => (
            <tr key={e.id} data-testid="audit-row">
              <td className="px-5 py-3 text-slate-700">{fmt(e.created_at)}</td>
              <td className="px-5 py-3 font-bold text-slate-800">{t.audit.actions[e.action] || e.action}</td>
              <td className="truncate px-5 py-3 font-mono text-xs text-slate-600">{e.target_user_id || '—'}</td>
              <td className="truncate px-5 py-3 text-slate-700" title={detailText(e.details)}>{detailText(e.details)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export default AuditLogView;
