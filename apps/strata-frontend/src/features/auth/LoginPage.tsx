import React, { useEffect, useState } from 'react';
import { getAccessToken, safeReturnTo, signIn } from '../../services/auth/oidc';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Building2,
  Lock,
  Mail,
  ShieldCheck,
  ArrowRight,
  Users,
  BookOpen,
  HelpCircle,
  Shield,
} from 'lucide-react';

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectTarget = searchParams.get('redirect') || '/app/strata/dashboard';

  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);

  // Already signed in: go straight on.
  useEffect(() => {
    getAccessToken().then((token) => {
      if (token) navigate(safeReturnTo(redirectTarget), { replace: true });
    });
  }, [navigate, redirectTarget]);

  // Password, two-step code and password reset are all on the Keycloak page (never in this app).
  const handleLogin = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setLoading(true);
    setSignInError(null);
    signIn(redirectTarget, email.trim() || undefined).catch(() => {
      setLoading(false);
      setSignInError('The sign-in service could not be reached. Check that Keycloak is running and try again.');
    });
  };

  return (
    <div
      className="relative min-h-screen w-full bg-[#08294A] bg-cover bg-center font-sans flex items-center"
      style={{ backgroundImage: "url('/assets/login-bg.jpg')" }}
    >
      {/* Left dark-navy gradient overlay for crisp white text legibility */}
      <div className="absolute inset-0 bg-gradient-to-r from-[#061E38]/80 via-[#08294A]/20 to-transparent pointer-events-none" />

      {/* Right-side soft ice-blue backdrop gradient on large screens */}
      <div
        className="hidden lg:block absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(108deg, rgba(227,238,250,0) 54%, rgba(227,238,250,0.92) 60%, rgba(235,243,252,0.99) 68%, #E4EFFB 100%)',
        }}
      />

      {/* Two-Column Flex Layout */}
      <div className="relative z-10 w-full max-w-[1440px] mx-auto px-6 sm:px-10 lg:px-14 py-7 lg:py-8 min-h-screen flex flex-col lg:flex-row items-center justify-between gap-10">
        {/* Left Hero Column */}
        <div className="w-full lg:w-[54%] text-white flex flex-col justify-between lg:min-h-[640px] space-y-10">
          {/* Top Brand Header */}
          <div className="flex items-center gap-3.5">
            <img
              src="/assets/vertex-logo.png"
              alt="VERTEX FM"
              className="w-11 h-11 object-contain drop-shadow"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
            <div>
              <div className="text-2xl font-black tracking-[0.08em] leading-none">
                <span className="text-white">VERTEX </span>
                <span className="text-[#00D4C0]">FM</span>
              </div>
              <div className="text-xs sm:text-[13px] text-white/85 font-medium mt-1">
                Australian Enterprise Facilities Management
              </div>
            </div>
          </div>

          {/* Center Hero Content */}
          <div className="my-auto space-y-6 py-4">
            <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-extrabold leading-[1.15] tracking-tight text-white">
              Smart Asset Lifecycle &amp;
              <br />
              Workforce Governance
            </h1>

            <p className="text-sm sm:text-[15px] text-white/85 max-w-xl leading-relaxed">
              Unified workspace for facilities managers, coordinators, and field technicians — with
              52-week PPM planning, SLA tracking, contractor compliance, and AI copilot.
            </p>

            {/* Two Glassmorphic KPI Stat Cards */}
            <div className="grid grid-cols-2 gap-4 max-w-[460px] pt-2">
              <div className="bg-[#0A2E52]/70 border border-white/20 backdrop-blur-md rounded-xl p-4 sm:p-5 flex items-center gap-3.5 shadow-lg">
                <div className="w-10 h-10 rounded-lg bg-[#00D4C0]/15 border border-[#00D4C0]/30 flex items-center justify-center shrink-0">
                  <Building2 className="w-5 h-5 text-[#00D4C0]" />
                </div>
                <div>
                  <div className="text-2xl font-black text-[#00D4C0] leading-none font-mono">142</div>
                  <div className="text-xs text-white/85 font-medium mt-1">Active FM Sites</div>
                </div>
              </div>

              <div className="bg-[#0A2E52]/70 border border-white/20 backdrop-blur-md rounded-xl p-4 sm:p-5 flex items-center gap-3.5 shadow-lg">
                <div className="w-10 h-10 rounded-lg bg-[#00D4C0]/15 border border-[#00D4C0]/30 flex items-center justify-center shrink-0">
                  <Users className="w-5 h-5 text-[#00D4C0]" />
                </div>
                <div>
                  <div className="text-2xl font-black text-[#00D4C0] leading-none font-mono">
                    99.98%
                  </div>
                  <div className="text-xs text-white/85 font-medium mt-1">SLA Audit Readiness</div>
                </div>
              </div>
            </div>
          </div>

          <div className="hidden lg:block h-4" />
        </div>

        {/* Right Sign-In Card */}
        <div className="w-full lg:w-[46%] flex justify-center lg:justify-end">
          <div className="w-full max-w-[490px] bg-white rounded-3xl shadow-[0_24px_70px_rgba(8,41,74,0.16)] border border-[#E5EEF5] p-7 sm:p-9 space-y-6">
            <>
                {/* Header */}
                <div>
                  <h2 className="text-2xl sm:text-[26px] font-extrabold text-[#102747] tracking-tight">
                    Sign in to Vertex Strata
                  </h2>
                  <p className="text-xs sm:text-[13px] text-[#71849A] mt-1">
                    Enter your corporate credentials or continue with enterprise SSO.
                  </p>
                </div>

                {/* Enterprise SSO Row */}
                <div className="grid grid-cols-2 gap-3.5">
                  <button
                    type="button"
                    onClick={() => handleLogin()}
                    className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] hover:border-[#CBD5E1] text-xs font-bold text-[#102747] transition cursor-pointer"
                  >
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 21 21" aria-hidden="true">
                      <rect x="1" y="1" width="9" height="9" fill="#F25022" />
                      <rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
                      <rect x="1" y="11" width="9" height="9" fill="#00A4EF" />
                      <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
                    </svg>
                    <span>Microsoft SSO</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleLogin()}
                    className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] hover:border-[#CBD5E1] text-xs font-bold text-[#102747] transition cursor-pointer"
                  >
                    <ShieldCheck className="w-4 h-4 text-[#00B5A4] shrink-0" />
                    <span>Keycloak SAML</span>
                  </button>
                </div>

                {/* Divider */}
                <div className="relative flex items-center">
                  <div className="flex-grow border-t border-[#E2E8F0]" />
                  <span className="px-3 text-[11px] font-bold uppercase tracking-wider text-[#94A3B8]">
                    OR WORK EMAIL
                  </span>
                  <div className="flex-grow border-t border-[#E2E8F0]" />
                </div>

                {/* Form */}
                <form onSubmit={handleLogin} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-[#102747] mb-1.5">
                      Work Email
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@yourcompany.com"
                        className="w-full pl-10 pr-3.5 py-2.5 text-xs sm:text-[13px] rounded-xl border border-[#CBD5E1] focus:outline-none focus:ring-2 focus:ring-[#00B5A4]/30 focus:border-[#00B5A4] text-[#102747] placeholder:text-[#94A3B8]"
                      />
                    </div>
                  </div>

                  <p className="flex items-start gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs text-[#334B68]">
                    <Lock className="w-4 h-4 text-[#94A3B8] shrink-0 mt-0.5" />
                    <span>
                      You will enter your password and 6-digit authenticator code on the secure Vertex sign-in page.
                      Forgotten your password? Use the link on that page.
                    </span>
                  </p>

                  {signInError && (
                    <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                      {signInError}
                    </p>
                  )}

                  {/* Full-pill Primary CTA */}
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-full bg-[#00B5A4] hover:bg-[#008F87] text-white font-bold py-3.5 text-sm shadow-[0_8px_20px_rgba(0,181,164,0.3)] flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    <span>{loading ? 'Opening sign-in…' : 'Sign In to Workspace'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>

                {/* Card Footer */}
                <div className="pt-3 border-t border-[#F1F5F9] text-center space-y-2">
                  <div className="text-[11px] text-[#94A3B8] font-medium">Need help?</div>
                  <div className="flex items-center justify-center gap-3 text-[11px] font-semibold text-[#334B68]">
                    <button
                      type="button"
                      onClick={() => alert('Vertex FM User Guide')}
                      className="inline-flex items-center gap-1 hover:text-[#008F87] cursor-pointer"
                    >
                      <BookOpen className="w-3.5 h-3.5 text-[#94A3B8]" />
                      User Guide
                    </button>
                    <span className="text-[#CBD5E1]">|</span>
                    <button
                      type="button"
                      onClick={() => alert('Support: support@vertexfm.com.au')}
                      className="inline-flex items-center gap-1 hover:text-[#008F87] cursor-pointer"
                    >
                      <HelpCircle className="w-3.5 h-3.5 text-[#94A3B8]" />
                      Support
                    </button>
                    <span className="text-[#CBD5E1]">|</span>
                    <button
                      type="button"
                      onClick={() => alert('ISO 27001 & Australian Privacy Principles')}
                      className="inline-flex items-center gap-1 hover:text-[#008F87] cursor-pointer"
                    >
                      <Shield className="w-3.5 h-3.5 text-[#94A3B8]" />
                      Privacy &amp; Security
                    </button>
                  </div>
                </div>
            </>
          </div>
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
