import React, { useEffect, useState } from 'react';
import { getAccessToken, safeReturnTo, signIn } from '../../lib/oidc';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ShieldCheck, ArrowRight, Lock, Mail, Building2, Users, BookOpen, HelpCircle, Shield, X, CheckCircle2 } from 'lucide-react';

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirect = searchParams.get('redirect') || '/app/fm/dashboard';

  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);
  const [ssoProvider, setSsoProvider] = useState<'microsoft' | 'keycloak' | null>(null);
  const [ssoOrgDomain, setSsoOrgDomain] = useState('vertexfm.com.au');

  // Already signed in: go straight on.
  useEffect(() => {
    getAccessToken().then((token) => {
      if (token) navigate(safeReturnTo(redirect), { replace: true });
    });
  }, [navigate, redirect]);

  // Password and two-step code are entered on the Keycloak page (never in this app).
  const handleSignIn = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setLoading(true);
    setSignInError(null);
    signIn(redirect, email.trim() || undefined).catch(() => {
      setLoading(false);
      setSignInError('The sign-in service could not be reached. Check that Keycloak is running and try again.');
    });
  };

  return (
    <div
      className="relative min-h-screen w-full flex flex-col justify-between bg-[#08294A] bg-cover bg-center font-sans overflow-x-hidden"
      style={{ backgroundImage: "url('/assets/login-bg.jpg')" }}
    >
      {/* Left dark-navy readability gradient */}
      <div className="absolute inset-0 bg-gradient-to-r from-[#061E38]/80 via-[#08294A]/20 to-transparent pointer-events-none" />

      {/* Right-side clean ice-blue backdrop (matching reference tint) */}
      <div
        className="hidden lg:block absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(108deg, rgba(227,238,250,0) 54%, rgba(227,238,250,0.92) 60%, rgba(235,243,252,0.99) 68%, #E4EFFB 100%)',
        }}
      />

      {/* Main Two-Column Layout */}
      <div className="relative z-10 flex-1 w-full max-w-[1440px] mx-auto px-6 sm:px-10 lg:px-14 py-7 lg:py-8 flex flex-col lg:flex-row items-stretch justify-between gap-10">
        {/* Left Hero Column (Top-aligned logo, middle hero, bottom legal) */}
        <div className="w-full lg:w-[54%] text-white flex flex-col justify-between py-1">
          {/* Top Brand Logo */}
          <div className="flex items-center gap-3.5">
            <img src="/assets/vertex-logo.png" alt="Vertex FM" className="w-11 h-11 object-contain drop-shadow" />
            <div>
              <div className="text-2xl font-black tracking-[0.08em] leading-none">
                VERTEX <span className="text-[#00D4C0]">FM</span>
              </div>
              <div className="text-xs sm:text-[13px] text-white/85 font-medium mt-1">
                Australian Enterprise Facilities Management
              </div>
            </div>
          </div>

          {/* Center Hero Content */}
          <div className="my-auto py-8 space-y-6">
            {/* Main Headline */}
            <div className="space-y-3.5">
              <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-extrabold tracking-tight leading-[1.15]">
                Smart Asset Lifecycle &amp;
                <br />
                Workforce Governance
              </h1>
              <p className="text-sm sm:text-[15px] text-white/85 leading-relaxed max-w-xl font-normal">
                Unified workspace for facilities managers, coordinators, and field technicians — with 52-week PPM
                planning, SLA tracking, contractor compliance, and AI copilot.
              </p>
            </div>

            {/* Stat Glass Cards */}
            <div className="grid grid-cols-2 gap-4 max-w-[460px] pt-2">
              <div className="rounded-xl bg-[#0A2E52]/70 border border-white/20 backdrop-blur-md p-4 sm:p-5 flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-lg bg-[#00B5A4]/15 border border-[#00B5A4]/35 flex items-center justify-center shrink-0">
                  <Building2 className="w-5 h-5 text-[#00D4C0]" />
                </div>
                <div>
                  <div className="text-2xl font-black text-[#00D4C0] leading-none">142</div>
                  <div className="text-xs text-white/80 font-medium mt-1">Active FM Sites</div>
                </div>
              </div>

              <div className="rounded-xl bg-[#0A2E52]/70 border border-white/20 backdrop-blur-md p-4 sm:p-5 flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-lg bg-[#00B5A4]/15 border border-[#00B5A4]/35 flex items-center justify-center shrink-0">
                  <Users className="w-5 h-5 text-[#00D4C0]" />
                </div>
                <div>
                  <div className="text-2xl font-black text-[#00D4C0] leading-none">99.98%</div>
                  <div className="text-xs text-white/80 font-medium mt-1">SLA Audit Readiness</div>
                </div>
              </div>
            </div>
          </div>

          <div />
        </div>

        {/* Right Sign-In Card (Larger & Centered Vertically) */}
        <div className="w-full lg:w-[46%] flex items-center justify-center lg:justify-end">
          <div className="w-full max-w-[490px] bg-white rounded-3xl shadow-[0_24px_70px_rgba(8,41,74,0.16)] border border-[#E5EEF5] p-7 sm:p-9 space-y-6">
            <div>
              <h2 className="text-2xl sm:text-[26px] font-extrabold text-[#102747] tracking-tight">
                Sign in to Vertex FM
              </h2>
              <p className="text-xs sm:text-[13px] text-[#71849A] mt-1 font-medium">
                Enter your corporate credentials or continue with enterprise SSO.
              </p>
            </div>

            {/* Enterprise SSO Buttons */}
            <div className="grid grid-cols-2 gap-3.5">
              <button
                type="button"
                onClick={() => setSsoProvider('microsoft')}
                className="flex items-center justify-center gap-2.5 py-3 px-4 rounded-xl border border-[#E2E8F0] hover:border-[#00B5A4] hover:bg-[#F8FAFC] text-xs sm:text-[13px] font-bold text-[#102747] transition cursor-pointer shadow-2xs"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 21 21">
                  <rect x="1" y="1" width="9" height="9" fill="#F25022" />
                  <rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
                  <rect x="1" y="11" width="9" height="9" fill="#00A4EF" />
                  <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
                </svg>
                <span>Microsoft SSO</span>
              </button>

              <button
                type="button"
                onClick={() => setSsoProvider('keycloak')}
                className="flex items-center justify-center gap-2.5 py-3 px-4 rounded-xl border border-[#E2E8F0] hover:border-[#00B5A4] hover:bg-[#F8FAFC] text-xs sm:text-[13px] font-bold text-[#102747] transition cursor-pointer shadow-2xs"
              >
                <Shield className="w-4 h-4 text-[#00A896] shrink-0" />
                <span>Keycloak SAML</span>
              </button>
            </div>

            {/* Divider */}
            <div className="relative flex items-center justify-center">
              <div className="border-t border-[#E5EEF5] w-full" />
              <span className="bg-white px-3 text-[11px] font-bold uppercase tracking-wider text-[#94A3B8] whitespace-nowrap">
                OR WORK EMAIL
              </span>
              <div className="border-t border-[#E5EEF5] w-full" />
            </div>

            {/* Credentials Form */}
            <form onSubmit={handleSignIn} className="space-y-4 text-xs sm:text-[13px]">
              <div>
                <label htmlFor="login-email" className="block font-bold text-[#102747] mb-1.5">
                  Work Email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-3.5" />
                  <input
                    id="login-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@yourcompany.com"
                    className="w-full pl-10 pr-3.5 py-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] focus:bg-white focus:outline-none focus:border-[#00B5A4] text-[#102747] font-medium"
                  />
                </div>
              </div>

              <p className="flex items-start gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-3 text-[#334B68] font-medium">
                <Lock className="w-4 h-4 text-[#94A3B8] shrink-0 mt-0.5" />
                <span>You will enter your password and 6-digit authenticator code on the secure Vertex sign-in page.</span>
              </p>

              {signInError && (
                <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-red-700 font-medium">
                  {signInError}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3.5 rounded-full bg-[#00B5A4] hover:bg-[#008F87] text-white font-bold text-sm shadow-[0_8px_20px_rgba(0,181,164,0.3)] flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <span>{loading ? 'Opening sign-in…' : 'Sign In to Workspace'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            {/* Help Links */}
            <div className="pt-2 border-t border-[#F0F5FA] text-center space-y-2.5">
              <div className="text-xs text-[#71849A]">Need help?</div>
              <div className="flex items-center justify-center gap-4 text-xs font-semibold text-[#334B68]">
                <span className="inline-flex items-center gap-1.5 hover:text-[#008F87] cursor-pointer">
                  <BookOpen className="w-3.5 h-3.5" /> User Guide
                </span>
                <span className="text-[#CBD5E1]">|</span>
                <span className="inline-flex items-center gap-1.5 hover:text-[#008F87] cursor-pointer">
                  <HelpCircle className="w-3.5 h-3.5" /> Support
                </span>
                <span className="text-[#CBD5E1]">|</span>
                <span className="inline-flex items-center gap-1.5 hover:text-[#008F87] cursor-pointer">
                  <ShieldCheck className="w-3.5 h-3.5" /> Privacy &amp; Security
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
      {/* Enterprise SSO / Keycloak SAML Modal */}
      {ssoProvider && (
        <div
          onClick={() => setSsoProvider(null)}
          className="fixed inset-0 z-50 bg-[#08294A]/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white rounded-2xl border border-[#E5EEF5] shadow-2xl p-6 space-y-5 text-xs"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#F0F5FA]">
              <div className="flex items-center gap-2.5">
                {ssoProvider === 'keycloak' ? (
                  <Shield className="w-5 h-5 text-[#00A896]" />
                ) : (
                  <svg className="w-5 h-5" viewBox="0 0 21 21">
                    <rect x="1" y="1" width="9" height="9" fill="#F25022" />
                    <rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
                    <rect x="1" y="11" width="9" height="9" fill="#00A4EF" />
                    <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
                  </svg>
                )}
                <div>
                  <h3 className="text-sm font-extrabold text-[#102747]">
                    {ssoProvider === 'keycloak' ? 'Keycloak SAML 2.0 / OIDC' : 'Microsoft Entra ID SSO'}
                  </h3>
                  <p className="text-[11px] text-[#71849A]">
                    {ssoProvider === 'keycloak'
                      ? 'Realm: vertex-fm-au • PKCE Identity Assertion'
                      : 'Corporate Microsoft 365 Directory'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSsoProvider(null)}
                aria-label="Close SSO dialog"
                className="p-1 rounded-md text-[#71849A] hover:text-[#102747] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block font-bold text-[#102747] mb-1">Organization Domain</label>
                <input
                  type="text"
                  value={ssoOrgDomain}
                  onChange={(e) => setSsoOrgDomain(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg border border-[#D5E5F2] bg-[#F8FAFC] text-[#102747] font-semibold"
                />
              </div>

              <div className="p-3 rounded-xl bg-[#F0FDFB] border border-[#00B5A4]/30 text-[#08294A] space-y-1">
                <div className="font-bold flex items-center gap-1.5 text-[#008F87]">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Continue on the Vertex sign-in page</span>
                </div>
                <p className="text-[11px] text-[#334B68]">
                  If {ssoOrgDomain} has single sign-on set up for its Vertex tenant, choose it on the next page. Otherwise
                  sign in with your Vertex account.
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSsoProvider(null)}
                className="px-4 py-2 rounded-lg border border-[#E5EEF5] font-bold text-[#334B68] hover:bg-[#F4F8FC] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleSignIn()}
                className="px-5 py-2 rounded-lg bg-[#00B5A4] hover:bg-[#008F87] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>Authenticate &amp; Continue</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
