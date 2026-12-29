import { useCallback, useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ClipboardCheck,
  FileSpreadsheet,
  KeyRound,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { db, ensureSiteGeofences, flushSyncQueue } from './db/database';
import { seedDatabaseIfEmpty } from './db/seed';
import { clearSession, restoreSession, seedUsersIfEmpty } from './auth/auth';
import {
  allowedPages,
  hasPermission,
  landingPage,
  PAGE_LABELS,
  ROLE_INFO,
  type PageId,
  type Permission,
} from './auth/permissions';
import type { UserAccount } from './types/erp';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { CheckInPage } from './pages/CheckInPage';
import { SiteOpsPage } from './pages/SiteOpsPage';
import { ProcurementPage } from './pages/ProcurementPage';
import { FinancePage } from './pages/FinancePage';
import { HRPayrollPage } from './pages/HRPayrollPage';
import { UsersPage } from './pages/UsersPage';
import { SyncCenterPage } from './pages/SyncCenterPage';
import { ChangePinModal } from './components/ChangePinModal';

export default function App() {
  const [user, setUser] = useState<UserAccount | null>(null);
  const [loginNotice, setLoginNotice] = useState<string | null>(null);
  const [page, setPage] = useState<PageId>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showChangePin, setShowChangePin] = useState(false);
  const [browserOnline, setBrowserOnline] = useState(navigator.onLine);
  const [simulatedOffline, setSimulatedOffline] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [showIOSBanner, setShowIOSBanner] = useState(false);

  const isOnline = browserOnline && !simulatedOffline;
  const pendingSync = useLiveQuery(() => db.syncQueue.where('status').equals('pending').count(), []) ?? 0;

  // Keep current signed-in user record live (e.g. if suspended or role changed in another tab)
  const liveUser = useLiveQuery(
    async () => (user ? db.users.get(user.id) : undefined),
    [user?.id]
  );

  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3400);
  }, []);

  useEffect(() => {
    (async () => {
      await seedDatabaseIfEmpty();
      await ensureSiteGeofences();
      await seedUsersIfEmpty();
      const restored = await restoreSession();
      if (restored) {
        setUser(restored);
        setPage(landingPage(restored.role));
      }
      setReady(true);
    })();

    const handleOnline = async () => {
      setBrowserOnline(true);
      const count = await flushSyncQueue();
      if (count > 0) notify(`Back online — synced ${count} queued item(s).`);
    };
    const handleOffline = () => setBrowserOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches;
    if (isIOS && !isStandalone) setShowIOSBanner(true);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [notify]);

  const activeUser = liveUser ?? user;

  // If account was suspended while signed in, sign out immediately
  useEffect(() => {
    if (liveUser && liveUser.status !== 'Active') {
      clearSession();
      setUser(null);
      setLoginNotice('Your account has been suspended.');
    }
  }, [liveUser]);

  const can = useCallback(
    (perm: Permission) => (activeUser ? hasPermission(activeUser.role, perm) : false),
    [activeUser]
  );

  function navigate(target: string) {
    if (!activeUser) return;
    const id = target as PageId;
    if (!hasPermission(activeUser.role, `view:${id}`)) {
      notify('Your role does not have access to that module.');
      return;
    }
    setPage(id);
    setSidebarOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleLogin(account: UserAccount) {
    setUser(account);
    setLoginNotice(null);
    setPage(landingPage(account.role));
    notify(`Signed in as ${account.name} (${account.role}).`);
  }

  function handleLogout() {
    clearSession();
    setUser(null);
    setShowChangePin(false);
    setSidebarOpen(false);
  }

  if (!ready) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', color: 'var(--text-secondary)' }}>
        Initializing BinaCore ERP offline database…
      </div>
    );
  }

  if (!activeUser) {
    return <LoginPage onLogin={handleLogin} notice={loginNotice} />;
  }

  const visiblePages = allowedPages(activeUser.role);
  const currentPage: PageId = visiblePages.includes(page) ? page : landingPage(activeUser.role);

  const navIcon: Record<PageId, React.ReactNode> = {
    dashboard: <LayoutDashboard size={17} />,
    checkin: <MapPin size={17} />,
    'site-ops': <ClipboardCheck size={17} />,
    procurement: <FileSpreadsheet size={17} />,
    finance: <Receipt size={17} />,
    hr: <Users size={17} />,
    users: <ShieldCheck size={17} />,
    sync: <RefreshCw size={17} />,
  };

  const navShort: Record<PageId, string> = {
    dashboard: 'Home',
    checkin: 'Check-In',
    'site-ops': 'Site',
    procurement: 'QS/PO',
    finance: 'Finance',
    hr: 'HR',
    users: 'Users',
    sync: 'Sync',
  };

  const modulePages = (['site-ops', 'procurement', 'finance', 'hr'] as PageId[]).filter((p) => visiblePages.includes(p));
  const adminPages = (['users', 'sync'] as PageId[]).filter((p) => visiblePages.includes(p));
  const bottomPages = visiblePages.slice(0, 5);

  return (
    <div className="app-shell">
      <div
        className={`sidebar-overlay ${sidebarOpen ? 'open' : ''}`}
        onClick={() => setSidebarOpen(false)}
      />

      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <img src="./pwa-icon.svg" alt="BinaCore ERP" />
          <div>
            <div className="brand-name">BinaCore ERP</div>
            <div className="brand-sub">MY Contractor Suite</div>
          </div>
          <button
            type="button"
            className="mobile-menu-btn"
            style={{ marginLeft: 'auto', background: 'transparent', borderColor: 'rgba(255,255,255,0.2)', color: '#fff' }}
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation"
          >
            <X size={16} />
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="ERP Navigation">
          <div className="nav-group-label">Daily</div>
          {visiblePages.includes('dashboard') && (
            <button type="button" className={`nav-item ${currentPage === 'dashboard' ? 'active' : ''}`} onClick={() => navigate('dashboard')}>
              {navIcon.dashboard} {PAGE_LABELS.dashboard}
            </button>
          )}
          {visiblePages.includes('checkin') && (
            <button type="button" className={`nav-item ${currentPage === 'checkin' ? 'active' : ''}`} onClick={() => navigate('checkin')}>
              {navIcon.checkin} {PAGE_LABELS.checkin}
            </button>
          )}

          {modulePages.length > 0 && (
            <>
              <div className="nav-group-label">Operations</div>
              {modulePages.map((id) => (
                <button key={id} type="button" className={`nav-item ${currentPage === id ? 'active' : ''}`} onClick={() => navigate(id)}>
                  {navIcon[id]} {PAGE_LABELS[id]}
                </button>
              ))}
            </>
          )}

          {adminPages.length > 0 && (
            <>
              <div className="nav-group-label">System</div>
              {adminPages.map((id) => (
                <button key={id} type="button" className={`nav-item ${currentPage === id ? 'active' : ''}`} onClick={() => navigate(id)}>
                  {navIcon[id]} {PAGE_LABELS[id]}
                  {id === 'sync' && pendingSync > 0 && <span className="nav-badge">{pendingSync}</span>}
                </button>
              ))}
            </>
          )}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-footer-user">
            <div className="avatar">{activeUser.name.slice(0, 2).toUpperCase()}</div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ color: '#fff', fontWeight: 600, fontSize: 12.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {activeUser.name}
              </div>
              <div style={{ fontSize: 11 }} className="mono">
                {activeUser.userId} &middot; {activeUser.role}
              </div>
            </div>
          </div>
          <div className="sidebar-footer-actions">
            <button type="button" className="sidebar-mini-btn" onClick={() => { setShowChangePin(true); setSidebarOpen(false); }}>
              <KeyRound size={13} /> Change PIN
            </button>
            <button type="button" className="sidebar-mini-btn" onClick={handleLogout}>
              <LogOut size={13} /> Sign out
            </button>
          </div>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="mobile-menu-btn"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
            >
              <Menu size={18} />
            </button>
            <div className="topbar-title">{PAGE_LABELS[currentPage]}</div>
          </div>

          <div className="topbar-right">
            <span className={`badge ${ROLE_INFO[activeUser.role].badge} topbar-role`}>
              <span className="mono">{activeUser.userId}</span> &middot; {activeUser.role}
            </span>

            <button
              type="button"
              className={`sync-pill ${isOnline ? 'online' : 'offline'}`}
              onClick={() => navigate('sync')}
            >
              <span className="sync-dot" />
              {isOnline ? (pendingSync > 0 ? `Sync (${pendingSync})` : 'Online') : `Offline (${pendingSync})`}
            </button>
          </div>
        </header>

        <main className="page-content">
          {!isOnline && (
            <div className="banner">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <WifiOff size={16} />
                <span>
                  <strong>Offline Mode Active:</strong> Changes save directly to IndexedDB and queue with idempotency keys until reconnected.
                </span>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => navigate('sync')}>
                View Queue
              </button>
            </div>
          )}

          {showIOSBanner && (
            <div className="banner info">
              <span>
                On iPhone/iPad Safari, tap <strong>Share → Add to Home Screen</strong> for standalone mode and push notifications.
              </span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowIOSBanner(false)}>
                Dismiss
              </button>
            </div>
          )}

          {currentPage === 'dashboard' && <DashboardPage onNavigate={navigate} />}
          {currentPage === 'checkin' && <CheckInPage user={activeUser} isOnline={isOnline} can={can} notify={notify} />}
          {currentPage === 'site-ops' && <SiteOpsPage user={activeUser} isOnline={isOnline} can={can} notify={notify} />}
          {currentPage === 'procurement' && <ProcurementPage isOnline={isOnline} can={can} notify={notify} />}
          {currentPage === 'finance' && <FinancePage isOnline={isOnline} can={can} notify={notify} />}
          {currentPage === 'hr' && <HRPayrollPage user={activeUser} can={can} notify={notify} />}
          {currentPage === 'users' && <UsersPage user={activeUser} notify={notify} />}
          {currentPage === 'sync' && (
            <SyncCenterPage
              isOnline={isOnline}
              simulatedOffline={simulatedOffline}
              can={can}
              onToggleSimulatedOffline={() => {
                setSimulatedOffline((prev) => {
                  const next = !prev;
                  notify(next ? 'Simulated Offline Mode enabled.' : 'Simulated Offline Mode disabled.');
                  return next;
                });
              }}
              notify={notify}
            />
          )}
        </main>
      </div>

      <nav className="bottom-nav" aria-label="Mobile Navigation">
        {bottomPages.map((id) => (
          <button
            key={id}
            type="button"
            className={`bottom-nav-btn ${currentPage === id ? 'active' : ''}`}
            onClick={() => navigate(id)}
          >
            {navIcon[id]} {navShort[id]}
          </button>
        ))}
      </nav>

      {(activeUser.mustChangePin || showChangePin) && (
        <ChangePinModal
          user={activeUser}
          forced={activeUser.mustChangePin}
          onDone={() => {
            setShowChangePin(false);
            notify('PIN updated successfully.');
          }}
          onCancel={() => {
            if (activeUser.mustChangePin) handleLogout();
            else setShowChangePin(false);
          }}
        />
      )}

      {toast && (
        <div className="toast-stack" role="status" aria-live="polite">
          <div className="toast">{toast}</div>
        </div>
      )}
    </div>
  );
}
