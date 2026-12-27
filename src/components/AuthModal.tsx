import { useEffect, useState, type FormEvent } from 'react';
import { X, CheckCircle2 } from 'lucide-react';
import { apiRequest, setAuthToken } from '../lib/api.ts';
import type { SafeUser, UserRole } from '../types.ts';

interface AuthModalProps {
  open: boolean;
  initialMode?: 'login' | 'register' | 'reset';
  contextMessage?: string;
  onClose: () => void;
  onSuccess: (user: SafeUser, isNewRegistration: boolean) => void;
}

export function AuthModal({
  open,
  initialMode = 'login',
  contextMessage,
  onClose,
  onSuccess,
}: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>(initialMode);
  const [role, setRole] = useState<Exclude<UserRole, 'admin'>>('patient');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [previewOtp, setPreviewOtp] = useState<string | null>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Reset fields
  const [resetSent, setResetSent] = useState(false);
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setError('');
      setInfo('');
    }
  }, [open, initialMode]);

  if (!open) return null;

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: SafeUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setAuthToken(res.token);
      onSuccess(res.user, false);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: SafeUser }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          role,
          email,
          password,
        }),
      });
      setAuthToken(res.token);
      onSuccess(res.user, true);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRequestReset = async () => {
    setError('');
    setInfo('');
    if (!email.trim()) {
      setError('Enter your registered email address first.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ ok: boolean; previewOtp: string; notice: string }>('/api/auth/otp/request', {
        method: 'POST',
        body: JSON.stringify({ target: email, purpose: 'reset' }),
      });
      setResetSent(true);
      setPreviewOtp(res.previewOtp);
      setInfo(res.notice);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send reset code.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await apiRequest('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ email, code: resetCode, newPassword }),
      });
      setInfo('Password updated. You can sign in now.');
      setMode('login');
      setResetSent(false);
      setPreviewOtp(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed.');
    } finally {
      setLoading(false);
    }
  };

  const inputClass =
    'w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100';
  const labelClass = 'block text-xs font-medium text-slate-700 mb-1';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="MedSaathi Sign In or Register"
    >
      <div className="bg-white rounded-xl border border-slate-200 w-full max-w-md overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 className="text-lg font-display font-bold text-slate-900">
              {mode === 'login'
                ? 'Sign in to MedSaathi'
                : mode === 'register'
                  ? 'Create Account'
                  : 'Reset Password'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {mode === 'register'
                ? 'Just your email & password to open your dashboard.'
                : 'Access your dashboard, consultations, and records.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6">
          {contextMessage && (
            <div className="mb-4 px-3.5 py-2.5 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900">
              {contextMessage}
            </div>
          )}

          {mode !== 'reset' && (
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg mb-5">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                  setInfo('');
                }}
                className={`py-2 text-sm font-medium rounded-md transition-colors cursor-pointer ${
                  mode === 'login' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                  setInfo('');
                }}
                className={`py-2 text-sm font-medium rounded-md transition-colors cursor-pointer ${
                  mode === 'register' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Register
              </button>
            </div>
          )}

          {error && (
            <div className="mb-4 px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {error}
            </div>
          )}
          {info && (
            <div className="mb-4 px-4 py-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
              {info}
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className={labelClass} htmlFor="login-email">Email Address</label>
                <input
                  id="login-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={inputClass}
                  placeholder="you@example.com"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-700" htmlFor="login-password">Password</label>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('reset');
                      setError('');
                      setInfo('');
                    }}
                    className="text-xs text-blue-700 hover:underline cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
                <input
                  id="login-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={inputClass}
                  placeholder="Enter your password"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
              >
                {loading ? 'Signing in…' : 'Sign In & Open Dashboard'}
              </button>
            </form>
          )}

          {mode === 'register' && (
            <form onSubmit={handleRegister} className="space-y-4">
              <div>
                <label className={labelClass} htmlFor="reg-email">Email Address</label>
                <input
                  id="reg-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={inputClass}
                  placeholder="you@example.com"
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="reg-password">Create Password (min 8 characters)</label>
                <input
                  id="reg-password"
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={inputClass}
                  placeholder="Minimum 8 characters"
                />
              </div>

              <div className="pt-1">
                <span className={labelClass}>Account Type</span>
                <div className="grid grid-cols-3 gap-2">
                  {(['patient', 'doctor', 'pharmacy'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRole(r)}
                      className={`py-1.5 px-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer capitalize ${
                        role === r
                          ? 'bg-blue-50 border-blue-600 text-blue-800'
                          : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>

              <p className="text-xs text-slate-500 leading-relaxed">
                Complete your name, mobile, and health details later when booking an appointment.
              </p>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
              >
                {loading ? 'Creating account…' : 'Create Account & Continue'}
              </button>
            </form>
          )}

          {mode === 'reset' && (
            <div className="space-y-4">
              <div>
                <label className={labelClass}>Registered Email Address</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={inputClass}
                  placeholder="you@example.com"
                />
              </div>
              {!resetSent ? (
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleRequestReset}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
                >
                  {loading ? 'Generating code…' : 'Request Reset Code'}
                </button>
              ) : (
                <form onSubmit={handleResetPassword} className="space-y-4">
                  {previewOtp && (
                    <div className="flex items-center gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs font-mono text-slate-700">
                      <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                      <span>Preview Reset Code: <strong className="text-slate-900">{previewOtp}</strong></span>
                    </div>
                  )}
                  <div>
                    <label className={labelClass}>6-Digit Reset Code</label>
                    <input required value={resetCode} onChange={(e) => setResetCode(e.target.value)} className={`${inputClass} font-mono`} />
                  </div>
                  <div>
                    <label className={labelClass}>New Password (min 8 characters)</label>
                    <input type="password" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className={inputClass} />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
                  >
                    {loading ? 'Updating…' : 'Update Password'}
                  </button>
                </form>
              )}
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                  setInfo('');
                }}
                className="w-full text-center text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                ← Back to Sign In
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
