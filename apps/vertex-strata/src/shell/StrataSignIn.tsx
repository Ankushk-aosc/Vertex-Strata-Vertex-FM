/**
 * Sign-in landing page in the approved design (FE-01). The approved prototype had its own e-mail/password form; here
 * the card starts the real single sign-on instead (Keycloak, with MFA where required), so the app never handles a
 * password. Plugged in through ProductDefinition.loginScreen. No figures are shown: the prototype's were invented.
 */
import type { SignInScreenProps } from '@vertex/web-platform';
import { ArrowRight, BookOpen, Building2, Landmark, ShieldCheck } from 'lucide-react';

const FEATURES = [
  { icon: Landmark, text: 'Trust accounting, levies, receipts and bank reconciliation' },
  { icon: Building2, text: 'Schemes, the strata roll, owners and lot ledgers' },
  { icon: BookOpen, text: 'Meetings and voting, works, communications and reports' },
];

export function StrataSignIn({ onSignIn }: SignInScreenProps) {
  return (
    <div className="relative flex min-h-screen w-full items-center bg-[#08294A] bg-cover bg-center font-sans" style={{ backgroundImage: "url('/assets/login-bg.jpg')" }}>
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#061E38]/85 via-[#08294A]/40 to-transparent" aria-hidden="true" />
      <div
        className="pointer-events-none absolute inset-0 hidden lg:block"
        style={{ background: 'linear-gradient(108deg, rgba(227,238,250,0) 54%, rgba(227,238,250,0.92) 60%, rgba(235,243,252,0.99) 68%, #E4EFFB 100%)' }}
        aria-hidden="true"
      />
      <main className="relative z-10 mx-auto flex min-h-screen w-full max-w-[1440px] flex-col items-center justify-between gap-10 px-6 py-8 sm:px-10 lg:flex-row lg:px-14">
        <div className="flex w-full flex-col space-y-10 text-white lg:w-[54%]">
          <div className="flex items-center gap-3.5">
            <svg viewBox="0 0 32 32" className="h-11 w-11" aria-hidden="true">
              <rect width="32" height="32" rx="8" fill="#0D4775" />
              <path d="M8 9l8 15 8-15" fill="none" stroke="#00D4C0" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <div>
              <p className="text-2xl font-black leading-none tracking-[0.08em]">
                <span className="text-white">VERTEX </span>
                <span className="text-[#00D4C0]">Strata</span>
              </p>
              <p className="mt-1 text-xs font-medium text-white/85 sm:text-[13px]">Australian strata &amp; body corporate management</p>
            </div>
          </div>
          <div className="space-y-6 py-4">
            <h1 className="text-3xl font-extrabold leading-[1.15] tracking-tight sm:text-4xl lg:text-[42px]">
              Trust accounting &amp;
              <br />
              scheme governance
            </h1>
            <p className="max-w-xl text-sm leading-relaxed text-white/85 sm:text-[15px]">One workspace for strata managers, accountants and committees.</p>
            <ul className="max-w-[460px] space-y-3 pt-2">
              {FEATURES.map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-center gap-3.5 rounded-xl border border-white/20 bg-[#0A2E52]/70 p-3.5 backdrop-blur-md">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#00D4C0]/30 bg-[#00D4C0]/15">
                    <Icon className="h-4 w-4 text-[#00D4C0]" aria-hidden="true" />
                  </span>
                  <span className="text-sm font-medium text-white/90">{text}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="flex w-full justify-center lg:w-[46%] lg:justify-end">
          <section aria-labelledby="sign-in-title" className="w-full max-w-[490px] space-y-6 rounded-3xl border border-[#E5EEF5] bg-white p-7 shadow-[0_24px_70px_rgba(8,41,74,0.16)] sm:p-9">
            <div>
              <h2 id="sign-in-title" className="text-2xl font-extrabold text-[#102747] sm:text-[26px]">
                Sign in
              </h2>
              <p className="mt-1 text-xs text-[#71849A] sm:text-[13px]">Use your Vertex account. Your organisation may ask for a second factor.</p>
            </div>
            <button
              type="button"
              onClick={onSignIn}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#00B5A4] px-4 py-3 text-sm font-bold text-white shadow-[0_6px_18px_rgba(0,181,164,0.35)] transition hover:bg-[#008F87] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#00B5A4]/30"
            >
              Sign in to Vertex Strata
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <p className="flex items-start gap-2.5 rounded-xl border border-[#E5EEF5] bg-[#F4F8FC] p-3.5 text-xs text-[#334B68]">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#00B5A4]" aria-hidden="true" />
              You are taken to the Vertex single sign-on page. Passwords are never entered in this app.
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
