import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ClipboardCheck,
  FileSpreadsheet,
  LayoutDashboard,
  Menu,
  Receipt,
  RefreshCw,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { db, flushSyncQueue } from './db/database';
import { seedDatabaseIfEmpty } from './db/seed';
import type { UserRole } from './types/erp';
import { DashboardPage } from './pages/DashboardPage';
import { SiteOpsPage } from './pages/SiteOpsPage';
import { ProcurementPage } from './pages/ProcurementPage';
import { FinancePage } from './pages/FinancePage';
import { HRPayrollPage } from './pages/HRPayrollPage';
import { SyncCenterPage } from './pages/SyncCenterPage';

type PageId = 'dashboard' | 'site-ops' | 'procurement' | 'finance' | 'hr' | 'sync';

const ROLES: UserRole[] = [
  'Director',
  'Quantity Surveyor',
  'Site Engineer',
  'Procurement',
  'Accounts',
  'HR',
];

export default function App() {
  const [page, setPage] = useState<PageId>('dashboard');
  const [role, setRole] = useState<UserRole>('Director');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [browserOnline, setBrowserOnline] = useState(navigator.onLine);
  const [simulatedOffline, setSimulatedOffline] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [showIOSBanner, setShowIOSBanner] = useState(false);

  const isOnline = browserOnline && !simulatedOffline;
  const pendingSync = useLiveQuery(() => db.syncQueue.where('status').equals('pending').count(), []) ?? 0;

  function notify(message: string) {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3400);
  }

  useEffect(() => {
    seedDatabaseIfEmpty().then(() => setReady(true));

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
  }, []);

  function navigate(target: string) {
    setPage(target as PageId);
    setSidebarOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const pageTitle: Record<PageId, string> = {
    dashboard: 'Executive Overview',
    'site-ops': 'Site & Project Ops',
    procurement: 'Procurement & QS',
    finance: 'Finance & MyInvois',
    hr: 'HR & Statutory Payroll',
    sync: 'Offline Sync Center',
  };

  if (!ready) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', color: 'var(--text-secondary)' }}>
        Initializing BinaCore ERP offline database…
      </div>
    );
  }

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
          <div className="nav-group-label">Workspace</div>
          <button type="button" className={`nav-item ${page === 'dashboard' ? 'active' : ''}`} onClick={() => navigate('dashboard')}>
            <LayoutDashboard size={17} /> Dashboard
          </button>

          <div className="nav-group-label">Modules (Phases 1–4)</div>
          <button type="button" className={`nav-item ${page === 'site-ops' ? 'active' : ''}`} onClick={() => navigate('site-ops')}>
            <ClipboardCheck size={17} /> Site & Project Ops
          </button>
          <button type="button" className={`nav-item ${page === 'procurement' ? 'active' : ''}`} onClick={() => navigate('procurement')}>
            <FileSpreadsheet size={17} /> Procurement & QS
          </button>
          <button type="button" className={`nav-item ${page === 'finance' ? 'active' : ''}`} onClick={() => navigate('finance')}>
            <Receipt size={17} /> Finance & MyInvois
          </button>
          <button type="button" className={`nav-item ${page === 'hr' ? 'active' : ''}`} onClick={() => navigate('hr')}>
            <Users size={17} /> HR & Payroll
          </button>

          <div className="nav-group-label">Offline Engine</div>
          <button type="button" className={`nav-item ${page === 'sync' ? 'active' : ''}`} onClick={() => navigate('sync')}>
            <RefreshCw size={17} /> Sync Queue
            {pendingSync > 0 && <span className="nav-badge">{pendingSync}</span>}
          </button>
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-footer-user">
            <div className="avatar">{role.slice(0, 2).toUpperCase()}</div>
            <div style={{ minWidth: 0 }}>
              <div style={{ color: '#fff', fontWeight: 600, fontSize: 12.5 }}>{role}</div>
              <div style={{ fontSize: 11 }}>BinaCore Sdn Bhd</div>
            </div>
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
            <div className="topbar-title">{pageTitle[page]}</div>
          </div>

          <div className="topbar-right">
            <select
              className="role-select"
              value={role}
              onChange={(e) => {
                setRole(e.target.value as UserRole);
                notify(`Switched preview role to ${e.target.value}.`);
              }}
              aria-label="Preview Role"
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>Role: {r}</option>
              ))}
            </select>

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

          {page === 'dashboard' && <DashboardPage onNavigate={navigate} />}
          {page === 'site-ops' && <SiteOpsPage isOnline={isOnline} role={role} notify={notify} />}
          {page === 'procurement' && <ProcurementPage isOnline={isOnline} notify={notify} />}
          {page === 'finance' && <FinancePage isOnline={isOnline} notify={notify} />}
          {page === 'hr' && <HRPayrollPage isOnline={isOnline} notify={notify} />}
          {page === 'sync' && (
            <SyncCenterPage
              isOnline={isOnline}
              simulatedOffline={simulatedOffline}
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
        <button type="button" className={`bottom-nav-btn ${page === 'dashboard' ? 'active' : ''}`} onClick={() => navigate('dashboard')}>
          <LayoutDashboard size={18} /> Home
        </button>
        <button type="button" className={`bottom-nav-btn ${page === 'site-ops' ? 'active' : ''}`} onClick={() => navigate('site-ops')}>
          <ClipboardCheck size={18} /> Site
        </button>
        <button type="button" className={`bottom-nav-btn ${page === 'procurement' ? 'active' : ''}`} onClick={() => navigate('procurement')}>
          <FileSpreadsheet size={18} /> QS/PO
        </button>
        <button type="button" className={`bottom-nav-btn ${page === 'finance' ? 'active' : ''}`} onClick={() => navigate('finance')}>
          <Receipt size={18} /> Finance
        </button>
        <button type="button" className={`bottom-nav-btn ${page === 'hr' ? 'active' : ''}`} onClick={() => navigate('hr')}>
          <Users size={18} /> HR
        </button>
      </nav>

      {toast && (
        <div className="toast-stack" role="status" aria-live="polite">
          <div className="toast">{toast}</div>
        </div>
      )}
    </div>
  );
}
