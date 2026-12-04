import React, { useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  AccessDeniedView,
  DEFAULT_ROLE_ROUTE,
  ROLE_ALLOWED_ROUTES,
  RolePortalLayout,
  type RoleRouteId,
} from './components/RoleLayouts';
import { AuthProvider, useAuth } from './context/AuthContext';
import { WorkspaceProvider, useWorkspace } from './context/WorkspaceContext';
import { LandingPage } from './pages/LandingPage';
import { AdminPortalPages } from './pages/portals/AdminPortalPages';
import { EngineerPortalPages } from './pages/portals/EngineerPortalPages';
import { ManagerPortalPages } from './pages/portals/ManagerPortalPages';
import { PortalSelectionPage, RoleLoginPage } from './pages/RoleSelectionAndLoginPages';
import type { UserRole } from './types/incidentpilot';

type UnauthScreen = 'landing' | 'portal-select' | 'portal-login';

const AppShell: React.FC = () => {
  const { user, loading, logout, clearError } = useAuth();
  const { incidents } = useWorkspace();

  const [unauthScreen, setUnauthScreen] = useState<UnauthScreen>('landing');
  const [selectedPortalRole, setSelectedPortalRole] = useState<UserRole>('engineer');
  const [activeRoute, setActiveRoute] = useState<RoleRouteId>('eng-overview');
  const [lastAuthKey, setLastAuthKey] = useState<string | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [selectedServiceId, setSelectedServiceId] = useState<string>('');
  const [selectedIncidentId, setSelectedIncidentId] = useState<string>('INC-104');

  const currentAuthKey = user ? `${user.userId}:${user.role}` : null;
  if (currentAuthKey !== lastAuthKey) {
    setLastAuthKey(currentAuthKey);
    if (user) {
      setActiveRoute(DEFAULT_ROLE_ROUTE[user.role]);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-200 flex items-center justify-center text-sm font-mono">
        Authenticating IncidentPilot AI Portal...
      </div>
    );
  }

  if (!user) {
    if (unauthScreen === 'portal-select') {
      return (
        <PortalSelectionPage
          onBackHome={() => {
            clearError();
            setUnauthScreen('landing');
          }}
          onSelectPortal={(role) => {
            clearError();
            setSelectedPortalRole(role);
            setUnauthScreen('portal-login');
          }}
        />
      );
    }

    if (unauthScreen === 'portal-login') {
      return (
        <RoleLoginPage
          role={selectedPortalRole}
          onBackPortals={() => {
            clearError();
            setUnauthScreen('portal-select');
          }}
          onSwitchPortal={(role) => {
            clearError();
            setSelectedPortalRole(role);
          }}
        />
      );
    }

    return (
      <LandingPage
        onOpenPortalSelect={() => {
          clearError();
          setUnauthScreen('portal-select');
        }}
        onSelectRolePortal={(role) => {
          clearError();
          setSelectedPortalRole(role);
          setUnauthScreen('portal-login');
        }}
      />
    );
  }

  const handleLogout = async () => {
    await logout();
    setUnauthScreen('landing');
  };

  const effectiveIncidentId =
    selectedIncidentId && incidents.some((i) => i.incidentId === selectedIncidentId)
      ? selectedIncidentId
      : incidents.find((i) => i.incidentId === 'INC-104')?.incidentId ||
        incidents[0]?.incidentId ||
        'INC-104';

  const isRouteAllowed = ROLE_ALLOWED_ROUTES[user.role].has(activeRoute);

  const renderRoleContent = () => {
    if (!isRouteAllowed) {
      return (
        <AccessDeniedView
          attemptedRoute={activeRoute}
          userRole={user.role}
          onReturnHome={() => setActiveRoute(DEFAULT_ROLE_ROUTE[user.role])}
        />
      );
    }

    switch (user.role) {
      case 'administrator':
        return (
          <AdminPortalPages
            route={activeRoute}
            selectedProjectId={selectedProjectId}
            selectedServiceId={selectedServiceId}
            selectedIncidentId={effectiveIncidentId}
            onSelectProject={setSelectedProjectId}
            onSelectIncident={setSelectedIncidentId}
            onNavigate={setActiveRoute}
          />
        );
      case 'engineering_manager':
        return (
          <ManagerPortalPages
            route={activeRoute}
            selectedIncidentId={effectiveIncidentId}
            selectedServiceId={selectedServiceId}
            onSelectIncident={setSelectedIncidentId}
            onNavigate={setActiveRoute}
          />
        );
      case 'engineer':
        return (
          <EngineerPortalPages
            route={activeRoute}
            selectedIncidentId={effectiveIncidentId}
            selectedServiceId={selectedServiceId}
            onSelectIncident={setSelectedIncidentId}
            onSelectService={setSelectedServiceId}
            onNavigate={setActiveRoute}
          />
        );
    }
  };

  return (
    <RolePortalLayout
      activeRoute={activeRoute}
      onNavigate={setActiveRoute}
      onLogout={handleLogout}
    >
      {renderRoleContent()}
    </RolePortalLayout>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <WorkspaceProvider>
          <AppShell />
        </WorkspaceProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
