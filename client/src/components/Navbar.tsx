import { useEffect, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Activity,
  Bell,
  CheckCircle2,
  Compass,
  Menu,
  PackageSearch,
  PlusCircle,
  ShieldCheck,
  X
} from 'lucide-react';
import { useAppMode } from '../context/AppModeContext';
import { apiClient } from '../services/apiClient';
import type { NotificationRecord } from '../types/api';

export function Navbar() {
  const { mode, setMode, user, runtimeConfig, getAuthToken, signOut } = useAppMode();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    async function loadAlerts() {
      if (mode === 'workspace' && !user) {
        setNotifications([]);
        return;
      }
      try {
        const token = mode === 'workspace' ? await getAuthToken() : null;
        const res = await apiClient.listNotifications(mode, token);
        if (active) setNotifications(res.notifications);
      } catch {
        // Ignore transient alert fetch errors
      }
    }
    loadAlerts();
    return () => {
      active = false;
    };
  }, [mode, user, getAuthToken, notifOpen]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  async function handleMarkRead(n: NotificationRecord) {
    try {
      const token = mode === 'workspace' ? await getAuthToken() : null;
      await apiClient.markNotificationRead(mode, n.id, token);
      setNotifications((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
      setNotifOpen(false);
      navigate(n.linkPath);
    } catch {
      // ignore
    }
  }

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
      isActive
        ? 'bg-cobalt-50 text-cobalt-700'
        : 'text-slate-600 hover:text-ink hover:bg-slate-100'
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
      <a
        href="#main-content"
        className="sr-only sr-only-focusable bg-cobalt-600 text-white px-3 py-2 text-sm font-semibold"
      >
        Skip to main content
      </a>

      {/* Runtime Environment Transparency Strip */}
      <div className="bg-slate-900 text-slate-200 text-xs py-1.5 px-4">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className={`inline-block h-2 w-2 rounded-full ${
                mode === 'demo' ? 'bg-amber-400' : 'bg-emerald-400'
              }`}
              aria-hidden="true"
            />
            <span>
              {mode === 'demo'
                ? 'Interactive Demo Sandbox (Isolated Fictional Scenarios — Zero Real User Data Exposed)'
                : `Authenticated Workspace (${runtimeConfig?.dataSource === 'firestore' ? 'Live Cloud Firestore' : 'Local Sandbox Mode'})`}
            </span>
          </div>
          <div className="flex items-center gap-3 text-slate-300">
            <span>
              Gemini Vision:{' '}
              <strong className="text-white">
                {runtimeConfig?.geminiLive ? 'Live API' : 'Deterministic Fallback'}
              </strong>
            </span>
            <span className="hidden sm:inline">·</span>
            <span className="hidden sm:inline">
              Storage:{' '}
              <strong className="text-white">
                {runtimeConfig?.storageKind === 'gcs' ? 'Private GCS Bucket' : 'Local Memory'}
              </strong>
            </span>
          </div>
        </div>
      </div>

      <nav
        aria-label="Primary navigation"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4"
      >
        <div className="flex items-center gap-6">
          <Link to="/" className="flex items-center gap-2.5 group">
            <span className="h-9 w-9 rounded-xl bg-cobalt-600 text-white flex items-center justify-center shadow-sm group-hover:bg-cobalt-700 transition-colors">
              <Compass className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="leading-tight">
              <span className="font-bold text-base tracking-tight text-ink block">
                ReturnLoop AI
              </span>
              <span className="text-[11px] font-medium text-slate-500 block">
                Lost &amp; Found Detective
              </span>
            </div>
          </Link>

          <div className="hidden md:flex items-center gap-1">
            <NavLink to="/dashboard" className={navLinkClass}>
              <PackageSearch className="h-4 w-4" aria-hidden="true" />
              Dashboard
            </NavLink>
            <NavLink to="/report" className={navLinkClass}>
              <PlusCircle className="h-4 w-4" aria-hidden="true" />
              Report Item
            </NavLink>
            <NavLink to="/recoveries" className={navLinkClass}>
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              Recoveries
            </NavLink>
            <NavLink to="/agents" className={navLinkClass}>
              <Activity className="h-4 w-4" aria-hidden="true" />
              Agent Activity
            </NavLink>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Demo / Workspace Switcher */}
          <div
            role="group"
            aria-label="Application data mode"
            className="hidden sm:flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs font-medium"
          >
            <button
              type="button"
              onClick={() => setMode('demo')}
              className={`px-2.5 py-1 rounded-md transition-colors ${
                mode === 'demo'
                  ? 'bg-white text-ink shadow-sm font-semibold'
                  : 'text-slate-600 hover:text-ink'
              }`}
            >
              Demo Mode
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('workspace');
                if (!user) navigate('/auth');
              }}
              className={`px-2.5 py-1 rounded-md transition-colors ${
                mode === 'workspace'
                  ? 'bg-white text-ink shadow-sm font-semibold'
                  : 'text-slate-600 hover:text-ink'
              }`}
            >
              Workspace
            </button>
          </div>

          {/* Notification Bell */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setNotifOpen((o) => !o)}
              aria-label={`Notifications (${unreadCount} unread)`}
              aria-expanded={notifOpen}
              className="relative p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-ink hover:bg-slate-50 transition-colors"
            >
              <Bell className="h-4 w-4" aria-hidden="true" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 h-4 min-w-[16px] px-1 rounded-full bg-cobalt-600 text-white text-[10px] font-bold flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div
                role="region"
                aria-label="In-app notifications"
                className="absolute right-0 mt-2 w-80 max-w-[92vw] rounded-xl border border-slate-200 bg-white shadow-xl p-3 z-50"
              >
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    NotificationAgent Alerts ({mode === 'demo' ? 'Demo' : 'Workspace'})
                  </span>
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    aria-label="Close notifications"
                    className="text-slate-400 hover:text-ink"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                {notifications.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center">
                    No notifications yet for this scope.
                  </p>
                ) : (
                  <ul className="space-y-1.5 max-h-72 overflow-y-auto">
                    {notifications.slice(0, 8).map((n) => (
                      <li key={n.id}>
                        <button
                          type="button"
                          onClick={() => handleMarkRead(n)}
                          className={`w-full text-left p-2.5 rounded-lg border transition-colors ${
                            n.read
                              ? 'border-slate-100 bg-white text-slate-600'
                              : 'border-cobalt-100 bg-cobalt-50/50 text-ink'
                          } hover:bg-slate-50`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold">{n.title}</span>
                            {!n.read && (
                              <span className="h-2 w-2 rounded-full bg-cobalt-600 shrink-0" />
                            )}
                          </div>
                          <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">{n.message}</p>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {user ? (
            <div className="hidden sm:flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-xs font-medium text-slate-700">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                {user.displayName}
              </span>
              <button
                type="button"
                onClick={() => signOut()}
                className="text-xs font-medium text-slate-600 hover:text-ink px-2 py-1"
              >
                Sign out
              </button>
            </div>
          ) : (
            <Link
              to="/auth"
              className="hidden sm:inline-flex items-center px-3 py-1.5 rounded-lg bg-ink text-white text-xs font-semibold hover:bg-slate-800 transition-colors"
            >
              Sign In
            </Link>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Toggle navigation menu"
            aria-expanded={mobileOpen}
            className="md:hidden p-2 rounded-lg border border-slate-200 text-slate-700"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </nav>

      {mobileOpen && (
        <div className="md:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-2">
          <div className="flex gap-2 pb-2 border-b border-slate-100">
            <button
              type="button"
              onClick={() => {
                setMode('demo');
                setMobileOpen(false);
              }}
              className={`flex-1 py-1.5 rounded-lg text-xs font-semibold ${
                mode === 'demo' ? 'bg-cobalt-600 text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              Demo Mode
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('workspace');
                setMobileOpen(false);
                if (!user) navigate('/auth');
              }}
              className={`flex-1 py-1.5 rounded-lg text-xs font-semibold ${
                mode === 'workspace' ? 'bg-cobalt-600 text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              Workspace
            </button>
          </div>
          <div className="flex flex-col gap-1">
            <NavLink to="/dashboard" onClick={() => setMobileOpen(false)} className={navLinkClass}>
              Dashboard
            </NavLink>
            <NavLink to="/report" onClick={() => setMobileOpen(false)} className={navLinkClass}>
              Report Item
            </NavLink>
            <NavLink to="/recoveries" onClick={() => setMobileOpen(false)} className={navLinkClass}>
              Recoveries
            </NavLink>
            <NavLink to="/agents" onClick={() => setMobileOpen(false)} className={navLinkClass}>
              Agent Activity
            </NavLink>
            {!user && (
              <NavLink to="/auth" onClick={() => setMobileOpen(false)} className={navLinkClass}>
                Sign In
              </NavLink>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

