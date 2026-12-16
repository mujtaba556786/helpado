import React, { useState } from 'react';
import { Booking, BookingStatus } from '../types';
import { t, fmtDate } from '../i18n';
import { Dialog, EmptyState, btn } from './ui';

const statusLabel = (s: string) => t.bookings.status[String(s).toLowerCase()] || s;

interface BookingManagementProps {
  bookings: Booking[];
  setBookings: React.Dispatch<React.SetStateAction<Booking[]>>;
}

const STATUS_STYLES: Record<string, string> = {
  [BookingStatus.COMPLETED]: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  [BookingStatus.PENDING]:   'bg-amber-50 text-amber-700 ring-amber-200',
  [BookingStatus.CONFIRMED]: 'bg-blue-50 text-blue-700 ring-blue-200',
  [BookingStatus.EXPIRED]:   'bg-rose-50 text-rose-700 ring-rose-200',
  [BookingStatus.CANCELLED]: 'bg-rose-50 text-rose-700 ring-rose-200',
  [BookingStatus.DECLINED]:  'bg-slate-100 text-slate-600 ring-slate-300',
};
const statusStyle = (s: BookingStatus) => STATUS_STYLES[s] || 'bg-slate-100 text-slate-600 ring-slate-200';

const formatDate = (d?: string) => fmtDate(d);

const initials = (name?: string) =>
  (name || '?').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();

const Avatar: React.FC<{ name?: string; src?: string; className?: string }> = ({ name, src, className = '' }) => {
  const [broken, setBroken] = useState(false);
  if (src && !broken) {
    return <img src={src} alt={name || ''} onError={() => setBroken(true)}
      className={`object-cover rounded-full bg-slate-100 ${className}`} />;
  }
  return (
    <div className={`flex items-center justify-center rounded-full bg-slate-100 text-slate-500 font-semibold ${className}`}>
      {initials(name)}
    </div>
  );
};

const BookingManagementView: React.FC<BookingManagementProps> = ({ bookings }) => {
  const [activeFilter, setActiveFilter] = useState<BookingStatus | 'All'>('All');
  const [selected, setSelected] = useState<Booking | null>(null);

  const filters: (BookingStatus | 'All')[] = ['All', BookingStatus.PENDING, BookingStatus.CONFIRMED, BookingStatus.COMPLETED, BookingStatus.CANCELLED, BookingStatus.DECLINED];
  const filtered = bookings.filter(b => activeFilter === 'All' || b.status === activeFilter);
  const countFor = (f: BookingStatus | 'All') => f === 'All' ? bookings.length : bookings.filter(b => b.status === f).length;

  return (
    <div className="space-y-5">
      {/* Header + filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">{t.bookings.title}</h2>
          <p className="text-sm text-slate-600">{t.bookings.subtitle(bookings.length)}</p>
        </div>
        <div role="radiogroup" aria-label={t.users.filterStatus} className="flex flex-wrap rounded-lg border border-slate-300 bg-white p-0.5">
          {filters.map(f => (
            <button key={f} role="radio" aria-checked={activeFilter === f} onClick={() => setActiveFilter(f)}
              className={`px-3 py-1.5 rounded-md text-sm font-semibold transition-colors ${btn.focus} ${
                activeFilter === f ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-50'
              }`}>
              {f === 'All' ? t.bookings.all : statusLabel(f)}<span className={`ml-1.5 ${activeFilter === f ? 'text-slate-300' : 'text-slate-600'}`}>{countFor(f)}</span>
            </button>
          ))}
        </div>
      </div>

      {/* List */}
      {filtered.length === 0 ? (
        <EmptyState title={t.bookings.empty} hint={activeFilter === 'All' ? t.bookings.emptyAll : undefined} />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
          {filtered.map(b => (
            <div key={b.id} className="flex items-center gap-4 px-5 py-4 hover:bg-slate-50/70 transition-colors">
              <Avatar name={b.customerName} src={b.customerAvatar} className="w-10 h-10 text-xs shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-slate-900" title={b.serviceName}>{b.serviceName}</p>
                <p className="truncate text-sm text-slate-600" title={`${b.customerName} → ${b.providerName}`}>
                  {b.customerName} <span className="text-slate-500">→</span> {b.providerName}
                </p>
              </div>
              <div className="hidden sm:block text-right">
                <p className="text-sm text-slate-700">{formatDate(b.date)}</p>
                {b.time && <p className="text-xs text-slate-600">{b.time}</p>}
              </div>
              <span className={`inline-flex shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${statusStyle(b.status)}`}>
                {statusLabel(b.status)}
              </span>
              <button onClick={() => setSelected(b)} className={btn.ghost}>
                {t.bookings.details}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Details modal — real fields only */}
      {selected && (
        <Dialog title={selected.serviceName} onClose={() => setSelected(null)}
          footer={<button onClick={() => setSelected(null)} className={btn.primary}>{t.common.close}</button>}>
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-slate-600">{t.bookings.booking(selected.id)}</p>
              <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${statusStyle(selected.status)}`}>{statusLabel(selected.status)}</span>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <Party label={t.bookings.customer} name={selected.customerName} src={selected.customerAvatar} />
              <Party label={t.bookings.provider} name={selected.providerName} src={selected.providerAvatar} />
            </div>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <Field label={t.bookings.date} value={formatDate(selected.date)} />
              <Field label={t.bookings.time} value={selected.time || '—'} />
            </div>
            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600">{t.bookings.message}</p>
              <p className={`rounded-lg bg-slate-50 px-4 py-3 text-sm ring-1 ring-inset ring-slate-100 ${selected.message ? 'text-slate-800' : 'italic text-slate-600'}`}>
                {selected.message || t.bookings.noMessage}
              </p>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
};

const Field: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div>
    <p className="mb-0.5 text-xs font-semibold uppercase tracking-wide text-slate-600">{label}</p>
    <p className="text-slate-800">{value}</p>
  </div>
);

const Party: React.FC<{ label: string; name: string; src?: string }> = ({ label, name, src }) => (
  <div>
    <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600">{label}</p>
    <div className="flex items-center gap-2.5">
      <Avatar name={name} src={src} className="w-9 h-9 text-xs shrink-0" />
      <span className="text-sm font-medium text-slate-800">{name}</span>
    </div>
  </div>
);

export default BookingManagementView;
