import React, { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { completeSignIn, DEFAULT_LANDING, getAccessToken, verifyMfa } from '../../services/auth/oidc';

/** Renders its children only for a signed-in user; anyone else goes to /login and comes back here afterwards. */
export const RequireSignIn: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();
  const [state, setState] = useState<'checking' | 'signed-in' | 'signed-out'>('checking');

  useEffect(() => {
    let active = true;
    getAccessToken()
      .then((token) => active && setState(token ? 'signed-in' : 'signed-out'))
      .catch(() => active && setState('signed-out'));
    return () => {
      active = false;
    };
  }, [location.pathname]);

  if (state === 'checking') return <FullPageMessage text="Checking your session…" />;
  if (state === 'signed-out') {
    const back = location.pathname + location.search;
    return <Navigate to={`/login?redirect=${encodeURIComponent(back)}`} replace />;
  }
  return <>{children}</>;
};

/** /auth/callback: Keycloak redirects here after sign-in. */
export const AuthCallback: React.FC = () => {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    completeSignIn()
      .then((to) => navigate(to, { replace: true }))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Sign-in could not be completed.'));
  }, [navigate]);

  if (error) {
    return (
      <FullPageMessage text={`Sign-in failed: ${error}`}>
        <a href="/login" className="mt-4 inline-block font-bold text-[#009688] hover:underline">
          Back to sign in
        </a>
      </FullPageMessage>
    );
  }
  return <FullPageMessage text="Signing you in…" />;
};

/**
 * /mfa: the API refused the request until the user proves two-step verification (403 MFA_REQUIRED or
 * STEP_UP_MFA_REQUIRED). Nothing redirects on its own; the user chooses.
 */
export const MfaPage: React.FC = () => {
  const [params] = useSearchParams();
  const returnTo = params.get('returnTo') || DEFAULT_LANDING;
  const stepUp = params.get('reason') === 'step-up';
  const [error, setError] = useState<string | null>(null);
  const go = (mode: 'enrol' | 'verify') =>
    verifyMfa(returnTo, mode).catch(() => setError('The sign-in service could not be reached. Try again.'));

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] p-6 font-sans">
      <div className="w-full max-w-md bg-white rounded-2xl border border-[#E5EEF5] shadow-lg p-7 space-y-4 text-sm text-[#102747]">
        <h1 className="text-lg font-bold">Two-step verification needed</h1>
        <p className="text-[#334B68]">
          {stepUp
            ? 'This action needs a fresh two-step check. Sign in again with your authenticator code to continue.'
            : 'Staff accounts need two-step verification. Sign in again with your authenticator code, or set up an authenticator app first.'}
        </p>
        {error && (
          <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-red-700">
            {error}
          </p>
        )}
        <button
          type="button"
          onClick={() => go('verify')}
          className="w-full py-3 rounded-full bg-[#00B5A4] hover:bg-[#008F87] text-white font-bold"
        >
          Sign in with my authenticator code
        </button>
        {!stepUp && (
          <button
            type="button"
            onClick={() => go('enrol')}
            className="w-full py-3 rounded-full border border-[#E2E8F0] font-bold hover:bg-[#F8FAFC]"
          >
            Set up an authenticator app
          </button>
        )}
      </div>
    </div>
  );
};

const FullPageMessage: React.FC<{ text: string; children?: React.ReactNode }> = ({ text, children }) => (
  <div role="status" className="min-h-screen flex flex-col items-center justify-center bg-[#F8FAFC] text-sm text-[#102747] font-medium">
    <p>{text}</p>
    {children}
  </div>
);
