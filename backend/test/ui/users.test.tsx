import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import React, { useState } from 'react';
import { render, screen, fireEvent, cleanup, within, waitFor } from '@testing-library/react';
import fs from 'node:fs';
import path from 'node:path';
import UserManagementView from '../../components/UserManagement';
import Sidebar, { NAV_ITEMS, navLabel } from '../../components/Sidebar';
import { filterUsers, DEFAULT_FILTERS } from '../../components/userFilters';
import { apiService } from '../../services/api';
import { User, UserRole, UserStatus } from '../../types';

const mk = (p: Partial<User>): User => ({
  id: p.id || 'U' + Math.random().toString(36).slice(2, 7), name: 'Anna Example', email: 'anna@example.org',
  role: UserRole.CUSTOMER, status: UserStatus.ACTIVE, createdAt: '2026-10-01T10:00:00Z', avatar: '',
  provider: 'Email', onboarded: true, ...p,
});

const USERS: User[] = [
  mk({ id: 'U1', name: 'Anna Example', email: 'anna@example.org' }),
  mk({ id: 'U2', name: 'Test Tom', email: 'test-tom@test.invalid', role: UserRole.PROVIDER, isTest: true, bio: 'Testkonto – bitte ignorieren' }),
  mk({ id: 'U3', name: 'Gelöschter Nutzer', email: 'deleted-U3@deleted.helpado.invalid', status: UserStatus.DELETED }),
  mk({ id: 'U4', name: 'Bob Pending', email: 'bob@example.org', role: UserRole.PROVIDER, status: UserStatus.PENDING_APPROVAL }),
];

function Harness({ initial = USERS }: { initial?: User[] }) {
  const [users, setUsers] = useState(initial);
  return <UserManagementView users={users} setUsers={setUsers} />;
}

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('filterUsers', () => {
  it('hides deleted users by default', () => {
    expect(filterUsers(USERS, DEFAULT_FILTERS).map(u => u.id)).toEqual(['U1', 'U2', 'U4']);
  });
  it('filters by status, role and test flag', () => {
    expect(filterUsers(USERS, { ...DEFAULT_FILTERS, status: 'ALL' }).length).toBe(4);
    expect(filterUsers(USERS, { ...DEFAULT_FILTERS, status: UserStatus.DELETED }).map(u => u.id)).toEqual(['U3']);
    expect(filterUsers(USERS, { ...DEFAULT_FILTERS, role: 'Provider' }).map(u => u.id)).toEqual(['U2', 'U4']);
    expect(filterUsers(USERS, { ...DEFAULT_FILTERS, test: 'HIDE' }).map(u => u.id)).toEqual(['U1', 'U4']);
    expect(filterUsers(USERS, { ...DEFAULT_FILTERS, test: 'ONLY' }).map(u => u.id)).toEqual(['U2']);
  });
});

describe('Users table', () => {
  it('uses the new column names', () => {
    render(<Harness />);
    const heads = screen.getAllByRole('columnheader').map(h => h.textContent);
    expect(heads).toEqual(['User', 'Role', 'Activity', 'Actions']);
    expect(document.body.textContent).not.toMatch(/Identity|System Privileges|Engagement|Orchestrate/);
  });

  it('has no inline Delete button in the rows', () => {
    render(<Harness />);
    for (const row of screen.getAllByTestId('user-row')) {
      expect(within(row).queryByRole('button', { name: /delete/i })).toBeNull();
    }
  });

  it('hides deleted users until the status filter asks for them, then labels them in English', () => {
    render(<Harness />);
    expect(screen.queryByText('Deleted user')).toBeNull();
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'ALL' } });
    expect(screen.getAllByText('Deleted user').length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toContain('Gelöschter Nutzer');
  });

  it('role filter narrows the list', () => {
    render(<Harness />);
    fireEvent.change(screen.getByLabelText('Role'), { target: { value: 'Provider' } });
    const names = screen.getAllByTestId('user-row').map(r => r.textContent);
    expect(names.some(n => n!.includes('Anna Example'))).toBe(false);
    expect(names.some(n => n!.includes('Test Tom'))).toBe(true);
  });

  it('marks test accounts and never shows the empty-bio placeholder', () => {
    render(<Harness />);
    expect(screen.getAllByText('Test account').length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toContain('Profile bio not configured');
  });

  it('shows initials instead of an empty avatar square', () => {
    render(<Harness />);
    expect(screen.getAllByRole('img', { name: 'Anna Example' })[0].textContent).toBe('AE');
  });

  it('~780px: the table is replaced by cards below lg (1024px)', () => {
    const { container } = render(<Harness />);
    expect(container.querySelector('table')!.className).toMatch(/\bhidden\b.*\blg:table\b/);
    expect(container.querySelector('ul[class*="lg:hidden"]')).toBeTruthy();
    expect(screen.getAllByTestId('user-card').length).toBe(screen.getAllByTestId('user-row').length);
  });
});

describe('Delete lives in Manage behind an email confirmation', () => {
  let erase: ReturnType<typeof vi.spyOn>;
  beforeEach(() => { erase = vi.spyOn(apiService, 'eraseUser').mockResolvedValue(true); });

  const openEraseFor = (name: string) => {
    const row = screen.getAllByTestId('user-row').find(r => r.textContent!.includes(name))!;
    fireEvent.click(within(row).getByRole('button', { name: 'Manage' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete user…' }));
  };

  it('the confirm button stays disabled until the exact email is typed', async () => {
    render(<Harness />);
    openEraseFor('Anna Example');
    const confirm = screen.getByRole('button', { name: 'Delete permanently' });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Confirm email'), { target: { value: 'DELETE' } });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Confirm email'), { target: { value: 'ANNA@example.org' } });
    expect(confirm).not.toBeDisabled();
    fireEvent.click(confirm);
    await waitFor(() => expect(erase).toHaveBeenCalledWith('U1', 'ANNA@example.org'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('a server refusal keeps the dialog open with an error', async () => {
    erase.mockResolvedValue(false);
    render(<Harness />);
    openEraseFor('Anna Example');
    fireEvent.change(screen.getByLabelText('Confirm email'), { target: { value: 'anna@example.org' } });
    fireEvent.click(screen.getByRole('button', { name: 'Delete permanently' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not be deleted/);
  });
});

describe('Manage saves each field through the endpoint that stores it', () => {
  it('status and test flag use their own endpoints; role and email are read-only', async () => {
    const status = vi.spyOn(apiService, 'updateUserStatus').mockResolvedValue(true);
    const test = vi.spyOn(apiService, 'setTestFlag').mockResolvedValue(true);
    const update = vi.spyOn(apiService, 'updateUser').mockResolvedValue(true);
    render(<Harness />);
    const row = screen.getAllByTestId('user-row').find(r => r.textContent!.includes('Anna Example'))!;
    fireEvent.click(within(row).getByRole('button', { name: 'Manage' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).queryByRole('combobox', { name: /role/i })).toBeNull();
    fireEvent.change(within(dialog).getByRole('combobox'), { target: { value: 'Suspended' } });
    fireEvent.click(within(dialog).getByRole('checkbox'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(status).toHaveBeenCalledWith('U1', 'Suspended'));
    expect(test).toHaveBeenCalledWith('U1', true);
    expect(update).not.toHaveBeenCalled();
  });
});

describe('Sidebar', () => {
  it('highlights "Users" (not "Moderation Queue") on the Users page and the header uses the same label', () => {
    render(<Sidebar activeTab="users" setActiveTab={() => {}} />);
    const current = screen.getAllByRole('button').find(b => b.getAttribute('aria-current') === 'page')!;
    expect(current).toHaveAttribute('aria-label', 'Users');
    expect(navLabel('users')).toBe('Users');
    expect(NAV_ITEMS.map(i => i.label)).not.toContain('Moderation Queue');
    expect(navLabel('bookings')).toBe('Bookings');
    expect(navLabel('audit')).toBe('Audit Log');
  });
});

describe('One UI language', () => {
  it('no German UI strings are hard-coded in the admin components', () => {
    const dir = path.join(__dirname, '../../components');
    for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.tsx'))) {
      const src = fs.readFileSync(path.join(dir, f), 'utf8');
      expect(src, f).not.toMatch(/Gelöschter|Nutzer|Testkonto|Löschen|Benutzer/);
    }
  });
});

// ── Round 2: sorting, paging, CSV, helper decisions, drawer ─────────────────
import { sortUsers, paginate, csvCell, usersToCsv } from '../../components/userFilters';
import UserDetailDrawer from '../../components/UserDetailDrawer';

describe('sorting, paging and CSV', () => {
  const many = Array.from({ length: 60 }, (_, i) => mk({ id: `M${i}`, name: `User ${String(i).padStart(2, '0')}`, createdAt: new Date(Date.UTC(2026, 0, 1 + i)).toISOString() }));

  it('sorts newest/oldest/name/status', () => {
    expect(sortUsers(many, 'newest')[0].id).toBe('M59');
    expect(sortUsers(many, 'oldest')[0].id).toBe('M0');
    expect(sortUsers(USERS, 'nameAsc').map(u => u.name)[0]).toBe('Anna Example');
    expect(sortUsers(USERS, 'nameDesc').map(u => u.name)[0]).toBe('Test Tom');
    expect(sortUsers(USERS, 'status')[0].status).toBe(UserStatus.ACTIVE);
  });

  it('paginates and clamps the page', () => {
    expect(paginate(many, 1, 25)).toMatchObject({ page: 1, pages: 3 });
    expect(paginate(many, 3, 25).rows.length).toBe(10);
    expect(paginate(many, 9, 25).page).toBe(3);
    expect(paginate([], 1, 25)).toMatchObject({ page: 1, pages: 1, rows: [] });
  });

  it('CSV: quotes, BOM, and no spreadsheet formula injection', () => {
    expect(csvCell('=HYPERLINK("http://x")')).toBe(`"'=HYPERLINK(""http://x"")"`);
    expect(csvCell('+49 170')).toBe("'+49 170");
    expect(csvCell('-1')).toBe("'-1");
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvCell('Müller, Jörg')).toBe('"Müller, Jörg"');
    const csv = usersToCsv([mk({ id: 'U1', name: '=cmd|calc', email: 'a@b.c', isTest: true })]);
    expect(csv.startsWith('﻿id,name,email,role,status,createdAt,city,isTest\r\n')).toBe(true);
    expect(csv).toContain("U1,'=cmd|calc,a@b.c");
    expect(csv.trim().endsWith(',yes')).toBe(true);
  });

  it('the table pages 25 at a time and moves with Next/Previous', () => {
    render(<Harness initial={many} />);
    expect(screen.getAllByTestId('user-row').length).toBe(25);
    expect(screen.getByTestId('page-indicator').textContent).toBe('Page 1 of 3');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByTestId('page-indicator').textContent).toBe('Page 2 of 3');
    fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'oldest' } });
    expect(screen.getByTestId('page-indicator').textContent).toBe('Page 1 of 3');
    expect(screen.getAllByTestId('user-row')[0].textContent).toContain('User 00');
  });

  it('search matches name or email', () => {
    render(<Harness />);
    fireEvent.change(screen.getByLabelText('Search by name or email…'), { target: { value: 'bob@' } });
    expect(screen.getAllByTestId('user-row').map(r => r.textContent!.includes('Bob Pending'))).toEqual([true]);
  });

  it('Export CSV downloads the filtered rows and records the export', async () => {
    const log = vi.spyOn(apiService, 'logUserExport').mockResolvedValue(true);
    (URL as any).createObjectURL = vi.fn(() => 'blob:x'); (URL as any).revokeObjectURL = vi.fn();
    render(<Harness />);
    fireEvent.change(screen.getByLabelText('Test accounts'), { target: { value: 'HIDE' } });
    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
    await waitFor(() => expect(log).toHaveBeenCalledWith(2, expect.objectContaining({ test: 'HIDE', sort: 'newest' })));
  });

  it('test accounts follow the Overview toggle by default', () => {
    const { rerender } = render(<UserManagementView users={USERS} setUsers={() => {}} includeTest={false} />);
    expect(screen.queryByText('Test Tom')).toBeNull();
    rerender(<UserManagementView users={USERS} setUsers={() => {}} includeTest={true} />);
    expect(screen.getAllByText('Test Tom').length).toBeGreaterThan(0);
  });

  it('loading shows a skeleton; failure shows Retry', () => {
    const retry = vi.fn();
    const { rerender } = render(<UserManagementView users={[]} setUsers={() => {}} state="loading" />);
    expect(screen.getByRole('status', { name: 'Loading…' })).toBeTruthy();
    rerender(<UserManagementView users={[]} setUsers={() => {}} state="error" onRetry={retry} />);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(retry).toHaveBeenCalled();
  });
});

describe('helper requests need a reason', () => {
  const pendingRow = () => screen.getAllByTestId('user-row').find(r => r.textContent!.includes('Bob Pending'))!;

  it('Decline: button disabled until a reason is typed; customer account stays Active', async () => {
    const decide = vi.spyOn(apiService, 'decideHelper').mockResolvedValue(true);
    render(<Harness />);
    fireEvent.click(within(pendingRow()).getByRole('button', { name: 'Decline' }));
    const dialog = screen.getByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: 'Decline request' });
    expect(confirm).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText('Reason (required)'), { target: { value: 'abc' } });
    expect(confirm).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText('Reason (required)'), { target: { value: '  Please list your services  ' } });
    fireEvent.click(confirm);
    await waitFor(() => expect(decide).toHaveBeenCalledWith('U4', 'reject', 'Please list your services'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'Blocked' } });
    expect(screen.queryByText('Bob Pending')).toBeNull();
  });

  it('Approve also needs a reason; a server refusal keeps the dialog open', async () => {
    vi.spyOn(apiService, 'decideHelper').mockResolvedValue(false);
    render(<Harness />);
    fireEvent.click(within(pendingRow()).getByRole('button', { name: 'Approve' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Reason (required)'), { target: { value: 'Profile checked' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve' }));
    expect(await within(dialog).findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('Escape closes the dialog and focus returns to the button that opened it', () => {
    render(<Harness />);
    const opener = within(pendingRow()).getByRole('button', { name: 'Approve' });
    opener.focus();
    fireEvent.click(opener);
    expect(document.activeElement).toBe(screen.getByLabelText('Reason (required)'));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });
});

describe('user detail drawer', () => {
  const DETAIL = {
    profile: { id: 'U1', name: 'Anna Example', email: 'anna@example.org', role: 'Customer', status: 'Active', isTest: false,
               created_at: '2026-10-01T10:00:00Z', city: 'Berlin', country: 'DE', service_categories: null, trust_score: 40 },
    bookings: [{ id: 'B1', service: 'Cleaning', status: 'completed', created_at: '2026-11-01', provider_name: 'Bob', role: 'customer' as const }],
    reviews: [{ id: 1, stars: 4, comment: 'Great', status: 'approved', created_at: '2026-11-02', provider_name: 'Bob', direction: 'given' as const }],
    reports: [],
    history: [{ id: 7, action: 'user.rejected', details: { reason: 'No categories' }, actor: 'admin-panel', created_at: '2026-11-03' }],
  };

  it('shows profile, bookings, reviews, reports and admin history', async () => {
    vi.spyOn(apiService, 'getUserDetail').mockResolvedValue(DETAIL as any);
    render(<UserDetailDrawer userId="U1" onClose={() => {}} />);
    const d = await screen.findByTestId('user-detail');
    for (const s of ['Anna Example', 'anna@example.org', 'Berlin, DE', 'Cleaning', 'Completed', 'Great', 'No reports.', 'Helper request declined', '„No categories“']) {
      expect(d.textContent).toContain(s);
    }
    expect(within(d).getByLabelText('4 of 5 stars')).toBeTruthy();
  });

  it('a failed load offers Retry', async () => {
    const spy = vi.spyOn(apiService, 'getUserDetail').mockResolvedValueOnce(null).mockResolvedValue(DETAIL as any);
    render(<UserDetailDrawer userId="U1" onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByTestId('user-detail')).toBeTruthy();
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('Details in the users table opens the drawer for that user', () => {
    const open = vi.fn();
    render(<UserManagementView users={USERS} setUsers={() => {}} onOpenUser={open} />);
    const row = screen.getAllByTestId('user-row').find(r => r.textContent!.includes('Anna Example'))!;
    fireEvent.click(within(row).getByRole('button', { name: 'Open details for Anna Example' }));
    expect(open).toHaveBeenCalledWith('U1');
  });
});

describe('roles in mixed spellings', () => {
  it('Provider/provider and Customer/user are one role each, in the filter and the list', () => {
    const mixed = [mk({ id: 'A', role: 'provider' as any }), mk({ id: 'B', role: UserRole.PROVIDER }), mk({ id: 'C', role: 'user' as any }), mk({ id: 'D' })];
    render(<Harness initial={mixed} />);
    const opts = Array.from((screen.getByLabelText('Role') as HTMLSelectElement).options).map(o => o.textContent);
    expect(opts).toEqual(['All roles', 'Customer', 'Helper']);
    fireEvent.change(screen.getByLabelText('Role'), { target: { value: 'Provider' } });
    expect(screen.getAllByTestId('user-row').length).toBe(2);
    fireEvent.change(screen.getByLabelText('Role'), { target: { value: 'Customer' } });
    expect(screen.getAllByTestId('user-row').length).toBe(2);
  });
  it('the Helper requests tab has a name that includes the count', () => {
    render(<Harness />);
    expect(screen.getByRole('tab', { name: 'Helper requests (1)' })).toBeTruthy();
  });
});
