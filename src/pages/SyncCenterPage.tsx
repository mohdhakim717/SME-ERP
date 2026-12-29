import { useLiveQuery } from 'dexie-react-hooks';
import { Bell, RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { db, ensureSiteGeofences, flushSyncQueue } from '../db/database';
import { seedDatabaseIfEmpty } from '../db/seed';
import { seedUsersIfEmpty } from '../auth/auth';
import type { Permission } from '../auth/permissions';
import { formatDate } from '../utils/format';

interface SyncCenterPageProps {
  isOnline: boolean;
  simulatedOffline: boolean;
  can: (p: Permission) => boolean;
  onToggleSimulatedOffline: () => void;
  notify: (msg: string) => void;
}

export function SyncCenterPage({
  isOnline,
  simulatedOffline,
  can,
  onToggleSimulatedOffline,
  notify,
}: SyncCenterPageProps) {
  const queue = useLiveQuery(() => db.syncQueue.reverse().toArray(), []) ?? [];
  const pendingCount = queue.filter((q) => q.status === 'pending').length;

  async function handleFlush() {
    if (!isOnline) {
      notify('Still offline — reconnect before flushing the sync queue.');
      return;
    }
    const flushed = await flushSyncQueue();
    notify(flushed > 0 ? `Synced ${flushed} queued record(s) with idempotency keys.` : 'Queue is already up to date.');
  }

  async function handleResetDemo() {
    await db.delete();
    await db.open();
    await seedDatabaseIfEmpty();
    await seedUsersIfEmpty();
    await ensureSiteGeofences();
    notify('Demo IndexedDB reset to fresh Malaysian contractor seed data.');
  }

  async function handleTestNotification() {
    if (!('Notification' in window)) {
      notify('Browser notifications are not supported here.');
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      new Notification('BinaCore ERP', {
        body: 'Sample push alert: PR-2612-014 requires Director approval.',
        icon: './pwa-icon.svg',
      });
      notify('Notification triggered.');
    } else {
      notify(`Notification permission: ${perm}`);
    }
  }

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Offline Sync Queue & PWA Diagnostics</h1>
          <p className="page-subtitle">
            Client-generated UUID idempotency outbox designed for construction sites with weak 4G & iOS Safari quirks
          </p>
        </div>
        <div className="header-actions">
          <button type="button" className="btn btn-secondary" onClick={onToggleSimulatedOffline}>
            {simulatedOffline ? <Wifi size={15} /> : <WifiOff size={15} />}
            {simulatedOffline ? 'Go Back Online' : 'Simulate Offline Mode'}
          </button>
          <button type="button" className="btn btn-primary" onClick={handleFlush} disabled={!isOnline || pendingCount === 0}>
            <RefreshCw size={15} /> Sync Now ({pendingCount})
          </button>
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <span className="kpi-label">Connection State</span>
          <div className="kpi-value">{isOnline ? 'Online' : 'Offline'}</div>
          <div className="kpi-meta">{simulatedOffline ? 'Simulated offline toggle active' : 'Live browser navigator status'}</div>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Pending Outbox Items</span>
          <div className="kpi-value mono">{pendingCount}</div>
          <div className="kpi-meta">Flushed on app open, online event, or manual sync</div>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Total Logged Mutations</span>
          <div className="kpi-value mono">{queue.length}</div>
          <div className="kpi-meta">Each mutation carries a unique idempotency UUID</div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">PWA Capabilities</h2>
            <p className="card-desc">Test browser notifications or reset local IndexedDB demo state</p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleTestNotification}>
              <Bell size={14} /> Test Push Alert
            </button>
            {can('system:reset') && (
              <button type="button" className="btn btn-danger btn-sm" onClick={handleResetDemo}>
                Reset Demo Data
              </button>
            )}
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Idempotency Key (UUID)</th>
                <th>Entity / Action</th>
                <th>Summary</th>
                <th>Created</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {queue.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>
                    No mutations recorded yet. Toggle <strong>Simulate Offline Mode</strong> and log a site diary or PR to see the outbox queue in action.
                  </td>
                </tr>
              ) : (
                queue.map((item) => (
                  <tr key={item.id}>
                    <td className="mono" style={{ fontSize: 11.5 }}>{item.id.slice(0, 18)}…</td>
                    <td>
                      <span className="badge badge-neutral">
                        {item.entity} &middot; {item.action}
                      </span>
                    </td>
                    <td>{item.summary}</td>
                    <td className="mono text-muted" style={{ fontSize: 12 }}>{formatDate(item.createdAt)}</td>
                    <td>
                      <span className={`badge ${item.status === 'synced' ? 'badge-success' : 'badge-warning'}`}>
                        {item.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
