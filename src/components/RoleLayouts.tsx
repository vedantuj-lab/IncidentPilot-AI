import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Building2,
  Cpu,
  FileText,
  FlaskConical,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  Search,
  ShieldAlert,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import type { UserRole } from '../types/incidentpilot';

export type RoleRouteId =
  // Admin Portal (5 consolidated modules)
  | 'admin-overview'
  | 'admin-users'
  | 'admin-workspaces'
  | 'admin-integrations'
  | 'admin-governance'
  // Engineering Manager Portal (5 consolidated modules)
  | 'manager-overview'
  | 'manager-incidents'
  | 'manager-team'
  | 'manager-reports'
  | 'manager-analytics'
  // Engineer Portal (6 consolidated modules)
  | 'eng-overview'
  | 'eng-workspace'
  | 'eng-observability'
  | 'eng-investigation'
  | 'eng-reproduction'
  | 'eng-recovery'
  // Detail sub-views
  | 'project-detail'
  | 'service-detail'
  | 'incident-detail';

export interface SidebarItemConfig {
  id: RoleRouteId | 'logout';
  label: string;
  group: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface RoleThemeShell {
  portalName: string;
  roleLabel: string;
  sidebarBg: string;
  sidebarBorder: string;
  activeItemClass: string;
  accentBadgeClass: string;
  avatarClass: string;
  items: SidebarItemConfig[];
}

export const ROLE_SIDEBAR_CONFIG: Record<UserRole, RoleThemeShell> = {
  administrator: {
    portalName: 'Admin Command Portal',
    roleLabel: 'Admin',
    sidebarBg: 'bg-[#121118] text-zinc-200',
    sidebarBorder: 'border-purple-900/45',
    activeItemClass: 'bg-gradient-to-r from-purple-700/45 to-amber-600/20 text-amber-200 border border-amber-500/40',
    accentBadgeClass: 'bg-purple-950 text-amber-200 border border-purple-700/70',
    avatarClass: 'bg-purple-700',
    items: [
      { id: 'admin-overview', label: 'Platform Overview', group: 'Administration', icon: LayoutDashboard },
      { id: 'admin-users', label: 'User & Access Management', group: 'Administration', icon: Users },
      { id: 'admin-workspaces', label: 'Organization & Workspace Management', group: 'Administration', icon: Building2 },
      { id: 'admin-integrations', label: 'Integrations & System Health', group: 'Platform Systems', icon: Plug },
      { id: 'admin-governance', label: 'Security, Audit & Reports', group: 'Platform Systems', icon: ShieldAlert },
      { id: 'logout', label: 'Sign Out', group: 'Session', icon: LogOut },
    ],
  },
  engineering_manager: {
    portalName: 'Manager Command Portal',
    roleLabel: 'Engineering Manager',
    sidebarBg: 'bg-[#0b1628] text-slate-200',
    sidebarBorder: 'border-emerald-900/45',
    activeItemClass: 'bg-gradient-to-r from-emerald-700/40 to-teal-700/25 text-emerald-100 border border-emerald-500/40',
    accentBadgeClass: 'bg-emerald-950 text-emerald-200 border border-emerald-700/70',
    avatarClass: 'bg-emerald-700',
    items: [
      { id: 'manager-overview', label: 'Manager Overview', group: 'Operations', icon: LayoutDashboard },
      { id: 'manager-incidents', label: 'Incident Control', group: 'Operations', icon: AlertTriangle },
      { id: 'manager-team', label: 'Team & Assignment Management', group: 'Operations', icon: Users },
      { id: 'manager-reports', label: 'Investigation & Recovery Reports', group: 'Verification & SLA', icon: FileText },
      { id: 'manager-analytics', label: 'Reliability & Performance Analytics', group: 'Verification & SLA', icon: BarChart3 },
      { id: 'logout', label: 'Sign Out', group: 'Session', icon: LogOut },
    ],
  },
  engineer: {
    portalName: 'Engineer Workbench',
    roleLabel: 'Engineer',
    sidebarBg: 'bg-[#12161f] text-slate-200',
    sidebarBorder: 'border-cyan-900/45',
    activeItemClass: 'bg-gradient-to-r from-cyan-700/40 to-indigo-700/25 text-cyan-100 border border-cyan-500/40',
    accentBadgeClass: 'bg-slate-900 text-cyan-300 border border-cyan-700/70',
    avatarClass: 'bg-cyan-700',
    items: [
      { id: 'eng-overview', label: 'Engineer Overview', group: 'Triage & Code', icon: LayoutDashboard },
      { id: 'eng-workspace', label: 'Incident Workspace', group: 'Triage & Code', icon: AlertTriangle },
      { id: 'eng-observability', label: 'Observability', group: 'Diagnostics', icon: Activity },
      { id: 'eng-investigation', label: 'AI Investigation', group: 'Diagnostics', icon: Search },
      { id: 'eng-reproduction', label: 'Reproduction Lab', group: 'Verification & Infra', icon: FlaskConical },
      { id: 'eng-recovery', label: 'Infrastructure, Fix & Recovery', group: 'Verification & Infra', icon: Wrench },
      { id: 'logout', label: 'Sign Out', group: 'Session', icon: LogOut },
    ],
  },
};

export const DEFAULT_ROLE_ROUTE: Record<UserRole, RoleRouteId> = {
  administrator: 'admin-overview',
  engineering_manager: 'manager-overview',
  engineer: 'eng-overview',
};

export const ROLE_ALLOWED_ROUTES: Record<UserRole, Set<RoleRouteId>> = {
  administrator: new Set([
    ...ROLE_SIDEBAR_CONFIG.administrator.items
      .filter((i): i is SidebarItemConfig & { id: RoleRouteId } => i.id !== 'logout')
      .map((i) => i.id),
    'project-detail',
    'service-detail',
    'incident-detail',
  ]),
  engineering_manager: new Set([
    ...ROLE_SIDEBAR_CONFIG.engineering_manager.items
      .filter((i): i is SidebarItemConfig & { id: RoleRouteId } => i.id !== 'logout')
      .map((i) => i.id),
    'service-detail',
    'incident-detail',
  ]),
  engineer: new Set([
    ...ROLE_SIDEBAR_CONFIG.engineer.items
      .filter((i): i is SidebarItemConfig & { id: RoleRouteId } => i.id !== 'logout')
      .map((i) => i.id),
    'service-detail',
    'incident-detail',
  ]),
};

export const AccessDeniedView: React.FC<{
  attemptedRoute: string;
  userRole: UserRole;
  onReturnHome: () => void;
}> = ({ attemptedRoute, userRole, onReturnHome }) => {
  return (
    <div className="bg-white border border-rose-300 rounded-lg p-8 max-w-xl mx-auto my-10 text-center space-y-4">
      <div className="w-12 h-12 rounded bg-rose-100 text-rose-700 flex items-center justify-center mx-auto">
        <ShieldAlert className="w-6 h-6" />
      </div>
      <div className="text-xs font-mono uppercase tracking-wider text-rose-700 font-semibold">
        HTTP 403 · Role Isolation Enforcement
      </div>
      <h2 className="font-display text-xl font-bold text-slate-950">
        Access Restricted for Current Portal
      </h2>
      <p className="text-xs text-slate-600 leading-relaxed">
        The requested view (<code className="font-mono">{attemptedRoute}</code>) is outside the authorized portal
        scope for <strong>{ROLE_SIDEBAR_CONFIG[userRole].roleLabel}</strong>. Cross-role portal navigation is blocked.
      </p>
      <button
        onClick={onReturnHome}
        className="px-4 py-2 text-xs font-semibold bg-slate-900 text-white rounded hover:bg-slate-800"
      >
        Return to {ROLE_SIDEBAR_CONFIG[userRole].roleLabel} Overview
      </button>
    </div>
  );
};

export const RolePortalLayout: React.FC<{
  activeRoute: RoleRouteId;
  onNavigate: (route: RoleRouteId) => void;
  onLogout: () => Promise<void>;
  children: React.ReactNode;
}> = ({ activeRoute, onNavigate, onLogout, children }) => {
  const { user } = useAuth();
  const {
    projects,
    activeProjectId,
    setActiveProjectId,
    unreadCount,
    connectedModeCount,
    isSampleMode,
    lastRealtimeEvent,
  } = useWorkspace();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const theme = user ? ROLE_SIDEBAR_CONFIG[user.role] : ROLE_SIDEBAR_CONFIG.engineer;

  const groupedItems = useMemo(() => {
    const groups: Array<{ group: string; items: SidebarItemConfig[] }> = [];
    for (const item of theme.items) {
      let existing = groups.find((g) => g.group === item.group);
      if (!existing) {
        existing = { group: item.group, items: [] };
        groups.push(existing);
      }
      existing.items.push(item);
    }
    return groups;
  }, [theme]);

  if (!user) return null;

  const activeItemLabel =
    theme.items.find((i) => i.id === activeRoute)?.label ||
    (activeRoute === 'incident-detail'
      ? 'Incident Deep-Dive'
      : activeRoute === 'service-detail'
      ? 'Service Telemetry Detail'
      : activeRoute === 'project-detail'
      ? 'Workspace Detail'
      : theme.portalName);

  const handleNavClick = (id: RoleRouteId | 'logout') => {
    setMobileOpen(false);
    if (id === 'logout') {
      void onLogout();
      return;
    }
    onNavigate(id);
  };

  const renderSidebarBody = (isMobile: boolean) => (
    <div className="flex flex-col h-full">
      {/* Brand + Collapse */}
      <div className={`h-16 px-4 flex items-center justify-between border-b ${theme.sidebarBorder} shrink-0`}>
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded bg-white/10 border border-white/15 flex items-center justify-center text-white font-bold text-xs shrink-0">
            IP
          </div>
          {(!collapsed || isMobile) && (
            <div className="min-w-0">
              <div className="text-xs font-bold text-white truncate whitespace-nowrap">IncidentPilot AI</div>
              <div className="text-[11px] font-mono text-white/65 truncate whitespace-nowrap">{theme.portalName}</div>
            </div>
          )}
        </div>
        {!isMobile ? (
          <button
            onClick={() => setCollapsed((v) => !v)}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="text-white/60 hover:text-white p-1 rounded shrink-0"
          >
            {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
        ) : (
          <button onClick={() => setMobileOpen(false)} className="text-white/70 hover:text-white p-1">
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Workspace Selector */}
      {(!collapsed || isMobile) && (
        <div className={`px-3 py-3 border-b ${theme.sidebarBorder} shrink-0`}>
          <label className="block text-[11px] font-mono uppercase tracking-wider text-white/55 mb-1">
            Active Workspace
          </label>
          <select
            value={activeProjectId}
            onChange={(e) => setActiveProjectId(e.target.value)}
            className="w-full bg-black/35 border border-white/15 text-xs text-white rounded px-2.5 py-1.5 focus:outline-none"
          >
            {projects.map((p) => (
              <option key={p.projectId} value={p.projectId} className="bg-slate-900 text-white">
                {p.projectName}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Consolidated Navigation Modules */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-4 space-y-5">
        {groupedItems.map(({ group, items }) => (
          <div key={group}>
            {(!collapsed || isMobile) && group !== 'Session' && (
              <div className="px-2 mb-1.5 text-[11px] font-mono uppercase tracking-wider text-white/45">
                {group}
              </div>
            )}
            <div className="space-y-1">
              {items.map((item) => {
                const Icon = item.icon;
                const active = item.id === activeRoute;
                const isLogout = item.id === 'logout';

                return (
                  <button
                    key={item.id}
                    type="button"
                    title={collapsed && !isMobile ? item.label : undefined}
                    onClick={() => handleNavClick(item.id)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded text-[13px] font-medium transition-colors whitespace-nowrap ${
                      active
                        ? theme.activeItemClass
                        : isLogout
                        ? 'text-rose-300 hover:bg-rose-950/50 hover:text-rose-200 mt-3 border-t border-white/10 pt-3'
                        : 'text-white/80 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
                    </div>
                    {item.id === 'eng-overview' && unreadCount > 0 && (!collapsed || isMobile) && (
                      <span className="px-1.5 py-0.5 text-[11px] font-mono bg-amber-400 text-slate-950 font-bold rounded-xs tabular-nums">
                        {unreadCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Profile Footer */}
      <div className={`p-3 border-t ${theme.sidebarBorder} bg-black/25 shrink-0`}>
        <div className="flex items-center gap-2.5">
          <div className={`w-8 h-8 rounded flex items-center justify-center text-xs font-bold text-white shrink-0 ${theme.avatarClass}`}>
            {user.name
              .split(' ')
              .map((n) => n[0])
              .join('')
              .slice(0, 2)
              .toUpperCase()}
          </div>
          {(!collapsed || isMobile) && (
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate">{user.name}</div>
              <div className="text-[11px] font-mono text-white/65 truncate">{theme.roleLabel}</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 border-r ${theme.sidebarBg} ${theme.sidebarBorder} transition-all duration-200 ${
          collapsed ? 'w-16' : 'w-72'
        }`}
      >
        {renderSidebarBody(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/70" onClick={() => setMobileOpen(false)} />
          <aside className={`relative z-10 w-72 max-w-full flex flex-col ${theme.sidebarBg}`}>
            {renderSidebarBody(true)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar (3 balanced zones) */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 rounded border border-slate-300 text-slate-700"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="text-[11px] font-mono text-slate-500 truncate whitespace-nowrap">
                {theme.portalName} / {activeItemLabel}
              </div>
              <div className="text-sm font-semibold text-slate-950 truncate whitespace-nowrap">
                {activeItemLabel}
              </div>
            </div>
          </div>

          <div className="hidden xl:flex items-center gap-2 text-xs text-slate-600 truncate max-w-md">
            {lastRealtimeEvent ? (
              <span className="truncate font-mono text-[11px] text-slate-700 bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-xs">
                Live Sync: {lastRealtimeEvent.summary}
              </span>
            ) : (
              <span className="text-[11px] font-mono text-slate-500">
                Cross-portal real-time stream connected
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5 shrink-0 whitespace-nowrap">
            <span className="hidden sm:inline-block px-2.5 py-1 text-[11px] font-mono bg-amber-50 border border-amber-300 text-amber-900 rounded-xs">
              {isSampleMode ? 'Demo Data · Sample Workspace' : `Live Telemetry (${connectedModeCount})`}
            </span>
            <span className={`px-2.5 py-1 text-[11px] font-mono uppercase tracking-wider rounded-xs ${theme.accentBadgeClass}`}>
              {theme.roleLabel}
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
};
