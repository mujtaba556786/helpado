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

  it('table hides Activity below lg and switches to cards below md (fits ~780px)', () => {
    const { container } = render(<Harness />);
    expect(container.querySelector('table')!.className).toMatch(/\bhidden\b.*\bmd:table\b/);
    const activityHead = screen.getByRole('columnheader', { name: 'Activity' });
    expect(activityHead.className).toMatch(/\bhidden\b.*\blg:table-cell\b/);
    expect(container.querySelector('ul')!.className).toMatch(/md:hidden/);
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
