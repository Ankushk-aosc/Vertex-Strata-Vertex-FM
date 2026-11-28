import { SetMetadata } from '@nestjs/common';
import { AppError } from '../core/errors';
import type { Principal } from '../core/request-context';

/**
 * MFA enforcement (P0-05, BRD SF-10, BACKEND_AUDIT S6). Documented default, used but not signed off by the product
 * owner (docs/04-shared-platform/IDENTITY_AND_AUTH.md): "TOTP MFA | staff required; portal optional" and
 * "Step-up MFA for: bank details change, payment batch submit, period close, SSO config".
 */

/**
 * Roles that need MFA. Every other role is a portal role (owner, occupier, committee_member, fm_client) and MFA is
 * optional for it. contractor counts as a portal role (INFERRED: an external supplier's login, needs sign-off).
 */
export const MFA_STAFF_ROLES: ReadonlySet<string> = new Set([
  'platform_admin',
  'tenant_admin',
  'strata_manager',
  'strata_accountant',
  'fm_manager',
  'fm_coordinator',
  'technician',
  'auditor',
]);

export const MFA_EXEMPT = 'vertex:mfa-exempt';
export const STEP_UP_MFA = 'vertex:step-up-mfa';

/** The route stays reachable without MFA (GET /me, POST /me/logout), so the app can send the user to enrol. */
export const MfaExempt = () => SetMetadata(MFA_EXEMPT, true);

/** The route needs MFA within the last 15 minutes (step-up), for every caller, staff or not. */
export const StepUpMfa = () => SetMetadata(STEP_UP_MFA, true);

export type MfaEnforcement = 'required' | 'off';

/**
 * Decides whether a resolved user principal may call a route. Returns the error to throw, or undefined.
 *  - Step-up routes: principal.mfaVerified (fresh MFA; for SSO, a fresh sign-in at the identity provider) or 403
 *    STEP_UP_MFA_REQUIRED. Always on: MFA_ENFORCEMENT=off does not switch it off.
 *  - Baseline: a principal holding any staff role needs MFA evidence of any age (principal.mfa) unless the route is
 *    exempt, the token came from SSO (the corporate identity provider owns MFA; INFERRED), or enforcement is off.
 */
export function mfaDecision(principal: Principal, route: { exempt: boolean; stepUp: boolean }, enforcement: MfaEnforcement): AppError | undefined {
  if (principal.actorType !== 'user') return undefined;
  if (route.stepUp && !principal.mfaVerified) {
    return new AppError(403, 'STEP_UP_MFA_REQUIRED', {
      detail: principal.isSso ? 'Sign in again to confirm this action' : 'Confirm it is you with your authenticator app (two-step verification) to do this',
    });
  }
  if (enforcement === 'off' || route.exempt || principal.isSso || principal.mfa) return undefined;
  if ((principal.roles ?? []).some((g) => MFA_STAFF_ROLES.has(g.role))) {
    return new AppError(403, 'MFA_REQUIRED', { detail: 'Staff accounts need two-step verification. Set up an authenticator app and sign in again' });
  }
  return undefined;
}
