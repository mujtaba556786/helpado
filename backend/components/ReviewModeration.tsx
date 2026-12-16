import React, { useState } from 'react';
import { Review } from '../types';
import { apiService } from '../services/api';
import { t, fmtDate } from '../i18n';
import Avatar from './Avatar';
import { EmptyState, ErrorState, SkeletonRows, btn, useToast, useConfirm } from './ui';

interface ReviewModerationProps {
  reviews: Review[];
  setReviews: React.Dispatch<React.SetStateAction<Review[]>>;
  state?: 'loading' | 'ready' | 'error';
  onRetry?: () => void;
}

const STATUS_STYLE: Record<string, string> = {
  Approved: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  Rejected: 'bg-red-50 text-red-800 ring-red-200',
  Flagged: 'bg-red-700 text-white ring-red-700',
  Pending: 'bg-amber-50 text-amber-800 ring-amber-200',
};

const ReviewModerationView: React.FC<ReviewModerationProps> = ({ reviews, setReviews, state = 'ready', onRetry }) => {
  const toast = useToast();
  const { confirm, confirmNode } = useConfirm();
  const [busy, setBusy] = useState<string | null>(null);

  const handleStatusChange = async (id: string, status: 'Approved' | 'Rejected') => {
    setBusy(id);
    const ok = await apiService.moderateReview(id, status);
    setBusy(null);
    if (!ok) { toast(t.common.actionFailed, 'error'); return; }
    setReviews(prev => prev.map(r => r.id === id ? { ...r, status } : r));
    toast(status === 'Approved' ? t.toast.reviewApproved : t.toast.reviewRejected);
  };

  const handleDelete = async (id: string) => {
    if (!(await confirm(t.reviews.confirmDelete))) return;
    setBusy(id);
    const ok = await apiService.deleteReview(id);
    setBusy(null);
    if (!ok) { toast(t.common.actionFailed, 'error'); return; }
    setReviews(prev => prev.filter(r => r.id !== id));
    toast(t.toast.reviewDeleted);
  };

  const pending = reviews.filter(r => r.status === 'Pending').length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">{t.reviews.title}</h2>
          <p className="text-sm text-slate-600">{t.reviews.subtitle}</p>
        </div>
        <p className="rounded-lg bg-amber-50 px-3 py-1.5 text-sm font-semibold text-amber-900 ring-1 ring-amber-200">
          {t.reviews.pending}: {pending}
        </p>
      </div>

      {state === 'loading' ? <SkeletonRows rows={4} /> : state === 'error' ? <ErrorState onRetry={() => onRetry?.()} /> :
       reviews.length === 0 ? <EmptyState title={t.reviews.empty} /> : (
        <ul className="grid gap-4">
          {reviews.map(review => (
            <li key={review.id} className={`rounded-2xl border bg-white p-5 ${review.status === 'Flagged' ? 'border-red-300' : 'border-slate-200'}`}>
              <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={review.customerName} size="sm" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">{review.customerName}</p>
                    <p className="truncate text-xs text-slate-600">{fmtDate(review.date)} · {review.serviceName}</p>
                  </div>
                </div>
                <span aria-label={t.reviews.stars(review.rating)} className="text-amber-700">
                  {'★'.repeat(review.rating)}<span className="text-slate-300">{'★'.repeat(Math.max(0, 5 - review.rating))}</span>
                </span>
              </div>

              {review.comment && <p className="mb-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-800">{review.comment}</p>}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${STATUS_STYLE[review.status] || STATUS_STYLE.Pending}`}>
                  {t.reviews.status[review.status] || review.status}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {(review.status === 'Pending' || review.status === 'Flagged' || review.status === 'Approved') && (
                    <button disabled={busy === review.id} onClick={() => handleStatusChange(review.id, 'Rejected')} className={btn.secondary}>{t.reviews.reject}</button>
                  )}
                  {(review.status === 'Pending' || review.status === 'Flagged') && (
                    <button disabled={busy === review.id} onClick={() => handleStatusChange(review.id, 'Approved')} className={btn.primary}>{t.reviews.approve}</button>
                  )}
                  {review.status === 'Rejected' && (
                    <button disabled={busy === review.id} onClick={() => handleStatusChange(review.id, 'Approved')} className={btn.secondary}>{t.reviews.reapprove}</button>
                  )}
                  <button disabled={busy === review.id} onClick={() => handleDelete(review.id)} aria-label={t.reviews.delete} title={t.reviews.delete} className={btn.ghost}>✕</button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {confirmNode}
    </div>
  );
};

export default ReviewModerationView;
