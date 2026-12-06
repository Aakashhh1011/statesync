import {
  Activity,
  Bell,
  Cloud,
  CloudOff,
  FolderKanban,
  GitCompare,
  History,
  Laptop,
  LayoutDashboard,
  LogOut,
  Menu,
  MonitorSmartphone,
  Moon,
  PlayCircle,
  RefreshCw,
  Search,
  Settings,
  Sun,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { mainSyncEngine, mainWorkspaceStore, useWorkspaceStore } from '../store/workspaceStore';
import { cn, formatRelativeTime } from '../utils/cn';
import { RecoveryModal } from '../components/RecoveryModal';
import { Badge } from '../components/ui/Badge';

const NAV_ITEMS = [
  { to: '/overview', label: 'Overview', icon: LayoutDashboard },
  { to: '/workspaces', label: 'My Workspaces', icon: FolderKanban },
  { to: '/editor', label: 'Dashboard Editor', icon: MonitorSmartphone },
  { to: '/demo', label: 'Live Demo', icon: PlayCircle },
  { to: '/recovery', label: 'Recovery History', icon: History },
  { to: '/devices', label: 'Connected Devices', icon: Laptop },
  { to: '/conflicts', label: 'Conflict Resolution', icon: GitCompare },
  { to: '/activity', label: 'Sync Activity', icon: Activity },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const user = useAuthStore((s) => s.user);
  const deviceName = useAuthStore((s) => s.deviceName);
  const theme = useAuthStore((s) => s.theme);
  const toggleTheme = useAuthStore((s) => s.toggleTheme);
  const logout = useAuthStore((s) => s.logout);

  const isOnline = useWorkspaceStore((s) => s.isOnline);
  const isSimulatedOffline = useWorkspaceStore((s) => s.isSimulatedOffline);
  const socketConnected = useWorkspaceStore((s) => s.socketConnected);
  const syncing = useWorkspaceStore((s) => s.syncing);
  const pendingCount = useWorkspaceStore((s) => s.pendingCount);
  const confirmedVersion = useWorkspaceStore((s) => s.confirmedVersion);
  const lastSyncedAt = useWorkspaceStore((s) => s.lastSyncedAt);
  const pendingConflicts = useWorkspaceStore((s) => s.pendingConflicts);
  const notifications = useWorkspaceStore((s) => s.notifications);
  const markAllNotificationsRead = useWorkspaceStore((s) => s.markAllNotificationsRead);
  const workspaces = useWorkspaceStore((s) => s.workspaces);

  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearchResults, setShowSearchResults] = useState(false);
  const [showNotifs, setShowNotifs] = useState(false);
  const [showProfile, setShowProfile] = useState(false);

  const effectiveOnline = isOnline && !isSimulatedOffline;
  const isDemoRoute = location.pathname === '/demo';
  const activeWorkspaceId = useWorkspaceStore((s) => s.activeWorkspaceId);
  const unreadCount = notifications.filter((n) => !n.read).length;

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return { pages: [], workspaces: [] };
    return {
      pages: NAV_ITEMS.filter((item) => item.label.toLowerCase().includes(q)),
      workspaces: workspaces.filter((ws) => ws.name.toLowerCase().includes(q)),
    };
  }, [searchQuery, workspaces]);

  const toggleSimulatedOffline = () => {
    const next = !isSimulatedOffline;
    mainWorkspaceStore.getState().setSimulatedOffline(next);
    mainSyncEngine.setSimulatedOffline(next);
  };

  const handleLogout = async () => {
    mainSyncEngine.disconnect();
    mainWorkspaceStore.getState().resetStore();
    await logout();
    navigate('/login');
  };

  return (
    <div className="flex h-screen overflow-hidden bg-[var(--bg-primary)] text-[var(--text-primary)]">
      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-secondary)] transition-transform duration-200 lg:static lg:translate-x-0',
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <div className="flex h-14 items-center justify-between border-b border-[var(--border-subtle)] px-4">
          <Link to="/overview" className="flex items-center gap-2.5">
            <img src="/icon.svg" alt="StateSync" className="h-7 w-7 rounded-lg" />
            <div>
              <div className="text-sm font-semibold tracking-tight">StateSync</div>
              <div className="text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                Local-First Engine
              </div>
            </div>
          </Link>
          <button
            className="rounded-lg p-1 text-[var(--text-muted)] lg:hidden"
            onClick={() => setMobileOpen(false)}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isConflicts = item.to === '/conflicts';
            const isActive =
              location.pathname === item.to ||
              (item.to === '/editor' && location.pathname.startsWith('/editor/'));

            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className={cn(
                  'flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-indigo-500/15 text-indigo-400 border border-indigo-500/25'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] border border-transparent'
                )}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4" />
                  {item.label}
                </span>
                {isConflicts && pendingConflicts.length > 0 && (
                  <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                    {pendingConflicts.length}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-[var(--border-subtle)] p-3">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-medium text-[var(--text-secondary)]">Realtime Socket</span>
              <span
                className={cn(
                  'h-2 w-2 rounded-full',
                  socketConnected && effectiveOnline ? 'bg-emerald-400' : 'bg-amber-400'
                )}
              />
            </div>
            <div className="mt-1 text-[11px] text-[var(--text-muted)]">
              {isDemoRoute
                ? 'Demo Mode · Isolated Device A/B'
                : activeWorkspaceId
                  ? `Workspace v${confirmedVersion} · ${formatRelativeTime(lastSyncedAt)}`
                  : 'Ready · Select a workspace'}
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex flex-1 flex-col overflow-hidden">
        {/* Top Bar */}
        <header className="flex h-14 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-4">
          <div className="flex items-center gap-3 flex-1 max-w-md">
            <button
              className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--text-muted)]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setShowSearchResults(true);
                }}
                onFocus={() => setShowSearchResults(true)}
                onBlur={() => setTimeout(() => setShowSearchResults(false), 180)}
                placeholder="Jump to workspace or page..."
                className="h-9 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] pl-9 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-indigo-500 focus:outline-none"
              />
              {showSearchResults && searchQuery.trim() && (
                <div className="absolute left-0 right-0 top-11 z-50 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-2 shadow-xl">
                  {searchMatches.pages.length === 0 && searchMatches.workspaces.length === 0 ? (
                    <div className="px-3 py-2 text-xs text-[var(--text-muted)]">No matches found</div>
                  ) : (
                    <>
                      {searchMatches.pages.map((p) => (
                        <button
                          key={p.to}
                          onMouseDown={() => {
                            navigate(p.to);
                            setSearchQuery('');
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-left text-xs hover:bg-[var(--bg-muted)]"
                        >
                          <p.icon className="h-3.5 w-3.5 text-indigo-400" />
                          <span>{p.label}</span>
                        </button>
                      ))}
                      {searchMatches.workspaces.map((ws) => (
                        <button
                          key={ws.id}
                          onMouseDown={() => {
                            navigate(`/editor/${ws.id}`);
                            setSearchQuery('');
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-left text-xs hover:bg-[var(--bg-muted)]"
                        >
                          <FolderKanban className="h-3.5 w-3.5 text-cyan-400" />
                          <span>Workspace: {ws.name}</span>
                        </button>
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Network Status & Offline Simulator */}
            <button
              onClick={toggleSimulatedOffline}
              title="Click to toggle simulated network disconnection"
              data-testid="network-status-toggle"
              className={cn(
                'flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                effectiveOnline
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20'
                  : 'border-amber-500/30 bg-amber-500/15 text-amber-400 hover:bg-amber-500/25'
              )}
            >
              {effectiveOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">
                {effectiveOnline ? 'Online' : isSimulatedOffline ? 'Offline (Sim)' : 'Offline'}
              </span>
            </button>

            {/* Sync Status Pill */}
            <div
              data-testid="topbar-sync-status"
              className="hidden items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs md:flex"
            >
              {isDemoRoute ? (
                <>
                  <Cloud className="h-3.5 w-3.5 text-indigo-400" />
                  <span className="text-[var(--text-secondary)]">
                    Demo Mode · Per-Device Sync
                  </span>
                </>
              ) : syncing ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin text-indigo-400" />
                  <span className="text-indigo-400">Syncing...</span>
                </>
              ) : pendingConflicts.length > 0 ? (
                <Link to="/conflicts" className="flex items-center gap-1.5 text-rose-400">
                  <GitCompare className="h-3.5 w-3.5" />
                  <span>{pendingConflicts.length} Conflict</span>
                </Link>
              ) : pendingCount > 0 ? (
                <>
                  <CloudOff className="h-3.5 w-3.5 text-amber-400" />
                  <span className="text-amber-400">{pendingCount} Pending</span>
                </>
              ) : activeWorkspaceId ? (
                <>
                  <Cloud className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="text-[var(--text-secondary)]">
                    Workspace · Synced v{confirmedVersion}
                  </span>
                </>
              ) : (
                <>
                  <Cloud className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="text-[var(--text-secondary)]">Account Synced</span>
                </>
              )}
            </div>

            {/* Active Device Indicator */}
            <Badge variant="outline" className="hidden xl:inline-flex">
              <Laptop className="h-3 w-3 text-indigo-400" />
              <span className="max-w-[140px] truncate">{deviceName}</span>
            </Badge>

            {/* Theme Switch */}
            <button
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="rounded-lg border border-[var(--border-subtle)] p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {/* Notifications */}
            <div className="relative">
              <button
                onClick={() => {
                  setShowNotifs(!showNotifs);
                  setShowProfile(false);
                  if (!showNotifs) markAllNotificationsRead();
                }}
                aria-label="Notifications"
                className="relative rounded-lg border border-[var(--border-subtle)] p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-indigo-500 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>

              {showNotifs && (
                <div className="absolute right-0 top-11 z-50 w-80 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-3 shadow-xl">
                  <div className="mb-2 flex items-center justify-between text-xs font-semibold">
                    <span>Sync Notifications</span>
                    <span className="text-[var(--text-muted)]">{notifications.length}</span>
                  </div>
                  <div className="max-h-64 space-y-2 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="py-4 text-center text-xs text-[var(--text-muted)]">
                        No notifications yet
                      </p>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-2.5 text-xs"
                        >
                          <div className="font-medium text-[var(--text-primary)]">{n.title}</div>
                          <div className="mt-0.5 text-[var(--text-secondary)]">{n.message}</div>
                          <div className="mt-1 text-[10px] text-[var(--text-muted)]">
                            {formatRelativeTime(n.timestamp)}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* User Profile */}
            <div className="relative">
              <button
                onClick={() => {
                  setShowProfile(!showProfile);
                  setShowNotifs(false);
                }}
                className="flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs font-medium hover:bg-[var(--bg-muted)] cursor-pointer"
              >
                <div className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-[10px] font-bold text-white">
                  {user?.name?.charAt(0).toUpperCase() || 'U'}
                </div>
                <span className="hidden sm:inline max-w-[100px] truncate">{user?.name}</span>
              </button>

              {showProfile && (
                <div className="absolute right-0 top-11 z-50 w-56 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-2 shadow-xl">
                  <div className="border-b border-[var(--border-subtle)] px-3 py-2">
                    <div className="text-xs font-semibold">{user?.name}</div>
                    <div className="truncate text-[11px] text-[var(--text-muted)]">{user?.email}</div>
                  </div>
                  <button
                    onClick={() => {
                      setShowProfile(false);
                      navigate('/settings');
                    }}
                    className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
                  >
                    <Settings className="h-3.5 w-3.5" />
                    Settings
                  </button>
                  <button
                    onClick={handleLogout}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-rose-400 hover:bg-rose-500/10"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 overflow-y-auto p-4 md:p-6">{children}</main>
      </div>

      <RecoveryModal />
    </div>
  );
};
