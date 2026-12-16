import React, { useState, useEffect, useCallback } from 'react';
import { ICONS } from '../constants';
import { apiService } from '../services/api';
import { t, fmtDate } from '../i18n';
import { EmptyState, ErrorState, SkeletonRows, btn, useToast } from './ui';

type FeedbackStatus = 'new' | 'read' | 'done';
type Filter = 'all' | FeedbackStatus;

const statusBadge = (status: string) => {
  switch (status) {
    case 'new':  return 'bg-emerald-50 text-emerald-800 ring-emerald-200';
    case 'read': return 'bg-blue-50 text-blue-800 ring-blue-200';
    default:     return 'bg-slate-100 text-slate-700 ring-slate-200';
  }
};

/**
 * In-app feedback from Settings → Support → "Give feedback". A three-state
 * workflow (new → read → done). The sender's name/email come from the users table.
 */
const FeedbackView: React.FC = () => {
  const toast = useToast();
  const [items, setItems] = useState<any[]>([]);
  const [filter, setFilter] = useState<Filter>('all');
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setState('loading');
    const data = await apiService.getFeedback(filter === 'all' ? undefined : filter);
    setItems(data || []);
    setState(data ? 'ready' : 'error');
  }, [filter]);

  useEffect(() => { load(); }, [load]);

  const setStatus = async (id: string | number, status: FeedbackStatus) => {
    setBusy(String(id));
    const ok = await apiService.setFeedbackStatus(id, status);
    setBusy(null);
    if (!ok) { toast(t.common.actionFailed, 'error'); return; }
    setItems(prev => prev.map(f => String(f.id) === String(id) ? { ...f, status } : f));
    toast(t.toast.feedbackUpdated);
  };

  const newCount = items.filter(f => f.status === 'new').length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">{t.feedback.title}</h2>
          <p className="text-sm text-slate-600">{t.feedback.subtitle}</p>
        </div>
        <p className="rounded-lg bg-emerald-50 px-3 py-1.5 text-sm font-semibold text-emerald-900 ring-1 ring-emerald-200">{t.feedback.unread}: {newCount}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div role="radiogroup" aria-label={t.users.filterStatus} className="inline-flex flex-wrap rounded-lg border border-slate-300 bg-white p-0.5">
          {(['all', 'new', 'read', 'done'] as Filter[]).map(f => (
            <button key={f} role="radio" aria-checked={filter === f} onClick={() => setFilter(f)}
              className={`rounded-md px-3.5 py-1.5 text-sm font-semibold ${btn.focus} ${filter === f ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-50'}`}>
              {t.feedback.filter[f]}
            </button>
          ))}
        </div>
        <button onClick={load} className={`ml-auto ${btn.secondary}`}>{t.common.refresh}</button>
      </div>

      {state === 'loading' ? <SkeletonRows rows={3} /> : state === 'error' ? <ErrorState onRetry={load} /> :
       items.length === 0 ? <EmptyState title={t.feedback.empty} hint={t.feedback.emptyHint} icon={<ICONS.Chat className="h-10 w-10" />} /> : (
        <ul className="grid gap-4">
          {items.map(f => (
            <li key={f.id} className={`rounded-2xl border bg-white p-5 ${f.status === 'new' ? 'border-emerald-300' : 'border-slate-200'}`}>
              <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${statusBadge(f.status)}`}>{t.feedback.filter[f.status] || f.status}</span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">{t.feedback.type[f.type] || f.type}</span>
                    <span className="text-xs text-slate-600">#{f.id}</span>
                  </div>
                  <p className="text-xs text-slate-600">
                    <span className="font-semibold text-slate-800">{f.user_name || t.feedback.unknownUser}</span>
                    {f.user_email ? <> · {f.user_email}</> : null}
                    {f.app_build ? <> · {t.feedback.build(f.app_build)}</> : null}
                    {f.platform ? <> · {f.platform}</> : null}
                  </p>
                </div>
                <span className="whitespace-nowrap text-xs text-slate-600">
                  {fmtDate(f.created_at, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>

              <p className="mb-4 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm text-slate-800">{f.message}</p>

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3">
                {f.status === 'new' && (
                  <button onClick={() => setStatus(f.id, 'read')} disabled={busy === String(f.id)} className={btn.secondary}>{t.feedback.markRead}</button>
                )}
                {f.status !== 'done' && (
                  <button onClick={() => setStatus(f.id, 'done')} disabled={busy === String(f.id)} className={btn.primary}>{t.feedback.done}</button>
                )}
                {f.status === 'done' && (
                  <button onClick={() => setStatus(f.id, 'new')} disabled={busy === String(f.id)} className={btn.secondary}>{t.feedback.reopen}</button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default FeedbackView;
