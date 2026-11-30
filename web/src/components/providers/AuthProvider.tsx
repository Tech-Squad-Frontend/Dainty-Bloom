'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  api,
  ApiError,
  isTransientApiError,
  shouldRetryApiQuery,
} from '@/lib/api/client';
import type {
  AuthCredentials,
  AuthResponse,
  AuthUser,
  Permission,
  RegisterInput,
} from '@/lib/api/types';

interface AuthContextValue {
  user: AuthUser | null;
  permissions: Permission[];
  isLoading: boolean;
  pendingRecoveryAcknowledgement: boolean;
  setPendingRecoveryAcknowledgement: (pending: boolean) => void;
  authError: unknown;
  retryAuth: () => Promise<void>;
  login: (credentials: AuthCredentials) => Promise<AuthResponse>;
  register: (input: RegisterInput) => Promise<void>;
  completeMfaAuthentication: (response: AuthResponse) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const MFA_AUTH_TRANSITION_TIMEOUT_MS = 5_000;

interface PendingMfaTransition {
  userId: string;
  timeoutId: ReturnType<typeof setTimeout>;
  resolve: () => void;
  reject: (error: Error) => void;
}

function hasAuthenticatedStaffSession(
  response: AuthResponse,
): response is AuthResponse & { user: AuthUser; permissions: Permission[] } {
  if (!response || typeof response !== 'object') return false;
  const user = response.user;
  return (
    typeof user?.id === 'string' &&
    user.id.trim().length > 0 &&
    typeof user.email === 'string' &&
    user.email.trim().length > 0 &&
    user.accountState === 'active' &&
    (user.role === 'admin' ||
      user.role === 'production' ||
      user.role === 'support') &&
    Array.isArray(response.permissions)
  );
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [loggedOut, setLoggedOut] = useState(false);
  const [pendingRecoveryAcknowledgement, setPendingRecoveryAcknowledgement] =
    useState(false);
  const loggedOutRef = useRef(false);
  const providerMountedRef = useRef(false);
  const authLifecycleVersionRef = useRef(0);
  const logoutInProgressRef = useRef(false);
  const [mfaAuthTransitionUserId, setMfaAuthTransitionUserId] = useState<
    string | null
  >(null);
  const mfaTransitionResolverRef = useRef<PendingMfaTransition | null>(null);
  const settleMfaTransition = useCallback(
    (pending: PendingMfaTransition, error?: Error) => {
      if (mfaTransitionResolverRef.current !== pending) return;
      clearTimeout(pending.timeoutId);
      mfaTransitionResolverRef.current = null;
      if (providerMountedRef.current) setMfaAuthTransitionUserId(null);
      if (error) pending.reject(error);
      else pending.resolve();
    },
    [],
  );
  useEffect(() => {
    providerMountedRef.current = true;
    return () => {
      providerMountedRef.current = false;
      authLifecycleVersionRef.current += 1;
      const pending = mfaTransitionResolverRef.current;
      if (pending) {
        settleMfaTransition(
          pending,
          new Error('The staff session provider was unmounted.'),
        );
      }
    };
  }, [settleMfaTransition]);

  const {
    data: meData,
    error: meError,
    isLoading: meIsLoading,
    isFetching: meIsFetching,
    refetch: refetchMe,
  } = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: async () => {
      try {
        return await api.me();
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
    retry: shouldRetryApiQuery,
  });

  useEffect(() => {
    const onLoggedOut = () => {
      authLifecycleVersionRef.current += 1;
      logoutInProgressRef.current = true;
      loggedOutRef.current = true;
      setLoggedOut(true);
      setPendingRecoveryAcknowledgement(false);
      const pending = mfaTransitionResolverRef.current;
      if (pending) {
        settleMfaTransition(
          pending,
          new Error('The staff session ended before confirmation completed.'),
        );
      }
      queryClient.setQueryData(['auth', 'me'], null);
    };
    window.addEventListener('auth:logged-out', onLoggedOut);
    return () => window.removeEventListener('auth:logged-out', onLoggedOut);
  }, [queryClient, settleMfaTransition]);

  useEffect(() => {
    const pending = mfaTransitionResolverRef.current;
    if (
      pending &&
      !loggedOut &&
      mfaAuthTransitionUserId === pending.userId &&
      meData?.user?.id === pending.userId
    ) {
      settleMfaTransition(pending);
    }
  }, [
    loggedOut,
    meData?.user?.id,
    mfaAuthTransitionUserId,
    settleMfaTransition,
  ]);
  const refreshCustomerData = useCallback(async () => {
    loggedOutRef.current = false;
    logoutInProgressRef.current = false;
    setLoggedOut(false);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['auth', 'me'] }),
      queryClient.invalidateQueries({ queryKey: ['cart-summary'] }),
      queryClient.invalidateQueries({ queryKey: ['wishlist'] }),
    ]);
  }, [queryClient]);
  const retryAuth = useCallback(async () => {
    await refetchMe();
  }, [refetchMe]);

  const login = useCallback(
    async (credentials: AuthCredentials) => {
      authLifecycleVersionRef.current += 1;
      logoutInProgressRef.current = false;
      loggedOutRef.current = false;
      const result = await api.login(credentials);
      if (result.user && result.permissions) {
        queryClient.setQueryData(['auth', 'me'], result);
        await refreshCustomerData();
      }
      return result;
    },
    [queryClient, refreshCustomerData],
  );

  const completeMfaAuthentication = useCallback(
    async (response: AuthResponse) => {
      let verifiedResponse = response;
      const lifecycleVersion = authLifecycleVersionRef.current;
      const ensureCurrentSession = () => {
        if (
          authLifecycleVersionRef.current !== lifecycleVersion ||
          logoutInProgressRef.current ||
          loggedOutRef.current
        ) {
          throw new Error(
            'The staff session changed before confirmation completed.',
          );
        }
      };
      ensureCurrentSession();
      if (!hasAuthenticatedStaffSession(verifiedResponse))
        verifiedResponse = await api.me();
      ensureCurrentSession();
      if (!hasAuthenticatedStaffSession(verifiedResponse))
        throw new Error(
          'The authenticated staff session could not be confirmed.',
        );
      const { user, permissions } = verifiedResponse;
      await queryClient.cancelQueries({
        queryKey: ['auth', 'me'],
        exact: true,
      });
      ensureCurrentSession();
      const previousTransition = mfaTransitionResolverRef.current;
      if (previousTransition) {
        settleMfaTransition(
          previousTransition,
          new Error('A newer staff session confirmation started.'),
        );
      }
      loggedOutRef.current = false;
      setLoggedOut(false);
      logoutInProgressRef.current = false;
      const transitionComplete = new Promise<void>((resolve, reject) => {
        let pending: PendingMfaTransition | null = null;
        const timeoutId = setTimeout(() => {
          if (!pending) return;
          settleMfaTransition(
            pending,
            new Error(
              'Staff session confirmation timed out. Please try again.',
            ),
          );
        }, MFA_AUTH_TRANSITION_TIMEOUT_MS);
        pending = { userId: user.id, timeoutId, resolve, reject };
        mfaTransitionResolverRef.current = pending;
      });
      try {
        setMfaAuthTransitionUserId(user.id);
        queryClient.setQueryData<AuthResponse>(['auth', 'me'], {
          user,
          permissions,
        });
      } catch (error) {
        const pending = mfaTransitionResolverRef.current;
        if (pending) {
          settleMfaTransition(
            pending,
            error instanceof Error
              ? error
              : new Error('Unable to update the authenticated staff session.'),
          );
        }
      }
      await transitionComplete;
    },
    [queryClient, settleMfaTransition],
  );
  const register = useCallback(
    async (input: RegisterInput) => {
      await api.register(input);
      const result = await api.login({
        email: input.email,
        password: input.password,
        portal: 'customer',
      });
      queryClient.setQueryData(['auth', 'me'], result);
      await refreshCustomerData();
    },
    [queryClient, refreshCustomerData],
  );

  const logout = useCallback(async () => {
    const wasLoggedOut = loggedOutRef.current;
    authLifecycleVersionRef.current += 1;
    logoutInProgressRef.current = true;
    loggedOutRef.current = true;
    const pending = mfaTransitionResolverRef.current;
    if (pending) {
      settleMfaTransition(
        pending,
        new Error('The staff session ended before confirmation completed.'),
      );
    }

    try {
      await api.logout();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401 && wasLoggedOut) {
        return;
      }
      logoutInProgressRef.current = false;
      loggedOutRef.current = wasLoggedOut;
      throw error;
    }
    setLoggedOut(true);
    setPendingRecoveryAcknowledgement(false);
    queryClient.setQueryData(['auth', 'me'], null);
    queryClient.clear();
  }, [queryClient, settleMfaTransition]);

  const authStateUnconfirmed = Boolean(
    meError &&
      meData?.user?.role !== 'customer' &&
      !isTransientApiError(meError),
  );
  const authCheckUnavailable = !meData && isTransientApiError(meError);
  const user =
    loggedOut || authStateUnconfirmed ? null : (meData?.user ?? null);
  const recoveryAcknowledgementPending =
    pendingRecoveryAcknowledgement ||
    user?.mfaRecoveryAcknowledgementPending === true;
  const permissions = useMemo(
    () =>
      loggedOut || authStateUnconfirmed ? [] : (meData?.permissions ?? []),
    [authStateUnconfirmed, loggedOut, meData?.permissions],
  );
  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      permissions,
      isLoading:
        (
          (meIsLoading ||
            (meIsFetching && meData?.user?.role !== 'customer') ||
            authCheckUnavailable) &&
          !loggedOut
        ) ||
        mfaAuthTransitionUserId !== null,
      pendingRecoveryAcknowledgement: recoveryAcknowledgementPending,
      setPendingRecoveryAcknowledgement,
      authError: meError,
      retryAuth,
      // These auth callbacks are invoked by event handlers, not during render.
      // eslint-disable-next-line react-hooks/refs
      login: (credentials) => login(credentials),
      // eslint-disable-next-line react-hooks/refs
      register: (input) => register(input),
      completeMfaAuthentication: (response) =>
        // eslint-disable-next-line react-hooks/refs
        completeMfaAuthentication(response),
      // eslint-disable-next-line react-hooks/refs
      logout: () => logout(),
    }),
    [
      user,
      permissions,
      meIsLoading,
      meIsFetching,
      meData?.user?.role,
      meError,
      authCheckUnavailable,
      loggedOut,
      retryAuth,
      login,
      register,
      completeMfaAuthentication,
      logout,
      mfaAuthTransitionUserId,
      recoveryAcknowledgementPending,
      setPendingRecoveryAcknowledgement,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function usePermissions() {
  const { permissions } = useAuth();
  return {
    permissions,
    can: (permission: Permission) => permissions.includes(permission),
  };
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}

export function getAuthErrorMessage(error: unknown): string {
  return error instanceof ApiError
    ? error.message
    : 'Unable to continue. Please try again.';
}
