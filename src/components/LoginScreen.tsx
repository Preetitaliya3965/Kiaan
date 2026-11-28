import React, { useState } from 'react';
import { Coffee, KeyRound, Smartphone, UserCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';

export function LoginScreen() {
  const { loginWithGoogle, loginWithStaffCredentials } = useAuth();
  const [mode, setMode] = useState<'google' | 'staff'>('google');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogleLogin = async () => {
    setError(null);
    setSubmitting(true);
    try {
      await loginWithGoogle();
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/unauthorized-domain') {
        setError(
          `This domain (${window.location.hostname}) is not authorized in Firebase Authentication. Add it under Firebase Console → Authentication → Settings → Authorized domains, or use Staff / Mobile Login.`
        );
      } else if (code === 'auth/popup-blocked') {
        setError('Sign-in popup was blocked by your browser. Please allow popups for this site and try again.');
      } else if (code === 'auth/popup-closed-by-user') {
        setError('Google sign-in popup was closed before completing sign-in.');
      } else {
        setError(err?.message || 'Google sign-in failed. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleStaffSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await loginWithStaffCredentials(username, password);
    } catch (err: any) {
      setError(err?.message || 'Invalid staff credentials');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F1E7] px-4 py-8 md:px-10 md:py-12">
      <div className="mx-auto grid max-w-5xl overflow-hidden rounded-2xl border border-[#E2D6C3] bg-[#FCF9F2] shadow-lg lg:grid-cols-12">
        {/* Left Editorial Cafe Visual */}
        <div className="relative flex flex-col justify-between bg-[#2C1A10] p-8 text-[#FCF9F2] lg:col-span-6">
          <img
            src="/src/assets/images/italian_cafe_counter_1795504118531.jpg"
            alt="KIAAN CAFE Italian espresso bar"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover opacity-45"
          />
          <div className="relative z-10 flex items-center gap-3.5">
            <div className="shrink-0 rounded-lg border border-[#E2D6C3]/70 bg-[#EFEFE9] px-3 py-1.5 shadow-sm">
              <img
                src="/src/assets/images/kiaan_logo.png"
                alt="KIAAN CAFE"
                referrerPolicy="no-referrer"
                className="h-10 w-auto max-w-[130px] object-contain"
              />
            </div>
            <div>
              <p className="font-serif text-xl font-bold tracking-wide text-[#FCF9F2]">
                KIAAN CAFE
              </p>
              <p className="text-xs text-[#EFE7D8]/90">
                A Cozy Kingdom of Flavors
              </p>
            </div>
          </div>

          <div className="relative z-10 mt-20 space-y-3">
            <h1 className="font-serif text-3xl font-semibold leading-tight text-[#FCF9F2] text-balance">
              Table Service, Billing &amp; Cafe Accounting in One Place
            </h1>
            <p className="max-w-md text-sm leading-relaxed text-[#EFE7D8]/90">
              Synchronized live between your counter laptop and authorized staff mobile
              device. Track Cash and UPI collections, 7 dining tables, purchases, and
              daily profit without spreadsheets.
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-4 text-xs text-[#EFE7D8]/85">
              <span>Live Table Sync</span>
              <span aria-hidden="true">·</span>
              <span>Cash &amp; UPI Ledger</span>
              <span aria-hidden="true">·</span>
              <span>80mm Bill Print &amp; PDF</span>
            </div>
          </div>
        </div>

        {/* Right Sign-In Panel */}
        <div className="flex flex-col justify-center p-8 md:p-12 lg:col-span-6">
          <div className="mb-8">
            <p className="text-xs font-medium tracking-wide text-[#8A6A56]">
              Authorized Access
            </p>
            <h2 className="mt-1 font-serif text-2xl font-bold text-[#1F140E]">
              Sign in to KIAAN CAFE POS
            </h2>
            <p className="mt-1.5 text-sm text-[#5C4435]">
              Owners use Google Sign-In. Authorized mobile staff can sign in with
              their assigned credentials.
            </p>
          </div>

          {/* Mode Switcher */}
          <div className="mb-6 grid grid-cols-2 gap-1 rounded-lg bg-[#EFE7D8] p-1">
            <button
              type="button"
              onClick={() => {
                setMode('google');
                setError(null);
              }}
              className={`flex items-center justify-center gap-2 rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === 'google'
                  ? 'bg-[#FCF9F2] text-[#1F140E] shadow-sm'
                  : 'text-[#5C4435] hover:text-[#1F140E]'
              }`}
            >
              <UserCheck className="h-3.5 w-3.5" />
              Owner / Google
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('staff');
                setError(null);
              }}
              className={`flex items-center justify-center gap-2 rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === 'staff'
                  ? 'bg-[#FCF9F2] text-[#1F140E] shadow-sm'
                  : 'text-[#5C4435] hover:text-[#1F140E]'
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" />
              Staff / Mobile Login
            </button>
          </div>

          {error && (
            <div className="mb-5 rounded-lg border border-[#B91C1C]/30 bg-[#FEF2F2] px-4 py-3 text-xs font-medium text-[#991B1B]">
              {error}
            </div>
          )}

          {mode === 'google' ? (
            <div className="space-y-4">
              <button
                type="button"
                disabled={submitting}
                onClick={handleGoogleLogin}
                className="flex w-full items-center justify-center gap-3 rounded-lg bg-[#3B2314] px-5 py-3 text-sm font-semibold text-[#FCF9F2] transition-colors hover:bg-[#2C1A10] disabled:opacity-60"
              >
                <Coffee className="h-4 w-4" />
                {submitting ? 'Connecting...' : 'Continue with Google'}
              </button>
              <p className="text-xs leading-relaxed text-[#6E4B37]">
                First sign-in automatically activates your Admin owner workspace. You
                can create staff mobile login credentials inside the Employees section.
              </p>
            </div>
          ) : (
            <form onSubmit={handleStaffSubmit} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#3B2314]">
                  Username or Email
                </label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. preet or name@email.com"
                  className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3.5 py-2.5 text-sm text-[#1F140E] outline-none focus:border-[#3B2314]"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#3B2314]">
                  Password
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter staff password"
                  className="w-full rounded-lg border border-[#D4C4AC] bg-white px-3.5 py-2.5 text-sm text-[#1F140E] outline-none focus:border-[#3B2314]"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#3B2314] px-5 py-3 text-sm font-semibold text-[#FCF9F2] transition-colors hover:bg-[#2C1A10] disabled:opacity-60"
              >
                <KeyRound className="h-4 w-4" />
                {submitting ? 'Signing in...' : 'Sign In as Staff'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
