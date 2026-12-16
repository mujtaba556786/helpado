import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, cleanup, waitFor, within } from '@testing-library/react';
import DashboardView from '../../components/Dashboard';
import { ToastProvider } from '../../components/ui';
import { apiService } from '../../services/api';
import { trendLabel, pointsLabel, trendTone, ratingLabel, pctLabel, readIncludeTest, writeIncludeTest, INCLUDE_TEST_KEY, readPeriod } from '../../components/kpi';
import { Booking, BookingStatus, Overview, Trend } from '../../types';

const flat: Trend = { pct: null, direction: 'flat', good: null };
const kpi = (value: number, previous: number, tr: Trend = flat) => ({ value, previous, trend: tr });

const OVERVIEW: Overview = {
  period: 7, includeTest: false, totalUsers: 120,
  signups: { customers: kpi(12, 10, { pct: 20, direction: 'up', good: true }), helpers: kpi(3, 0) },
  helpersPending: 2,
  bookings: {
    created: kpi(8, 10, { pct: -20, direction: 'down', good: false }),
    completed: kpi(5, 5, { pct: 0, direction: 'flat', good: null }),
    cancelled: kpi(4, 2, { pct: 100, direction: 'up', good: false }),
  },
  conversion: { rate: 33.3, previous: 25, conversations: 9, booked: 3, trend: { points: 8.3, direction: 'up', good: true } },
  reports: { open: 1, new: kpi(1, 3, { pct: -66.7, direction: 'down', good: true }) },
  rating: { average: 4.8, count: 23 },
  messagesPerDay: Array.from({ length: 7 }, (_, i) => ({ day: `2026-12-1${i}`, value: i })),
  messagesTotal: 21,
};

const BOOKINGS: Booking[] = [{
  id: 'B1', customerId: 'U1', customerName: 'Anna Example with a very long name that must truncate', providerId: 'U2',
  providerName: 'Bob Helper', serviceName: 'Cleaning & Household', date: '2026-12-20', status: BookingStatus.PENDING, createdAt: '2026-12-15T10:00:00Z',
}];

const renderDash = (props: Partial<React.ComponentProps<typeof DashboardView>> = {}) => {
  const onOpenUser = vi.fn(); const onIncludeTestChange = vi.fn(); const onGoBookings = vi.fn();
  render(<ToastProvider><DashboardView bookings={BOOKINGS} includeTest={false} onIncludeTestChange={onIncludeTestChange}
    onOpenUser={onOpenUser} onGoBookings={onGoBookings} {...props} /></ToastProvider>);
  return { onOpenUser, onIncludeTestChange, onGoBookings };
};
const card = (label: string) => screen.getAllByText(label).map(el => el.closest('[data-testid^="kpi"]')!).find(Boolean)! as HTMLElement;

beforeEach(() => localStorage.clear());
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('KPI display rules', () => {
  it('trend: real %, "—" without a baseline, never invented', () => {
    expect(trendLabel({ pct: 20, direction: 'up' })).toBe('+20.0%');
    expect(trendLabel({ pct: -66.7, direction: 'down' })).toBe('−66.7%');
    expect(trendLabel({ pct: 0, direction: 'flat' })).toBe('±0%');
    expect(trendLabel({ pct: null, direction: 'flat' })).toBe('—');
    expect(trendLabel(undefined)).toBe('—');
  });
  it('conversion change is shown in percentage points', () => {
    expect(pointsLabel({ points: 8.3 }, 'pts')).toBe('+8.3 pts');
    expect(pointsLabel({ points: null }, 'pts')).toBe('—');
    expect(pctLabel(null)).toBe('—');
    expect(pctLabel(33.333)).toBe('33.3%');
  });
  it('colour follows good/bad, grey when unknown', () => {
    expect(trendTone({ good: true })).toBe('good');
    expect(trendTone({ good: false })).toBe('bad');
    expect(trendTone({ good: null })).toBe('neutral');
  });
  it('rating: one decimal plus count, "—" with no reviews', () => {
    const r = (n: number) => `${n} reviews`;
    expect(ratingLabel(4.8, 23, r)).toEqual({ value: '4.8', sub: '23 reviews' });
    expect(ratingLabel(5, 1, r)).toEqual({ value: '5.0', sub: '1 reviews' });
    expect(ratingLabel(null, 0, r)).toEqual({ value: '—', sub: null });
  });
  it('the include-test choice is remembered (default: excluded)', () => {
    expect(readIncludeTest()).toBe(false);
    writeIncludeTest(true);
    expect(localStorage.getItem(INCLUDE_TEST_KEY)).toBe('1');
    expect(readIncludeTest()).toBe(true);
    writeIncludeTest(false);
    expect(readIncludeTest()).toBe(false);
  });
});

describe('Overview page', () => {
  it('shows real numbers, coloured trends and no hard-coded +5.2%', async () => {
    vi.spyOn(apiService, 'getOverview').mockResolvedValue(OVERVIEW);
    renderDash();
    await screen.findByText('New customers');
    expect(document.body.textContent).not.toContain('+5.2%');
    const cust = card('New customers');
    expect(within(cust).getByText('+20.0%').getAttribute('data-tone')).toBe('good');
    expect(within(card('Bookings created')).getByText('−20.0%').getAttribute('data-tone')).toBe('bad');
    // More cancellations is bad even though the number went up.
    expect(within(card('Bookings cancelled')).getByText('+100.0%').getAttribute('data-tone')).toBe('bad');
    // Fewer reports is good.
    expect(within(card('Open reports')).getByText('−66.7%').getAttribute('data-tone')).toBe('good');
    // No previous data → "—", grey.
    expect(within(card('New helpers')).getByText('—').getAttribute('data-tone')).toBe('neutral');
    expect(within(card('Inquiry → booking')).getByText('33.3%')).toBeTruthy();
    expect(within(card('Inquiry → booking')).getByText('+8.3 pts')).toBeTruthy();
  });

  it('all requested KPIs are present', async () => {
    vi.spyOn(apiService, 'getOverview').mockResolvedValue(OVERVIEW);
    renderDash();
    for (const label of ['Users', 'New customers', 'New helpers', 'Helpers awaiting approval', 'Bookings created',
                         'Bookings completed', 'Bookings cancelled', 'Inquiry → booking', 'Open reports', 'Average rating']) {
      expect(await screen.findByText(label)).toBeTruthy();
    }
  });

  it('rating reads "4.8 · 23 reviews"; with no reviews "—"', async () => {
    const spy = vi.spyOn(apiService, 'getOverview').mockResolvedValue(OVERVIEW);
    renderDash();
    expect((await screen.findByTestId('kpi-rating')).textContent).toContain('4.8 · 23 reviews');
    cleanup();
    spy.mockResolvedValue({ ...OVERVIEW, rating: { average: null, count: 0 } });
    renderDash();
    const r = await screen.findByTestId('kpi-rating');
    expect(r.textContent).toContain('—');
    expect(r.textContent).toContain('No reviews yet');
    expect(r.textContent).not.toMatch(/5\.0/);
  });

  it('messages chart shows an empty state when there are no messages', async () => {
    vi.spyOn(apiService, 'getOverview').mockResolvedValue({ ...OVERVIEW, messagesTotal: 0, messagesPerDay: OVERVIEW.messagesPerDay.map(d => ({ ...d, value: 0 })) });
    renderDash();
    expect((await screen.findByTestId('messages-empty')).textContent).toBe('No messages in this period.');
  });

  it('period selector asks for 30 days and remembers it', async () => {
    const spy = vi.spyOn(apiService, 'getOverview').mockResolvedValue(OVERVIEW);
    renderDash();
    await screen.findByText('New customers');
    expect(spy).toHaveBeenLastCalledWith(7, false);
    fireEvent.click(screen.getByRole('radio', { name: '30 days' }));
    await waitFor(() => expect(spy).toHaveBeenLastCalledWith(30, false));
    expect(readPeriod()).toBe(30);
    expect(screen.getAllByText('vs. previous 30 days').length).toBeGreaterThan(0);
  });

  it('passes the test-account choice to the server and reports toggles', async () => {
    const spy = vi.spyOn(apiService, 'getOverview').mockResolvedValue(OVERVIEW);
    const { onIncludeTestChange } = renderDash({ includeTest: true });
    await waitFor(() => expect(spy).toHaveBeenLastCalledWith(7, true));
    fireEvent.click(screen.getByLabelText('Include test accounts'));
    expect(onIncludeTestChange).toHaveBeenCalledWith(false);
  });

  it('a failed load shows an error with Retry, which loads again', async () => {
    const spy = vi.spyOn(apiService, 'getOverview').mockResolvedValueOnce(null).mockResolvedValue(OVERVIEW);
    renderDash();
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('New customers')).toBeTruthy();
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('recent bookings: truncated with a tooltip, category chip, row opens the user drawer (not a chat)', async () => {
    vi.spyOn(apiService, 'getOverview').mockResolvedValue(OVERVIEW);
    const { onOpenUser } = renderDash();
    const list = await screen.findByTestId('recent-bookings');
    expect(list.textContent).not.toContain('Active Chat');
    const name = within(list).getByTitle(/Anna Example with a very long name/);
    expect(name.className).toMatch(/\btruncate\b/);
    const chip = within(list).getByTitle('Cleaning & Household');
    expect(chip.className).toMatch(/rounded-full/);
    fireEvent.click(within(list).getByRole('button', { name: /Open details for Anna Example/ }));
    expect(onOpenUser).toHaveBeenCalledWith('U1');
  });

  it('KPI cards wrap (auto-fill grid) so ~780px never overflows', async () => {
    vi.spyOn(apiService, 'getOverview').mockResolvedValue(OVERVIEW);
    renderDash();
    const grid = (await screen.findByText('New customers')).closest('[aria-busy]')!;
    expect(grid.className).toMatch(/grid-cols-\[repeat\(auto-fill,minmax\(13\.5rem,1fr\)\)\]/);
  });
});
