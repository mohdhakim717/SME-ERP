import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download, Plus } from 'lucide-react';
import { db, createUuid, enqueueSync } from '../db/database';
import type { BQItem, DeliveryOrder, ProgressClaim, PurchaseOrder, VariationOrder } from '../types/erp';
import type { Permission } from '../auth/permissions';
import { exportToCSV, formatDate, formatRM, todayISO } from '../utils/format';
import { Modal } from '../components/Modal';

interface ProcurementPageProps {
  isOnline: boolean;
  can: (p: Permission) => boolean;
  notify: (msg: string) => void;
}

export function ProcurementPage({ isOnline, can, notify }: ProcurementPageProps) {
  const [tab, setTab] = useState<'po' | 'do' | 'suppliers' | 'bq' | 'claims' | 'vo' | 'subcon'>('po');
  const [showPOModal, setShowPOModal] = useState(false);
  const [showDOModal, setShowDOModal] = useState(false);
  const [showClaimModal, setShowClaimModal] = useState(false);
  const [showVOModal, setShowVOModal] = useState(false);

  const projects = useLiveQuery(() => db.projects.toArray(), []) ?? [];
  const suppliers = useLiveQuery(() => db.suppliers.toArray(), []) ?? [];
  const pos = useLiveQuery(() => db.purchaseOrders.reverse().toArray(), []) ?? [];
  const dos = useLiveQuery(() => db.deliveryOrders.reverse().toArray(), []) ?? [];
  const bqItems = useLiveQuery(() => db.bqItems.toArray(), []) ?? [];
  const claims = useLiveQuery(() => db.progressClaims.reverse().toArray(), []) ?? [];
  const vos = useLiveQuery(() => db.variationOrders.reverse().toArray(), []) ?? [];
  const subcons = useLiveQuery(() => db.subcontractorClaims.reverse().toArray(), []) ?? [];

  const projectMap = Object.fromEntries(projects.map((p) => [p.id, p]));
  const supplierMap = Object.fromEntries(suppliers.map((s) => [s.id, s]));

  const [poForm, setPoForm] = useState({
    projectId: '',
    supplierId: '',
    description: '',
    amount: '',
    sstRate: '0',
    deliveryDate: todayISO(),
  });

  const [doForm, setDoForm] = useState({
    doNumber: '',
    poNumber: '',
    projectId: '',
    supplierName: '',
    itemsSummary: '',
    receivedBy: 'Site Supervisor',
  });

  const [claimForm, setClaimForm] = useState({
    projectId: '',
    claimNo: `IPC-0${claims.length + 6}`,
    grossWorkDone: '',
    previousCertified: '',
    notes: '',
  });

  const [voForm, setVoForm] = useState({
    projectId: '',
    title: '',
    reason: '',
    estimatedAmount: '',
    timeImpactDays: '7',
  });

  async function handleSavePO(e: React.FormEvent) {
    e.preventDefault();
    const pid = poForm.projectId || projects[0]?.id;
    const sid = poForm.supplierId || suppliers[0]?.id;
    if (!pid || !sid) return;
    const amount = Number(poForm.amount) || 0;
    const sstRate = Number(poForm.sstRate) || 0;
    const totalAmount = Math.round(amount * (1 + sstRate / 100) * 100) / 100;
    const record: PurchaseOrder = {
      id: createUuid(),
      poNumber: `PO-2612-${String(pos.length + 9).padStart(3, '0')}`,
      projectId: pid,
      supplierId: sid,
      description: poForm.description.trim(),
      amount,
      sstRate,
      totalAmount,
      issueDate: todayISO(),
      deliveryDate: poForm.deliveryDate,
      status: 'Issued',
      version: 1,
    };
    await db.purchaseOrders.put(record);
    await enqueueSync('purchaseOrder', 'create', record.id, `${record.poNumber} (${formatRM(totalAmount)})`, record, isOnline);
    setShowPOModal(false);
    setPoForm({ ...poForm, description: '', amount: '' });
    notify(`Issued ${record.poNumber}.`);
  }

  async function handleSaveDO(e: React.FormEvent) {
    e.preventDefault();
    const pid = doForm.projectId || projects[0]?.id;
    if (!pid) return;
    const record: DeliveryOrder = {
      id: createUuid(),
      doNumber: doForm.doNumber.trim(),
      poNumber: doForm.poNumber.trim() || '-',
      projectId: pid,
      supplierName: doForm.supplierName.trim(),
      itemsSummary: doForm.itemsSummary.trim(),
      receivedDate: todayISO(),
      receivedBy: doForm.receivedBy.trim(),
      grnStatus: 'Verified',
      syncStatus: isOnline ? 'synced' : 'pending',
    };
    await db.deliveryOrders.put(record);
    await enqueueSync('deliveryOrder', 'create', record.id, `GRN ${record.doNumber}`, record, isOnline);
    setShowDOModal(false);
    setDoForm({ ...doForm, doNumber: '', poNumber: '', supplierName: '', itemsSummary: '' });
    notify(isOnline ? `GRN ${record.doNumber} verified.` : `DO ${record.doNumber} queued offline.`);
  }

  async function handleBQIncrement(item: BQItem, delta: number) {
    const nextQty = Math.min(item.contractQty, Math.max(0, Math.round((item.completedQty + delta) * 100) / 100));
    await db.bqItems.update(item.id, {
      completedQty: nextQty,
      version: item.version + 1,
      updatedAt: todayISO(),
    });
    await enqueueSync(
      'bqItem',
      'update',
      item.id,
      `BQ ${item.itemCode} progress -> ${nextQty} ${item.unit} (v${item.version + 1})`,
      { id: item.id, completedQty: nextQty, base_version: item.version },
      isOnline
    );
    notify(`Updated BQ ${item.itemCode} (optimistic lock v${item.version + 1}).`);
  }

  async function handleSaveClaim(e: React.FormEvent) {
    e.preventDefault();
    const pid = claimForm.projectId || projects[0]?.id;
    const proj = projectMap[pid];
    if (!pid || !proj) return;
    const gross = Number(claimForm.grossWorkDone) || 0;
    const prev = Number(claimForm.previousCertified) || 0;
    const thisClaim = Math.max(0, gross - prev);
    const retention = Math.round(thisClaim * (proj.retentionRate / 100) * 100) / 100;
    const net = Math.round((thisClaim - retention) * 100) / 100;
    const record: ProgressClaim = {
      id: createUuid(),
      claimNo: claimForm.claimNo.trim(),
      projectId: pid,
      periodEnd: todayISO(),
      grossWorkDone: gross,
      previousCertified: prev,
      thisClaimAmount: thisClaim,
      retentionDeduction: retention,
      netCertified: net,
      status: 'Submitted',
      notes: claimForm.notes.trim(),
    };
    await db.progressClaims.put(record);
    await enqueueSync('progressClaim', 'create', record.id, `Claim ${record.claimNo} (${formatRM(net)} net)`, record, isOnline);
    setShowClaimModal(false);
    setClaimForm({ ...claimForm, grossWorkDone: '', previousCertified: '', notes: '' });
    notify(`Submitted ${record.claimNo} (net after ${proj.retentionRate}% retention: ${formatRM(net)}).`);
  }

  async function handleSaveVO(e: React.FormEvent) {
    e.preventDefault();
    const pid = voForm.projectId || projects[0]?.id;
    if (!pid) return;
    const record: VariationOrder = {
      id: createUuid(),
      voNumber: `VO-0${vos.length + 1}`,
      projectId: pid,
      title: voForm.title.trim(),
      reason: voForm.reason.trim(),
      estimatedAmount: Number(voForm.estimatedAmount) || 0,
      timeImpactDays: Number(voForm.timeImpactDays) || 0,
      status: 'Submitted',
      submittedDate: todayISO(),
    };
    await db.variationOrders.put(record);
    await enqueueSync('variationOrder', 'create', record.id, `${record.voNumber}: ${record.title}`, record, isOnline);
    setShowVOModal(false);
    setVoForm({ ...voForm, title: '', reason: '', estimatedAmount: '' });
    notify(`Submitted ${record.voNumber}.`);
  }

  function handleExportBQ() {
    exportToCSV(
      'BinaCore_BQ_Summary.csv',
      bqItems.map((b) => ({
        Project: projectMap[b.projectId]?.code ?? '',
        ItemCode: b.itemCode,
        Trade: b.trade,
        Description: b.description,
        Unit: b.unit,
        ContractQty: b.contractQty,
        UnitRate_RM: b.unitRate,
        ContractValue_RM: b.contractQty * b.unitRate,
        CompletedQty: b.completedQty,
        CompletedValue_RM: b.completedQty * b.unitRate,
        Version: b.version,
      }))
    );
    notify('Exported BQ summary CSV.');
  }

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Phase 2 &middot; Procurement & Quantity Surveying (QS)</h1>
          <p className="page-subtitle">
            Purchase orders, DO/GRN verification, suppliers (TIN/SSM), BQ tracking, progress claims (IPC), VO & subcontractor claims
          </p>
        </div>
        <div className="header-actions">
          {tab === 'po' && can('po:manage') && (
            <button type="button" className="btn btn-primary" onClick={() => setShowPOModal(true)}>
              <Plus size={15} /> Issue PO
            </button>
          )}
          {tab === 'do' && can('po:manage') && (
            <button type="button" className="btn btn-primary" onClick={() => setShowDOModal(true)}>
              <Plus size={15} /> Record DO / GRN
            </button>
          )}
          {tab === 'bq' && (
            <button type="button" className="btn btn-secondary" onClick={handleExportBQ}>
              <Download size={15} /> Export BQ CSV
            </button>
          )}
          {tab === 'claims' && can('qs:manage') && (
            <button type="button" className="btn btn-primary" onClick={() => setShowClaimModal(true)}>
              <Plus size={15} /> New Progress Claim
            </button>
          )}
          {tab === 'vo' && can('qs:manage') && (
            <button type="button" className="btn btn-primary" onClick={() => setShowVOModal(true)}>
              <Plus size={15} /> New Variation Order
            </button>
          )}
        </div>
      </div>

      <div className="tabs">
        <button type="button" className={`tab-btn ${tab === 'po' ? 'active' : ''}`} onClick={() => setTab('po')}>Purchase Orders ({pos.length})</button>
        <button type="button" className={`tab-btn ${tab === 'do' ? 'active' : ''}`} onClick={() => setTab('do')}>DO / GRN ({dos.length})</button>
        <button type="button" className={`tab-btn ${tab === 'suppliers' ? 'active' : ''}`} onClick={() => setTab('suppliers')}>Suppliers ({suppliers.length})</button>
        <button type="button" className={`tab-btn ${tab === 'bq' ? 'active' : ''}`} onClick={() => setTab('bq')}>Bill of Quantities ({bqItems.length})</button>
        <button type="button" className={`tab-btn ${tab === 'claims' ? 'active' : ''}`} onClick={() => setTab('claims')}>Progress Claims ({claims.length})</button>
        <button type="button" className={`tab-btn ${tab === 'vo' ? 'active' : ''}`} onClick={() => setTab('vo')}>VO ({vos.length})</button>
        <button type="button" className={`tab-btn ${tab === 'subcon' ? 'active' : ''}`} onClick={() => setTab('subcon')}>Subcon Claims ({subcons.length})</button>
      </div>

      {tab === 'po' && (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>PO No.</th>
                  <th>Project / Supplier</th>
                  <th>Description</th>
                  <th className="text-right">Total (RM)</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {pos.map((po) => (
                  <tr key={po.id}>
                    <td>
                      <div className="mono font-semibold">{po.poNumber}</div>
                      <div className="text-muted" style={{ fontSize: 11.5 }}>{formatDate(po.issueDate)}</div>
                    </td>
                    <td>
                      <div className="font-semibold">{supplierMap[po.supplierId]?.name ?? '-'}</div>
                      <div className="text-muted" style={{ fontSize: 12 }}>{projectMap[po.projectId]?.code ?? '-'}</div>
                    </td>
                    <td>{po.description}</td>
                    <td className="text-right mono font-semibold">{formatRM(po.totalAmount)}</td>
                    <td><span className={`badge ${po.status === 'Delivered' ? 'badge-success' : 'badge-info'}`}>{po.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'do' && (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>DO No. / PO Ref</th>
                  <th>Supplier & Items</th>
                  <th>Received</th>
                  <th>GRN Status</th>
                </tr>
              </thead>
              <tbody>
                {dos.map((d) => (
                  <tr key={d.id}>
                    <td>
                      <div className="mono font-semibold">{d.doNumber}</div>
                      <div className="mono text-muted" style={{ fontSize: 11.5 }}>{d.poNumber} &middot; {projectMap[d.projectId]?.code ?? '-'}</div>
                    </td>
                    <td>
                      <div className="font-semibold">{d.supplierName}</div>
                      <div className="text-muted" style={{ fontSize: 12 }}>{d.itemsSummary}</div>
                    </td>
                    <td>
                      <div>{formatDate(d.receivedDate)}</div>
                      <div className="text-muted" style={{ fontSize: 12 }}>{d.receivedBy}</div>
                    </td>
                    <td>
                      <span className={`badge ${d.syncStatus === 'pending' ? 'badge-warning' : 'badge-success'}`}>
                        {d.syncStatus === 'pending' ? 'Queued Offline' : d.grnStatus}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'suppliers' && (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Supplier</th>
                  <th>Category</th>
                  <th>LHDN TIN / SSM</th>
                  <th>Contact</th>
                  <th>Terms</th>
                </tr>
              </thead>
              <tbody>
                {suppliers.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <div className="font-semibold">{s.name}</div>
                      <div className="mono text-muted" style={{ fontSize: 11.5 }}>{s.code}</div>
                    </td>
                    <td>{s.category}</td>
                    <td>
                      <div className="mono" style={{ fontSize: 12 }}>{s.tin}</div>
                      <div className="mono text-muted" style={{ fontSize: 11.5 }}>{s.ssmNo}</div>
                    </td>
                    <td>
                      <div>{s.contactPerson}</div>
                      <div className="text-muted" style={{ fontSize: 12 }}>{s.phone}</div>
                    </td>
                    <td><span className="badge badge-neutral">{s.terms}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'bq' && (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Item / Trade</th>
                  <th>Project</th>
                  <th className="text-right">Contract Qty</th>
                  <th className="text-right">Rate (RM)</th>
                  <th>Completed</th>
                  <th className="text-right">Earned Value</th>
                  <th className="text-right">Update</th>
                </tr>
              </thead>
              <tbody>
                {bqItems.map((b) => {
                  const pct = b.contractQty > 0 ? Math.round((b.completedQty / b.contractQty) * 100) : 0;
                  return (
                    <tr key={b.id}>
                      <td>
                        <div className="font-semibold"><span className="mono">{b.itemCode}</span> &middot; {b.description}</div>
                        <div className="text-muted" style={{ fontSize: 12 }}>{b.trade} &middot; v{b.version}</div>
                      </td>
                      <td className="mono">{projectMap[b.projectId]?.code ?? '-'}</td>
                      <td className="text-right mono">{b.contractQty} {b.unit}</td>
                      <td className="text-right mono">{formatRM(b.unitRate)}</td>
                      <td style={{ minWidth: 130 }}>
                        <div className="mono" style={{ fontSize: 12, marginBottom: 4 }}>{b.completedQty} {b.unit} ({pct}%)</div>
                        <div className="progress-track">
                          <div className={`progress-fill ${pct >= 100 ? 'success' : ''}`} style={{ width: `${Math.min(100, pct)}%` }} />
                        </div>
                      </td>
                      <td className="text-right mono font-semibold">{formatRM(b.completedQty * b.unitRate)}</td>
                      <td className="text-right">
                        {can('qs:manage') ? (
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleBQIncrement(b, b.unit === 'lot' ? 0.05 : 10)}>
                            +{b.unit === 'lot' ? '0.05' : '10'}
                          </button>
                        ) : (
                          <span className="text-muted" style={{ fontSize: 12 }}>View only</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'claims' && (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Claim No.</th>
                  <th>Project</th>
                  <th className="text-right">Gross Work Done</th>
                  <th className="text-right">This Claim</th>
                  <th className="text-right">Retention (5%)</th>
                  <th className="text-right">Net Certified</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {claims.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <div className="mono font-semibold">{c.claimNo}</div>
                      <div className="text-muted" style={{ fontSize: 11.5 }}>{formatDate(c.periodEnd)}</div>
                    </td>
                    <td>{projectMap[c.projectId]?.name ?? '-'}</td>
                    <td className="text-right mono">{formatRM(c.grossWorkDone)}</td>
                    <td className="text-right mono">{formatRM(c.thisClaimAmount)}</td>
                    <td className="text-right mono text-muted">-{formatRM(c.retentionDeduction)}</td>
                    <td className="text-right mono font-bold">{formatRM(c.netCertified)}</td>
                    <td>
                      <span className={`badge ${c.status === 'Certified' || c.status === 'Paid' ? 'badge-success' : 'badge-warning'}`}>
                        {c.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'vo' && (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>VO No.</th>
                  <th>Project & Title</th>
                  <th className="text-right">Est. Amount</th>
                  <th className="text-right">EOT (Days)</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {vos.map((v) => (
                  <tr key={v.id}>
                    <td className="mono font-semibold">{v.voNumber}</td>
                    <td>
                      <div className="font-semibold">{v.title}</div>
                      <div className="text-muted" style={{ fontSize: 12 }}>{projectMap[v.projectId]?.code ?? '-'} &middot; {v.reason}</div>
                    </td>
                    <td className="text-right mono font-semibold">{formatRM(v.estimatedAmount)}</td>
                    <td className="text-right mono">+{v.timeImpactDays}d</td>
                    <td>
                      <span className={`badge ${v.status === 'Approved' ? 'badge-success' : v.status === 'Rejected' ? 'badge-danger' : 'badge-info'}`}>
                        {v.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'subcon' && (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Ref / Subcontractor</th>
                  <th>Project & Trade</th>
                  <th className="text-right">Claim Amount</th>
                  <th className="text-right">Retention</th>
                  <th className="text-right">Net Payable</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {subcons.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <div className="font-semibold">{s.subcontractor}</div>
                      <div className="mono text-muted" style={{ fontSize: 11.5 }}>{s.refNo} &middot; {formatDate(s.claimDate)}</div>
                    </td>
                    <td>{projectMap[s.projectId]?.code ?? '-'} &middot; {s.trade}</td>
                    <td className="text-right mono">{formatRM(s.claimAmount)}</td>
                    <td className="text-right mono text-muted">{s.retentionPct}%</td>
                    <td className="text-right mono font-bold">{formatRM(s.netPayable)}</td>
                    <td><span className={`badge ${s.status === 'Verified' || s.status === 'Paid' ? 'badge-success' : 'badge-warning'}`}>{s.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showPOModal && (
        <Modal
          title="Issue Purchase Order (PO)"
          onClose={() => setShowPOModal(false)}
          footer={<><button type="button" className="btn btn-secondary" onClick={() => setShowPOModal(false)}>Cancel</button><button type="submit" form="po-form" className="btn btn-primary">Issue PO</button></>}
        >
          <form id="po-form" className="form-grid" onSubmit={handleSavePO}>
            <div className="field">
              <label>Project</label>
              <select className="select" value={poForm.projectId || projects[0]?.id || ''} onChange={(e) => setPoForm({ ...poForm, projectId: e.target.value })}>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.code} — {p.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label>Supplier</label>
              <select className="select" value={poForm.supplierId || suppliers[0]?.id || ''} onChange={(e) => setPoForm({ ...poForm, supplierId: e.target.value })}>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div className="field full">
              <label>Scope / Items Description</label>
              <input className="input" required value={poForm.description} onChange={(e) => setPoForm({ ...poForm, description: e.target.value })} />
            </div>
            <div className="field">
              <label>Amount (RM)</label>
              <input className="input mono" type="number" step="0.01" required value={poForm.amount} onChange={(e) => setPoForm({ ...poForm, amount: e.target.value })} />
            </div>
            <div className="field">
              <label>SST (%)</label>
              <select className="select" value={poForm.sstRate} onChange={(e) => setPoForm({ ...poForm, sstRate: e.target.value })}>
                <option value="0">0% (Exempt / Goods)</option>
                <option value="6">6%</option>
                <option value="8">8% (Service Tax)</option>
              </select>
            </div>
          </form>
        </Modal>
      )}

      {showDOModal && (
        <Modal
          title="Record Delivery Order (DO) / GRN"
          onClose={() => setShowDOModal(false)}
          footer={<><button type="button" className="btn btn-secondary" onClick={() => setShowDOModal(false)}>Cancel</button><button type="submit" form="do-form" className="btn btn-primary">Verify & Save</button></>}
        >
          <form id="do-form" className="form-grid" onSubmit={handleSaveDO}>
            <div className="field">
              <label>DO Number</label>
              <input className="input mono" required placeholder="e.g. DO-YTL-60211" value={doForm.doNumber} onChange={(e) => setDoForm({ ...doForm, doNumber: e.target.value })} />
            </div>
            <div className="field">
              <label>PO Reference</label>
              <input className="input mono" placeholder="PO-2612-008" value={doForm.poNumber} onChange={(e) => setDoForm({ ...doForm, poNumber: e.target.value })} />
            </div>
            <div className="field">
              <label>Project</label>
              <select className="select" value={doForm.projectId || projects[0]?.id || ''} onChange={(e) => setDoForm({ ...doForm, projectId: e.target.value })}>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.code} — {p.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label>Supplier Name</label>
              <input className="input" required value={doForm.supplierName} onChange={(e) => setDoForm({ ...doForm, supplierName: e.target.value })} />
            </div>
            <div className="field full">
              <label>Items & Quantity Received</label>
              <input className="input" required value={doForm.itemsSummary} onChange={(e) => setDoForm({ ...doForm, itemsSummary: e.target.value })} />
            </div>
          </form>
        </Modal>
      )}

      {showClaimModal && (
        <Modal
          title="Submit Interim Progress Claim (IPC)"
          onClose={() => setShowClaimModal(false)}
          footer={<><button type="button" className="btn btn-secondary" onClick={() => setShowClaimModal(false)}>Cancel</button><button type="submit" form="claim-form" className="btn btn-primary">Submit Claim</button></>}
        >
          <form id="claim-form" className="form-grid" onSubmit={handleSaveClaim}>
            <div className="field">
              <label>Claim Number</label>
              <input className="input mono" required value={claimForm.claimNo} onChange={(e) => setClaimForm({ ...claimForm, claimNo: e.target.value })} />
            </div>
            <div className="field">
              <label>Project</label>
              <select className="select" value={claimForm.projectId || projects[0]?.id || ''} onChange={(e) => setClaimForm({ ...claimForm, projectId: e.target.value })}>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.code} — {p.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label>Cumulative Gross Work Done (RM)</label>
              <input className="input mono" type="number" required value={claimForm.grossWorkDone} onChange={(e) => setClaimForm({ ...claimForm, grossWorkDone: e.target.value })} />
            </div>
            <div className="field">
              <label>Previously Certified (RM)</label>
              <input className="input mono" type="number" required value={claimForm.previousCertified} onChange={(e) => setClaimForm({ ...claimForm, previousCertified: e.target.value })} />
            </div>
            <div className="field full">
              <label>Notes</label>
              <input className="input" value={claimForm.notes} onChange={(e) => setClaimForm({ ...claimForm, notes: e.target.value })} />
            </div>
          </form>
        </Modal>
      )}

      {showVOModal && (
        <Modal
          title="Submit Variation Order (VO)"
          onClose={() => setShowVOModal(false)}
          footer={<><button type="button" className="btn btn-secondary" onClick={() => setShowVOModal(false)}>Cancel</button><button type="submit" form="vo-form" className="btn btn-primary">Submit VO</button></>}
        >
          <form id="vo-form" className="form-grid" onSubmit={handleSaveVO}>
            <div className="field full">
              <label>Project</label>
              <select className="select" value={voForm.projectId || projects[0]?.id || ''} onChange={(e) => setVoForm({ ...voForm, projectId: e.target.value })}>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.code} — {p.name}</option>)}
              </select>
            </div>
            <div className="field full">
              <label>VO Title</label>
              <input className="input" required value={voForm.title} onChange={(e) => setVoForm({ ...voForm, title: e.target.value })} />
            </div>
            <div className="field full">
              <label>Instruction / Reason</label>
              <textarea className="textarea" required value={voForm.reason} onChange={(e) => setVoForm({ ...voForm, reason: e.target.value })} />
            </div>
            <div className="field">
              <label>Estimated Value (RM)</label>
              <input className="input mono" type="number" required value={voForm.estimatedAmount} onChange={(e) => setVoForm({ ...voForm, estimatedAmount: e.target.value })} />
            </div>
            <div className="field">
              <label>EOT Time Impact (Days)</label>
              <input className="input mono" type="number" value={voForm.timeImpactDays} onChange={(e) => setVoForm({ ...voForm, timeImpactDays: e.target.value })} />
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
