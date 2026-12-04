import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  Boxes,
  CheckCircle2,
  ClipboardList,
  Cpu,
  FileText,
  FlaskConical,
  FolderKanban,
  GitBranch,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Network,
  Plug,
  Search,
  Settings,
  ShieldCheck,
  Terminal,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import type { Permission } from '../types/incidentpilot';

export type AppRoute =
  | 'dashboard'
  | 'projects'
  | 'project-detail'
  | 'services'
  | 'service-detail'
  | 'dependencies'
  | 'incidents'
  | 'incident-detail'
  | 'investigation'
  | 'logs'
  | 'metrics'
  | 'traces'
  | 'deployments'
  | 'hypotheses'
  | 'reproduction'
  | 'remediation'
  | 'testing'
  | 'verification'
  | 'reports'
  | 'similar'
  | 'timeline'
  | 'notifications'
  | 'integrations'
  | 'profile'
  | 'audit'
  | 'settings';

interface NavItem {
  id: AppRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  group: 'Operations' | 'Investigation' | 'Remediation & Recovery' | 'Platform';
  requiredPermission?: Permission;
  roles?: string[];
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'Operations' },
  { id: 'projects', label: 'Projects', icon: FolderKanban, group: 'Operations' },
  { id: 'services', label: 'Services', icon: Boxes, group: 'Operations' },
  { id: 'dependencies', label: 'Dependency Map', icon: Network, group: 'Operations' },
  { id: 'incidents', label: 'Incidents', icon: AlertTriangle, group: 'Operations' },

  { id: 'investigation', label: 'AI Investigation', icon: Search, group: 'Investigation' },
  { id: 'logs', label: 'Log Explorer', icon: Terminal, group: 'Investigation' },
  { id: 'metrics', label: 'Metrics Explorer', icon: Activity, group: 'Investigation' },
  { id: 'traces', label: 'Trace Explorer', icon: Cpu, group: 'Investigation' },
  { id: 'deployments', label: 'Deployments', icon: GitBranch, group: 'Investigation' },
  { id: 'hypotheses', label: 'Hypotheses & Evidence', icon: ClipboardList, group: 'Investigation' },

  { id: 'reproduction', label: 'Reproduction Sandbox', icon: FlaskConical, group: 'Remediation & Recovery' },
  { id: 'remediation', label: 'Remediation & Patches', icon: Wrench, group: 'Remediation & Recovery' },
  { id: 'testing', label: 'Test Execution', icon: CheckCircle2, group: 'Remediation & Recovery' },
  { id: 'verification', label: 'Recovery Verification', icon: ShieldCheck, group: 'Remediation & Recovery' },
  { id: 'reports', label: 'Incident Reports', icon: FileText, group: 'Remediation & Recovery' },
  { id: 'similar', label: 'Similar Incidents', icon: History, group: 'Remediation & Recovery' },
  { id: 'timeline', label: 'Timeline', icon: Activity, group: 'Remediation & Recovery' },

  { id: 'notifications', label: 'Notifications', icon: Bell, group: 'Platform' },
  { id: 'integrations', label: 'Integrations', icon: Plug, group: 'Platform', roles: ['administrator', 'engineer', 'engineering_manager'] },
  { id: 'profile', label: 'Profile & Team', icon: Users, group: 'Platform' },
  { id: 'audit', label: 'Audit History', icon: ClipboardList, group: 'Platform', requiredPermission: 'audit:view' },
  { id: 'settings', label: 'Admin & Settings', icon: Settings, group: 'Platform' },
];

export const Layout: React.FC<{
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  breadcrumb: string;
  children: React.ReactNode;
}> = ({ activeRoute, onNavigate, breadcrumb, children }) => {
  const { user, can, logout } = useAuth();
  const { projects, activeProjectId, setActiveProjectId, unreadCount, isSampleMode, connectedModeCount } =
    useWorkspace();
  const [mobileOpen, setMobileOpen] = useState(false);

  const visibleNav = NAV_ITEMS.filter((item) => {
    if (item.requiredPermission && !can(item.requiredPermission)) return false;
    if (item.roles && user && !item.roles.includes(user.role)) return false;
    return true;
  });

  const groups: Array<NavItem['group']> = [
    'Operations',
    'Investigation',
    'Remediation & Recovery',
    'Platform',
  ];

  const roleLabels: Record<string, string> = {
    administrator: 'Administrator',
    engineering_manager: 'Engineering Manager',
    engineer: 'Engineer',
  };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-30 w-64 bg-white border-r border-slate-200 flex flex-col transition-transform lg:static lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-14 px-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <button
            onClick={() => onNavigate('dashboard')}
            className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap"
          >
            IncidentPilot AI
          </button>
          <button
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Project selector */}
        <div className="p-3 border-b border-slate-200">
          <label htmlFor="active-project-select" className="block text-[11px] font-medium text-slate-500 mb-1">
            Active Project
          </label>
          <select
            id="active-project-select"
            value={activeProjectId}
            onChange={(e) => setActiveProjectId(e.target.value)}
            className="w-full text-xs font-medium bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1.5 text-slate-900"
          >
            {projects.map((p) => (
              <option key={p.projectId} value={p.projectId}>
                {p.projectName}
              </option>
            ))}
          </select>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-5" aria-label="Primary Navigation">
          {groups.map((group) => {
            const items = visibleNav.filter((i) => i.group === group);
            if (items.length === 0) return null;
            return (
              <div key={group}>
                <div className="px-2 mb-1.5 text-[11px] font-semibold text-slate-400">
                  {group}
                </div>
                <ul className="space-y-0.5">
                  {items.map((item) => {
                    const Icon = item.icon;
                    const active = activeRoute === item.id;
                    return (
                      <li key={item.id}>
                        <button
                          onClick={() => {
                            onNavigate(item.id);
                            setMobileOpen(false);
                          }}
                          className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-slate-900 text-white'
                              : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                          }`}
                        >
                          <span className="flex items-center gap-2 truncate">
                            <Icon className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{item.label}</span>
                          </span>
                          {item.id === 'notifications' && unreadCount > 0 && (
                            <span className="font-mono text-[11px] tabular-nums opacity-80">
                              {unreadCount}
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </nav>

        {/* User Footer */}
        <div className="p-3 border-t border-slate-200 bg-slate-50">
          <div className="text-xs font-semibold text-slate-900 truncate">{user?.name}</div>
          <div className="text-[11px] text-slate-500 truncate">
            {user ? roleLabels[user.role] || user.role : ''}
          </div>
          <button
            onClick={() => void logout()}
            className="mt-2.5 w-full flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: 3 zones */}
        <header className="h-14 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-6 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <span className="text-sm font-medium text-slate-700 truncate">{breadcrumb}</span>
          </div>

          <div className="hidden md:flex items-center gap-5 text-xs text-slate-600 whitespace-nowrap shrink-0">
            <span>
              Mode: <strong className="text-slate-900">{isSampleMode ? 'Sample Workspace' : 'Connected Mode'}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Connected Integrations: <strong className="font-mono">{connectedModeCount}</strong>
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={() => onNavigate('incidents')}
              className="px-3.5 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 whitespace-nowrap"
            >
              Incidents Queue
            </button>
          </div>
        </header>

        {/* Sample Mode Transparency Banner */}
        {isSampleMode && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 lg:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
            <div>
              <strong>SAMPLE DATA — NOT LIVE PRODUCTION TELEMETRY:</strong>{' '}
              Displaying persistent ShopFlow synthetic scenarios. Configure OpenTelemetry, Prometheus, GitHub, and Gemini AI in Integrations to switch to Connected Mode.
            </div>
            <button
              onClick={() => onNavigate('integrations')}
              className="font-medium underline hover:text-amber-950 whitespace-nowrap"
            >
              Integration Setup Guide
            </button>
          </div>
        )}

        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};
