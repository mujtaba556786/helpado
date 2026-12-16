import React, { useEffect, useState } from 'react';
import { AuditEntry } from '../types';
import { apiService } from '../services/api';
import { t } from '../i18n';

const fmt = (iso: string) => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? iso : d.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
};

const detailText = (d: AuditEntry['details']) =>
  d ? Object.entries(d).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : String(v)}`).join(' · ') : '';

/** Admin actions on users (who did what, when). Ids only — no personal data. */
const AuditLogView: React.FC = () => {
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  useEffect(() => { apiService.getAuditLog().then(setEntries); }, []);

  if (entries === null) return null;
  if (entries.length === 0) {
    return <p className="rounded-3xl border border-slate-200 bg-white p-12 text-center font-bold text-slate-500">{t.audit.empty}</p>;
  }
  return (
    <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
      <table className="w-full table-fixed text-left text-sm">
        <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-black uppercase tracking-widest text-slate-500">
          <tr>
            <th className="w-[28%] px-5 py-3">{t.audit.when}</th>
            <th className="w-[24%] px-5 py-3">{t.audit.action}</th>
            <th className="w-[24%] px-5 py-3">{t.audit.target}</th>
            <th className="px-5 py-3">{t.audit.details}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {entries.map(e => (
            <tr key={e.id} data-testid="audit-row">
              <td className="px-5 py-3 text-slate-500">{fmt(e.created_at)}</td>
              <td className="px-5 py-3 font-bold text-slate-800">{t.audit.actions[e.action] || e.action}</td>
              <td className="truncate px-5 py-3 font-mono text-xs text-slate-600">{e.target_user_id || '—'}</td>
              <td className="truncate px-5 py-3 text-slate-500">{detailText(e.details)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export default AuditLogView;
