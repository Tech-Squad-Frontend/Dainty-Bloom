import type { Request, RequestHandler, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { requirePermission } from '../src/middleware/requirePermission';
import {
  requireRecentMfa,
  requireRecoveryAcknowledgementComplete,
} from '../src/middleware/requireRecentMfa';
import { requireRole } from '../src/middleware/requireRole';
import type { IUser } from '../src/models/User';

function runMiddleware(middleware: RequestHandler, user: Partial<IUser>) {
  const next = vi.fn();
  middleware({ user } as unknown as Request, {} as Response, next);
  return next;
}

describe('pending MFA recovery acknowledgement authorization', () => {
  it('blocks staff permission and role routes with a stable error', () => {
    const user = {
      role: 'admin',
      mfaEnabled: true,
      mfaRecoveryAcknowledgementPending: true,
      recentMfaExpiresAt: new Date(Date.now() + 60_000),
    } as Partial<IUser>;

    for (const next of [
      runMiddleware(requirePermission('analytics:read'), user),
      runMiddleware(requireRole('admin'), user),
      runMiddleware(requireRecentMfa(), user),
      runMiddleware(requireRecoveryAcknowledgementComplete, user),
    ]) {
      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({ code: 'MFA_RECOVERY_ACK_REQUIRED' }),
      );
    }
  });

  it('allows only the recovery workflow through the recent-MFA gate', () => {
    const next = runMiddleware(
      requireRecentMfa(10, { allowRecoveryAcknowledgementPending: true }),
      {
        role: 'admin',
        mfaEnabled: true,
        mfaRecoveryAcknowledgementPending: true,
        recentMfaExpiresAt: new Date(Date.now() + 60_000),
      } as Partial<IUser>,
    );

    expect(next).toHaveBeenCalledWith();
  });

  it('allows ordinary staff permissions after the recent-MFA window expires', () => {
    const next = runMiddleware(requirePermission('analytics:read'), {
      role: 'admin',
      mfaEnabled: true,
      mfaRecoveryAcknowledgementPending: false,
      recentMfaExpiresAt: new Date(Date.now() - 60_000),
    } as Partial<IUser>);

    expect(next).toHaveBeenCalledWith();
  });

  it('keeps customer recent-MFA behavior unchanged', () => {
    const next = runMiddleware(requireRecentMfa(), {
      role: 'customer',
      mfaEnabled: false,
      mfaRecoveryAcknowledgementPending: false,
    } as Partial<IUser>);

    expect(next).toHaveBeenCalledWith();
  });
});
