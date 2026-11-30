'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Suspense,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button, Input } from '@/components/ui';
import { useAuth } from '@/components/providers/AuthProvider';
import { api, ApiError } from '@/lib/api/client';
import type { AuthResponse } from '@/lib/api/types';

const adminLoginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
  password: z.string().min(1, 'Enter your password.'),
});

type AdminLoginValues = z.infer<typeof adminLoginSchema>;

export function AdminLoginForm() {
  return (
    <Suspense
      fallback={
        <p className="auth-loading" role="status">
          Loading staff sign in…
        </p>
      }
    >
      <AdminLoginFormContent />
    </Suspense>
  );
}

function AdminLoginFormContent() {
  const {
    login,
    user,
    completeMfaAuthentication,
    pendingRecoveryAcknowledgement,
    setPendingRecoveryAcknowledgement,
  } = useAuth();
  const router = useRouter();
  const errorId = useId();
  const mfaSubmissionInProgress = useRef(false);
  const recoveryCodesRef = useRef<string[] | null>(null);
  const enrollmentAuthResponseRef = useRef<AuthResponse | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [recoveryCodesAcknowledged, setRecoveryCodesAcknowledged] =
    useState(false);
  const [recoveryCodesCopyMessage, setRecoveryCodesCopyMessage] = useState('');
  const [visible, setVisible] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [verificationRequired, setVerificationRequired] = useState(false);
  const [verificationMessage, setVerificationMessage] = useState('');
  const [verificationRequesting, setVerificationRequesting] = useState(false);
  const [challengeId, setChallengeId] = useState('');
  const [challengePurpose, setChallengePurpose] = useState<'login' | 'setup'>();
  const [mfaCode, setMfaCode] = useState('');
  const [mfaSubmitting, setMfaSubmitting] = useState(false);
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState('');
  const [mfaSecret, setMfaSecret] = useState('');
  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<AdminLoginValues>({ resolver: zodResolver(adminLoginSchema) });

  useEffect(
    () => () => {
      recoveryCodesRef.current = null;
      enrollmentAuthResponseRef.current = null;
      setPendingRecoveryAcknowledgement(false);
    },
    [setPendingRecoveryAcknowledgement],
  );

  const submit = handleSubmit(async (values) => {
    setErrorMessage('');
    setVerificationRequired(false);
    setVerificationMessage('');
    try {
      const result = await login({ ...values, portal: 'admin' });
      if (result.mfaRequired && result.challenge) {
        setChallengeId(result.challenge.id);
        setChallengePurpose(result.challenge.purpose);
        if (result.challenge.purpose === 'setup') {
          const enrollment = await api.startMfaEnrollment(result.challenge.id);
          setQrCodeDataUrl(enrollment.qrCodeDataUrl);
          setMfaSecret(enrollment.secret);
        }
      }
    } catch (error) {
      setVerificationRequired(
        error instanceof ApiError && error.code === 'STAFF_EMAIL_NOT_VERIFIED',
      );
      setErrorMessage(
        error instanceof ApiError
          ? error.message
          : 'Staff sign in could not be completed.',
      );
    }
  });

  const resendVerification = async () => {
    const email = getValues('email').trim();
    if (!email || verificationRequesting) return;
    setVerificationRequesting(true);
    setVerificationMessage('');
    try {
      const result = await api.requestEmailVerification(email);
      setVerificationMessage(result.message);
    } catch (error) {
      setVerificationMessage(
        error instanceof ApiError
          ? error.message
          : 'A verification email could not be requested.',
      );
    } finally {
      setVerificationRequesting(false);
    }
  };

  if (
    user &&
    user.role !== 'customer' &&
    !pendingRecoveryAcknowledgement &&
    !user.mfaRecoveryAcknowledgementPending
  ) {
    return (
      <p className="auth-loading" role="status">
        Checking staff access…
      </p>
    );
  }

  const completeEnrollmentAuthentication = async () => {
    if (mfaSubmissionInProgress.current) return;
    mfaSubmissionInProgress.current = true;
    setMfaSubmitting(true);
    setErrorMessage('');
    try {
      let response = enrollmentAuthResponseRef.current;
      if (!response) throw new Error('Enrollment session is unavailable.');
      if (response.user?.mfaRecoveryAcknowledgementPending !== false) {
        response = await api.acknowledgeMfaRecoveryCodes();
        if (!response.user)
          throw new Error('Acknowledgement response is unavailable.');
        enrollmentAuthResponseRef.current = response;
      }
      setPendingRecoveryAcknowledgement(false);
      recoveryCodesRef.current = null;
      setRecoveryCodes(null);
      setRecoveryCodesCopyMessage('');
      await completeMfaAuthentication(response);
      enrollmentAuthResponseRef.current = null;
      router.replace('/admin');
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError
          ? error.message
          : 'Your staff session could not be refreshed. Please try again.',
      );
    } finally {
      mfaSubmissionInProgress.current = false;
      setMfaSubmitting(false);
    }
  };

  const acknowledgeRecoveryCodes = () => {
    if (!recoveryCodesAcknowledged || mfaSubmissionInProgress.current) return;
    void completeEnrollmentAuthentication();
  };

  const copyRecoveryCodes = async () => {
    const codes = recoveryCodesRef.current;
    if (!codes) return;
    try {
      if (!navigator.clipboard?.writeText)
        throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(codes.join('\n'));
      setRecoveryCodesCopyMessage('Recovery codes copied to clipboard.');
    } catch {
      setRecoveryCodesCopyMessage(
        'Copy is unavailable. Please copy the codes manually.',
      );
    }
  };

  if (challengeId) {
    const submitMfa = async (event: FormEvent) => {
      event.preventDefault();
      if (mfaSubmissionInProgress.current) return;
      mfaSubmissionInProgress.current = true;
      setMfaSubmitting(true);
      setErrorMessage('');

      if (challengePurpose === 'setup') {
        setPendingRecoveryAcknowledgement(true);
        try {
          const result = await api.confirmMfaEnrollment(challengeId, mfaCode);
          if (
            !Array.isArray(result.recoveryCodes) ||
            result.recoveryCodes.length === 0
          ) {
            throw new Error('Recovery codes were not returned.');
          }
          recoveryCodesRef.current = result.recoveryCodes;
          enrollmentAuthResponseRef.current = {
            user: result.user,
            permissions: result.permissions,
          };
          setRecoveryCodesCopyMessage('');
          setRecoveryCodesAcknowledged(false);
          setRecoveryCodes(result.recoveryCodes);
        } catch (error) {
          setErrorMessage(
            error instanceof ApiError
              ? error.message
              : 'MFA verification could not be completed.',
          );
        } finally {
          mfaSubmissionInProgress.current = false;
          setMfaSubmitting(false);
        }
        return;
      }

      let authResponse: AuthResponse;
      try {
        authResponse = await api.verifyMfa(challengeId, mfaCode);
      } catch (error) {
        setErrorMessage(
          error instanceof ApiError
            ? error.message
            : 'MFA verification could not be completed.',
        );
        mfaSubmissionInProgress.current = false;
        setMfaSubmitting(false);
        return;
      }

      if (authResponse.user?.mfaRecoveryAcknowledgementPending) {
        setPendingRecoveryAcknowledgement(true);
        try {
          const rotated = await api.rotateMfaRecoveryCodes();
          if (
            !Array.isArray(rotated.recoveryCodes) ||
            rotated.recoveryCodes.length === 0
          ) {
            throw new Error('Recovery codes were not returned.');
          }
          recoveryCodesRef.current = rotated.recoveryCodes;
          enrollmentAuthResponseRef.current = {
            user: rotated.user,
            permissions: rotated.permissions,
          };
          setRecoveryCodesCopyMessage('');
          setRecoveryCodesAcknowledged(false);
          setRecoveryCodes(rotated.recoveryCodes);
        } catch (error) {
          setChallengeId('');
          setChallengePurpose(undefined);
          setErrorMessage(
            error instanceof ApiError
              ? error.message
              : 'Recovery codes could not be refreshed. Sign in again to retry.',
          );
        }
        mfaSubmissionInProgress.current = false;
        setMfaSubmitting(false);
        return;
      }

      try {
        await completeMfaAuthentication(authResponse);
        router.replace('/admin');
      } catch {
        setErrorMessage(
          'Your staff session could not be refreshed. Please try again.',
        );
      } finally {
        mfaSubmissionInProgress.current = false;
        setMfaSubmitting(false);
      }
    };

    if (recoveryCodes) {
      return (
        <section className="auth-form-content">
          <p className="auth-kicker">MFA verification</p>
          <h1>Save your recovery codes</h1>
          <p className="auth-intro">
            Save these codes securely. Each code can be used once to access your
            account. These codes replace previously issued codes and will not be
            shown again after you continue.
          </p>
          <ul aria-label="Recovery codes" className="auth-recovery-codes">
            {recoveryCodes.map((code, index) => (
              <li key={`${index}-${code}`}>{code}</li>
            ))}
          </ul>
          <Button
            type="button"
            variant="secondary"
            onClick={() => void copyRecoveryCodes()}
          >
            Copy recovery codes
          </Button>
          {recoveryCodesCopyMessage ? (
            <p role="status">{recoveryCodesCopyMessage}</p>
          ) : null}
          <label className="auth-consent">
            <input
              type="checkbox"
              checked={recoveryCodesAcknowledged}
              onChange={(event) =>
                setRecoveryCodesAcknowledged(event.target.checked)
              }
            />
            <span>I have securely saved these recovery codes.</span>
          </label>
          <Button
            type="button"
            loading={mfaSubmitting}
            disabled={!recoveryCodesAcknowledged}
            onClick={acknowledgeRecoveryCodes}
          >
            I saved my recovery codes — continue
          </Button>
        </section>
      );
    }

    if (recoveryCodesAcknowledged) {
      return (
        <section className="auth-form-content">
          <p className="auth-kicker">MFA verification</p>
          <h1>Recovery codes saved</h1>
          <p className="auth-intro">
            Your recovery codes are hidden. Confirm your staff session to
            continue.
          </p>
          {errorMessage ? (
            <div className="auth-alert" id={errorId} role="alert">
              {errorMessage}
            </div>
          ) : null}
          <Button
            type="button"
            loading={mfaSubmitting}
            onClick={() => void completeEnrollmentAuthentication()}
          >
            Continue to staff workspace
          </Button>
        </section>
      );
    }

    return (
      <section className="auth-form-content">
        <p className="auth-kicker">MFA verification</p>
        <h1>
          {challengePurpose === 'setup'
            ? 'Set up an authenticator'
            : 'Enter a verification code'}
        </h1>
        {challengePurpose === 'setup' ? (
          <>
            {qrCodeDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={qrCodeDataUrl}
                alt="Dainty Bloom authenticator QR code"
              />
            ) : null}
            <p className="auth-intro">
              Scan the QR code or enter this setup key:{' '}
              <strong>{mfaSecret}</strong>
            </p>
          </>
        ) : (
          <p className="auth-intro">
            Enter the 6-digit code from your authenticator app or use a recovery
            code.
          </p>
        )}
        {errorMessage ? (
          <div className="auth-alert" id={errorId} role="alert">
            {errorMessage}
          </div>
        ) : null}
        <form key="mfa" className="auth-form" onSubmit={submitMfa}>
          <Input
            label="Verification code"
            value={mfaCode}
            onChange={(event) => setMfaCode(event.target.value)}
            autoComplete="one-time-code"
            disabled={mfaSubmitting}
          />
          <Button type="submit" loading={mfaSubmitting}>
            Continue
          </Button>
        </form>
      </section>
    );
  }

  return (
    <section className="auth-form-content">
      <p className="auth-kicker">STAFF WORKSPACE</p>
      <h1>Welcome back</h1>
      <p className="auth-intro">Sign in to your Dainty Bloom workspace.</p>
      {errorMessage ? (
        <div className="auth-alert" id={errorId} role="alert">
          {errorMessage}
        </div>
      ) : null}
      {verificationRequired ? (
        <div className="auth-verification-resend">
          <Button
            type="button"
            variant="secondary"
            loading={verificationRequesting}
            onClick={() => void resendVerification()}
          >
            Resend verification email
          </Button>
          {verificationMessage ? (
            <p role="status">{verificationMessage}</p>
          ) : null}
        </div>
      ) : null}
      <form
        key="credentials"
        className="auth-form"
        aria-describedby={errorMessage ? errorId : undefined}
        onSubmit={(event) => void submit(event)}
        noValidate
      >
        <Input
          label="Email address"
          type="email"
          autoComplete="username"
          error={errors.email?.message}
          {...register('email', {
            onChange: () => {
              setVerificationRequired(false);
              setVerificationMessage('');
            },
          })}
        />
        <div className="password-field">
          <Input
            label="Password"
            type={visible ? 'text' : 'password'}
            autoComplete="current-password"
            error={errors.password?.message}
            {...register('password')}
          />
          <button
            className="password-toggle"
            type="button"
            aria-label={visible ? 'Hide password' : 'Show password'}
            aria-pressed={visible}
            onClick={() => setVisible((current) => !current)}
          >
            {visible ? (
              <EyeOff aria-hidden="true" size={18} />
            ) : (
              <Eye aria-hidden="true" size={18} />
            )}
          </button>
        </div>
        <div className="auth-link-row">
          <span>Need help accessing your account?</span>
          <Link href="/contact">Contact us</Link>
        </div>
        <Button type="submit" loading={isSubmitting}>
          Sign in
        </Button>
      </form>
    </section>
  );
}
