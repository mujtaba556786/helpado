import React, { useState } from 'react';
import { User } from '../types';
import { t } from '../i18n';

interface Props {
  user: User;
  onConfirm: (typedEmail: string) => Promise<boolean>;
  onCancel: () => void;
}

/**
 * GDPR erasure confirmation. The button stays disabled until the admin has
 * typed the user's email; the server checks the same value again.
 */
const EraseUserDialog: React.FC<Props> = ({ user, onConfirm, onCancel }) => {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const matches = typed.trim().toLowerCase() === String(user.email || '').trim().toLowerCase() && typed.trim() !== '';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matches) return;
    setBusy(true);
    setError('');
    const ok = await onConfirm(typed.trim());
    setBusy(false);
    if (!ok) setError(t.erase.failed);
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="erase-title"
         className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/60 p-4">
      <form onSubmit={submit} className="w-full max-w-md rounded-3xl bg-white p-8 shadow-2xl space-y-5">
        <h3 id="erase-title" className="text-xl font-black text-rose-700">{t.erase.title}</h3>
        <p className="text-sm text-slate-600">{t.erase.body(user.name)}</p>
        <label className="block space-y-2">
          <span className="text-xs font-bold text-slate-500">{t.erase.typeEmail(user.email)}</span>
          <input
            autoFocus
            type="email"
            aria-label={t.erase.confirmLabel}
            value={typed}
            onChange={e => setTyped(e.target.value)}
            className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 font-medium outline-none focus:border-rose-500"
          />
        </label>
        {error && <p role="alert" className="text-sm font-bold text-rose-600">{error}</p>}
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onCancel} className="rounded-2xl bg-slate-100 px-5 py-3 font-bold text-slate-700 hover:bg-slate-200">
            {t.erase.cancel}
          </button>
          <button type="submit" disabled={!matches || busy}
                  className="rounded-2xl bg-rose-600 px-5 py-3 font-black text-white hover:bg-rose-700 disabled:opacity-40">
            {t.erase.confirm}
          </button>
        </div>
      </form>
    </div>
  );
};

export default EraseUserDialog;
