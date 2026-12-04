import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Code2,
  KeyRound,
  Lock,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { SmartImage } from '../components/charts/VisualWidgets';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/apiClient';
import type { UserRole } from '../types/incidentpilot';

export interface RolePortalTheme {
  role: UserRole;
  title: string;
  subtitle: string;
  description: string;
  image: string;
  bgGradient: string;
  cardAccent: string;
  buttonClass: string;
  badgeClass: string;
  demoUserId: string;
  demoEmail: string;
  demoName: string;
  icon: React.ComponentType<{ className?: string }>;
  highlights: string[];
}

export const ROLE_PORTAL_THEMES: Record<UserRole, RolePortalTheme> = {
  administrator: {
    role: 'administrator',
    title: 'Admin Portal',
    subtitle: 'Platform Governance, RBAC & Safety Policy',
    description: 'Manage users, granular capabilities, organizations, workspace limits, integrations, AI configuration, and security audit logs.',
    image: '/src/assets/images/portal_admin_command_1795272299471.jpg',
    bgGradient: 'from-zinc-950 via-purple-950 to-rose-950',
    cardAccent: 'border-purple-500/40',
    buttonClass: 'bg-gradient-to-r from-purple-600 via-amber-500 to-rose-700 text-white hover:brightness-110',
    badgeClass: 'bg-purple-950 text-amber-300 border border-purple-700',
    demoUserId: 'user-sample-admin',
    demoEmail: 'admin@incidentpilot.demo',
    demoName: 'Elena Vance (Platform Administrator)',
    icon: ShieldCheck,
    highlights: [
      'User & Granular Permission Governance',
      'Multi-Organization & Workspace Quotas',
      'Integrations, AI Safety & Security Audits',
    ],
  },
  engineering_manager: {
    role: 'engineering_manager',
    title: 'Engineering Manager Portal',
    subtitle: 'Triage, SLA Oversight & Recovery Certification',
    description: 'Coordinate incident assignments, balance team workload, approve remediation patches, and certify verified recoveries.',
    image: '/src/assets/images/portal_manager_warroom_1795272300498.jpg',
    bgGradient: 'from-slate-950 via-emerald-950 to-teal-950',
    cardAccent: 'border-emerald-500/40',
    buttonClass: 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white hover:brightness-110',
    badgeClass: 'bg-emerald-950 text-emerald-300 border border-emerald-700',
    demoUserId: 'user-sample-manager',
    demoEmail: 'manager@incidentpilot.demo',
    demoName: 'Marcus Chen (VP / Engineering Manager)',
    icon: Users,
    highlights: [
      'Incident Control & Live Priority Assignment',
      'Engineer Workload & SLA Compliance',
      'Remediation Approval & Postmortem Exports',
    ],
  },
  engineer: {
    role: 'engineer',
    title: 'Engineer Portal',
    subtitle: 'Observability, AI RCA, Reproduction & Infrastructure Recovery',
    description: 'Investigate logs, trace waterfalls, metrics, containers, deployments, and code diffs — reproduce faults and verify recovery end to end.',
    image: '/src/assets/images/portal_developer_desk_1795272299420.jpg',
    bgGradient: 'from-zinc-950 via-cyan-950 to-indigo-950',
    cardAccent: 'border-cyan-500/40',
    buttonClass: 'bg-gradient-to-r from-cyan-600 via-indigo-600 to-emerald-600 text-white hover:brightness-110',
    badgeClass: 'bg-slate-900 text-cyan-300 border border-cyan-700',
    demoUserId: 'user-sample-engineer',
    demoEmail: 'engineer@incidentpilot.demo',
    demoName: 'Priya Nair (Principal Full-Stack & SRE Engineer)',
    icon: Code2,
    highlights: [
      'Unified Logs, Traces, Metrics & Service Health',
      'AI Investigation & Controlled Reproduction Lab',
      'Containers, Deployments, Code Patches & Recovery Checks',
    ],
  },
};

export const PortalSelectionPage: React.FC<{
  onSelectPortal: (role: UserRole) => void;
  onBackHome: () => void;
}> = ({ onSelectPortal, onBackHome }) => {
  const portals = Object.values(ROLE_PORTAL_THEMES);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <header className="border-b border-slate-800 bg-slate-950/90 px-4 sm:px-6 h-16 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded bg-gradient-to-br from-indigo-500 to-cyan-500 text-white font-bold text-sm flex items-center justify-center">
            IP
          </div>
          <span className="font-display font-bold text-base text-white">IncidentPilot AI</span>
        </div>
        <button
          onClick={onBackHome}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white border border-slate-800 px-3 py-1.5 rounded"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Home
        </button>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-12">
        <div className="max-w-2xl mb-10">
          <span className="text-xs font-mono uppercase tracking-wider text-cyan-400">
            Role-Isolated Access Gateway
          </span>
          <h1 className="mt-2 font-display text-3xl sm:text-4xl font-bold text-white">
            Choose Your Portal
          </h1>
          <p className="mt-2 text-sm text-slate-400">
            Select one of the three role portals below. Changes in any portal synchronize across all active sessions in real time.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {portals.map((portal) => {
            const Icon = portal.icon;
            return (
              <div
                key={portal.role}
                className={`group bg-slate-900 border ${portal.cardAccent} rounded-lg overflow-hidden flex flex-col justify-between transition-all hover:-translate-y-0.5 hover:shadow-xl`}
              >
                <div>
                  <div className="relative h-44 overflow-hidden">
                    <SmartImage
                      src={portal.image}
                      alt={portal.title}
                      className="w-full h-full object-cover opacity-80 group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className={`absolute inset-0 bg-gradient-to-t ${portal.bgGradient} opacity-80`} />
                    <div className="absolute bottom-4 left-5 right-5 flex items-end justify-between">
                      <div>
                        <span className={`inline-block px-2 py-0.5 text-[11px] font-mono uppercase tracking-wider rounded-xs ${portal.badgeClass}`}>
                          {(portal.role || '').replace('_', ' ')}
                        </span>
                        <h2 className="font-display text-xl font-bold text-white mt-1.5">{portal.title}</h2>
                      </div>
                      <div className="w-10 h-10 rounded bg-slate-950/75 border border-white/15 flex items-center justify-center text-white">
                        <Icon className="w-5 h-5" />
                      </div>
                    </div>
                  </div>

                  <div className="p-6">
                    <div className="text-xs font-semibold text-slate-200">{portal.subtitle}</div>
                    <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">{portal.description}</p>

                    <ul className="mt-4 space-y-2 text-xs text-slate-300 border-t border-slate-800 pt-4">
                      {portal.highlights.map((item) => (
                        <li key={item} className="flex items-center gap-2">
                          <span className="w-1.5 h-1.5 bg-cyan-400 shrink-0" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="px-6 pb-6">
                  <button
                    onClick={() => onSelectPortal(portal.role)}
                    className={`w-full py-2.5 px-4 rounded text-xs font-semibold flex items-center justify-center gap-2 transition-all ${portal.buttonClass}`}
                  >
                    Enter {portal.title}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
};

export const RoleLoginPage: React.FC<{
  role: UserRole;
  onBackPortals: () => void;
  onSwitchPortal: (role: UserRole) => void;
}> = ({ role, onBackPortals, onSwitchPortal }) => {
  const theme = ROLE_PORTAL_THEMES[role];
  const Icon = theme.icon;
  const {
    loginWithGoogle,
    loginWithCredentials,
    registerWithCredentials,
    loginWithSampleRole,
    error,
    mismatchPortalRole,
    clearError,
  } = useAuth();

  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [resetMessage, setResetMessage] = useState<string | null>(null);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetStep, setResetStep] = useState<'request' | 'confirm'>('request');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const resetTransientResetState = () => {
    setResetMessage(null);
    setResetError(null);
    setResetStep('request');
    setResetToken('');
    setNewPassword('');
  };

  const handleModeChange = (nextMode: 'login' | 'register' | 'reset') => {
    clearError();
    resetTransientResetState();
    setMode(nextMode);
  };

  const handlePortalSwitch = (targetRole: UserRole) => {
    clearError();
    resetTransientResetState();
    setMode('login');
    onSwitchPortal(targetRole);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearError();
    setResetMessage(null);
    setResetError(null);

    if (mode === 'reset') {
      const trimmedEmail = email.trim();
      if (!trimmedEmail || !trimmedEmail.includes('@')) {
        setResetError('Enter a valid registered email address first.');
        return;
      }

      setBusy(true);
      try {
        if (resetStep === 'request') {
          const res = await apiRequest<{
            message: string;
            previewResetToken?: string;
            emailDeliveryConfigured?: boolean;
          }>('/api/auth/password-reset/request', {
            method: 'POST',
            body: JSON.stringify({ email: trimmedEmail }),
          });
          setResetMessage(
            res.previewResetToken
              ? `${res.message} Preview reset token generated and filled below.`
              : res.message
          );
          if (res.previewResetToken) {
            setResetToken(res.previewResetToken);
          }
          setResetStep('confirm');
        } else {
          if (!resetToken.trim()) {
            setResetError('Enter the password reset token.');
            return;
          }
          if (newPassword.length < 8) {
            setResetError('New password must be at least 8 characters.');
            return;
          }
          const res = await apiRequest<{ message: string }>('/api/auth/password-reset/confirm', {
            method: 'POST',
            body: JSON.stringify({
              email: trimmedEmail,
              token: resetToken.trim(),
              newPassword,
            }),
          });
          setPassword('');
          setResetToken('');
          setNewPassword('');
          setResetStep('request');
          setMode('login');
          setResetMessage(res.message);
        }
      } catch (err) {
        setResetError(err instanceof Error ? err.message : 'Password recovery request failed.');
      } finally {
        setBusy(false);
      }
      return;
    }

    setBusy(true);
    try {
      if (mode === 'login') {
        await loginWithCredentials(email, password, role);
      } else {
        await registerWithCredentials(name, email, password, role);
      }
    } catch {
      // Displayed via AuthContext error state
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    clearError();
    setResetError(null);
    setBusy(true);
    try {
      await loginWithGoogle(role);
    } catch {
      // Displayed via AuthContext error state
    } finally {
      setBusy(false);
    }
  };

  const handleDemoLogin = async () => {
    clearError();
    setResetError(null);
    setBusy(true);
    try {
      await loginWithSampleRole(theme.demoUserId, role);
    } catch {
      // Displayed via AuthContext error state
    } finally {
      setBusy(false);
    }
  };

  const handleFillDemoCredentials = () => {
    clearError();
    resetTransientResetState();
    setMode('login');
    setEmail(theme.demoEmail);
    setPassword('Demo@1234');
  };

  return (
    <div className={`min-h-screen bg-gradient-to-br ${theme.bgGradient} text-white grid grid-cols-1 lg:grid-cols-12`}>
      {/* Left Visual Column */}
      <div className="lg:col-span-6 relative overflow-hidden flex flex-col justify-between p-8 sm:p-12 border-b lg:border-b-0 lg:border-r border-white/10">
        <SmartImage
          src={theme.image}
          alt={theme.title}
          className="absolute inset-0 w-full h-full object-cover opacity-30"
        />
        <div className={`absolute inset-0 bg-gradient-to-br ${theme.bgGradient} opacity-80`} />

        <div className="relative z-10 flex items-center justify-between">
          <button
            onClick={onBackPortals}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-white/80 hover:text-white border border-white/20 px-3 py-1.5 rounded bg-black/25"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            All 3 Portals
          </button>
          <span className={`px-2.5 py-1 text-[11px] font-mono uppercase tracking-wider rounded-xs ${theme.badgeClass}`}>
            Isolated Portal Gate
          </span>
        </div>

        <div className="relative z-10 my-10 max-w-lg">
          <div className="w-12 h-12 rounded bg-white/10 border border-white/20 flex items-center justify-center mb-5">
            <Icon className="w-6 h-6 text-white" />
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
            {theme.title}
          </h1>
          <p className="mt-2 text-sm font-medium text-white/90">{theme.subtitle}</p>
          <p className="mt-3 text-xs sm:text-sm text-white/75 leading-relaxed">{theme.description}</p>

          <div className="mt-8 space-y-2.5 text-xs text-white/85">
            {theme.highlights.map((h) => (
              <div key={h} className="flex items-center gap-2.5">
                <span className="w-2 h-2 bg-white/75" />
                <span>{h}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10 flex flex-wrap items-center gap-2 text-[11px] text-white/70">
          <span>Switch portal:</span>
          {(Object.keys(ROLE_PORTAL_THEMES) as UserRole[]).map((r) => (
            <button
              key={r}
              onClick={() => handlePortalSwitch(r)}
              className={`px-2.5 py-1 rounded border ${
                r === role
                  ? 'border-white bg-white/15 text-white font-semibold'
                  : 'border-white/20 hover:border-white/50 text-white/75'
              }`}
            >
              {(ROLE_PORTAL_THEMES[r]?.title || '').replace(' Portal', '')}
            </button>
          ))}
        </div>
      </div>

      {/* Right Authentication Column */}
      <div className="lg:col-span-6 bg-slate-50 text-slate-900 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md space-y-6">
          <div>
            <div className="text-xs font-mono uppercase tracking-wider text-slate-500">
              IncidentPilot AI · {theme.title}
            </div>
            <h2 className="mt-1 font-display text-2xl font-bold text-slate-950">
              {mode === 'login'
                ? `Sign In to ${theme.title}`
                : mode === 'register'
                ? 'Register Engineer Account'
                : 'Account Recovery'}
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              Portal role enforcement verifies your assigned permissions on sign-in. Cross-role credentials are blocked.
            </p>
          </div>

          {(error || resetError) && (
            <div className="p-3 bg-rose-50 border border-rose-300 rounded text-xs text-rose-900 font-medium space-y-2">
              <div>{error || resetError}</div>
              {mismatchPortalRole && mismatchPortalRole !== role && (
                <button
                  type="button"
                  onClick={() => handlePortalSwitch(mismatchPortalRole)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-rose-900 text-white hover:bg-rose-800 text-[11px] font-semibold"
                >
                  Switch to {ROLE_PORTAL_THEMES[mismatchPortalRole].title}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {resetMessage && (
            <div className="p-3 bg-emerald-50 border border-emerald-300 rounded text-xs text-emerald-900">
              {resetMessage}
            </div>
          )}

          {/* Demo Account Card */}
          <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-xs">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-[11px] font-mono uppercase tracking-wider font-semibold text-slate-700">
                Built-In Demo Account
              </span>
              <span className="text-[11px] font-mono text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-xs">
                Demo Data Mode
              </span>
            </div>
            <div className="text-xs text-slate-900 font-semibold">{theme.demoName}</div>
            <div className="text-xs font-mono text-slate-600 mt-0.5">{theme.demoEmail}</div>
            <div className="text-[11px] text-slate-600 mt-1">
              <span className="text-slate-500">Demo Workspace Password:</span>{' '}
              <code className="font-mono font-semibold text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded-xs">
                Demo@1234
              </code>
            </div>
            <div className="mt-3 flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDemoLogin()}
                className={`flex-1 py-2.5 px-4 rounded text-xs font-semibold transition-all disabled:opacity-50 ${theme.buttonClass}`}
              >
                {busy ? 'Signing in...' : `Sign In with Demo ${(theme.title || '').replace(' Portal', '')} Account`}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleFillDemoCredentials}
                className="py-2.5 px-3 rounded border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-semibold transition-colors disabled:opacity-50"
              >
                Fill Email &amp; Password
              </button>
            </div>
          </div>

          <div className="relative flex py-1 items-center">
            <div className="flex-grow border-t border-slate-200" />
            <span className="shrink mx-3 text-[11px] uppercase tracking-wider text-slate-400">
              Or authenticate with identity
            </span>
            <div className="flex-grow border-t border-slate-200" />
          </div>

          {/* Google Sign-In */}
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleGoogle()}
            className="w-full py-2.5 px-4 border border-slate-300 bg-white hover:bg-slate-100 text-slate-900 rounded text-xs font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
          >
            <KeyRound className="w-4 h-4 text-slate-600" />
            Continue with Google
          </button>

          {/* Email / Password Form */}
          <form onSubmit={handleSubmit} className="space-y-3 bg-white border border-slate-200 rounded-lg p-5">
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Jordan Rivera"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded focus:outline-none focus:border-slate-900"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Work Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={theme.demoEmail}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded focus:outline-none focus:border-slate-900"
              />
            </div>

            {mode !== 'reset' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded focus:outline-none focus:border-slate-900"
                />
              </div>
            )}

            {mode === 'reset' && resetStep === 'confirm' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Reset Token</label>
                  <input
                    type="text"
                    required
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    placeholder="Paste your password reset token"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded focus:outline-none focus:border-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">New Password</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded focus:outline-none focus:border-slate-900"
                  />
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white rounded text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Lock className="w-3.5 h-3.5" />
              {mode === 'login'
                ? 'Sign In with Email'
                : mode === 'register'
                ? 'Create Account'
                : resetStep === 'request'
                ? 'Request Recovery Token'
                : 'Confirm Password Reset'}
            </button>

            <div className="pt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
              {mode !== 'login' ? (
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => handleModeChange('login')}
                    className="underline hover:text-slate-950"
                  >
                    Back to Sign In
                  </button>
                  {mode === 'reset' && resetStep === 'confirm' && (
                    <button
                      type="button"
                      onClick={() => {
                        setResetError(null);
                        setResetMessage(null);
                        setResetStep('request');
                      }}
                      className="underline hover:text-slate-950"
                    >
                      Request a new token
                    </button>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => handleModeChange('reset')}
                  className="underline hover:text-slate-950"
                >
                  Forgot password?
                </button>
              )}

              {role === 'engineer' ? (
                mode !== 'register' && (
                  <button
                    type="button"
                    onClick={() => handleModeChange('register')}
                    className="underline hover:text-slate-950"
                  >
                    Register Engineer Account
                  </button>
                )
              ) : (
                <span className="text-slate-500">Elevated roles provisioned by Admin</span>
              )}
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
