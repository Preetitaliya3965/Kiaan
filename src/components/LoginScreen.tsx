import React, { useState } from 'react';
import { ArrowRight, KeyRound, Lock, Smartphone, UserCheck } from 'lucide-react';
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
          `This domain (${window.location.hostname}) is not authorized in Firebase Authentication. Add it under Firebase Console → Authentication → Settings → Authorized domains, or use Staff Login.`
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
    <div className="flex min-h-screen items-center justify-center bg-canvas p-4 md:p-8">
      <div className="grid w-full max-w-4xl overflow-hidden rounded-2xl border border-line bg-surface shadow-sm lg:grid-cols-12">
        {/* Left Espresso Brand Panel */}
        <div className="flex flex-col justify-between bg-espresso p-8 text-white lg:col-span-5">
          <div>
            <div className="inline-flex items-center gap-3 rounded-lg bg-canvas px-3 py-2">
              <img
                src="/src/assets/images/kiaan_logo.png"
                alt="KIAAN CAFE"
                className="h-9 w-auto object-contain"
              />
            </div>
            <h1 className="mt-8 text-2xl font-bold tracking-tight text-white">
              KIAAN CAFE POS
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-stone-300">
              Fast restaurant billing, live kitchen orders, visual table floor plan, inventory control, and daily accounts in one simple counter workspace.
            </p>
          </div>

          <div className="mt-10 space-y-2 border-t border-espresso-line pt-5 text-xs text-stone-300">
            <p className="font-semibold text-white">Built for Daily Cafe Operations</p>
            <p>1-Click Billing · Live KOT Kitchen Display · Cash / UPI / Card</p>
          </div>
        </div>

        {/* Right Sign-In Panel */}
        <div className="flex flex-col justify-center p-8 md:p-10 lg:col-span-7">
          <div className="mb-6">
            <p className="text-xs font-semibold uppercase tracking-wider text-brand">
              Staff &amp; Admin Portal
            </p>
            <h2 className="mt-1 text-2xl font-bold text-ink">
              Sign in to continue
            </h2>
            <p className="mt-1 text-sm text-muted">
              Admins can sign in with Google. Counter &amp; floor staff can sign in with assigned credentials.
            </p>
          </div>

          <div className="mb-6 grid grid-cols-2 gap-1 rounded-lg bg-surface-alt p-1">
            <button
              type="button"
              onClick={() => {
                setMode('google');
                setError(null);
              }}
              className={`flex items-center justify-center gap-2 rounded-md px-3 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === 'google'
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-muted hover:text-ink'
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
              className={`flex items-center justify-center gap-2 rounded-md px-3 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === 'staff'
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-muted hover:text-ink'
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" />
              Staff Login
            </button>
          </div>

          {error && (
            <div className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          {mode === 'google' ? (
            <div className="space-y-4">
              <button
                type="button"
                disabled={submitting}
                onClick={handleGoogleLogin}
                className="flex w-full items-center justify-center gap-2.5 rounded-lg bg-brand px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-60"
              >
                <Lock className="h-4 w-4" />
                {submitting ? 'Connecting...' : 'Continue with Google'}
                <ArrowRight className="h-4 w-4" />
              </button>
              <p className="text-xs leading-relaxed text-muted">
                First Google sign-in activates the Admin workspace automatically. Manage staff login IDs from the Staff Management section.
              </p>
            </div>
          ) : (
            <form onSubmit={handleStaffSubmit} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink-soft">
                  Username or Email
                </label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. aarav or staff@kiaancafe.in"
                  className="w-full rounded-lg border border-line-strong bg-surface px-3.5 py-2.5 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink-soft">
                  Password
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter staff password"
                  className="w-full rounded-lg border border-line-strong bg-surface px-3.5 py-2.5 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-60"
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
