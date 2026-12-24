import React, { useCallback, useEffect, useState } from 'react';
import { apiService } from '../services/api';
import { t } from '../i18n';
import { btn, useToast } from './ui';

interface Props {
  /** Test accounts that exist and are not deleted. */
  count: number;
  /** Called after dummies were created, so the list can reload. */
  onCreated: () => void;
}

/** One switch for all test accounts in the public app, plus the dummy generator. */
const TestAccountsCard: React.FC<Props> = ({ count, onCreated }) => {
  const toast = useToast();
  const [show, setShow] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    const v = await apiService.getTestVisibility();
    setShow(v);
    setFailed(v === null);
  }, []);
  useEffect(() => { load(); }, [load]);

  const toggle = async () => {
    if (show === null || busy) return;
    setBusy(true);
    const ok = await apiService.setTestVisibility(!show);
    setBusy(false);
    // The switch only moves once the server has stored it.
    if (!ok) { toast(t.testCard.saveFailed, 'error'); return; }
    setShow(!show);
    toast(show ? t.testCard.nowHidden : t.testCard.nowShown);
  };

  const create = async () => {
    setBusy(true);
    const r = await apiService.createDummies();
    setBusy(false);
    if (!r) { toast(t.testCard.createFailed, 'error'); return; }
    toast(r.helpers || r.tasks ? t.testCard.created(r.helpers, r.tasks) : t.testCard.refreshed);
    onCreated();
  };

  return (
    <section aria-labelledby="test-card-title" className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl border border-slate-200 bg-white px-5 py-4">
      <div className="min-w-[14rem] flex-1">
        <h2 id="test-card-title" className="text-sm font-semibold text-slate-900">{t.testCard.title}</h2>
        {failed ? (
          <p role="alert" className="mt-0.5 text-sm text-red-700">
            {t.testCard.loadFailed}{' '}
            <button type="button" onClick={load} className={`font-semibold underline ${btn.focus}`}>{t.common.retry}</button>
          </p>
        ) : (
          <p id="test-card-hint" className="mt-0.5 text-sm text-slate-600">
            {show === null ? t.common.loading : show ? t.testCard.shownHint(count) : t.testCard.hiddenHint(count)}
          </p>
        )}
      </div>
      <button type="button" onClick={create} disabled={busy} title={t.testCard.createHint} className={btn.secondary}>{t.testCard.create}</button>
      {/* Not `disabled` while saving: that would drop keyboard focus. */}
      <button type="button" role="switch" aria-checked={!!show} aria-labelledby="test-card-title" aria-describedby={failed ? undefined : 'test-card-hint'}
              aria-disabled={busy || show === null} onClick={toggle}
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${btn.focus} ${show ? 'bg-[#2F855A]' : 'bg-slate-500'} ${show === null ? 'opacity-50' : ''}`}>
        <span aria-hidden="true" className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${show ? 'translate-x-6' : 'translate-x-1'}`} />
      </button>
    </section>
  );
};

export default TestAccountsCard;
