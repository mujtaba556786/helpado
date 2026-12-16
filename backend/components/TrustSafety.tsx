import React, { useState, useEffect, useCallback } from 'react';
import { ICONS } from '../constants';
import { apiService } from '../services/api';
import { t, fmtDate } from '../i18n';
import { Dialog, EmptyState, ErrorState, SkeletonRows, btn, useToast, useConfirm } from './ui';

type ReportStatus = 'all' | 'pending' | 'reviewed' | 'actioned';
type Load = 'loading' | 'ready' | 'error';

const statusBadge = (status: string) => ({
  pending:  'bg-amber-50 text-amber-800 ring-amber-200',
  reviewed: 'bg-blue-50 text-blue-800 ring-blue-200',
  actioned: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
} as Record<string, string>)[status] || 'bg-slate-100 text-slate-700 ring-slate-200';

const riskColor = (score: number) =>
  score >= 80 ? 'text-red-800 bg-red-50' : score >= 50 ? 'text-orange-800 bg-orange-50' : 'text-amber-800 bg-amber-50';

const BlockIcon = (p: any) => (
  <svg {...p} fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2"><circle cx="12" cy="12" r="10" /><line x1="4.93" y1="4.93" x2="19.07" y2="19.07" /></svg>
);

const TrustSafetyView: React.FC<{ onOpenUser?: (id: string) => void }> = ({ onOpenUser }) => {
  const toast = useToast();
  const { confirm, confirmNode } = useConfirm();
  const [tab, setTab] = useState<'reports' | 'flagged' | 'blocks'>('reports');

  const [reports, setReports] = useState<any[]>([]);
  const [reportFilter, setReportFilter] = useState<ReportStatus>('all');
  const [reportsState, setReportsState] = useState<Load>('loading');
  const [actioningReport, setActioningReport] = useState<string | null>(null);
  // Report-scoped conversation viewer. Only the thread between the two parties
  // of one report is ever fetched — there is no "browse all chats".
  const [convoFor, setConvoFor] = useState<any | null>(null);
  const [convoMessages, setConvoMessages] = useState<any[]>([]);
  const [convoLoading, setConvoLoading] = useState(false);
  const [removingMsg, setRemovingMsg] = useState<string | null>(null);

  const [flagged, setFlagged] = useState<any[]>([]);
  const [flaggedState, setFlaggedState] = useState<Load>('loading');
  const [actioningUser, setActioningUser] = useState<string | null>(null);

  const [blocks, setBlocks] = useState<any[]>([]);
  const [blocksState, setBlocksState] = useState<Load>('loading');
  const [removingBlock, setRemovingBlock] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    setReportsState('loading');
    const data = await apiService.getReports(reportFilter === 'all' ? undefined : reportFilter);
    setReports(data || []); setReportsState(data ? 'ready' : 'error');
  }, [reportFilter]);
  const loadFlagged = useCallback(async () => {
    setFlaggedState('loading');
    const data = await apiService.getFlaggedUsers();
    setFlagged(data || []); setFlaggedState(data ? 'ready' : 'error');
  }, []);
  const loadBlocks = useCallback(async () => {
    setBlocksState('loading');
    const data = await apiService.getBlocks();
    setBlocks(data || []); setBlocksState(data ? 'ready' : 'error');
  }, []);

  useEffect(() => { loadReports(); }, [loadReports]);
  useEffect(() => { loadFlagged(); }, [loadFlagged]);
  useEffect(() => { loadBlocks(); }, [loadBlocks]);

  const openConversation = async (report: any) => {
    setConvoFor(report); setConvoLoading(true); setConvoMessages([]);
    const data = await apiService.getReportConversation(report.id);
    setConvoMessages(data ? data.messages : []);
    setConvoLoading(false);
  };

  const handleRemoveMessage = async (messageId: string) => {
    if (!(await confirm(t.trust.confirmRemoveMessage))) return;
    setRemovingMsg(messageId);
    const ok = await apiService.removeMessage(messageId);
    setRemovingMsg(null);
    if (!ok) { toast(t.common.actionFailed, 'error'); return; }
    setConvoMessages(prev => prev.map(m => m.id === messageId ? { ...m, content: '', removed: 1 } : m));
    toast(t.toast.messageRemoved);
  };

  const handleReportAction = async (id: string, status: 'reviewed' | 'actioned') => {
    setActioningReport(id);
    const ok = await apiService.actionReport(id, status);
    setActioningReport(null);
    if (!ok) { toast(t.common.actionFailed, 'error'); return; }
    setReports(prev => prev.map(r => String(r.id) === id ? { ...r, status } : r));
    toast(t.toast.reportUpdated);
  };

  const handleUserAction = async (userId: string, action: 'warn' | 'restrict' | 'ban' | 'clear') => {
    if (!(await confirm(t.trust.confirmAction[action]))) return;
    setActioningUser(userId);
    const ok = await apiService.adminActionUser(userId, action);
    setActioningUser(null);
    if (!ok) { toast(t.common.actionFailed, 'error'); return; }
    setFlagged(prev => prev.map(u => u.id !== userId ? u
      : action === 'ban' ? { ...u, status: 'Blocked' }
      : action === 'restrict' ? { ...u, status: 'Suspended' }
      : action === 'clear' ? { ...u, risk_score: 0, status: 'Active' } : u));
    toast(t.toast.userActioned);
  };

  const handleRemoveBlock = async (blockId: string) => {
    if (!(await confirm(t.trust.confirmUnblock))) return;
    setRemovingBlock(blockId);
    const ok = await apiService.removeBlock(String(blockId));
    setRemovingBlock(null);
    if (!ok) { toast(t.common.actionFailed, 'error'); return; }
    setBlocks(prev => prev.filter(b => String(b.id) !== String(blockId)));
    toast(t.toast.blockRemoved);
  };

  const pendingCount = reports.filter(r => r.status === 'pending').length;
  const counts = { reports: pendingCount, flagged: flagged.length, blocks: blocks.length };
  const icons = { reports: ICONS.Flag, flagged: ICONS.Shield, blocks: BlockIcon };
  const name = (n: string | null | undefined, id: string) => n || id || t.common.unknown;
  const personLink = (id: string, label: string, cls = 'font-semibold text-slate-900') => onOpenUser && id
    ? <button onClick={() => onOpenUser(id)} className={`${cls} underline decoration-slate-300 underline-offset-2 hover:decoration-current ${btn.focus} rounded`}>{label}</button>
    : <span className={cls}>{label}</span>;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">{t.trust.title}</h2>
          <p className="text-sm text-slate-600">{t.trust.subtitle}</p>
        </div>
        <dl className="flex flex-wrap gap-2 text-sm">
          <Stat label={t.trust.pendingReports} value={pendingCount} />
          <Stat label={t.trust.flaggedUsers} value={flagged.length} />
          <Stat label={t.trust.activeBlocks} value={blocks.length} />
        </dl>
      </div>

      <div role="tablist" aria-label={t.trust.title} className="flex w-fit max-w-full flex-wrap gap-1 rounded-lg border border-slate-300 bg-white p-0.5">
        {(['reports', 'flagged', 'blocks'] as const).map(k => {
          const Icon = icons[k];
          return (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
              className={`flex items-center gap-2 rounded-md px-3.5 py-1.5 text-sm font-semibold ${btn.focus} ${tab === k ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-50'}`}>
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span>{t.trust.tabs[k]}</span>
              {counts[k] > 0 && <span className={`rounded-full px-1.5 text-xs font-bold ${tab === k ? 'bg-white/20' : 'bg-slate-200 text-slate-800'}`}>{counts[k]}</span>}
            </button>
          );
        })}
      </div>

      {/* ── Reports ── */}
      {tab === 'reports' && (
        <div className="space-y-4" role="tabpanel">
          <div className="flex flex-wrap items-center gap-2">
            <div role="radiogroup" aria-label={t.users.filterStatus} className="inline-flex flex-wrap rounded-lg border border-slate-300 bg-white p-0.5">
              {(['all', 'pending', 'reviewed', 'actioned'] as ReportStatus[]).map(f => (
                <button key={f} role="radio" aria-checked={reportFilter === f} onClick={() => setReportFilter(f)}
                  className={`rounded-md px-3 py-1.5 text-sm font-semibold ${btn.focus} ${reportFilter === f ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-50'}`}>
                  {t.trust.filter[f]}
                </button>
              ))}
            </div>
            <button onClick={loadReports} className={`ml-auto ${btn.secondary}`}>{t.common.refresh}</button>
          </div>

          {reportsState === 'loading' ? <SkeletonRows rows={3} /> : reportsState === 'error' ? <ErrorState onRetry={loadReports} /> :
           reports.length === 0 ? <EmptyState title={t.trust.noReports} hint={t.trust.noReportsHint} icon={<ICONS.Flag className="h-10 w-10" />} /> : (
            <ul className="grid gap-4">
              {reports.map(report => (
                <li key={report.id} className={`rounded-2xl border bg-white p-5 ${report.status === 'pending' ? 'border-amber-300' : 'border-slate-200'}`}>
                  <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="mb-1 flex flex-wrap items-center gap-2">
                        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${statusBadge(report.status)}`}>{t.trust.filter[report.status] || report.status}</span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">{t.trust.category[report.category] || report.category}</span>
                        <span className="text-xs text-slate-600">#{report.id}</span>
                      </div>
                      <p className="text-sm text-slate-700">
                        {personLink(report.reporter_id, name(report.reporter_name, report.reporter_id))}
                        {' '}{t.trust.reported}{' '}
                        {report.reported_type === 'user'
                          ? personLink(report.reported_id, name(report.reported_name, report.reported_id), 'font-semibold text-red-800')
                          : <span className="font-semibold">{report.reported_type}</span>}
                      </p>
                    </div>
                    <span className="whitespace-nowrap text-xs text-slate-600">{fmtDate(report.created_at)}</span>
                  </div>

                  {report.description && <p className="mb-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-800">{report.description}</p>}

                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3">
                    {report.reported_type === 'user' && (
                      <button onClick={() => openConversation(report)} className={`mr-auto ${btn.secondary}`}>{t.trust.viewConversation}</button>
                    )}
                    {report.status === 'pending' && (
                      <button onClick={() => handleReportAction(String(report.id), 'reviewed')} disabled={actioningReport === String(report.id)} className={btn.secondary}>{t.trust.markReviewed}</button>
                    )}
                    {(report.status === 'pending' || report.status === 'reviewed') && (
                      <button onClick={() => handleReportAction(String(report.id), 'actioned')} disabled={actioningReport === String(report.id)} className={btn.primary}>{t.trust.markActioned}</button>
                    )}
                    {report.status === 'actioned' && <span className="text-sm font-medium text-slate-600">{t.trust.resolved}</span>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {convoFor && (
        <Dialog wide title={t.trust.convoTitle(String(convoFor.id))} onClose={() => setConvoFor(null)}>
          <p className="mb-4 text-xs text-slate-600">
            <span className="font-semibold text-slate-800">{name(convoFor.reporter_name, convoFor.reporter_id)}</span>
            {' ↔ '}
            <span className="font-semibold text-red-800">{name(convoFor.reported_name, convoFor.reported_id)}</span>
            {' · '}{t.trust.convoHint}
          </p>
          <div className="space-y-3">
            {convoLoading ? <p className="text-sm text-slate-600">{t.common.loading}</p>
             : convoMessages.length === 0 ? <p className="text-sm text-slate-600">{t.trust.noConvo}</p>
             : convoMessages.map(m => {
              const fromReported = m.sender_id === convoFor.reported_id;
              return (
                <div key={m.id} className={`flex ${fromReported ? 'justify-start' : 'justify-end'}`}>
                  <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 ${fromReported ? 'border border-red-100 bg-red-50' : 'border border-slate-200 bg-slate-50'}`}>
                    <p className="mb-1 text-xs font-semibold text-slate-600">
                      {m.sender_name || m.sender_id} · {fmtDate(m.created_at, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                    </p>
                    {m.removed ? <p className="text-sm italic text-slate-600">{t.trust.removedByModeration}</p> : (
                      <>
                        <p className="whitespace-pre-wrap text-sm text-slate-900">{m.content || <span className="italic text-slate-600">{t.trust.purged}</span>}</p>
                        {(m.unsent || m.edited) ? <p className="mt-1 text-xs font-semibold text-amber-800">{m.unsent ? t.trust.unsent : t.trust.edited}</p> : null}
                        <button onClick={() => handleRemoveMessage(m.id)} disabled={removingMsg === m.id}
                          className={`mt-2 text-xs font-semibold text-red-700 hover:text-red-900 disabled:opacity-50 ${btn.focus} rounded`}>{t.trust.remove}</button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Dialog>
      )}

      {/* ── Flagged users ── */}
      {tab === 'flagged' && (
        <div className="space-y-4" role="tabpanel">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-600">{t.trust.flaggedHint}</p>
            <button onClick={loadFlagged} className={btn.secondary}>{t.common.refresh}</button>
          </div>
          {flaggedState === 'loading' ? <SkeletonRows rows={3} /> : flaggedState === 'error' ? <ErrorState onRetry={loadFlagged} /> :
           flagged.length === 0 ? <EmptyState title={t.trust.noFlagged} hint={t.trust.noFlaggedHint} icon={<ICONS.Shield className="h-10 w-10" />} /> : (
            <ul className="grid gap-4">
              {flagged.map(user => (
                <li key={user.id} className="rounded-2xl border border-orange-200 bg-white p-5">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex min-w-0 items-center gap-3">
                      <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-lg font-bold text-slate-600">{(user.name || '?')[0].toUpperCase()}</span>
                      <div className="min-w-0">
                        <p className="truncate">{personLink(user.id, user.name || t.common.unknown)}</p>
                        <p className="truncate text-xs text-slate-600">{user.email}</p>
                        <span className="mt-1 inline-block rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">{t.status[user.status || 'Active'] || user.status}</span>
                      </div>
                    </div>
                    <div className={`rounded-xl px-4 py-2 text-center ${riskColor(user.risk_score || 0)}`}>
                      <p className="text-2xl font-bold">{user.risk_score ?? '—'}</p>
                      <p className="text-xs font-semibold">{t.trust.riskScore}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button onClick={() => handleUserAction(user.id, 'warn')} disabled={actioningUser === user.id} className={btn.secondary}>{t.trust.warn}</button>
                      <button onClick={() => handleUserAction(user.id, 'restrict')} disabled={actioningUser === user.id || user.status === 'Suspended'} className={btn.secondary}>{t.trust.suspend}</button>
                      <button onClick={() => handleUserAction(user.id, 'ban')} disabled={actioningUser === user.id || user.status === 'Blocked'} className={btn.danger}>{t.trust.ban}</button>
                      <button onClick={() => handleUserAction(user.id, 'clear')} disabled={actioningUser === user.id} className={btn.ghost}>{t.trust.clear}</button>
                    </div>
                  </div>
                  <div className="mt-4 border-t border-slate-100 pt-3">
                    <div className="mb-1 flex items-center justify-between text-xs text-slate-700">
                      <span className="font-semibold">{t.trust.trustScore}</span><span className="font-bold">{user.trust_score ?? '—'}</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100" role="progressbar" aria-label={t.trust.trustScore}
                         aria-valuenow={user.trust_score || 0} aria-valuemin={0} aria-valuemax={100}>
                      <div className="h-1.5 rounded-full bg-[#2F855A]" style={{ width: `${Math.min(100, user.trust_score || 0)}%` }} />
                    </div>
                    <p className="mt-1 text-xs text-slate-600">{t.trust.memberSince(fmtDate(user.created_at, { month: 'short', year: 'numeric' }))}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* ── Blocks (table from lg, cards below) ── */}
      {tab === 'blocks' && (
        <div className="space-y-4" role="tabpanel">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-600">{t.trust.blocksHint}</p>
            <button onClick={loadBlocks} className={btn.secondary}>{t.common.refresh}</button>
          </div>
          {blocksState === 'loading' ? <SkeletonRows rows={3} /> : blocksState === 'error' ? <ErrorState onRetry={loadBlocks} /> :
           blocks.length === 0 ? <EmptyState title={t.trust.noBlocks} hint={t.trust.noBlocksHint} icon={<BlockIcon className="h-10 w-10" />} /> : (
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <table className="hidden w-full text-left lg:table">
                <thead className="border-b border-slate-200 bg-slate-50">
                  <tr>
                    {[t.trust.blockedBy, t.trust.blockedUser, t.trust.date].map(h => <th key={h} scope="col" className="px-5 py-3 text-xs font-semibold uppercase tracking-wide text-slate-600">{h}</th>)}
                    <th scope="col" className="px-5 py-3 text-right text-xs font-semibold uppercase tracking-wide text-slate-600">{t.trust.action}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {blocks.map(block => (
                    <tr key={block.id}>
                      <td className="px-5 py-3"><p className="text-sm">{personLink(block.blocker_id, name(block.blocker_name, block.blocker_id))}</p><p className="text-xs text-slate-600">{block.blocker_email}</p></td>
                      <td className="px-5 py-3"><p className="text-sm">{personLink(block.blocked_id, name(block.blocked_name, block.blocked_id))}</p><p className="text-xs text-slate-600">{block.blocked_email}</p></td>
                      <td className="px-5 py-3 text-sm text-slate-700">{fmtDate(block.created_at)}</td>
                      <td className="px-5 py-3 text-right">
                        <button onClick={() => handleRemoveBlock(String(block.id))} disabled={removingBlock === String(block.id)} className={btn.secondary}>
                          {removingBlock === String(block.id) ? t.trust.unblocking : t.trust.unblock}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <ul className="divide-y divide-slate-100 lg:hidden">
                {blocks.map(block => (
                  <li key={block.id} className="space-y-2 p-4 text-sm">
                    <p><span className="text-slate-600">{t.trust.blockedBy}: </span>{personLink(block.blocker_id, name(block.blocker_name, block.blocker_id))}</p>
                    <p><span className="text-slate-600">{t.trust.blockedUser}: </span>{personLink(block.blocked_id, name(block.blocked_name, block.blocked_id))}</p>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-600">{fmtDate(block.created_at)}</span>
                      <button onClick={() => handleRemoveBlock(String(block.id))} disabled={removingBlock === String(block.id)} className={btn.secondary}>{t.trust.unblock}</button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
      {confirmNode}
    </div>
  );
};

const Stat: React.FC<{ label: string; value: number }> = ({ label, value }) => (
  <div className="rounded-lg border border-slate-200 bg-white px-3 py-1.5">
    <dt className="text-xs text-slate-600">{label}</dt>
    <dd className="text-lg font-bold text-slate-900">{value}</dd>
  </div>
);

export default TrustSafetyView;
