import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { forgotPassword, resetPassword } from '../api';

export default function ForgotPassword() {
  const navigate = useNavigate();
  const [step, setStep] = useState(1); // 1 = enter email, 2 = enter code + new password
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const handleRequestCode = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await forgotPassword(email);
      setStep(2);
    } catch (err) {
      setError(err.message || 'Failed to send reset code.');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e) => {
    e.preventDefault();
    setError('');
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (newPassword.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setLoading(true);
    try {
      await resetPassword(email, code.trim(), newPassword);
      setSuccess('Password reset successfully! Redirecting to login…');
      setTimeout(() => navigate('/login'), 2000);
    } catch (err) {
      setError(err.message || 'Failed to reset password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[80vh] flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8 bg-transparent">
      <div className="max-w-md w-full bg-white p-12 rounded-[2.5rem] shadow-2xl shadow-blue-500/10 border border-slate-100 relative overflow-hidden">
        <div className="absolute top-0 right-0 -mr-16 -mt-16 w-64 h-64 rounded-full bg-blue-50 blur-3xl opacity-60" />
        <div className="absolute bottom-0 left-0 -ml-16 -mb-16 w-64 h-64 rounded-full bg-sky-50 blur-3xl opacity-60" />

        <div className="relative z-10 text-center mb-10">
          <div className="mx-auto w-16 h-16 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center shadow-inner mb-6">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-8 h-8">
              <path fillRule="evenodd" d="M15.75 1.5a6.75 6.75 0 0 0-6.651 7.906c.067.39-.032.736-.267.97l-4.116 4.117a1.5 1.5 0 0 0-.44 1.06v2.797a.75.75 0 0 0 .75.75H7.5a.75.75 0 0 0 .75-.75v-1.5h1.5a.75.75 0 0 0 .75-.75V15h1.5a.75.75 0 0 0 .53-.22l.5-.5a.75.75 0 0 0 .22-.53V12h.097a6.75 6.75 0 0 0 2.403-13.5Zm0 3a.75.75 0 0 0 0 1.5A2.25 2.25 0 0 1 18 8.25a.75.75 0 0 0 1.5 0 3.75 3.75 0 0 0-3.75-3.75Z" clipRule="evenodd" />
            </svg>
          </div>
          <h2 className="text-3xl font-black text-slate-900 mb-2 tracking-tight">
            {step === 1 ? 'Forgot password?' : 'Enter reset code'}
          </h2>
          <p className="text-slate-500 font-medium">
            {step === 1
              ? 'Enter your email and we\'ll send a 6-digit code.'
              : `We sent a code to ${email}. It expires in 15 minutes.`}
          </p>
        </div>

        {error && (
          <div className="relative z-10 bg-red-50 border border-red-100 text-red-600 px-5 py-4 rounded-2xl mb-4 text-sm font-bold shadow-sm">
            {error}
          </div>
        )}
        {success && (
          <div className="relative z-10 bg-emerald-50 border border-emerald-100 text-emerald-700 px-5 py-4 rounded-2xl mb-4 text-sm font-bold shadow-sm">
            {success}
          </div>
        )}

        {step === 1 ? (
          <form className="relative z-10 space-y-7" onSubmit={handleRequestCode}>
            <div>
              <label htmlFor="fp-email" className="text-sm font-bold text-slate-700 block mb-2 px-1">
                Email address
              </label>
              <input
                id="fp-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@university.edu"
                className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-5 py-4 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-4 focus:ring-blue-500/20 focus:border-blue-500 transition-all font-medium"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-blue-600 text-white font-bold py-4 px-4 rounded-2xl shadow-xl shadow-blue-500/30 hover:bg-blue-700 hover:shadow-2xl hover:shadow-blue-500/40 transition-all hover:-translate-y-1 active:scale-[0.98] text-lg disabled:opacity-70 disabled:pointer-events-none"
            >
              {loading ? 'Sending…' : 'Send reset code'}
            </button>
          </form>
        ) : (
          <form className="relative z-10 space-y-6" onSubmit={handleReset}>
            <div>
              <label htmlFor="fp-code" className="text-sm font-bold text-slate-700 block mb-2 px-1">
                6-digit code
              </label>
              <input
                id="fp-code"
                type="text"
                required
                inputMode="numeric"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                placeholder="123456"
                className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-5 py-4 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-4 focus:ring-blue-500/20 focus:border-blue-500 transition-all font-medium tracking-[0.3em] text-center text-xl"
              />
            </div>
            <div>
              <label htmlFor="fp-pw" className="text-sm font-bold text-slate-700 block mb-2 px-1">
                New password
              </label>
              <input
                id="fp-pw"
                type="password"
                required
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-5 py-4 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-4 focus:ring-blue-500/20 focus:border-blue-500 transition-all font-medium"
              />
            </div>
            <div>
              <label htmlFor="fp-pw2" className="text-sm font-bold text-slate-700 block mb-2 px-1">
                Confirm new password
              </label>
              <input
                id="fp-pw2"
                type="password"
                required
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repeat your password"
                className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-5 py-4 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-4 focus:ring-blue-500/20 focus:border-blue-500 transition-all font-medium"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-blue-600 text-white font-bold py-4 px-4 rounded-2xl shadow-xl shadow-blue-500/30 hover:bg-blue-700 hover:shadow-2xl hover:shadow-blue-500/40 transition-all hover:-translate-y-1 active:scale-[0.98] text-lg disabled:opacity-70 disabled:pointer-events-none"
            >
              {loading ? 'Resetting…' : 'Reset password'}
            </button>
            <button
              type="button"
              onClick={() => { setStep(1); setError(''); setCode(''); setNewPassword(''); setConfirmPassword(''); }}
              className="w-full text-sm font-bold text-slate-400 hover:text-slate-600 transition-colors py-1"
            >
              ← Use a different email
            </button>
          </form>
        )}

        <p className="relative z-10 text-center text-sm font-bold text-slate-500 mt-10">
          Remember your password?{' '}
          <Link to="/login" className="text-blue-600 hover:text-blue-700 transition-colors bg-blue-50 px-3 py-1.5 rounded-lg ml-1">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
