import { useState, type FormEvent } from 'react';
import { Lock, LogIn, ShieldCheck, UserPlus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAppMode } from '../context/AppModeContext';

export function AuthPage() {
  const { runtimeConfig, signInEmail, signUpEmail, signInGoogle, signInSandbox, setMode } =
    useAppMode();
  const navigate = useNavigate();

  const [isSignUp, setIsSignUp] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Local sandbox test identity when Firebase Web Config is not active
  const [sandboxName, setSandboxName] = useState('Jordan Rivera');
  const [sandboxUid, setSandboxUid] = useState('user_jordan');

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const firebaseActive = Boolean(runtimeConfig?.firebaseClientConfigured);

  async function handleFirebaseSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (isSignUp) {
        await signUpEmail(email, password, displayName);
      } else {
        await signInEmail(email, password);
      }
      navigate('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogle() {
    setError(null);
    setSubmitting(true);
    try {
      await signInGoogle();
      navigate('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setSubmitting(false);
    }
  }

  function handleSandboxLogin(e: FormEvent) {
    e.preventDefault();
    signInSandbox(sandboxUid, sandboxName);
    navigate('/dashboard');
  }

  return (
    <div className="max-w-xl mx-auto px-4 py-12 space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-6">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-cobalt-50 text-cobalt-700 text-xs font-semibold">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            {firebaseActive ? 'Firebase Authentication' : 'Local Sandbox Authentication'}
          </div>
          <h1 className="text-2xl font-bold text-ink">
            {firebaseActive ? 'Sign in to ReturnLoop Workspace' : 'Enter Local Workspace'}
          </h1>
          <p className="text-sm text-slate-600">
            {firebaseActive
              ? 'Your real Lost & Found reports and private verification records are protected by Firebase ID tokens.'
              : 'Firebase client credentials are not configured in this local run. Sign in with a local sandbox identity or explore the isolated Demo Mode.'}
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            {error}
          </div>
        )}

        {firebaseActive ? (
          <>
            <form onSubmit={handleFirebaseSubmit} className="space-y-4">
              {isSignUp && (
                <div>
                  <label htmlFor="displayName" className="block text-sm font-medium text-slate-700 mb-1">
                    Full Name
                  </label>
                  <input
                    id="displayName"
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    placeholder="Maya Chen"
                  />
                </div>
              )}

              <div>
                <label htmlFor="email" className="block text-sm font-medium text-slate-700 mb-1">
                  Email Address
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                  placeholder="you@campus.edu"
                />
              </div>

              <div>
                <label htmlFor="password" className="block text-sm font-medium text-slate-700 mb-1">
                  Password
                </label>
                <input
                  id="password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                  placeholder="••••••••"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-cobalt-600 text-white py-2.5 px-4 text-sm font-semibold hover:bg-cobalt-700 disabled:opacity-50"
              >
                {isSignUp ? <UserPlus className="h-4 w-4" /> : <LogIn className="h-4 w-4" />}
                {submitting ? 'Authenticating...' : isSignUp ? 'Create Account' : 'Sign In'}
              </button>
            </form>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-slate-200" />
              <span className="px-3 text-xs text-slate-400">or</span>
              <div className="flex-grow border-t border-slate-200" />
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={handleGoogle}
              className="w-full rounded-xl border border-slate-300 bg-white py-2.5 px-4 text-sm font-semibold text-ink hover:bg-slate-50"
            >
              Continue with Google
            </button>

            <p className="text-center text-xs text-slate-600">
              {isSignUp ? 'Already have an account?' : 'Need an account?'}{' '}
              <button
                type="button"
                onClick={() => setIsSignUp((v) => !v)}
                className="font-semibold text-cobalt-600 hover:underline"
              >
                {isSignUp ? 'Sign in instead' : 'Create one'}
              </button>
            </p>
          </>
        ) : (
          <form onSubmit={handleSandboxLogin} className="space-y-4">
            <div>
              <label htmlFor="sandboxName" className="block text-sm font-medium text-slate-700 mb-1">
                Display Name
              </label>
              <input
                id="sandboxName"
                type="text"
                required
                value={sandboxName}
                onChange={(e) => setSandboxName(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="sandboxUid" className="block text-sm font-medium text-slate-700 mb-1">
                Sandbox User ID (lets you test two separate accounts)
              </label>
              <input
                id="sandboxUid"
                type="text"
                required
                pattern="[a-zA-Z0-9_-]{3,40}"
                value={sandboxUid}
                onChange={(e) => setSandboxUid(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setSandboxUid('user_alice');
                  setSandboxName('Alice (Owner)');
                }}
                className="px-2.5 py-1 rounded-lg bg-slate-100 text-xs font-medium text-slate-700 hover:bg-slate-200"
              >
                Preset: Alice (Owner)
              </button>
              <button
                type="button"
                onClick={() => {
                  setSandboxUid('user_bob');
                  setSandboxName('Bob (Finder)');
                }}
                className="px-2.5 py-1 rounded-lg bg-slate-100 text-xs font-medium text-slate-700 hover:bg-slate-200"
              >
                Preset: Bob (Finder)
              </button>
            </div>

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-cobalt-600 text-white py-2.5 px-4 text-sm font-semibold hover:bg-cobalt-700"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              Sign In to Local Workspace
            </button>
          </form>
        )}

        <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <span>Want to inspect preloaded scenarios first?</span>
          <button
            type="button"
            onClick={() => {
              setMode('demo');
              navigate('/dashboard');
            }}
            className="font-semibold text-cobalt-600 hover:underline"
          >
            Switch to Demo Mode
          </button>
        </div>
      </div>
    </div>
  );
}

