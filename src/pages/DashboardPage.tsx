import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  Building2,
  ClipboardCheck,
  FileSpreadsheet,
  Receipt,
  RefreshCw,
  TrendingUp,
  Users,
} from 'lucide-react';
import { db } from '../db/database';
import { formatDate, formatRM } from '../utils/format';

interface DashboardPageProps {
  onNavigate: (page: string) => void;
}

export function DashboardPage({ onNavigate }: DashboardPageProps) {
  const projects = useLiveQuery(() => db.projects.toArray(), []) ?? [];
  const prs = useLiveQuery(() => db.purchaseRequests.toArray(), []) ?? [];
  const claims = useLiveQuery(() => db.progressClaims.toArray(), []) ?? [];
  const invoices = useLiveQuery(() => db.invoices.toArray(), []) ?? [];
  const diaries = useLiveQuery(() => db.siteDiaries.toArray(), []) ?? [];
  const stock = useLiveQuery(() => db.materialStock.toArray(), []) ?? [];
  const employees = useLiveQuery(() => db.employees.toArray(), []) ?? [];
  const pendingSync = useLiveQuery(() => db.syncQueue.where('status').equals('pending').count(), []) ?? 0;

  const activeProjects = projects.filter((p) => p.status === 'Active');
  const totalContractValue = projects.reduce((sum, p) => sum + p.contractValue, 0);
  const totalCertified = claims.reduce((sum, c) => sum + c.netCertified, 0);
  const outstandingAR = invoices
    .filter((i) => i.docType === 'Invoice' && i.status !== 'Paid')
    .reduce((sum, i) => sum + (i.totalAmount - i.paidAmount), 0);
  const pendingPRs = prs.filter((p) => p.status === 'Pending');
  const lowStockItems = stock.filter((s) => s.quantity <= s.minLevel);
  const validMyInvois = invoices.filter((i) => i.myInvoisStatus === 'Valid').length;
  const totalInvoices = invoices.filter((i) => i.docType === 'Invoice').length;

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Contractor Operations Overview</h1>
          <p className="page-subtitle">
            BinaCore Construction Sdn Bhd &middot; CIDB G5 (B, CE, ME) &middot; Live IndexedDB snapshot
          </p>
        </div>
        <div className="header-actions">
          <button type="button" className="btn btn-secondary" onClick={() => onNavigate('site-ops')}>
            <ClipboardCheck size={15} /> Log Site Diary
          </button>
          <button type="button" className="btn btn-primary" onClick={() => onNavigate('finance')}>
            <Receipt size={15} /> Create Invoice / MyInvois
          </button>
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Active Contract Portfolio</span>
            <span className="kpi-icon">
              <Building2 size={16} />
            </span>
          </div>
          <div className="kpi-value mono">{formatRM(totalContractValue)}</div>
          <div className="kpi-meta">{activeProjects.length} active sites &middot; {projects.length} total projects</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Progress Claims Certified</span>
            <span className="kpi-icon">
              <TrendingUp size={16} />
            </span>
          </div>
          <div className="kpi-value mono">{formatRM(totalCertified)}</div>
          <div className="kpi-meta">Net after 5% retention sum across {claims.length} IPCs</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Outstanding Receivables</span>
            <span className="kpi-icon">
              <Receipt size={16} />
            </span>
          </div>
          <div className="kpi-value mono">{formatRM(outstandingAR)}</div>
          <div className="kpi-meta">
            LHDN MyInvois validated: {validMyInvois}/{totalInvoices} invoices
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Pending Approvals & Sync</span>
            <span className="kpi-icon">
              <RefreshCw size={16} />
            </span>
          </div>
          <div className="kpi-value mono">
            {pendingPRs.length} PR &middot; {pendingSync} Q
          </div>
          <div className="kpi-meta">
            {lowStockItems.length} low-stock alerts &middot; {employees.length} active staff
          </div>
        </div>
      </div>

      <div className="grid-2">
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Active Projects Progress</h2>
              <p className="card-desc">Physical progress & contract values</p>
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('site-ops')}>
              Manage Sites
            </button>
          </div>
          <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {projects.map((p) => (
              <div key={p.id} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'baseline' }}>
                  <div>
                    <span className="mono text-muted" style={{ fontSize: 11.5, marginRight: 8 }}>
                      {p.code}
                    </span>
                    <span className="font-semibold">{p.name}</span>
                  </div>
                  <span className="mono font-bold">{p.progressPct}%</span>
                </div>
                <div className="progress-track">
                  <div
                    className={`progress-fill ${p.progressPct === 100 ? 'success' : p.progressPct >= 75 ? 'accent' : ''}`}
                    style={{ width: `${p.progressPct}%` }}
                  />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-muted)' }}>
                  <span>{p.location}, {p.state}</span>
                  <span className="mono">{formatRM(p.contractValue)}</span>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Action Queue</h2>
              <p className="card-desc">Pending approvals, low stock & recent site diaries</p>
            </div>
          </div>
          <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {pendingPRs.length > 0 && (
              <div
                style={{
                  padding: '12px 14px',
                  border: '1px solid var(--warning-border)',
                  background: 'var(--warning-bg)',
                  borderRadius: 'var(--radius-sm)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                }}
              >
                <div>
                  <div className="font-semibold" style={{ color: 'var(--accent-text)' }}>
                    {pendingPRs.length} Purchase Request{pendingPRs.length > 1 ? 's' : ''} awaiting approval
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--accent-text)' }}>
                    Latest: {pendingPRs[0].prNumber} — {pendingPRs[0].itemDescription}
                  </div>
                </div>
                <button type="button" className="btn btn-accent btn-sm" onClick={() => onNavigate('site-ops')}>
                  Review
                </button>
              </div>
            )}

            {lowStockItems.length > 0 && (
              <div
                style={{
                  padding: '12px 14px',
                  border: '1px solid var(--danger-border)',
                  background: 'var(--danger-bg)',
                  borderRadius: 'var(--radius-sm)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <AlertTriangle size={16} color="var(--danger)" />
                  <div>
                    <div className="font-semibold" style={{ color: 'var(--danger)' }}>
                      {lowStockItems.length} material{lowStockItems.length > 1 ? 's' : ''} below reorder level
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--danger)' }}>
                      {lowStockItems.map((i) => i.name).join(' · ')}
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 8, textTransform: 'uppercase' }}>
                Latest Site Diaries
              </div>
              {diaries.slice(0, 3).map((d) => {
                const proj = projects.find((p) => p.id === d.projectId);
                return (
                  <div
                    key={d.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: 10,
                      padding: '8px 0',
                      borderBottom: '1px solid var(--border)',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div className="font-semibold" style={{ fontSize: 13 }}>
                        {proj?.code ?? 'SITE'} &middot; {d.weather} &middot; {d.manpowerCount} workers
                      </div>
                      <div
                        className="text-muted"
                        style={{
                          fontSize: 12,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          maxWidth: 380,
                        }}
                      >
                        {d.workSummary}
                      </div>
                    </div>
                    <span className="text-muted mono" style={{ fontSize: 11.5, whiteSpace: 'nowrap' }}>
                      {formatDate(d.date)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </div>

      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">ERP Phase Readiness</h2>
            <p className="card-desc">All 4 phases implemented & backed by local IndexedDB + backend API scaffold</p>
          </div>
        </div>
        <div className="card-body grid-2">
          <button
            type="button"
            className="btn btn-secondary"
            style={{ height: 'auto', padding: 14, justifyContent: 'space-between', textAlign: 'left' }}
            onClick={() => onNavigate('site-ops')}
          >
            <div>
              <div className="font-bold">Phase 1 &middot; Core Site & Project Ops</div>
              <div className="text-muted" style={{ fontSize: 12, fontWeight: 400 }}>
                Projects, offline Site Diary + photo compression, PR approvals & Store log
              </div>
            </div>
            <ClipboardCheck size={18} />
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            style={{ height: 'auto', padding: 14, justifyContent: 'space-between', textAlign: 'left' }}
            onClick={() => onNavigate('procurement')}
          >
            <div>
              <div className="font-bold">Phase 2 &middot; Procurement & QS</div>
              <div className="text-muted" style={{ fontSize: 12, fontWeight: 400 }}>
                Suppliers, PO, DO/GRN, Bill of Quantities (BQ), IPC, VO & Subcon claims
              </div>
            </div>
            <FileSpreadsheet size={18} />
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            style={{ height: 'auto', padding: 14, justifyContent: 'space-between', textAlign: 'left' }}
            onClick={() => onNavigate('finance')}
          >
            <div>
              <div className="font-bold">Phase 3 &middot; Finance & MY Compliance</div>
              <div className="text-muted" style={{ fontSize: 12, fontWeight: 400 }}>
                Quotations, SST invoices, LHDN MyInvois UBL JSON builder & petty cash
              </div>
            </div>
            <Receipt size={18} />
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            style={{ height: 'auto', padding: 14, justifyContent: 'space-between', textAlign: 'left' }}
            onClick={() => onNavigate('hr')}
          >
            <div>
              <div className="font-bold">Phase 4 &middot; HR & Statutory Payroll</div>
              <div className="text-muted" style={{ fontSize: 12, fontWeight: 400 }}>
                GPS site check-in, leave requests, EPF/SOCSO/EIS/PCB payroll & payslips
              </div>
            </div>
            <Users size={18} />
          </button>
        </div>
      </section>
    </>
  );
}
