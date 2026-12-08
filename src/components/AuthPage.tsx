import React, { useState } from 'react';
import { ArrowLeft, Briefcase, CheckCircle2, KeyRound, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiFetch } from '../lib/api.ts';
import { BrandLogo, ErrorBanner } from './ui/Common.tsx';
import type { AppView } from '../types.ts';

interface AuthPageProps {
  initialMode?: 'signin' | 'signup' | 'forgot';
  initialRole?: 'recruiter' | 'candidate';
  onNavigate: (view: AppView) => void;
  onAuthComplete: (role: 'recruiter' | 'candidate') => void;
}

export const AuthPage: React.FC<AuthPageProps> = ({
  initialMode = 'signup',
  initialRole = 'candidate',
  onNavigate,
  onAuthComplete,
}) => {
  const {
    user,
    loginWithEmail,
    registerWithEmail,
    loginWithGoogle,
    completePendingRole,
  } = useAuth();

  const [mode, setMode] = useState<'signin' | 'signup' | 'forgot'>(initialMode);
  const [role, setRole] = useState<'recruiter' | 'candidate'>(initialRole);
  const [fullName, setFullName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [recoveryToken, setRecoveryToken] = useState('');
  const [issuedRecoveryToken, setIssuedRecoveryToken] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Pending Google user role completion state
  if (user && user.role === 'pending') {
    return (
      <div className="min-h-screen bg-[#F7F6F2] flex items-center justify-center p-6">
        <div className="w-full max-w-lg bg-white border border-[#E4E2DA] rounded-xl p-8 space-y-6">
          <div>
            <div className="mb-4 flex justify-center">
              <BrandLogo variant="stacked" />
            </div>
            <p className="text-xs font-medium text-[#4E9A91]">Account Setup</p>
            <h1 className="text-2xl font-bold text-[#17243A] mt-1">
              Choose how you use SPARS
            </h1>
            <p className="text-sm text-[#526783] mt-1">
              Signed in as {user.email}. Select your workspace role to continue.
            </p>
          </div>

          <ErrorBanner message={error} onDismiss={() => setError(null)} />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setRole('recruiter')}
              className={`p-4 rounded-xl border text-left transition-colors ${
                role === 'recruiter'
                  ? 'border-[#17243A] bg-[#F7F6F2]'
                  : 'border-[#E4E2DA] hover:border-[#526783]'
              }`}
            >
              <Briefcase className="w-5 h-5 text-[#17243A] mb-2" />
              <p className="text-sm font-semibold text-[#17243A]">I Want to Hire</p>
              <p className="text-xs text-[#7A8491] mt-1">
                Post roles, upload resumes, and rank applicants.
              </p>
            </button>
            <button
              type="button"
              onClick={() => setRole('candidate')}
              className={`p-4 rounded-xl border text-left transition-colors ${
                role === 'candidate'
                  ? 'border-[#17243A] bg-[#F7F6F2]'
                  : 'border-[#E4E2DA] hover:border-[#526783]'
              }`}
            >
              <User className="w-5 h-5 text-[#4E9A91] mb-2" />
              <p className="text-sm font-semibold text-[#17243A]">I Want to Work</p>
              <p className="text-xs text-[#7A8491] mt-1">
                Upload resumes, browse roles, and track match feedback.
              </p>
            </button>
          </div>

          {role === 'recruiter' && (
            <div>
              <label className="block text-xs font-medium text-[#263238] mb-1.5">
                Company Name
              </label>
              <input
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="e.g. IndusGrid Systems"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D4D1C7] rounded-lg focus:outline-none focus:border-[#17243A]"
              />
            </div>
          )}

          <button
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                const updated = await completePendingRole(role, companyName);
                onAuthComplete(
                  updated.role === 'recruiter' ? 'recruiter' : 'candidate'
                );
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Failed to save role.');
              } finally {
                setBusy(false);
              }
            }}
            className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#17243A] hover:bg-[#233654] rounded-lg transition-colors disabled:opacity-60"
          >
            {busy ? 'Setting up workspace...' : 'Continue to Dashboard'}
          </button>
        </div>
      </div>
    );
  }

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (mode === 'signin') {
        const loggedIn = await loginWithEmail(email, password);
        onAuthComplete(
          loggedIn.role === 'recruiter' ? 'recruiter' : 'candidate'
        );
      } else if (mode === 'signup') {
        const created = await registerWithEmail({
          email,
          password,
          fullName,
          role,
          companyName: role === 'recruiter' ? companyName : undefined,
        });
        onAuthComplete(created.role === 'recruiter' ? 'recruiter' : 'candidate');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setBusy(true);
    setError(null);
    try {
      const signedIn = await loginWithGoogle(
        mode === 'signup' ? role : undefined,
        mode === 'signup' && role === 'recruiter' ? companyName : undefined
      );
      if (signedIn.role === 'recruiter' || signedIn.role === 'candidate') {
        onAuthComplete(signedIn.role);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (!issuedRecoveryToken) {
        const res = await apiFetch<{ message: string; recoveryToken?: string }>(
          '/api/auth/forgot-password',
          {
            method: 'POST',
            body: JSON.stringify({ email }),
          }
        );
        setNotice(res.message);
        if (res.recoveryToken) {
          setIssuedRecoveryToken(res.recoveryToken);
          setRecoveryToken(res.recoveryToken);
        }
      } else {
        const res = await apiFetch<{ message: string }>('/api/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({ email, token: recoveryToken, newPassword }),
        });
        setNotice(res.message);
        setIssuedRecoveryToken(null);
        setMode('signin');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password recovery failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F6F2] flex flex-col justify-between p-6">
      <div className="max-w-6xl w-full mx-auto flex items-center justify-between">
        <button
          onClick={() => onNavigate('landing')}
          className="inline-flex items-center gap-2 text-sm font-medium text-[#526783] hover:text-[#17243A]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to SPARS</span>
        </button>
      </div>

      <div className="max-w-md w-full mx-auto my-8 bg-white border border-[#E4E2DA] rounded-xl p-8">
        <div className="mb-5 flex justify-center">
          <BrandLogo variant="stacked" />
        </div>
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-[#17243A]">
            {mode === 'signin'
              ? 'Sign in to your account'
              : mode === 'signup'
              ? 'Create your SPARS account'
              : 'Reset your password'}
          </h1>
          <p className="text-sm text-[#7A8491] mt-1">
            {mode === 'signin'
              ? 'Access your recruiter pipeline or candidate workspace.'
              : mode === 'signup'
              ? 'Select your role to launch a tailored dashboard.'
              : 'Verify your email and set a new account password.'}
          </p>
        </div>

        {mode !== 'forgot' && (
          <div className="grid grid-cols-2 gap-1 p-1 bg-[#F7F6F2] rounded-lg mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError(null);
              }}
              className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                mode === 'signup'
                  ? 'bg-white text-[#17243A] shadow-sm'
                  : 'text-[#526783] hover:text-[#17243A]'
              }`}
            >
              Get Started
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setError(null);
              }}
              className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                mode === 'signin'
                  ? 'bg-white text-[#17243A] shadow-sm'
                  : 'text-[#526783] hover:text-[#17243A]'
              }`}
            >
              Sign In
            </button>
          </div>
        )}

        <div className="space-y-4">
          <ErrorBanner message={error} onDismiss={() => setError(null)} />
          {notice && (
            <div className="flex items-start gap-2.5 bg-[#ECFDF5] border border-[#BBF7D0] text-[#166534] px-4 py-3 rounded-lg text-sm">
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
              <div className="space-y-1">
                <p>{notice}</p>
                {issuedRecoveryToken && (
                  <p className="font-mono text-xs break-all">
                    Verification token: {issuedRecoveryToken}
                  </p>
                )}
              </div>
            </div>
          )}

          {mode === 'forgot' ? (
            <form onSubmit={handleForgotSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#263238] mb-1.5">
                  Account Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.in"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#D4D1C7] rounded-lg focus:outline-none focus:border-[#17243A]"
                />
              </div>

              {issuedRecoveryToken && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-[#263238] mb-1.5">
                      Recovery Token
                    </label>
                    <input
                      type="text"
                      required
                      value={recoveryToken}
                      onChange={(e) => setRecoveryToken(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm font-mono border border-[#D4D1C7] rounded-lg focus:outline-none focus:border-[#17243A]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#263238] mb-1.5">
                      New Password (8+ characters)
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-[#D4D1C7] rounded-lg focus:outline-none focus:border-[#17243A]"
                    />
                  </div>
                </>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-[#17243A] hover:bg-[#233654] rounded-lg transition-colors disabled:opacity-60"
              >
                <KeyRound className="w-4 h-4" />
                <span>
                  {issuedRecoveryToken ? 'Update Password' : 'Generate Recovery Token'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setIssuedRecoveryToken(null);
                  setError(null);
                  setNotice(null);
                }}
                className="w-full text-xs font-medium text-[#526783] hover:text-[#17243A]"
              >
                Return to Sign In
              </button>
            </form>
          ) : (
            <>
              {mode === 'signup' && (
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setRole('recruiter')}
                    className={`p-3.5 rounded-xl border text-left transition-colors ${
                      role === 'recruiter'
                        ? 'border-[#17243A] bg-[#F7F6F2]'
                        : 'border-[#E4E2DA] hover:border-[#526783]'
                    }`}
                  >
                    <Briefcase className="w-4 h-4 text-[#17243A] mb-1.5" />
                    <p className="text-xs font-semibold text-[#17243A]">
                      I Want to Hire
                    </p>
                    <p className="text-[11px] text-[#7A8491] mt-0.5">
                      For recruiters & teams
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRole('candidate')}
                    className={`p-3.5 rounded-xl border text-left transition-colors ${
                      role === 'candidate'
                        ? 'border-[#17243A] bg-[#F7F6F2]'
                        : 'border-[#E4E2DA] hover:border-[#526783]'
                    }`}
                  >
                    <User className="w-4 h-4 text-[#4E9A91] mb-1.5" />
                    <p className="text-xs font-semibold text-[#17243A]">
                      I Want to Work
                    </p>
                    <p className="text-[11px] text-[#7A8491] mt-0.5">
                      For job seekers
                    </p>
                  </button>
                </div>
              )}

              <button
                type="button"
                disabled={busy}
                onClick={handleGoogleSignIn}
                className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 text-sm font-medium text-[#17243A] bg-white border border-[#D4D1C7] hover:bg-[#F7F6F2] rounded-lg transition-colors disabled:opacity-60"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>Continue with Google</span>
              </button>

              <div className="relative flex py-1 items-center">
                <div className="flex-grow border-t border-[#E4E2DA]" />
                <span className="shrink mx-3 text-xs text-[#7A8491]">or with email</span>
                <div className="flex-grow border-t border-[#E4E2DA]" />
              </div>

              <form onSubmit={handleEmailSubmit} className="space-y-4">
                {mode === 'signup' && (
                  <div>
                    <label className="block text-xs font-medium text-[#263238] mb-1.5">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Aarav Sharma"
                      className="w-full px-3.5 py-2.5 text-sm border border-[#D4D1C7] rounded-lg focus:outline-none focus:border-[#17243A]"
                    />
                  </div>
                )}

                {mode === 'signup' && role === 'recruiter' && (
                  <div>
                    <label className="block text-xs font-medium text-[#263238] mb-1.5">
                      Company Name
                    </label>
                    <input
                      type="text"
                      required
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="IndusGrid Systems"
                      className="w-full px-3.5 py-2.5 text-sm border border-[#D4D1C7] rounded-lg focus:outline-none focus:border-[#17243A]"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-[#263238] mb-1.5">
                    Work or Personal Email
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@domain.in"
                    className="w-full px-3.5 py-2.5 text-sm border border-[#D4D1C7] rounded-lg focus:outline-none focus:border-[#17243A]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-[#263238]">
                      Password
                    </label>
                    {mode === 'signin' && (
                      <button
                        type="button"
                        onClick={() => {
                          setMode('forgot');
                          setError(null);
                        }}
                        className="text-xs font-medium text-[#4E9A91] hover:underline"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="w-full px-3.5 py-2.5 text-sm border border-[#D4D1C7] rounded-lg focus:outline-none focus:border-[#17243A]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#17243A] hover:bg-[#233654] rounded-lg transition-colors disabled:opacity-60"
                >
                  {busy
                    ? 'Please wait...'
                    : mode === 'signin'
                    ? 'Sign In'
                    : role === 'recruiter'
                    ? 'Create Recruiter Account'
                    : 'Create Candidate Account'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>

      <p className="text-center text-xs text-[#7A8491]">
        SPARS · Smart Profile Analysis and Resume Screening
      </p>
    </div>
  );
};
