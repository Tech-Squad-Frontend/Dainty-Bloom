import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AdminStaffList } from '@/lib/api/types';
import { AdminStaffManagement } from './AdminPeopleManagement';

const apiMocks = vi.hoisted(() => ({
  adminStaff: vi.fn(),
  createAdminStaff: vi.fn(),
  resendAdminStaffInvitation: vi.fn(),
  updateAdminStaff: vi.fn(),
  deleteAdminStaffInvitation: vi.fn(),
}));

vi.mock('@/components/admin', () => ({
  AdminConfirmDialog: () => null,
  AdminStatusBadge: () => null,
  DataTable: ({
    rows,
  }: {
    rows: Array<{ id: string; values: Record<string, ReactNode> }>;
  }) => (
    <div>
      {rows.map((row) => (
        <div key={row.id}>{Object.values(row.values)}</div>
      ))}
    </div>
  ),
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
}));

vi.mock('@/components/admin/AdminIconButton', () => ({
  AdminIconButton: () => null,
}));

vi.mock('@/components/admin/AdminSearchField', () => ({
  AdminSearchField: () => null,
}));

vi.mock('@/components/providers/AuthProvider', () => ({
  useAuth: () => ({ user: { id: 'admin-id' } }),
  usePermissions: () => ({ hasPermission: () => true }),
}));

vi.mock('@/components/ui', () => ({
  Button: ({
    children,
    variant,
    size,
    loading,
    ...props
  }: ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: string;
    size?: string;
    loading?: boolean;
  }) => {
    void variant;
    void size;
    void loading;
    return <button {...props}>{children}</button>;
  },
  ErrorState: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock('@/lib/api/client', () => ({
  ApiError: class ApiError extends Error {},
  api: apiMocks,
}));

const emptyStaffList: AdminStaffList = {
  items: [],
  pagination: {
    page: 1,
    limit: 25,
    total: 0,
    totalPages: 0,
    hasNextPage: false,
  },
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('AdminStaffManagement', () => {
  it('finishes the invite action while the staff-list refresh is still pending', async () => {
    apiMocks.adminStaff
      .mockResolvedValueOnce(emptyStaffList)
      .mockImplementation(() => new Promise(() => {}));
    apiMocks.createAdminStaff.mockResolvedValue({
      id: 'new-staff-id',
      name: 'New Staff',
      email: 'new-staff@example.test',
      role: 'production',
      accountState: 'active',
      emailVerified: false,
      invitationPending: true,
      lastLoginAt: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={queryClient}>
        <AdminStaffManagement />
      </QueryClientProvider>,
    );

    fireEvent.change(await screen.findByLabelText('Name'), {
      target: { value: 'New Staff' },
    });
    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'new-staff@example.test' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Create staff account' }),
    );

    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain(
        'Invite created',
      );
    });
    const createButton = screen.getByRole('button', {
      name: 'Create staff account',
    }) as HTMLButtonElement;
    expect(createButton.disabled).toBe(false);
    expect(apiMocks.createAdminStaff).toHaveBeenCalledWith({
      name: 'New Staff',
      email: 'new-staff@example.test',
      role: 'production',
    });
    queryClient.clear();
  });
});
