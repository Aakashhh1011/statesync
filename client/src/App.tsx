import React, { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useStateCaptureEngine } from './hooks/useStateCaptureEngine';
import { AppShell } from './layouts/AppShell';
import { ConnectedDevicesPage } from './pages/ConnectedDevicesPage';
import { ConflictResolutionPage } from './pages/ConflictResolutionPage';
import { DashboardEditorPage } from './pages/DashboardEditorPage';
import { LandingPage } from './pages/LandingPage';
import { LiveDemoPage } from './pages/LiveDemoPage';
import { LoginPage } from './pages/LoginPage';
import { OverviewPage } from './pages/OverviewPage';
import { RecoveryHistoryPage } from './pages/RecoveryHistoryPage';
import { RegisterPage } from './pages/RegisterPage';
import { SettingsPage } from './pages/SettingsPage';
import { SyncActivityPage } from './pages/SyncActivityPage';
import { WorkspacesPage } from './pages/WorkspacesPage';
import { useAuthStore } from './store/authStore';

const ProtectedLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const user = useAuthStore((s) => s.user);
  const token = useAuthStore((s) => s.token);
  const isInitializing = useAuthStore((s) => s.isInitializing);

  useStateCaptureEngine();

  if (isInitializing) {
    return (
      <div className="flex h-screen items-center justify-center bg-[var(--bg-primary)] text-xs text-[var(--text-secondary)]">
        Validating session & reconstructing state...
      </div>
    );
  }

  if (!token && !user) {
    return <Navigate to="/login" replace />;
  }

  return <AppShell>{children}</AppShell>;
};

export const App: React.FC = () => {
  const initAuth = useAuthStore((s) => s.initAuth);

  useEffect(() => {
    void initAuth();
  }, [initAuth]);

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />

        <Route
          path="/overview"
          element={
            <ProtectedLayout>
              <OverviewPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/workspaces"
          element={
            <ProtectedLayout>
              <WorkspacesPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/editor"
          element={
            <ProtectedLayout>
              <DashboardEditorPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/editor/:workspaceId"
          element={
            <ProtectedLayout>
              <DashboardEditorPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/demo"
          element={
            <ProtectedLayout>
              <LiveDemoPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/recovery"
          element={
            <ProtectedLayout>
              <RecoveryHistoryPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/devices"
          element={
            <ProtectedLayout>
              <ConnectedDevicesPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/conflicts"
          element={
            <ProtectedLayout>
              <ConflictResolutionPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/activity"
          element={
            <ProtectedLayout>
              <SyncActivityPage />
            </ProtectedLayout>
          }
        />
        <Route
          path="/settings"
          element={
            <ProtectedLayout>
              <SettingsPage />
            </ProtectedLayout>
          }
        />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
};

export default App;
