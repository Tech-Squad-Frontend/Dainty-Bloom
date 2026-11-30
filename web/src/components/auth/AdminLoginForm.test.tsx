import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { useCallback, useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AdminLoginForm } from './AdminLoginForm';
import {
  AdminAccessGuard,
  AdminPortalGate,
} from '@/components/admin/AdminShell';
import { LoginForm, RegisterForm } from './AuthForms';
import type { AuthResponse, AuthUser } from '@/lib/api/types';

const mocks = vi.hoisted(() => ({
  routerReplace: vi.fn(),
  login: vi.fn(),
  register: vi.fn(),
  completeMfaAuthentication: vi.fn(),
  setPendingRecoveryAcknowledgement: vi.fn(),
  verifyMfa: vi.fn(),
  startMfaEnrollment: vi.fn(),
  confirmMfaEnrollment: vi.fn(),
  rotateMfaRecoveryCodes: vi.fn(),
  acknowledgeMfaRecoveryCodes: vi.fn(),
  requestEmailVerification: vi.fn(),
  useAuth: vi.fn(),
  ApiError: class extends Error {
    status: number;
    code: string;

    constructor(message: string, status = 400, code = '') {
      super(message);
      this.status = status;
      this.code = code;
    }
  },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mocks.routerReplace }),
  useSearchParams: () => ({ get: () => null }),
  usePathname: () => '/admin/orders',
}));

vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

vi.mock('@/components/providers/AuthProvider', () => ({
  useAuth: mocks.useAuth,
  usePermissions: () => ({ permissions: [], can: () => true }),
  getAuthErrorMessage: (error: unknown) =>
    error instanceof Error ? error.message : 'Unable to continue.',
}));

vi.mock('@/lib/api/client', () => ({
  api: {
    verifyMfa: mocks.verifyMfa,
    startMfaEnrollment: mocks.startMfaEnrollment,
    confirmMfaEnrollment: mocks.confirmMfaEnrollment,
    rotateMfaRecoveryCodes: mocks.rotateMfaRecoveryCodes,
    acknowledgeMfaRecoveryCodes: mocks.acknowledgeMfaRecoveryCodes,
    requestEmailVerification: mocks.requestEmailVerification,
  },
  ApiError: mocks.ApiError,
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

const pendingStaffUser: AuthUser = {
  ...staffUser,
  mfaRecoveryAcknowledgementPending: true,
};

const acknowledgedResponse: AuthResponse = {
  user: { ...staffUser, mfaRecoveryAcknowledgementPending: false },
  permissions: ['products:read'],
};

const customerUser: AuthUser = {
  ...staffUser,
  id: 'customer-1',
  name: 'Customer',
  email: 'customer@example.test',
  role: 'customer',
};

let observedPendingAcknowledgement = false;

const authenticatedResponse: AuthResponse = {
  user: staffUser,
  permissions: ['products:read'],
};

async function startAdminChallenge(purpose: 'login' | 'setup' = 'login') {
  mocks.login.mockResolvedValue({
    mfaRequired: true,
    challenge: {
      id: 'challenge-1',
      expiresAt: '2026-01-01T00:05:00.000Z',
      purpose,
    },
  });
  render(<AdminLoginForm />);
  fireEvent.change(screen.getByLabelText('Email address'), {
    target: { value: 'admin@example.test' },
  });
  fireEvent.change(screen.getByLabelText('Password'), {
    target: { value: 'password' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  await screen.findByRole('heading', {
    name:
      purpose === 'setup'
        ? 'Set up an authenticator'
        : 'Enter a verification code',
  });
}

function RecoveryGateHarness() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [pendingAcknowledgement, setPendingAcknowledgement] = useState(false);
  const setPendingRecoveryAcknowledgement = useCallback((pending: boolean) => {
    observedPendingAcknowledgement = pending;
    setPendingAcknowledgement(pending);
  }, []);
  mocks.useAuth.mockReturnValue({
    user,
    isLoading: false,
    pendingRecoveryAcknowledgement: pendingAcknowledgement,
    setPendingRecoveryAcknowledgement,
    login: mocks.login,
    register: mocks.register,
    completeMfaAuthentication: mocks.completeMfaAuthentication,
  });

  return (
    <>
      <button type="button" onClick={() => setUser(staffUser)}>
        Simulate staff session refresh
      </button>
      <AdminPortalGate>
        <AdminLoginForm />
      </AdminPortalGate>
    </>
  );
}
afterEach(cleanup);

beforeEach(() => {
  vi.clearAllMocks();
  observedPendingAcknowledgement = false;
  mocks.useAuth.mockReturnValue({
    user: null,
    isLoading: false,
    pendingRecoveryAcknowledgement: false,
    setPendingRecoveryAcknowledgement: mocks.setPendingRecoveryAcknowledgement,
    login: mocks.login,
    register: mocks.register,
    completeMfaAuthentication: mocks.completeMfaAuthentication,
  });
  mocks.completeMfaAuthentication.mockResolvedValue(undefined);
  mocks.acknowledgeMfaRecoveryCodes.mockResolvedValue(acknowledgedResponse);
  mocks.register.mockResolvedValue(undefined);
  mocks.requestEmailVerification.mockResolvedValue({
    message:
      'If an account exists and requires verification, a verification email has been sent.',
  });
  mocks.startMfaEnrollment.mockResolvedValue({
    qrCodeDataUrl: 'data:image/png;base64,fixture',
    secret: 'fixture-secret',
  });
});

describe('AdminLoginForm MFA authentication', () => {
  it('lets invited staff request another verification email before signing in', async () => {
    mocks.login.mockRejectedValue(
      new mocks.ApiError(
        'Verify your staff email address before signing in.',
        403,
        'STAFF_EMAIL_NOT_VERIFIED',
      ),
    );
    render(<AdminLoginForm />);
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'sister@example.test' },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'password' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Resend verification email',
      }),
    );

    expect(mocks.requestEmailVerification).toHaveBeenCalledWith(
      'sister@example.test',
    );
    expect(await screen.findByText(/If an account exists and requires verification/)).toBeTruthy();
  });

  it('remounts the code input when transitioning from credentials to MFA', async () => {
    mocks.login.mockResolvedValue({
      mfaRequired: true,
      challenge: {
        id: 'challenge-1',
        expiresAt: '2026-01-01T00:05:00.000Z',
        purpose: 'login',
      },
    });
    render(<AdminLoginForm />);
    const emailInput = screen.getByLabelText('Email address');
    fireEvent.change(emailInput, {
      target: { value: 'admin@example.test' },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'password' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    await screen.findByRole('heading', { name: 'Enter a verification code' });

    expect(screen.getByLabelText('Verification code')).not.toBe(emailInput);
  });

  it('updates authentication before navigating after successful verification', async () => {
    await startAdminChallenge();
    mocks.verifyMfa.mockResolvedValue(authenticatedResponse);
    fireEvent.change(screen.getByLabelText('Verification code'), {
      target: { value: '123456' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    await waitFor(() =>
      expect(mocks.completeMfaAuthentication).toHaveBeenCalledWith(
        authenticatedResponse,
      ),
    );
    expect(
      screen.queryByRole('heading', { name: 'Save your recovery codes' }),
    ).toBeNull();
    expect(mocks.routerReplace).toHaveBeenCalledWith('/admin');
  });

  it('displays enrollment codes once and gates authentication on acknowledgement', async () => {
    const storageWrite = vi.spyOn(Storage.prototype, 'setItem');
    await startAdminChallenge('setup');
    mocks.confirmMfaEnrollment.mockResolvedValue({
      user: staffUser,
      permissions: ['products:read'],
      recoveryCodes: ['recovery-code-one', 'recovery-code-two'],
    });
    fireEvent.change(screen.getByLabelText('Verification code'), {
      target: { value: '123456' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(
      await screen.findByRole('heading', { name: 'Save your recovery codes' }),
    ).toBeTruthy();
    expect(screen.getByText('recovery-code-one')).toBeTruthy();
    expect(screen.getByText('recovery-code-two')).toBeTruthy();
    expect(mocks.completeMfaAuthentication).not.toHaveBeenCalled();
    expect(mocks.routerReplace).not.toHaveBeenCalled();
    expect(storageWrite).not.toHaveBeenCalled();

    const acknowledgeButton = screen.getByRole('button', { name: /continue/i });
    expect((acknowledgeButton as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(
      screen.getByRole('checkbox', {
        name: 'I have securely saved these recovery codes.',
      }),
    );
    expect((acknowledgeButton as HTMLButtonElement).disabled).toBe(false);
    expect(mocks.completeMfaAuthentication).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole('button', {
        name: 'I saved my recovery codes — continue',
      }),
    );

    await waitFor(() =>
      expect(mocks.completeMfaAuthentication).toHaveBeenCalledWith(
        acknowledgedResponse,
      ),
    );
    expect(mocks.acknowledgeMfaRecoveryCodes).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('recovery-code-one')).toBeNull();
    expect(mocks.setPendingRecoveryAcknowledgement).toHaveBeenCalledWith(false);
    expect(mocks.routerReplace).toHaveBeenCalledWith('/admin');
    expect(storageWrite).not.toHaveBeenCalled();
  });

  it('rotates codes after reauthentication when a refreshed session is still pending acknowledgement', async () => {
    mocks.useAuth.mockReturnValue({
      user: pendingStaffUser,
      isLoading: false,
      pendingRecoveryAcknowledgement: true,
      setPendingRecoveryAcknowledgement:
        mocks.setPendingRecoveryAcknowledgement,
      login: mocks.login,
      register: mocks.register,
      completeMfaAuthentication: mocks.completeMfaAuthentication,
    });
    mocks.login.mockResolvedValue({
      mfaRequired: true,
      challenge: {
        id: 'challenge-2',
        expiresAt: '2026-01-01T00:05:00.000Z',
        purpose: 'login',
      },
    });
    mocks.verifyMfa.mockResolvedValue({
      user: pendingStaffUser,
      permissions: ['products:read'],
    });
    mocks.rotateMfaRecoveryCodes.mockResolvedValue({
      recoveryCodes: ['fresh-code-one', 'fresh-code-two'],
      user: pendingStaffUser,
      permissions: ['products:read'],
    });
    mocks.acknowledgeMfaRecoveryCodes.mockResolvedValue(acknowledgedResponse);

    render(<AdminLoginForm />);
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: pendingStaffUser.email },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'password' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await screen.findByRole('heading', { name: 'Enter a verification code' });
    fireEvent.change(screen.getByLabelText('Verification code'), {
      target: { value: '123456' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(await screen.findByText('fresh-code-one')).toBeTruthy();
    expect(mocks.rotateMfaRecoveryCodes).toHaveBeenCalledTimes(1);
    expect(mocks.completeMfaAuthentication).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole('checkbox', {
        name: 'I have securely saved these recovery codes.',
      }),
    );
    fireEvent.click(
      screen.getByRole('button', {
        name: /I saved my recovery codes/,
      }),
    );

    await waitFor(() => {
      expect(mocks.acknowledgeMfaRecoveryCodes).toHaveBeenCalledTimes(1);
      expect(mocks.completeMfaAuthentication).toHaveBeenCalledWith(
        acknowledgedResponse,
      );
      expect(mocks.routerReplace).toHaveBeenCalledWith('/admin');
    });
    expect(screen.queryByText('fresh-code-one')).toBeNull();
  });

  it('keeps pending staff on the sign-in form after a refreshed session', async () => {
    mocks.useAuth.mockReturnValue({
      user: pendingStaffUser,
      isLoading: false,
      pendingRecoveryAcknowledgement: true,
      setPendingRecoveryAcknowledgement:
        mocks.setPendingRecoveryAcknowledgement,
      login: mocks.login,
      register: mocks.register,
      completeMfaAuthentication: mocks.completeMfaAuthentication,
    });
    const queryClient = new QueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <AdminPortalGate>
          <p>Staff sign in remains available</p>
        </AdminPortalGate>
      </QueryClientProvider>,
    );

    expect(
      await screen.findByText('Staff sign in remains available'),
    ).toBeTruthy();
    expect(mocks.routerReplace).not.toHaveBeenCalled();
  });

  it('redirects pending staff away from direct admin routes', async () => {
    const queryClient = new QueryClient();
    mocks.useAuth.mockReturnValue({
      user: pendingStaffUser,
      isLoading: false,
      pendingRecoveryAcknowledgement: true,
      setPendingRecoveryAcknowledgement:
        mocks.setPendingRecoveryAcknowledgement,
    });
    render(
      <QueryClientProvider client={queryClient}>
        <AdminAccessGuard>
          <p>Protected admin content</p>
        </AdminAccessGuard>
      </QueryClientProvider>,
    );

    expect(await screen.findByRole('status')).toBeTruthy();
    expect(screen.queryByText('Protected admin content')).toBeNull();
    await waitFor(() =>
      expect(mocks.routerReplace).toHaveBeenCalledWith(
        '/admin/login?next=%2Fadmin%2Forders',
      ),
    );
  });

  it('keeps recovery codes visible and blocks navigation if staff auth refreshes before acknowledgement', async () => {
    mocks.login.mockResolvedValue({
      mfaRequired: true,
      challenge: {
        id: 'challenge-1',
        expiresAt: '2026-01-01T00:05:00.000Z',
        purpose: 'setup',
      },
    });
    mocks.confirmMfaEnrollment.mockImplementation(async () => {
      expect(observedPendingAcknowledgement).toBe(true);
      return {
        user: staffUser,
        permissions: ['products:read'],
        recoveryCodes: ['gated-recovery-code'],
      };
    });
    const queryClient = new QueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <RecoveryGateHarness />
      </QueryClientProvider>,
    );
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'admin@example.test' },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'password' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await screen.findByRole('heading', { name: 'Set up an authenticator' });
    fireEvent.change(screen.getByLabelText('Verification code'), {
      target: { value: '123456' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(
      await screen.findByRole('heading', { name: 'Save your recovery codes' }),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole('button', { name: 'Simulate staff session refresh' }),
    );

    expect(await screen.findByText('gated-recovery-code')).toBeTruthy();
    expect(
      screen.getByRole('heading', { name: 'Save your recovery codes' }),
    ).toBeTruthy();
    expect(mocks.completeMfaAuthentication).not.toHaveBeenCalled();
    expect(mocks.routerReplace).not.toHaveBeenCalled();
    expect(observedPendingAcknowledgement).toBe(true);
  });
  it('preserves recovery-code submission and reports an OTP/API failure', async () => {
    await startAdminChallenge();
    mocks.verifyMfa.mockRejectedValue(
      new mocks.ApiError('That verification code is invalid.', 401),
    );
    fireEvent.change(screen.getByLabelText('Verification code'), {
      target: { value: 'RECOVERY-CODE' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect((await screen.findByRole('alert')).textContent).toContain(
      'That verification code is invalid.',
    );
    expect(mocks.verifyMfa).toHaveBeenCalledWith(
      'challenge-1',
      'RECOVERY-CODE',
    );
    expect(mocks.completeMfaAuthentication).not.toHaveBeenCalled();
    expect(mocks.routerReplace).not.toHaveBeenCalled();

    mocks.verifyMfa.mockResolvedValue(authenticatedResponse);
    fireEvent.change(screen.getByLabelText('Verification code'), {
      target: { value: '123456' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() =>
      expect(mocks.completeMfaAuthentication).toHaveBeenCalledWith(
        authenticatedResponse,
      ),
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(mocks.routerReplace).toHaveBeenCalledWith('/admin');
  });

  it('stays on MFA and displays an auth-refresh error when the session cannot be confirmed', async () => {
    await startAdminChallenge();
    mocks.verifyMfa.mockResolvedValue({});
    mocks.completeMfaAuthentication.mockRejectedValue(
      new Error('refresh failed'),
    );
    fireEvent.change(screen.getByLabelText('Verification code'), {
      target: { value: '123456' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Your staff session could not be refreshed. Please try again.',
    );
    expect(
      screen.getByRole('heading', { name: 'Enter a verification code' }),
    ).toBeTruthy();
    expect(mocks.routerReplace).not.toHaveBeenCalled();
  });

  it('ignores duplicate MFA submissions while verification is pending', async () => {
    await startAdminChallenge();
    let resolveVerification!: (response: AuthResponse) => void;
    mocks.verifyMfa.mockReturnValue(
      new Promise<AuthResponse>((resolve) => {
        resolveVerification = resolve;
      }),
    );
    fireEvent.change(screen.getByLabelText('Verification code'), {
      target: { value: '123456' },
    });
    const form = screen
      .getByRole('button', { name: 'Continue' })
      .closest('form');
    if (!form) throw new Error('MFA form was not rendered');
    fireEvent.submit(form);
    fireEvent.submit(form);

    expect(mocks.verifyMfa).toHaveBeenCalledTimes(1);
    await act(async () => resolveVerification(authenticatedResponse));
    await waitFor(() =>
      expect(mocks.routerReplace).toHaveBeenCalledWith('/admin'),
    );
  });
});

describe('customer login', () => {
  it('continues to use the customer portal and redirects customers to the storefront', async () => {
    mocks.login.mockResolvedValue({ user: customerUser, permissions: [] });
    render(<LoginForm />);
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: customerUser.email },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'password' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() =>
      expect(mocks.login).toHaveBeenCalledWith({
        email: customerUser.email,
        password: 'password',
        portal: 'customer',
      }),
    );
    expect(mocks.routerReplace).toHaveBeenCalledWith('/');
  });

  it('keeps customer registration behavior unchanged', async () => {
    render(<RegisterForm />);
    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'New Customer' },
    });
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'new@example.test' },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'secure-password' },
    });
    fireEvent.change(screen.getByLabelText('Confirm password'), {
      target: { value: 'secure-password' },
    });
    fireEvent.click(
      screen.getByRole('checkbox', {
        name: 'I agree to create an account and provide these details.',
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    await waitFor(() =>
      expect(mocks.register).toHaveBeenCalledWith({
        name: 'New Customer',
        email: 'new@example.test',
        password: 'secure-password',
      }),
    );
    expect(mocks.routerReplace).toHaveBeenCalledWith('/');
  });
});
