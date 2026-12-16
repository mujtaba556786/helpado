import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { t } from '../i18n';

/* Shared building blocks for the admin panel: toasts, skeletons, empty and
   error states, and an accessible dialog/drawer. Colours are chosen for WCAG
   AA contrast on white (slate-600+ for text, never slate-400 for content). */

// ── Toasts ──────────────────────────────────────────────────────────────────
type ToastKind = 'success' | 'error';
interface ToastItem { id: number; kind: ToastKind; text: string }
const ToastCtx = createContext<(text: string, kind?: ToastKind) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);
  const dismiss = useCallback((id: number) => setItems(prev => prev.filter(x => x.id !== id)), []);
  const push = useCallback((text: string, kind: ToastKind = 'success') => {
    const id = ++seq.current;
    setItems(prev => [...prev.slice(-3), { id, kind, text }]);
    setTimeout(() => dismiss(id), kind === 'error' ? 7000 : 4000);
  }, [dismiss]);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed bottom-4 right-4 z-[200] flex flex-col gap-2 w-[min(24rem,calc(100vw-2rem))]" role="status" aria-live="polite">
        {items.map(x => (
          <div key={x.id} data-testid="toast" data-kind={x.kind}
            className={`flex items-start gap-3 rounded-xl px-4 py-3 text-sm font-medium shadow-lg ring-1 ${
              x.kind === 'error' ? 'bg-red-50 text-red-800 ring-red-200' : 'bg-emerald-50 text-emerald-900 ring-emerald-200'}`}>
            <span className="flex-1">{x.text}</span>
            <button onClick={() => dismiss(x.id)} aria-label={t.toast.dismiss}
              className="rounded px-1 text-current opacity-70 hover:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-current">✕</button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
};

// ── Loading / empty / error ─────────────────────────────────────────────────
export const Skeleton: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div aria-hidden="true" className={`animate-pulse rounded-lg bg-slate-200/70 ${className}`} />
);

export const SkeletonRows: React.FC<{ rows?: number }> = ({ rows = 5 }) => (
  <div role="status" aria-label={t.common.loading} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="flex items-center gap-4">
        <Skeleton className="h-10 w-10 rounded-full" />
        <div className="flex-1 space-y-2"><Skeleton className="h-3 w-1/3" /><Skeleton className="h-3 w-1/2" /></div>
        <Skeleton className="h-6 w-20" />
      </div>
    ))}
    <span className="sr-only">{t.common.loading}</span>
  </div>
);

export const EmptyState: React.FC<{ title: string; hint?: string; icon?: React.ReactNode; action?: React.ReactNode }> = ({ title, hint, icon, action }) => (
  <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
    {icon && <div className="mx-auto mb-3 flex justify-center text-slate-400" aria-hidden="true">{icon}</div>}
    <p className="font-semibold text-slate-700">{title}</p>
    {hint && <p className="mt-1 text-sm text-slate-600">{hint}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export const ErrorState: React.FC<{ onRetry: () => void; text?: string }> = ({ onRetry, text }) => (
  <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-6 py-10 text-center">
    <p className="font-semibold text-red-800">{text || t.common.loadFailed}</p>
    <button onClick={onRetry} className={`mt-4 ${btn.secondary}`}>{t.common.retry}</button>
  </div>
);

// Button styles in one place so focus rings are never forgotten.
const focus = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2F855A]';
export const btn = {
  primary: `inline-flex items-center justify-center rounded-lg bg-[#2F855A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#276749] disabled:opacity-50 ${focus}`,
  secondary: `inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 ${focus}`,
  danger: `inline-flex items-center justify-center rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50 ${focus}`,
  ghost: `inline-flex items-center justify-center rounded-lg px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 ${focus}`,
  focus,
};

// ── Dialog / drawer ─────────────────────────────────────────────────────────
// Escape closes, focus moves in on open and back to the opener on close, Tab
// stays inside. `side` turns it into a right-hand drawer.
export const Dialog: React.FC<{
  title: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode;
  side?: boolean; wide?: boolean; labelledBy?: string;
}> = ({ title, onClose, children, footer, side, wide }) => {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useRef(`dlg-${Math.random().toString(36).slice(2)}`).current;
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const el = ref.current;
    const first = el?.querySelector<HTMLElement>('[data-autofocus]') || el?.querySelector<HTMLElement>('input,select,textarea,button');
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); return; }
      if (e.key !== 'Tab' || !el) return;
      const f = Array.from(el.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])'));
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); opener?.focus?.(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={`fixed inset-0 z-[100] flex bg-slate-900/50 ${side ? 'justify-end' : 'items-center justify-center p-4'}`} onClick={onClose}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} onClick={e => e.stopPropagation()}
        className={side
          ? 'flex h-full w-full max-w-xl flex-col bg-white shadow-2xl'
          : `flex max-h-[90vh] w-full ${wide ? 'max-w-2xl' : 'max-w-lg'} flex-col overflow-hidden rounded-2xl bg-white shadow-xl`}>
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <h2 id={titleId} className="text-lg font-bold text-slate-900">{title}</h2>
          <button onClick={onClose} aria-label={t.common.close} className={`${btn.ghost} -mr-2`}>✕</button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 px-6 py-4">{footer}</div>}
      </div>
    </div>
  );
};

// A small confirm dialog (replaces window.confirm, which is not translatable
// in all browsers and steals focus badly).
export function useConfirm() {
  const [state, setState] = useState<{ text: string; resolve: (ok: boolean) => void } | null>(null);
  const confirm = useCallback((text: string) => new Promise<boolean>(resolve => setState({ text, resolve })), []);
  const node = state ? (
    <Dialog title={state.text} onClose={() => { state.resolve(false); setState(null); }}
      footer={<>
        <button className={btn.secondary} onClick={() => { state.resolve(false); setState(null); }}>{t.common.cancel}</button>
        <button className={btn.primary} data-autofocus onClick={() => { state.resolve(true); setState(null); }}>OK</button>
      </>}>
      <span className="sr-only">{state.text}</span>
    </Dialog>
  ) : null;
  return { confirm, confirmNode: node };
}
