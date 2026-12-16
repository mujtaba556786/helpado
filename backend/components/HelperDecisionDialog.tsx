import React, { useState } from 'react';
import { User } from '../types';
import { t } from '../i18n';
import { Dialog, btn } from './ui';

interface Props {
  user: User;
  decision: 'approve' | 'reject';
  onConfirm: (reason: string) => Promise<boolean>;
  onCancel: () => void;
}

export const MIN_REASON = 5;

/** Approve or decline a helper request. A reason is required either way (the server checks too). */
const HelperDecisionDialog: React.FC<Props> = ({ user, decision, onConfirm, onCancel }) => {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const approve = decision === 'approve';
  const valid = reason.trim().length >= MIN_REASON;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) { setError(t.helperRequest.reasonTooShort); return; }
    setBusy(true); setError('');
    const ok = await onConfirm(reason.trim());
    setBusy(false);
    if (!ok) setError(t.common.actionFailed);
  };

  return (
    <Dialog title={approve ? t.helperRequest.approveTitle(user.name) : t.helperRequest.rejectTitle(user.name)} onClose={onCancel}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <p className="text-sm text-slate-700">{approve ? t.helperRequest.approveBody : t.helperRequest.rejectBody}</p>
        <label className="block space-y-1">
          <span className="text-sm font-medium text-slate-800">{t.helperRequest.reason}</span>
          <textarea data-autofocus value={reason} onChange={e => { setReason(e.target.value); setError(''); }} maxLength={500}
            aria-invalid={!!error} aria-describedby={error ? 'decision-error' : undefined}
            placeholder={approve ? t.helperRequest.reasonPlaceholderApprove : t.helperRequest.reasonPlaceholderReject}
            className={`h-28 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm ${btn.focus}`} />
        </label>
        {error && <p id="decision-error" role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onCancel} className={btn.secondary}>{t.common.cancel}</button>
          <button type="submit" disabled={busy || !valid} className={approve ? btn.primary : btn.danger}>
            {approve ? t.helperRequest.confirmApprove : t.helperRequest.confirmReject}
          </button>
        </div>
      </form>
    </Dialog>
  );
};

export default HelperDecisionDialog;
