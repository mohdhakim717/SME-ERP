import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CheckCircle2, Code2, Plus, Printer, Send } from 'lucide-react';
import { db, createUuid, enqueueSync } from '../db/database';
import type { Invoice, PettyCashExpense } from '../types/erp';
import type { Permission } from '../auth/permissions';
import { buildMyInvoisPayload, compressImageFile, formatDate, formatRM, todayISO } from '../utils/format';
import { Modal } from '../components/Modal';

interface FinancePageProps {
  isOnline: boolean;
  can: (p: Permission) => boolean;
  notify: (msg: string) => void;
}

export function FinancePage({ isOnline, can, notify }: FinancePageProps) {
  const [tab, setTab] = useState<'invoices' | 'expenses'>('invoices');
  const [showInvModal, setShowInvModal] = useState(false);
  const [showExpModal, setShowExpModal] = useState(false);
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null);
  const [jsonInvoice, setJsonInvoice] = useState<Invoice | null>(null);

  const projects = useLiveQuery(() => db.projects.toArray(), []) ?? [];
  const invoices = useLiveQuery(() => db.invoices.reverse().toArray(), []) ?? [];
  const expenses = useLiveQuery(() => db.pettyCash.reverse().toArray(), []) ?? [];
  const projectMap = Object.fromEntries(projects.map((p) => [p.id, p]));

  const [invForm, setInvForm] = useState({
    docType: 'Invoice' as Invoice['docType'],
    projectId: '',
    clientName: '',
    clientTin: '',
    clientSsm: '',
    description: '',
    amount: '',
    sstApplicable: true,
    sstRate: '8',
  });

  const [expForm, setExpForm] = useState({
    projectId: '',
    category: 'Site Consumables' as PettyCashExpense['category'],
    description: '',
    amount: '',
    receiptPhoto: undefined as string | undefined,
  });

  async function handleCreateInvoice(e: React.FormEvent) {
    e.preventDefault();
    const pid = invForm.projectId || projects[0]?.id;
    if (!pid) return;
    const subtotal = Number(invForm.amount) || 0;
    const sstRate = Number(invForm.sstRate) || 8;
    const sstAmount = invForm.sstApplicable ? Math.round(subtotal * (sstRate / 100) * 100) / 100 : 0;
    const totalAmount = Math.round((subtotal + sstAmount) * 100) / 100;
    const prefix = invForm.docType === 'Quotation' ? 'QT' : invForm.docType === 'Credit Note' ? 'CN' : 'INV';
    const record: Invoice = {
      id: createUuid(),
      docType: invForm.docType,
      number: `${prefix}-2026-${String(invoices.length + 120).padStart(4, '0')}`,
      projectId: pid,
      clientName: invForm.clientName.trim(),
      clientTin: invForm.clientTin.trim() || 'C00000000000',
      clientSsm: invForm.clientSsm.trim() || '-',
      issueDate: todayISO(),
      dueDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
      lines: [
        {
          description: invForm.description.trim(),
          quantity: 1,
          unitPrice: subtotal,
          sstApplicable: invForm.sstApplicable,
        },
      ],
      sstRate,
      subtotal,
      sstAmount,
      totalAmount,
      paidAmount: 0,
      status: 'Draft',
      myInvoisStatus: 'Not Submitted',
    };
    await db.invoices.put(record);
    await enqueueSync('invoice', 'create', record.id, `${record.number} (${formatRM(totalAmount)})`, record, isOnline);
    setShowInvModal(false);
    setInvForm({ ...invForm, clientName: '', clientTin: '', clientSsm: '', description: '', amount: '' });
    notify(`Created ${record.number}.`);
  }

  async function handleSubmitMyInvois(inv: Invoice) {
    const fakeUuid = createUuid().toUpperCase().slice(0, 32);
    await db.invoices.update(inv.id, {
      myInvoisStatus: isOnline ? 'Valid' : 'Queued',
      myInvoisUuid: isOnline ? fakeUuid : undefined,
      myInvoisSubmittedAt: new Date().toISOString(),
      status: inv.status === 'Draft' ? 'Sent' : inv.status,
    });
    await enqueueSync('myInvois', 'create', inv.id, `LHDN MyInvois submission for ${inv.number}`, buildMyInvoisPayload(inv), isOnline);
    notify(
      isOnline
        ? `${inv.number} validated via simulated LHDN MyInvois sandbox (UUID ${fakeUuid.slice(0, 8)}…).`
        : `${inv.number} queued for MyInvois backend submission.`
    );
  }

  async function handleMarkPaid(inv: Invoice) {
    await db.invoices.update(inv.id, { status: 'Paid', paidAmount: inv.totalAmount });
    notify(`${inv.number} marked Paid.`);
  }

  async function handleSaveExpense(e: React.FormEvent) {
    e.preventDefault();
    const pid = expForm.projectId || projects[0]?.id;
    if (!pid) return;
    const record: PettyCashExpense = {
      id: createUuid(),
      refNo: `PC-2612-${String(expenses.length + 33).padStart(3, '0')}`,
      projectId: pid,
      date: todayISO(),
      category: expForm.category,
      description: expForm.description.trim(),
      amount: Number(expForm.amount) || 0,
      receiptPhoto: expForm.receiptPhoto,
      claimedBy: 'Current User',
      status: 'Pending',
      syncStatus: isOnline ? 'synced' : 'pending',
    };
    await db.pettyCash.put(record);
    await enqueueSync('pettyCash', 'create', record.id, `${record.refNo} (${formatRM(record.amount)})`, record, isOnline);
    setShowExpModal(false);
    setExpForm({ ...expForm, description: '', amount: '', receiptPhoto: undefined });
    notify(isOnline ? `${record.refNo} submitted.` : `${record.refNo} saved offline.`);
  }

  const totalBilled = invoices.filter((i) => i.docType === 'Invoice').reduce((s, i) => s + i.totalAmount, 0);
  const totalSST = invoices.filter((i) => i.docType === 'Invoice').reduce((s, i) => s + i.sstAmount, 0);
  const totalPetty = expenses.reduce((s, e) => s + e.amount, 0);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Phase 3 &middot; Finance, SST & LHDN MyInvois</h1>
          <p className="page-subtitle">
            Quotations, invoicing with SST calculation, LHDN MyInvois UBL 2.1 JSON payload builder & petty cash receipt capture
          </p>
        </div>
        <div className="header-actions">
          {can('finance:manage') && (
            tab === 'invoices' ? (
              <button type="button" className="btn btn-primary" onClick={() => setShowInvModal(true)}>
                <Plus size={15} /> New Quotation / Invoice
              </button>
            ) : (
              <button type="button" className="btn btn-primary" onClick={() => setShowExpModal(true)}>
                <Plus size={15} /> Log Petty Cash
              </button>
            )
          )}
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <span className="kpi-label">Total Invoiced</span>
          <div className="kpi-value mono">{formatRM(totalBilled)}</div>
          <div className="kpi-meta">{invoices.filter((i) => i.docType === 'Invoice').length} tax invoices</div>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Output SST Accrued</span>
          <div className="kpi-value mono">{formatRM(totalSST)}</div>
          <div className="kpi-meta">Service tax (8%) on taxable service lines</div>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Site Petty Cash</span>
          <div className="kpi-value mono">{formatRM(totalPetty)}</div>
          <div className="kpi-meta">{expenses.length} claims with receipt support</div>
        </div>
      </div>

      <div className="tabs">
        <button type="button" className={`tab-btn ${tab === 'invoices' ? 'active' : ''}`} onClick={() => setTab('invoices')}>
          Invoices & Quotations ({invoices.length})
        </button>
        <button type="button" className={`tab-btn ${tab === 'expenses' ? 'active' : ''}`} onClick={() => setTab('expenses')}>
          Petty Cash & Receipts ({expenses.length})
        </button>
      </div>

      {tab === 'invoices' && (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Document</th>
                  <th>Client & TIN</th>
                  <th className="text-right">Subtotal</th>
                  <th className="text-right">SST</th>
                  <th className="text-right">Total</th>
                  <th>MyInvois Status</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td>
                      <div className="mono font-semibold">{inv.number}</div>
                      <div className="text-muted" style={{ fontSize: 11.5 }}>{inv.docType} &middot; {formatDate(inv.issueDate)}</div>
                    </td>
                    <td>
                      <div className="font-semibold">{inv.clientName}</div>
                      <div className="mono text-muted" style={{ fontSize: 11.5 }}>TIN: {inv.clientTin}</div>
                    </td>
                    <td className="text-right mono">{formatRM(inv.subtotal)}</td>
                    <td className="text-right mono text-muted">{formatRM(inv.sstAmount)}</td>
                    <td className="text-right mono font-bold">{formatRM(inv.totalAmount)}</td>
                    <td>
                      <span
                        className={`badge ${
                          inv.myInvoisStatus === 'Valid'
                            ? 'badge-success'
                            : inv.myInvoisStatus === 'Queued'
                            ? 'badge-warning'
                            : 'badge-neutral'
                        }`}
                      >
                        {inv.myInvoisStatus}
                      </span>
                    </td>
                    <td className="text-right">
                      <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPreviewInvoice(inv)} title="Preview & Print">
                          <Printer size={13} />
                        </button>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setJsonInvoice(inv)} title="View LHDN UBL JSON">
                          <Code2 size={13} />
                        </button>
                        {can('finance:manage') && inv.docType === 'Invoice' && inv.myInvoisStatus !== 'Valid' && (
                          <button type="button" className="btn btn-accent btn-sm" onClick={() => handleSubmitMyInvois(inv)}>
                            <Send size={13} /> MyInvois
                          </button>
                        )}
                        {can('finance:manage') && inv.docType === 'Invoice' && inv.status !== 'Paid' && (
                          <button type="button" className="btn btn-success btn-sm" onClick={() => handleMarkPaid(inv)}>
                            <CheckCircle2 size={13} /> Paid
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'expenses' && (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Ref / Date</th>
                  <th>Project & Category</th>
                  <th>Description</th>
                  <th className="text-right">Amount</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {expenses.map((ex) => (
                  <tr key={ex.id}>
                    <td>
                      <div className="mono font-semibold">{ex.refNo}</div>
                      <div className="text-muted" style={{ fontSize: 11.5 }}>{formatDate(ex.date)}</div>
                    </td>
                    <td>
                      <div className="font-semibold">{ex.category}</div>
                      <div className="text-muted" style={{ fontSize: 12 }}>{projectMap[ex.projectId]?.code ?? '-'}</div>
                    </td>
                    <td>
                      <div>{ex.description}</div>
                      {ex.receiptPhoto && (
                        <img src={ex.receiptPhoto} alt="Receipt" style={{ width: 64, height: 42, objectFit: 'cover', borderRadius: 4, marginTop: 6, border: '1px solid var(--border)' }} />
                      )}
                    </td>
                    <td className="text-right mono font-bold">{formatRM(ex.amount)}</td>
                    <td>
                      <span className={`badge ${ex.syncStatus === 'pending' ? 'badge-warning' : ex.status === 'Approved' ? 'badge-success' : 'badge-info'}`}>
                        {ex.syncStatus === 'pending' ? 'Queued Offline' : ex.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showInvModal && (
        <Modal
          title="Create Quotation / Tax Invoice"
          onClose={() => setShowInvModal(false)}
          footer={<><button type="button" className="btn btn-secondary" onClick={() => setShowInvModal(false)}>Cancel</button><button type="submit" form="inv-form" className="btn btn-primary">Save Document</button></>}
        >
          <form id="inv-form" className="form-grid" onSubmit={handleCreateInvoice}>
            <div className="field">
              <label>Document Type</label>
              <select className="select" value={invForm.docType} onChange={(e) => setInvForm({ ...invForm, docType: e.target.value as Invoice['docType'] })}>
                <option>Invoice</option><option>Quotation</option><option>Credit Note</option>
              </select>
            </div>
            <div className="field">
              <label>Project</label>
              <select className="select" value={invForm.projectId || projects[0]?.id || ''} onChange={(e) => setInvForm({ ...invForm, projectId: e.target.value })}>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.code} — {p.name}</option>)}
              </select>
            </div>
            <div className="field full">
              <label>Client Name</label>
              <input className="input" required value={invForm.clientName} onChange={(e) => setInvForm({ ...invForm, clientName: e.target.value })} />
            </div>
            <div className="field">
              <label>Client LHDN TIN</label>
              <input className="input mono" placeholder="C12345678900" value={invForm.clientTin} onChange={(e) => setInvForm({ ...invForm, clientTin: e.target.value })} />
            </div>
            <div className="field">
              <label>Client SSM / BRN</label>
              <input className="input mono" placeholder="202001012345" value={invForm.clientSsm} onChange={(e) => setInvForm({ ...invForm, clientSsm: e.target.value })} />
            </div>
            <div className="field full">
              <label>Line Item Description</label>
              <input className="input" required value={invForm.description} onChange={(e) => setInvForm({ ...invForm, description: e.target.value })} />
            </div>
            <div className="field">
              <label>Amount (RM)</label>
              <input className="input mono" type="number" step="0.01" required value={invForm.amount} onChange={(e) => setInvForm({ ...invForm, amount: e.target.value })} />
            </div>
            <div className="field">
              <label>SST Tax Rate</label>
              <select className="select" value={invForm.sstApplicable ? invForm.sstRate : '0'} onChange={(e) => setInvForm({ ...invForm, sstApplicable: e.target.value !== '0', sstRate: e.target.value === '0' ? '8' : e.target.value })}>
                <option value="8">8% Service Tax</option>
                <option value="6">6% Service Tax</option>
                <option value="0">0% Exempt (Construction Work)</option>
              </select>
            </div>
          </form>
        </Modal>
      )}

      {showExpModal && (
        <Modal
          title="Log Petty Cash Expense"
          onClose={() => setShowExpModal(false)}
          footer={<><button type="button" className="btn btn-secondary" onClick={() => setShowExpModal(false)}>Cancel</button><button type="submit" form="exp-form" className="btn btn-primary">Submit Claim</button></>}
        >
          <form id="exp-form" className="form-grid" onSubmit={handleSaveExpense}>
            <div className="field">
              <label>Project</label>
              <select className="select" value={expForm.projectId || projects[0]?.id || ''} onChange={(e) => setExpForm({ ...expForm, projectId: e.target.value })}>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.code} — {p.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label>Category</label>
              <select className="select" value={expForm.category} onChange={(e) => setExpForm({ ...expForm, category: e.target.value as PettyCashExpense['category'] })}>
                <option>Petrol / Toll</option><option>Site Consumables</option><option>Hardware</option><option>Meals</option><option>Permit / Fee</option>
              </select>
            </div>
            <div className="field full">
              <label>Description</label>
              <input className="input" required value={expForm.description} onChange={(e) => setExpForm({ ...expForm, description: e.target.value })} />
            </div>
            <div className="field">
              <label>Amount (RM)</label>
              <input className="input mono" type="number" step="0.01" required value={expForm.amount} onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })} />
            </div>
            <div className="field">
              <label>Receipt Photo</label>
              <input
                className="input"
                type="file"
                accept="image/*"
                capture="environment"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    const data = await compressImageFile(f, 1024, 0.7);
                    setExpForm((prev) => ({ ...prev, receiptPhoto: data }));
                  }
                }}
              />
            </div>
          </form>
        </Modal>
      )}

      {previewInvoice && (
        <Modal
          title={`${previewInvoice.docType} Preview — ${previewInvoice.number}`}
          onClose={() => setPreviewInvoice(null)}
          large
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setPreviewInvoice(null)}>Close</button>
              <button type="button" className="btn btn-primary" onClick={() => window.print()}>
                <Printer size={15} /> Print / Save PDF
              </button>
            </>
          }
        >
          <div className="doc-preview">
            <div className="doc-header">
              <div>
                <h3 style={{ fontSize: 18 }}>BinaCore Construction Sdn Bhd</h3>
                <div className="text-muted" style={{ fontSize: 12 }}>
                  SSM: 201801024680 &middot; TIN: C25849102030 &middot; CIDB G5<br />
                  No. 18, Jalan Teknologi 3/6, Seksyen 22, 40400 Shah Alam, Selangor
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--brand)' }}>{previewInvoice.docType.toUpperCase()}</div>
                <div className="mono font-semibold">{previewInvoice.number}</div>
                <div className="text-muted" style={{ fontSize: 12 }}>Date: {formatDate(previewInvoice.issueDate)}</div>
              </div>
            </div>
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Bill To</div>
              <div className="font-bold">{previewInvoice.clientName}</div>
              <div className="mono text-muted" style={{ fontSize: 12 }}>TIN: {previewInvoice.clientTin} &middot; SSM/BRN: {previewInvoice.clientSsm}</div>
            </div>
            <table>
              <thead>
                <tr>
                  <th>Description</th>
                  <th className="text-right">Qty</th>
                  <th className="text-right">Unit Price</th>
                  <th className="text-right">SST</th>
                  <th className="text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {previewInvoice.lines.map((line, i) => (
                  <tr key={i}>
                    <td>{line.description}</td>
                    <td className="text-right mono">{line.quantity}</td>
                    <td className="text-right mono">{formatRM(line.unitPrice)}</td>
                    <td className="text-right mono">{line.sstApplicable ? `${previewInvoice.sstRate}%` : 'Exempt'}</td>
                    <td className="text-right mono">{formatRM(line.quantity * line.unitPrice)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ marginLeft: 'auto', minWidth: 240, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Subtotal</span><span className="mono">{formatRM(previewInvoice.subtotal)}</span></div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>SST ({previewInvoice.sstRate}%)</span><span className="mono">{formatRM(previewInvoice.sstAmount)}</span></div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: 16, borderTop: '2px solid var(--brand)', paddingTop: 6 }}>
                <span>Total (MYR)</span><span className="mono">{formatRM(previewInvoice.totalAmount)}</span>
              </div>
            </div>
            {previewInvoice.myInvoisUuid && (
              <div style={{ fontSize: 11.5, color: 'var(--success)', background: 'var(--success-bg)', padding: '8px 12px', borderRadius: 6 }}>
                LHDN MyInvois Validated UUID: <span className="mono">{previewInvoice.myInvoisUuid}</span>
              </div>
            )}
          </div>
        </Modal>
      )}

      {jsonInvoice && (
        <Modal
          title={`LHDN MyInvois UBL 2.1 JSON — ${jsonInvoice.number}`}
          onClose={() => setJsonInvoice(null)}
          large
          footer={<button type="button" className="btn btn-primary" onClick={() => setJsonInvoice(null)}>Close</button>}
        >
          <p className="text-secondary" style={{ fontSize: 12.5 }}>
            Generated client-side for preview. In production, the backend digitally signs (XAdES/RSA) and submits this payload to LHDN MyInvois API.
          </p>
          <pre className="code-block">{JSON.stringify(buildMyInvoisPayload(jsonInvoice), null, 2)}</pre>
        </Modal>
      )}
    </>
  );
}
