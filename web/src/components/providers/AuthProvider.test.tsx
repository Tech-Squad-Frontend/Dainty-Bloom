import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from './AuthProvider';
import type { AuthResponse, AuthUser } from '@/lib/api/types';

const mocks = vi.hoisted(() => ({
  me: vi.fn(),
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
  transitionRejected: vi.fn(),
  isTransientApiError: (error: unknown) =>
    error instanceof mocks.ApiError &&
    (error.status === 0 || error.status === 408 || error.status >= 500),
  shouldRetryApiQuery: (failureCount: number, error: unknown) =>
    failureCount < 2 &&
    error instanceof mocks.ApiError &&
    (error.status === 0 || error.status === 408 || error.status >= 500),
  ApiError: class extends Error {
    status: number;

    constructor(message: string, status = 400) {
      super(message);
      this.status = status;
    }
  },
}));

vi.mock('@/lib/api/client', () => ({
  api: {
    me: mocks.me,
    login: mocks.login,
    register: mocks.register,
    logout: mocks.logout,
  },
  ApiError: mocks.ApiError,
  isTransientApiError: mocks.isTransientApiError,
  shouldRetryApiQuery: mocks.shouldRetryApiQuery,
}));

const staffUser: AuthUser = {
  id: 'staff-1',
  name: 'Studio Admin',
  email: 'admin@example.test',
  role: 'admin',
  accountState: 'active',
  addresses: [],
  emailVerified: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const authenticatedResponse: AuthResponse = {
  user: staffUser,
  permissions: ['products:read'],
};

function AuthProbe({ response }: { response: AuthResponse }) {
  const {
    user,
    isLoading,
    completeMfaAuthentication,
    retryAuth,
    logout,
  } = useAuth();
  const [completed, setCompleted] = useState(false);
  const [failed, setFailed] = useState(false);
  const [failureMessage, setFailureMessage] = useState('');
  return (
    <>
      <span data-testid="auth-user">{user?.id ?? 'anonymous'}</span>
      <span data-testid="auth-loading">{String(isLoading)}</span>
      <span data-testid="auth-completed">{String(completed)}</span>
      <span data-testid="auth-failed">{String(failed)}</span>
      <span data-testid="auth-error">{failureMessage}</span>
      <button
        type="button"
        onClick={() => {
          void completeMfaAuthentication(response).then(
            () => setCompleted(true),
            (error) => {
              setFailed(true);
              mocks.transitionRejected(error);
              setFailureMessage(error instanceof Error ? error.message : '');
            },
          );
        }}
      >
        Complete MFA
      </button>
      <button type="button" onClick={() => void logout()}>
        Log out
      </button>
      <button type="button" onClick={() => void retryAuth()}>
        Retry auth check
      </button>
    </>
  );
}

function renderAuth(response: AuthResponse) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <AuthProbe response={response} />
      </AuthProvider>
    </QueryClientProvider>,
  );
  return queryClient;
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
beforeEach(() => {
  vi.clearAllMocks();
  mocks.me.mockResolvedValue({});
  mocks.logout.mockResolvedValue(undefined);
});

describe('AuthProvider MFA session transition', () => {
  it('keeps a cached staff session during a transient auth check failure', async () => {
    mocks.me
      .mockResolvedValueOnce(authenticatedResponse)
      .mockRejectedValueOnce(new mocks.ApiError('The API is unavailable.', 0));
    renderAuth(authenticatedResponse);

    await waitFor(() =>
      expect(screen.getByTestId('auth-user').textContent).toBe(staffUser.id),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Retry auth check' }));

    await waitFor(() => expect(mocks.me).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId('auth-user').textContent).toBe(staffUser.id);
  });

  it('keeps auth unresolved instead of treating an initial network error as logout', async () => {
    mocks.me.mockRejectedValueOnce(
      new mocks.ApiError('The API is unavailable.', 0),
    );
    renderAuth(authenticatedResponse);

    await waitFor(() => expect(mocks.me).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId('auth-user').textContent).toBe('anonymous');
    expect(screen.getByTestId('auth-loading').textContent).toBe('true');
  });

  it('updates the provider user and auth cache before completing the transition', async () => {
    const queryClient = renderAuth(authenticatedResponse);
    await waitFor(() =>
      expect(screen.getByTestId('auth-loading').textContent).toBe('false'),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Complete MFA' }));

    await waitFor(() => {
      expect(screen.getByTestId('auth-user').textContent).toBe(staffUser.id);
      expect(screen.getByTestId('auth-loading').textContent).toBe('false');
      expect(screen.getByTestId('auth-completed').textContent).toBe('true');
    });
    expect(queryClient.getQueryData(['auth', 'me'])).toEqual(
      authenticatedResponse,
    );
  });

  it('settles immediately when writing the auth cache throws', async () => {
    const queryClient = renderAuth(authenticatedResponse);
    await waitFor(() =>
      expect(screen.getByTestId('auth-loading').textContent).toBe('false'),
    );
    vi.spyOn(queryClient, 'setQueryData').mockImplementation(() => {
      throw new Error('auth cache update failed');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Complete MFA' }));

    await waitFor(() => {
      expect(screen.getByTestId('auth-failed').textContent).toBe('true');
      expect(screen.getByTestId('auth-loading').textContent).toBe('false');
      expect(screen.getByTestId('auth-error').textContent).toBe(
        'auth cache update failed',
      );
    });
    expect(screen.getByTestId('auth-completed').textContent).toBe('false');
  });
  it('refreshes the session when the enrollment response lacks permissions', async () => {
    mocks.me
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce(authenticatedResponse);
    const queryClient = renderAuth({ user: staffUser });
    await waitFor(() =>
      expect(screen.getByTestId('auth-loading').textContent).toBe('false'),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Complete MFA' }));

    await waitFor(() =>
      expect(screen.getByTestId('auth-completed').textContent).toBe('true'),
    );
    expect(mocks.me).toHaveBeenCalledTimes(2);
    expect(queryClient.getQueryData(['auth', 'me'])).toEqual(
      authenticatedResponse,
    );
  });

  it('does not authenticate from success alone when the server session cannot be confirmed', async () => {
    mocks.me.mockResolvedValue({});
    renderAuth({});
    await waitFor(() =>
      expect(screen.getByTestId('auth-loading').textContent).toBe('false'),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Complete MFA' }));

    await waitFor(() => expect(mocks.me).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId('auth-user').textContent).toBe('anonymous');
    expect(screen.getByTestId('auth-completed').textContent).toBe('false');
    expect(screen.getByTestId('auth-failed').textContent).toBe('true');
  });
  it('times out, clears loading, and ignores a late cache update', async () => {
    const queryClient = renderAuth(authenticatedResponse);
    await waitFor(() =>
      expect(screen.getByTestId('auth-loading').textContent).toBe('false'),
    );
    const cacheUpdate = vi
      .spyOn(queryClient, 'setQueryData')
      .mockImplementation(() => undefined);
    fireEvent.click(screen.getByRole('button', { name: 'Complete MFA' }));

    await waitFor(
      () => {
        expect(screen.getByTestId('auth-failed').textContent).toBe('true');
        expect(screen.getByTestId('auth-loading').textContent).toBe('false');
        expect(screen.getByTestId('auth-error').textContent).toContain(
          'Staff session confirmation timed out.',
        );
      },
      { timeout: 6_000 },
    );

    cacheUpdate.mockRestore();
    act(() => queryClient.setQueryData(['auth', 'me'], authenticatedResponse));
    await waitFor(() =>
      expect(screen.getByTestId('auth-user').textContent).toBe(staffUser.id),
    );
    expect(screen.getByTestId('auth-completed').textContent).toBe('false');
    expect(screen.getByTestId('auth-failed').textContent).toBe('true');
  }, 7_000);
  it('rejects and clears an in-progress MFA transition when logout starts', async () => {
    const queryClient = renderAuth(authenticatedResponse);
    await waitFor(() =>
      expect(screen.getByTestId('auth-loading').textContent).toBe('false'),
    );
    vi.spyOn(queryClient, 'setQueryData').mockImplementation(() => undefined);

    fireEvent.click(screen.getByRole('button', { name: 'Complete MFA' }));
    await waitFor(() =>
      expect(screen.getByTestId('auth-loading').textContent).toBe('true'),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Log out' }));

    await waitFor(() => {
      expect(mocks.logout).toHaveBeenCalledTimes(1);
      expect(mocks.transitionRejected).toHaveBeenCalledWith(
        expect.objectContaining({
          message: expect.stringContaining('session ended'),
        }),
      );
      expect(screen.getByTestId('auth-loading').textContent).toBe('false');
      expect(screen.getByTestId('auth-user').textContent).toBe('anonymous');
    });
  });

  it('rejects and clears an in-progress MFA transition when the provider unmounts', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
    const rendered = render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <AuthProbe response={authenticatedResponse} />
        </AuthProvider>
      </QueryClientProvider>,
    );
    await waitFor(() =>
      expect(screen.getByTestId('auth-loading').textContent).toBe('false'),
    );
    vi.spyOn(queryClient, 'setQueryData').mockImplementation(() => undefined);
    fireEvent.click(screen.getByRole('button', { name: 'Complete MFA' }));
    await waitFor(() =>
      expect(screen.getByTestId('auth-loading').textContent).toBe('true'),
    );

    await act(async () => {
      rendered.unmount();
      await Promise.resolve();
    });
    expect(mocks.transitionRejected).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining('unmounted'),
      }),
    );
    expect(clearTimeoutSpy).toHaveBeenCalled();
    clearTimeoutSpy.mockRestore();
  });

  it('does not publish a user when api.me fails during the MFA fallback', async () => {
    mocks.me
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new Error('offline'));
    renderAuth({ user: staffUser });
    await waitFor(() =>
      expect(screen.getByTestId('auth-loading').textContent).toBe('false'),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Complete MFA' }));

    await waitFor(() =>
      expect(screen.getByTestId('auth-failed').textContent).toBe('true'),
    );
    expect(screen.getByTestId('auth-user').textContent).toBe('anonymous');
    expect(screen.getByTestId('auth-completed').textContent).toBe('false');
  });
});
