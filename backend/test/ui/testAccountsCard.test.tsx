import { describe, it, expect, vi, afterEach } from 'vitest';
import React, { useState } from 'react';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import TestAccountsCard from '../../components/TestAccountsCard';
import UserManagementView from '../../components/UserManagement';
import { ToastProvider } from '../../components/ui';
import { apiService } from '../../services/api';
import { User, UserRole, UserStatus } from '../../types';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const card = (onCreated = () => {}) => render(<ToastProvider><TestAccountsCard count={5} onCreated={onCreated} /></ToastProvider>);
const sw = () => screen.getByRole('switch', { name: 'Show test accounts in the app' });

describe('Test accounts switch', () => {
  it('shows the stored state, switches off and back on', async () => {
    vi.spyOn(apiService, 'getTestVisibility').mockResolvedValue(true);
    const save = vi.spyOn(apiService, 'setTestVisibility').mockResolvedValue(true);
    card();
    await waitFor(() => expect(sw()).toHaveAttribute('aria-checked', 'true'));
    expect(screen.getByText(/On: everyone can see the test accounts \(5\)/)).toBeInTheDocument();
    fireEvent.click(sw());
    await waitFor(() => expect(sw()).toHaveAttribute('aria-checked', 'false'));
    expect(save).toHaveBeenLastCalledWith(false);
    expect(screen.getByText(/Off: only test accounts/)).toBeInTheDocument();
    fireEvent.click(sw());
    await waitFor(() => expect(sw()).toHaveAttribute('aria-checked', 'true'));
    expect(save).toHaveBeenLastCalledWith(true);
  });

  it('does not move when saving fails', async () => {
    vi.spyOn(apiService, 'getTestVisibility').mockResolvedValue(true);
    vi.spyOn(apiService, 'setTestVisibility').mockResolvedValue(false);
    card();
    await waitFor(() => expect(sw()).toHaveAttribute('aria-checked', 'true'));
    fireEvent.click(sw());
    expect(await screen.findByText('The switch could not be saved.')).toBeInTheDocument();
    expect(sw()).toHaveAttribute('aria-checked', 'true');
  });

  it('cannot be flipped while the current state is unknown, and offers a retry', async () => {
    const get = vi.spyOn(apiService, 'getTestVisibility').mockResolvedValue(null);
    const save = vi.spyOn(apiService, 'setTestVisibility').mockResolvedValue(true);
    card();
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be loaded');
    fireEvent.click(sw());
    expect(save).not.toHaveBeenCalled();
    get.mockResolvedValue(false);
    fireEvent.click(screen.getByRole('button', { name: /try again|retry/i }));
    expect(await screen.findByText(/Off: only test accounts/)).toBeInTheDocument();
  });

  it('creating dummies reports what is new and shows them in the list', async () => {
    vi.spyOn(apiService, 'getTestVisibility').mockResolvedValue(true);
    vi.spyOn(apiService, 'createDummies').mockResolvedValueOnce({ helpers: 12, tasks: 4 }).mockResolvedValueOnce({ helpers: 0, tasks: 0 });
    const lena = { id: 'DUMMY_H01', name: 'Test Lena', email: 'dummy-h01@test.invalid', role: UserRole.PROVIDER, status: UserStatus.ACTIVE,
      createdAt: '2026-12-24T10:00:00Z', avatar: '', provider: 'Email', onboarded: true, isTest: true } as User;
    const H = () => {
      const [users, setUsers] = useState<User[]>([]);
      return <ToastProvider><UserManagementView users={users} setUsers={setUsers} includeTest={false} onRetry={() => setUsers([lena])} /></ToastProvider>;
    };
    render(<H />);
    fireEvent.click(screen.getByRole('button', { name: 'Create test helpers' }));
    expect(await screen.findByText('Added 12 test helpers and 4 test tasks.')).toBeInTheDocument();
    expect(screen.getAllByText('Test Lena').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Create test helpers' }));
    expect(await screen.findByText(/were reset, with new task dates/)).toBeInTheDocument();
  });
});
