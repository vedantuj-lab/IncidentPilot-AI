import React, { useState } from 'react';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  FlaskConical,
  GitCommit,
  Lock,
  Play,
  Search,
  Shield,
  ShieldAlert,
  Terminal,
  UserCheck,
  X,
} from 'lucide-react';
import { SmartImage } from '../components/charts/VisualWidgets';
import type { UserRole } from '../types/incidentpilot';

interface LandingPageProps {
  onOpenPortalSelect: () => void;
  onSelectRolePortal: (role: UserRole) => void;
}

const SEVEN_STEPS = [
  { step: '01', name: 'Detect', accent: 'border-rose-500 text-rose-300', desc: 'Ingest alerts, error spikes, and SLO breaches from services.' },
  { step: '02', name: 'Investigate', accent: 'border-indigo-400 text-indigo-300', desc: 'Correlate logs, latency traces, metrics, and deployment diffs.' },
  { step: '03', name: 'Identify', accent: 'border-violet-400 text-violet-300', desc: 'Rank root-cause hypotheses with explicit evidence citations.' },
  { step: '04', name: 'Reproduce', accent: 'border-cyan-400 text-cyan-300', desc: 'Trigger the failure deterministically inside isolated sandboxes.' },
  { step: '05', name: 'Remediate', accent: 'border-amber-400 text-amber-300', desc: 'Propose scoped code/config patches under human approval gates.' },
  { step: '06', name: 'Test', accent: 'border-emerald-400 text-emerald-300', desc: 'Run regression and failure-reproduction suites in isolation.' },
  { step: '07', name: 'Verify', accent: 'border-teal-400 text-teal-300', desc: 'Compare before/after metrics before certifying recovery.' },
];

const PROBLEM_POINTS = [
  {
    title: 'Fragmented Logs, Metrics, and Traces',
    detail: 'Engineers switch across 5+ dashboards during active outages just to align timestamps around a single failing request.',
    icon: Terminal,
    color: 'text-rose-600 bg-rose-50',
  },
  {
    title: 'Unverified Root-Cause Guesswork',
    detail: 'Alerts indicate symptoms — not why a connection pool exhausted or which deployment introduced a silent regression.',
    icon: ShieldAlert,
    color: 'text-amber-700 bg-amber-50',
  },
  {
    title: 'Cannot Reproduce Before Patching',
    detail: 'Teams push speculative hotfixes straight to staging or production without proving the patch stops the original failure trigger.',
    icon: FlaskConical,
    color: 'text-violet-700 bg-violet-50',
  },
  {
    title: 'Missing Human Governance Gates',
    detail: 'Automated tools either stay read-only or apply unsafe changes without structured diff review and explicit sign-off.',
    icon: Lock,
    color: 'text-indigo-700 bg-indigo-50',
  },
  {
    title: 'Premature "Resolved" Closures',
    detail: 'Incidents get closed after restart without measuring whether p95 latency, error rate, and saturation returned to baseline.',
    icon: Activity,
    color: 'text-emerald-700 bg-emerald-50',
  },
];

const PORTAL_CARDS: Array<{
  role: UserRole;
  title: string;
  tagline: string;
  image: string;
  gradient: string;
  accentText: string;
  responsibilities: string[];
}> = [
  {
    role: 'administrator',
    title: 'Admin Portal',
    tagline: 'Platform Governance, RBAC & AI Safety Policy',
    image: '/src/assets/images/portal_admin_command_1795272299471.jpg',
    gradient: 'from-zinc-950 via-purple-950/90 to-rose-950/80',
    accentText: 'text-amber-300',
    responsibilities: [
      'Provision users, roles & granular per-engineer capabilities',
      'Govern multi-tenant organizations, workspaces & billing quotas',
      'Configure AI safety limits, integrations & security audit trails',
    ],
  },
  {
    role: 'engineering_manager',
    title: 'Engineering Manager Portal',
    tagline: 'Triage, SLA Oversight & Recovery Certification',
    image: '/src/assets/images/portal_manager_warroom_1795272300498.jpg',
    gradient: 'from-slate-950 via-emerald-950/85 to-teal-900/80',
    accentText: 'text-emerald-300',
    responsibilities: [
      'Assign critical incidents & monitor engineer workload live',
      'Track MTTR, MTTA, SLA breaches & reliability analytics',
      'Approve remediations & export evidence-backed postmortems',
    ],
  },
  {
    role: 'engineer',
    title: 'Engineer Portal',
    tagline: 'Unified Observability, AI RCA, Reproduction & Recovery',
    image: '/src/assets/images/portal_developer_desk_1795272299420.jpg',
    gradient: 'from-zinc-950 via-cyan-950/90 to-indigo-950/80',
    accentText: 'text-cyan-300',
    responsibilities: [
      'Correlate logs, trace waterfalls, metrics & service health live',
      'Run AI investigations & reproduce faults in isolated sandboxes',
      'Propose code patches, inspect containers & verify recovery',
    ],
  },
];

type FooterDocKey = 'documentation' | 'security' | 'contact' | 'privacy' | 'terms' | null;

export const LandingPage: React.FC<LandingPageProps> = ({
  onOpenPortalSelect,
  onSelectRolePortal,
}) => {
  const [footerModal, setFooterModal] = useState<FooterDocKey>(null);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* 1. Sticky 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-slate-950/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <a href="#top" className="flex items-center gap-2.5 shrink-0 whitespace-nowrap">
            <div className="w-8 h-8 rounded bg-gradient-to-br from-indigo-500 via-violet-600 to-cyan-500 flex items-center justify-center text-white font-bold text-sm">
              IP
            </div>
            <span className="font-display font-bold text-base tracking-tight text-white">
              IncidentPilot AI
            </span>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-xs font-medium text-slate-300 whitespace-nowrap">
            <a href="#product" className="hover:text-white transition-colors">
              Product
            </a>
            <a href="#capabilities" className="hover:text-white transition-colors">
              Capabilities
            </a>
            <a href="#how-it-works" className="hover:text-white transition-colors">
              How It Works
            </a>
            <a href="#portals" className="hover:text-white transition-colors">
              Portals
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              onClick={onOpenPortalSelect}
              className="px-4 py-2 text-xs font-semibold bg-gradient-to-r from-indigo-500 to-cyan-500 text-slate-950 rounded hover:brightness-110 transition-all whitespace-nowrap"
            >
              Get Started
            </button>
          </div>
        </div>
      </header>

      {/* 2. Full-Width Hero Section */}
      <section id="top" className="relative overflow-hidden border-b border-slate-800">
        <SmartImage
          src="/src/assets/images/hero_operations_center_1795272299506.jpg"
          alt="IncidentPilot AI Engineering Operations Center"
          className="absolute inset-0 w-full h-full object-cover opacity-35"
          fallbackGradient="from-slate-950 via-indigo-950 to-slate-900"
        />
        <div className="absolute inset-0 bg-gradient-to-br from-slate-950/95 via-indigo-950/85 to-cyan-950/75" />

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 py-20 lg:py-24">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 border-b border-cyan-400/40 pb-1.5 mb-6 text-xs font-mono uppercase tracking-widest text-cyan-300">
              <span className="w-2 h-2 bg-cyan-400" />
              Real-Time Synchronized Incident Engineering Platform
            </div>

            <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-white leading-[1.08]">
              Find the Cause. Reproduce the Failure. Verify the Recovery.
            </h1>

            <p className="mt-6 text-base sm:text-lg text-slate-300 leading-relaxed max-w-2xl">
              IncidentPilot AI unifies logs, metrics, distributed traces, and infrastructure control across three
              real-time synchronized portals — helping engineering teams diagnose root causes, reproduce faults in
              isolated sandboxes, and verify recovery with measurable evidence.
            </p>

            <div className="mt-9 flex flex-wrap items-center gap-4">
              <button
                onClick={onOpenPortalSelect}
                className="inline-flex items-center gap-2 px-6 py-3.5 text-sm font-semibold bg-gradient-to-r from-indigo-500 via-violet-500 to-cyan-500 text-white rounded hover:brightness-110 transition-all shadow-lg shadow-indigo-950/50"
              >
                Choose Portal &amp; Sign In
                <ArrowRight className="w-4 h-4" />
              </button>
              <a
                href="#sample-investigation"
                className="inline-flex items-center gap-2 px-6 py-3.5 text-sm font-medium border border-slate-600 bg-slate-900/70 text-slate-100 rounded hover:border-slate-400 hover:bg-slate-900 transition-colors"
              >
                <Play className="w-4 h-4 text-cyan-400" />
                Walkthrough: INC-104 Demo
              </a>
            </div>

            <div className="mt-12 grid grid-cols-2 sm:grid-cols-4 gap-4 pt-8 border-t border-slate-800/80 text-xs">
              <div>
                <div className="font-mono text-lg font-bold text-white tabular-nums">7 Stages</div>
                <div className="text-slate-400 mt-0.5">Closed-loop lifecycle</div>
              </div>
              <div>
                <div className="font-mono text-lg font-bold text-cyan-300 tabular-nums">3 Portals</div>
                <div className="text-slate-400 mt-0.5">Admin · Manager · Engineer</div>
              </div>
              <div>
                <div className="font-mono text-lg font-bold text-amber-300 tabular-nums">Live Sync</div>
                <div className="text-slate-400 mt-0.5">Cross-portal SSE updates</div>
              </div>
              <div>
                <div className="font-mono text-lg font-bold text-emerald-300 tabular-nums">0 Auto-Deploy</div>
                <div className="text-slate-400 mt-0.5">Enforced approval gates</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. The Problem Section */}
      <section id="product" className="bg-slate-50 text-slate-900 py-20 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="max-w-2xl mb-12">
            <span className="text-xs font-mono uppercase tracking-wider text-rose-700 font-semibold">
              Why Traditional Incident Response Stalls
            </span>
            <h2 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-950">
              Alerts tell you something broke. They rarely prove why — or if a fix actually worked.
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {PROBLEM_POINTS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="bg-white border border-slate-200 rounded-lg p-6 shadow-xs hover:border-slate-300 transition-colors"
                >
                  <div className={`w-10 h-10 rounded flex items-center justify-center mb-4 ${item.color}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="font-display text-base font-bold text-slate-900">{item.title}</h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">{item.detail}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4. The Solution — 7-Step Lifecycle */}
      <section className="bg-slate-950 py-20 border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-12">
            <div className="max-w-2xl">
              <span className="text-xs font-mono uppercase tracking-wider text-cyan-400">
                End-to-End Closed-Loop Pipeline
              </span>
              <h2 className="mt-2 font-display text-3xl sm:text-4xl font-bold text-white">
                Seven disciplined stages from detection to verified recovery
              </h2>
            </div>
            <p className="text-xs text-slate-400 max-w-sm">
              Every step broadcasts real-time updates across portals and logs immutable audit events with explicit confidence bounds.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
            {SEVEN_STEPS.map((item) => (
              <div
                key={item.step}
                className={`bg-slate-900/90 border border-slate-800 border-t-2 ${item.accent} rounded p-4 flex flex-col justify-between`}
              >
                <div>
                  <div className="font-mono text-xs font-semibold opacity-80">{item.step}</div>
                  <h3 className="font-display text-base font-bold text-white mt-1">{item.name}</h3>
                </div>
                <p className="mt-3 text-xs text-slate-400 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 5. Feature Highlights Bento */}
      <section id="capabilities" className="bg-white text-slate-900 py-20 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="max-w-2xl mb-12">
            <span className="text-xs font-mono uppercase tracking-wider text-indigo-700 font-semibold">
              Platform Capabilities
            </span>
            <h2 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-950">
              Built for engineering precision and operational safety
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-slate-950 text-white rounded-lg overflow-hidden border border-slate-800 flex flex-col">
              <div className="relative h-60 overflow-hidden">
                <SmartImage
                  src="/src/assets/images/feature_investigation_workspace_1795272299559.jpg"
                  alt="AI Telemetry Correlation Console"
                  className="w-full h-full object-cover opacity-80"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/40 to-transparent" />
                <div className="absolute bottom-4 left-6 right-6">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-cyan-300">
                    Telemetry Correlation Engine
                  </span>
                  <h3 className="font-display text-xl font-bold text-white mt-1">
                    Unified Log, Metric, Trace &amp; Deployment Timeline
                  </h3>
                </div>
              </div>
              <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs text-slate-300">
                <div className="border border-slate-800 rounded p-4 bg-slate-900/60">
                  <div className="font-semibold text-white mb-1 flex items-center gap-2">
                    <Search className="w-4 h-4 text-indigo-400" />
                    Ranked Hypotheses
                  </div>
                  Separates observed facts, supporting citations, contradictory evidence, and confidence bounds.
                </div>
                <div className="border border-slate-800 rounded p-4 bg-slate-900/60">
                  <div className="font-semibold text-white mb-1 flex items-center gap-2">
                    <GitCommit className="w-4 h-4 text-amber-400" />
                    Commit Correlation
                  </div>
                  Matches error onset directly against recent service deployments and modified files.
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 space-y-5">
              <div className="bg-gradient-to-br from-emerald-950 to-slate-900 text-white rounded-lg p-6 border border-emerald-900/50">
                <div className="flex items-center gap-2 text-xs font-mono text-emerald-300 uppercase tracking-wider">
                  <FlaskConical className="w-4 h-4" />
                  Isolated Sandbox Execution
                </div>
                <h3 className="font-display text-lg font-bold mt-2">
                  Failure Reproduction Before Remediation
                </h3>
                <p className="text-xs text-slate-300 mt-2 leading-relaxed">
                  Executes allowlisted reproduction scenarios across 10+ failure modes with strict timeouts, CPU/memory bounds, and stripped credentials.
                </p>
              </div>

              <div className="bg-gradient-to-br from-amber-950 via-stone-900 to-slate-900 text-white rounded-lg p-6 border border-amber-900/40">
                <div className="flex items-center gap-2 text-xs font-mono text-amber-300 uppercase tracking-wider">
                  <UserCheck className="w-4 h-4" />
                  Human-Gated Approval Engine
                </div>
                <h3 className="font-display text-lg font-bold mt-2">
                  Code Diffs Never Run Without Explicit Sign-Off
                </h3>
                <p className="text-xs text-slate-300 mt-2 leading-relaxed">
                  Proposed remediations enter an approval queue where engineering managers inspect risks, side effects, and test suites prior to verification.
                </p>
              </div>

              <div className="bg-slate-100 border border-slate-200 rounded-lg p-6">
                <div className="flex items-center gap-2 text-xs font-mono text-teal-800 uppercase tracking-wider font-semibold">
                  <CheckCircle2 className="w-4 h-4" />
                  Independent Recovery Verification
                </div>
                <h3 className="font-display text-lg font-bold text-slate-950 mt-2">
                  Before vs. After Proof — Never Guesswork
                </h3>
                <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                  Compares error rate, p95 latency, DB connections, and regression test outcomes before marking an incident resolved and verified.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 6. How It Works + Security Architecture */}
      <section id="how-it-works" className="bg-slate-900 text-slate-100 py-20 border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-start">
            <div>
              <span className="text-xs font-mono uppercase tracking-wider text-violet-400">
                Operational Workflow
              </span>
              <h2 className="mt-2 font-display text-3xl font-bold text-white">
                How engineering teams operate IncidentPilot AI
              </h2>
              <div className="mt-8 space-y-5">
                {[
                  {
                    num: '01',
                    title: 'Ingest & Correlate Workspace Telemetry',
                    text: 'Inspect structured logs, trace waterfalls, Prometheus metrics, or launch with the preloaded ShopFlow INC-104 Payment Service Timeout demo.',
                  },
                  {
                    num: '02',
                    title: 'Run Evidence-Bound AI Investigation',
                    text: 'Gemini AI or deterministic sample simulation ranks root causes with explicit supporting and contradictory evidence.',
                  },
                  {
                    num: '03',
                    title: 'Reproduce Failure & Propose Scoped Fix',
                    text: 'Validate the trigger in an isolated sandbox with configurable concurrency/timeouts, then draft a minimal patch diff.',
                  },
                  {
                    num: '04',
                    title: 'Approve, Test & Certify Recovery',
                    text: 'Managers and engineers synchronize live across portals to approve patches, run automated suites, and verify recovery.',
                  },
                ].map((stage) => (
                  <div key={stage.num} className="flex gap-4 border-b border-slate-800 pb-5">
                    <div className="font-mono text-sm font-bold text-cyan-400 shrink-0 pt-0.5">
                      {stage.num}
                    </div>
                    <div>
                      <h3 className="font-semibold text-white text-sm">{stage.title}</h3>
                      <p className="text-xs text-slate-400 mt-1 leading-relaxed">{stage.text}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div id="security" className="bg-slate-950 border border-slate-800 rounded-lg p-7 space-y-5">
              <div className="flex items-center gap-2.5">
                <Shield className="w-5 h-5 text-amber-400" />
                <span className="text-xs font-mono uppercase tracking-wider text-amber-300">
                  Security &amp; Execution Guardrails
                </span>
              </div>
              <h3 className="font-display text-2xl font-bold text-white">
                Designed around strict least privilege and sandbox safety
              </h3>
              <ul className="space-y-3 text-xs text-slate-300">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white">Zero Auto Production Deployment:</strong> Production auto-deploy is disabled in policy and enforced at API level.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white">Three Role-Isolated Portals:</strong> Admin, Engineering Manager, and Engineer portals validate permissions server-side on every request.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white">SSRF &amp; Endpoint Validation:</strong> Integration checks reject private IP ranges, metadata hosts, and untrusted URLs.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white">Honest Integration Transparency:</strong> Unconfigured AI keys or telemetry providers explicitly report as not connected rather than faking live data.
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* 7. Role-Based Access — 3 Dedicated Portals */}
      <section id="portals" className="bg-slate-950 py-20 border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-12">
            <div>
              <span className="text-xs font-mono uppercase tracking-wider text-purple-400">
                Tailored Role Workspaces
              </span>
              <h2 className="mt-2 font-display text-3xl sm:text-4xl font-bold text-white">
                Three unified portals synchronized in real time
              </h2>
            </div>
            <button
              onClick={onOpenPortalSelect}
              className="px-4 py-2 text-xs font-semibold border border-slate-700 hover:border-slate-500 text-white rounded transition-colors"
            >
              Compare All Portals →
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {PORTAL_CARDS.map((card) => (
              <div
                key={card.role}
                className="group bg-slate-900 border border-slate-800 hover:border-slate-600 rounded-lg overflow-hidden flex flex-col justify-between transition-all hover:-translate-y-0.5"
              >
                <div>
                  <div className="relative h-44 overflow-hidden">
                    <SmartImage
                      src={card.image}
                      alt={card.title}
                      className="w-full h-full object-cover opacity-75 group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className={`absolute inset-0 bg-gradient-to-t ${card.gradient}`} />
                    <div className="absolute bottom-3 left-5 right-5">
                      <div className={`text-[11px] font-mono uppercase tracking-wider ${card.accentText}`}>
                        {(card.role || '').replace('_', ' ')}
                      </div>
                      <h3 className="font-display text-lg font-bold text-white">{card.title}</h3>
                    </div>
                  </div>
                  <div className="p-5">
                    <p className="text-xs font-medium text-slate-200 mb-3">{card.tagline}</p>
                    <ul className="space-y-2 text-xs text-slate-400">
                      {card.responsibilities.map((r) => (
                        <li key={r} className="flex items-start gap-2">
                          <span className="w-1.5 h-1.5 bg-cyan-400 mt-1.5 shrink-0" />
                          <span>{r}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
                <div className="p-5 pt-0">
                  <button
                    onClick={() => onSelectRolePortal(card.role)}
                    className="w-full py-2.5 text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-white rounded border border-slate-700 transition-colors"
                  >
                    Open {card.title}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 8. Illustrative Sample Investigation Showcase (INC-104) */}
      <section id="sample-investigation" className="bg-slate-50 text-slate-900 py-20 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
            <div>
              <div className="flex items-center gap-2.5">
                <span className="px-2 py-0.5 text-[11px] font-mono font-semibold uppercase bg-amber-100 text-amber-900 border border-amber-300 rounded-xs">
                  Demo / Sample Scenario
                </span>
                <span className="text-xs font-mono text-slate-500">INC-104 · Payment Service · P1 Critical</span>
              </div>
              <h2 className="mt-2 font-display text-3xl font-bold text-slate-950">
                Sample End-to-End Walkthrough: Payment Service API Timeout
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Preloaded flagship scenario demonstrating live Manager assignment, Engineer telemetry triage, sandbox reproduction, patch approval, and recovery verification.
              </p>
            </div>
            <button
              onClick={onOpenPortalSelect}
              className="px-4 py-2.5 text-xs font-semibold bg-slate-950 text-white rounded hover:bg-slate-800"
            >
              Inspect INC-104 in Portal
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden shadow-xs grid grid-cols-1 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
            <div className="p-5">
              <div className="text-[11px] font-mono uppercase text-slate-500">1. Observed Incident</div>
              <h3 className="font-semibold text-sm text-slate-900 mt-1">
                Payment Service API Timeout
              </h3>
              <p className="text-xs text-slate-600 mt-2">
                38.4% checkout error rate and p95 latency spike to 4,210ms on <code className="font-mono">POST /v2/payments/charge</code> after deployment <code className="font-mono">v4.19.2</code>.
              </p>
            </div>
            <div className="p-5">
              <div className="text-[11px] font-mono uppercase text-indigo-700">2. Root Cause Hypothesis</div>
              <h3 className="font-semibold text-sm text-slate-900 mt-1">
                High Confidence · DB Pool Held During Stripe HTTP Call
              </h3>
              <p className="text-xs text-slate-600 mt-2">
                Trace <code className="font-mono">tr-inc104-a</code> shows PostgreSQL connections remaining locked for 2,850ms while waiting on synchronous Stripe calls.
              </p>
            </div>
            <div className="p-5">
              <div className="text-[11px] font-mono uppercase text-amber-700">3. Sandbox &amp; Approval Gate</div>
              <h3 className="font-semibold text-sm text-slate-900 mt-1">
                Reproduced · Fix Proposed &amp; Gated
              </h3>
              <p className="text-xs text-slate-600 mt-2">
                Reproduction Lab triggers SQLSTATE 53300 pool exhaustion at 40 RPS; decoupled transaction patch queued for Manager approval.
              </p>
            </div>
            <div className="p-5 bg-emerald-50/40">
              <div className="text-[11px] font-mono uppercase text-emerald-800">4. Before / After Recovery</div>
              <h3 className="font-semibold text-sm text-slate-900 mt-1">
                Target Recovery Certification
              </h3>
              <div className="mt-3 space-y-1.5 text-xs font-mono tabular-nums">
                <div className="flex justify-between">
                  <span className="text-slate-600">Error Rate:</span>
                  <span><span className="text-rose-700">38.4%</span> → <span className="text-emerald-700 font-semibold">0.1%</span></span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">p95 Latency:</span>
                  <span><span className="text-rose-700">4,210ms</span> → <span className="text-emerald-700 font-semibold">94ms</span></span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">DB Pool Active:</span>
                  <span><span className="text-rose-700">20/20</span> → <span className="text-emerald-700 font-semibold">6/20</span></span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 9. Final Call To Action */}
      <section id="about" className="relative bg-gradient-to-r from-indigo-950 via-slate-950 to-purple-950 py-20 border-b border-slate-800">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 text-center">
          <h2 className="font-display text-3xl sm:text-4xl font-bold text-white">
            Take Control of Your Incident Lifecycle.
          </h2>
          <p className="mt-4 text-sm sm:text-base text-slate-300 max-w-2xl mx-auto">
            Sign into the Admin, Engineering Manager, or Engineer Portal using Google Sign-In, team credentials, or the preloaded ShopFlow Demo Workspace.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-4">
            <button
              onClick={onOpenPortalSelect}
              className="px-6 py-3.5 text-sm font-semibold bg-white text-slate-950 rounded hover:bg-slate-200 transition-colors"
            >
              Launch Role Portal
            </button>
            <button
              onClick={() => onSelectRolePortal('engineer')}
              className="px-6 py-3.5 text-sm font-medium border border-slate-600 text-white rounded hover:border-slate-400 transition-colors"
            >
              Try Engineer Demo
            </button>
          </div>
        </div>
      </section>

      {/* 10. Clean Footer */}
      <footer className="bg-slate-950 text-slate-400 py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-wrap items-center justify-between gap-6 text-xs">
          <div className="flex items-center gap-2.5">
            <div className="w-6 h-6 rounded bg-indigo-600 text-white font-bold flex items-center justify-center text-[11px]">
              IP
            </div>
            <span className="font-semibold text-slate-200">IncidentPilot AI</span>
            <span className="text-slate-600">·</span>
            <span>Automated Incident Investigation &amp; Recovery Verification</span>
          </div>

          <div className="flex flex-wrap items-center gap-6">
            <a href="#product" className="hover:text-white">Product</a>
            <button onClick={() => setFooterModal('documentation')} className="hover:text-white">
              Documentation
            </button>
            <button onClick={() => setFooterModal('security')} className="hover:text-white">
              Security
            </button>
            <button onClick={() => setFooterModal('contact')} className="hover:text-white">
              Contact
            </button>
            <button onClick={() => setFooterModal('privacy')} className="hover:text-white">
              Privacy
            </button>
            <button onClick={() => setFooterModal('terms')} className="hover:text-white">
              Terms
            </button>
          </div>
        </div>
      </footer>

      {footerModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 border border-slate-200 rounded-lg max-w-lg w-full p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 mb-4">
              <h3 className="font-display font-bold text-base capitalize">{footerModal} Overview</h3>
              <button onClick={() => setFooterModal(null)} className="text-slate-500 hover:text-slate-900">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs text-slate-700 space-y-2 leading-relaxed">
              {footerModal === 'documentation' && (
                <p>
                  IncidentPilot AI organizes incident response into three real-time synchronized role portals: Admin,
                  Engineering Manager, and Engineer. Sign in through any portal to run AI investigations, controlled
                  sandbox reproductions, gated code patches, and before/after recovery verification.
                </p>
              )}
              {footerModal === 'security' && (
                <p>
                  All APIs enforce JWT/Firebase authentication, dynamic role and per-user permissions, SSRF hostname
                  filtering for external telemetry endpoints, non-egress sandbox defaults, and explicit human approval gates.
                </p>
              )}
              {footerModal === 'contact' && (
                <p>
                  Workspace provisioning and organization access are managed by your platform administrator inside the
                  Admin Portal. For demo walkthroughs, sign in using any of the 3 portal demo buttons.
                </p>
              )}
              {footerModal === 'privacy' && (
                <p>
                  Sample workspaces use synthetic telemetry only. Live telemetry integrations never execute arbitrary
                  outbound network requests from the sandbox runner.
                </p>
              )}
              {footerModal === 'terms' && (
                <p>
                  Automated production deployment is permanently disabled in platform safety policy. Operators remain
                  responsible for reviewing remediation diffs prior to approving test runs or deploying externally.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
