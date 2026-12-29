import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Camera,
  Check,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { db, createUuid, enqueueSync } from '../db/database';
import type { Project, PurchaseRequest, SiteDiary, UserAccount } from '../types/erp';
import type { Permission } from '../auth/permissions';
import { compressImageFile, formatDate, formatRM, todayISO } from '../utils/format';
import { Modal } from '../components/Modal';

interface SiteOpsPageProps {
  isOnline: boolean;
  user: UserAccount;
  can: (p: Permission) => boolean;
  notify: (msg: string) => void;
}

export function SiteOpsPage({ isOnline, user, can, notify }: SiteOpsPageProps) {
  const [tab, setTab] = useState<'projects' | 'diary' | 'pr' | 'stock'>('projects');
  const [search, setSearch] = useState('');
  const [showProjectModal, setShowProjectModal] = useState(false);
  const [showDiaryModal, setShowDiaryModal] = useState(false);
  const [showPRModal, setShowPRModal] = useState(false);

  const projects = useLiveQuery(() => db.projects.toArray(), []) ?? [];
  const diaries = useLiveQuery(() => db.siteDiaries.reverse().toArray(), []) ?? [];
  const prs = useLiveQuery(() => db.purchaseRequests.reverse().toArray(), []) ?? [];
  const stock = useLiveQuery(() => db.materialStock.toArray(), []) ?? [];

  // Project form state
  const [projForm, setProjForm] = useState({
    code: `BC-2027-0${Math.floor(Math.random() * 9 + 1)}`,
    name: '',
    client: '',
    location: '',
    state: 'Selangor',
    cidbGrade: 'G4 (B, CE)',
    contractValue: '',
    retentionRate: '5',
    startDate: todayISO(),
    endDate: '2027-12-31',
    siteManager: 'Ir. Ahmad Faiz',
  });

  // Diary form state
  const [diaryForm, setDiaryForm] = useState({
    projectId: '',
    date: todayISO(),
    weather: 'Sunny' as SiteDiary['weather'],
    manpowerCount: '18',
    machinery: '',
    workSummary: '',
    issues: '',
    photos: [] as string[],
  });

  // PR form state
  const [prForm, setPrForm] = useState({
    projectId: '',
    itemDescription: '',
    category: 'Materials' as PurchaseRequest['category'],
    quantity: '1',
    unit: 'lot',
    estimatedCost: '',
    urgency: 'Normal' as PurchaseRequest['urgency'],
    requiredDate: todayISO(),
  });

  async function handleSaveProject(e: React.FormEvent) {
    e.preventDefault();
    const record: Project = {
      id: createUuid(),
      code: projForm.code.trim(),
      name: projForm.name.trim(),
      client: projForm.client.trim(),
      location: projForm.location.trim(),
      state: projForm.state,
      cidbGrade: projForm.cidbGrade,
      contractValue: Number(projForm.contractValue) || 0,
      retentionRate: Number(projForm.retentionRate) || 5,
      startDate: projForm.startDate,
      endDate: projForm.endDate,
      progressPct: 0,
      status: 'Active',
      siteManager: projForm.siteManager,
      updatedAt: new Date().toISOString(),
      version: 1,
    };
    await db.projects.put(record);
    await enqueueSync('project', 'create', record.id, `Project ${record.code}: ${record.name}`, record, isOnline);
    setShowProjectModal(false);
    setProjForm({ ...projForm, name: '', client: '', location: '', contractValue: '' });
    notify(isOnline ? 'Project created & synced.' : 'Project saved offline — queued for sync.');
  }

  async function handleDiaryPhotos(files: FileList | null) {
    if (!files) return;
    const compressed: string[] = [];
    for (const file of Array.from(files).slice(0, 4)) {
      const dataUrl = await compressImageFile(file);
      compressed.push(dataUrl);
    }
    setDiaryForm((prev) => ({ ...prev, photos: [...prev.photos, ...compressed].slice(0, 4) }));
  }

  async function handleSaveDiary(e: React.FormEvent) {
    e.preventDefault();
    const pid = diaryForm.projectId || projects[0]?.id;
    if (!pid) return;
    const record: SiteDiary = {
      id: createUuid(),
      projectId: pid,
      date: diaryForm.date,
      weather: diaryForm.weather,
      manpowerCount: Number(diaryForm.manpowerCount) || 0,
      machinery: diaryForm.machinery.trim() || 'None',
      workSummary: diaryForm.workSummary.trim(),
      issues: diaryForm.issues.trim() || 'None',
      photos: diaryForm.photos,
      recordedBy: user.name,
      syncStatus: isOnline ? 'synced' : 'pending',
      createdAt: new Date().toISOString(),
    };
    await db.siteDiaries.put(record);
    await enqueueSync('siteDiary', 'create', record.id, `Site Diary (${record.date})`, record, isOnline);
    setShowDiaryModal(false);
    setDiaryForm({ ...diaryForm, machinery: '', workSummary: '', issues: '', photos: [] });
    notify(isOnline ? 'Site diary recorded & synced.' : 'Site diary saved offline — queued for sync.');
  }

  async function handleSavePR(e: React.FormEvent) {
    e.preventDefault();
    const pid = prForm.projectId || projects[0]?.id;
    if (!pid) return;
    const record: PurchaseRequest = {
      id: createUuid(),
      prNumber: `PR-2612-${String(prs.length + 17).padStart(3, '0')}`,
      projectId: pid,
      itemDescription: prForm.itemDescription.trim(),
      category: prForm.category,
      quantity: Number(prForm.quantity) || 1,
      unit: prForm.unit.trim() || 'lot',
      estimatedCost: Number(prForm.estimatedCost) || 0,
      urgency: prForm.urgency,
      requiredDate: prForm.requiredDate,
      requestedBy: user.name,
      status: 'Pending',
      syncStatus: isOnline ? 'synced' : 'pending',
      createdAt: new Date().toISOString(),
    };
    await db.purchaseRequests.put(record);
    await enqueueSync('purchaseRequest', 'create', record.id, `${record.prNumber}: ${record.itemDescription}`, record, isOnline);
    setShowPRModal(false);
    setPrForm({ ...prForm, itemDescription: '', estimatedCost: '' });
    notify(isOnline ? `${record.prNumber} submitted.` : `${record.prNumber} queued offline.`);
  }

  async function handlePRStatus(pr: PurchaseRequest, status: PurchaseRequest['status']) {
    await db.purchaseRequests.update(pr.id, { status });
    await enqueueSync('purchaseRequest', 'update', pr.id, `${pr.prNumber} marked ${status}`, { id: pr.id, status }, isOnline);
    notify(`${pr.prNumber} marked ${status}.`);
  }

  async function handleStockDelta(id: string, delta: number) {
    const item = await db.materialStock.get(id);
    if (!item) return;
    const nextQty = Math.max(0, Math.round((item.quantity + delta) * 100) / 100);
    await db.materialStock.update(id, { quantity: nextQty, lastUpdated: todayISO() });
    notify(`Updated ${item.sku} stock to ${nextQty} ${item.unit}.`);
  }

  const q = search.toLowerCase();
  const projectMap = Object.fromEntries(projects.map((p) => [p.id, p]));

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Phase 1 &middot; Core Site & Project Ops</h1>
          <p className="page-subtitle">Projects, offline daily site diary with compressed photos, PR approvals & store log</p>
        </div>
        <div className="header-actions">
          {tab === 'projects' && can('project:manage') && (
            <button type="button" className="btn btn-primary" onClick={() => setShowProjectModal(true)}>
              <Plus size={15} /> New Project
            </button>
          )}
          {tab === 'diary' && can('diary:create') && (
            <button type="button" className="btn btn-primary" onClick={() => setShowDiaryModal(true)}>
              <Plus size={15} /> Log Site Diary
            </button>
          )}
          {tab === 'pr' && can('pr:create') && (
            <button type="button" className="btn btn-primary" onClick={() => setShowPRModal(true)}>
              <Plus size={15} /> New Purchase Request
            </button>
          )}
        </div>
      </div>

      <div className="tabs">
        <button type="button" className={`tab-btn ${tab === 'projects' ? 'active' : ''}`} onClick={() => setTab('projects')}>
          Projects ({projects.length})
        </button>
        <button type="button" className={`tab-btn ${tab === 'diary' ? 'active' : ''}`} onClick={() => setTab('diary')}>
          Site Diary ({diaries.length})
        </button>
        <button type="button" className={`tab-btn ${tab === 'pr' ? 'active' : ''}`} onClick={() => setTab('pr')}>
          Purchase Requests ({prs.length})
        </button>
        <button type="button" className={`tab-btn ${tab === 'stock' ? 'active' : ''}`} onClick={() => setTab('stock')}>
          Store & Materials ({stock.length})
        </button>
      </div>

      <div className="toolbar">
        <div className="search-box">
          <Search size={15} />
          <input
            className="input"
            placeholder="Search records..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {tab === 'projects' && (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Code / Project</th>
                  <th>Client & Location</th>
                  <th>CIDB Grade</th>
                  <th className="text-right">Contract Value</th>
                  <th>Progress</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {projects
                  .filter((p) => !q || `${p.code} ${p.name} ${p.client} ${p.state}`.toLowerCase().includes(q))
                  .map((p) => (
                    <tr key={p.id}>
                      <td>
                        <div className="font-semibold">{p.name}</div>
                        <div className="mono text-muted" style={{ fontSize: 11.5 }}>{p.code} &middot; {p.siteManager}</div>
                      </td>
                      <td>
                        <div>{p.client}</div>
                        <div className="text-muted" style={{ fontSize: 12 }}>{p.location}, {p.state}</div>
                      </td>
                      <td><span className="badge badge-neutral">{p.cidbGrade}</span></td>
                      <td className="text-right mono font-semibold">{formatRM(p.contractValue)}</td>
                      <td style={{ minWidth: 140 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div className="progress-track">
                            <div
                              className={`progress-fill ${p.progressPct === 100 ? 'success' : ''}`}
                              style={{ width: `${p.progressPct}%` }}
                            />
                          </div>
                          <span className="mono" style={{ fontSize: 12 }}>{p.progressPct}%</span>
                        </div>
                      </td>
                      <td>
                        <span className={`badge ${p.status === 'Active' ? 'badge-success' : p.status === 'DLP' ? 'badge-info' : 'badge-neutral'}`}>
                          {p.status}
                        </span>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'diary' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {diaries
            .filter((d) => !q || `${d.workSummary} ${d.issues} ${projectMap[d.projectId]?.name ?? ''}`.toLowerCase().includes(q))
            .map((d) => {
              const proj = projectMap[d.projectId];
              return (
                <article key={d.id} className="card">
                  <div className="card-header">
                    <div>
                      <h3 className="card-title">{proj?.name ?? 'Unknown Project'}</h3>
                      <p className="card-desc">
                        {formatDate(d.date)} &middot; Weather: {d.weather} &middot; Manpower: {d.manpowerCount} &middot; By {d.recordedBy}
                      </p>
                    </div>
                    <span className={`badge ${d.syncStatus === 'synced' ? 'badge-success' : 'badge-warning'}`}>
                      {d.syncStatus === 'synced' ? 'Synced' : 'Pending Sync'}
                    </span>
                  </div>
                  <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div><strong>Work Done:</strong> {d.workSummary}</div>
                    <div className="text-secondary"><strong>Machinery:</strong> {d.machinery}</div>
                    <div className="text-secondary"><strong>Issues / Delays:</strong> {d.issues}</div>
                    {d.photos.length > 0 && (
                      <div className="photo-grid">
                        {d.photos.map((src, i) => (
                          <img key={i} src={src} alt={`Site progress ${i + 1}`} className="photo-thumb" />
                        ))}
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
        </div>
      )}

      {tab === 'pr' && (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>PR No.</th>
                  <th>Project / Item</th>
                  <th>Qty</th>
                  <th className="text-right">Est. Cost</th>
                  <th>Status</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {prs
                  .filter((p) => !q || `${p.prNumber} ${p.itemDescription}`.toLowerCase().includes(q))
                  .map((pr) => (
                    <tr key={pr.id}>
                      <td>
                        <div className="mono font-semibold">{pr.prNumber}</div>
                        <div className="text-muted" style={{ fontSize: 11.5 }}>{formatDate(pr.requiredDate)}</div>
                      </td>
                      <td>
                        <div className="font-semibold">{pr.itemDescription}</div>
                        <div className="text-muted" style={{ fontSize: 12 }}>
                          {projectMap[pr.projectId]?.code ?? '-'} &middot; {pr.category} &middot; {pr.urgency}
                        </div>
                      </td>
                      <td className="mono">{pr.quantity} {pr.unit}</td>
                      <td className="text-right mono font-semibold">{formatRM(pr.estimatedCost)}</td>
                      <td>
                        <span
                          className={`badge ${
                            pr.status === 'Approved' ? 'badge-success' : pr.status === 'Rejected' ? 'badge-danger' : 'badge-warning'
                          }`}
                        >
                          {pr.status}
                        </span>
                      </td>
                      <td className="text-right">
                        {pr.status === 'Pending' && can('pr:approve') ? (
                          <div style={{ display: 'inline-flex', gap: 6 }}>
                            <button type="button" className="btn btn-success btn-sm" onClick={() => handlePRStatus(pr, 'Approved')}>
                              <Check size={13} /> Approve
                            </button>
                            <button type="button" className="btn btn-danger btn-sm" onClick={() => handlePRStatus(pr, 'Rejected')}>
                              <X size={13} /> Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-muted" style={{ fontSize: 12 }}>
                            {pr.syncStatus === 'pending' ? 'Queued offline' : 'Recorded'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'stock' && (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>SKU / Material</th>
                  <th>Site Store</th>
                  <th className="text-right">On Hand</th>
                  <th className="text-right">Min Level</th>
                  <th className="text-right">Unit Cost</th>
                  <th className="text-right">Quick Adjust</th>
                </tr>
              </thead>
              <tbody>
                {stock
                  .filter((s) => !q || `${s.sku} ${s.name} ${s.category}`.toLowerCase().includes(q))
                  .map((s) => {
                    const low = s.quantity <= s.minLevel;
                    return (
                      <tr key={s.id}>
                        <td>
                          <div className="font-semibold">{s.name}</div>
                          <div className="mono text-muted" style={{ fontSize: 11.5 }}>{s.sku} &middot; {s.category}</div>
                        </td>
                        <td>{projectMap[s.projectId]?.code ?? 'Central'}</td>
                        <td className="text-right mono font-bold">
                          <span className={`badge ${low ? 'badge-danger' : 'badge-success'}`}>
                            {s.quantity} {s.unit}
                          </span>
                        </td>
                        <td className="text-right mono text-muted">{s.minLevel} {s.unit}</td>
                        <td className="text-right mono">{formatRM(s.unitCost)}</td>
                        <td className="text-right">
                          {can('stock:adjust') ? (
                            <div style={{ display: 'inline-flex', gap: 6 }}>
                              <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleStockDelta(s.id, -1)}>
                                -1
                              </button>
                              <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleStockDelta(s.id, 10)}>
                                +10
                              </button>
                            </div>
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

      {showProjectModal && (
        <Modal
          title="Register New Project"
          onClose={() => setShowProjectModal(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setShowProjectModal(false)}>Cancel</button>
              <button type="submit" form="proj-form" className="btn btn-primary">Save Project</button>
            </>
          }
        >
          <form id="proj-form" className="form-grid" onSubmit={handleSaveProject}>
            <div className="field">
              <label>Project Code</label>
              <input className="input mono" required value={projForm.code} onChange={(e) => setProjForm({ ...projForm, code: e.target.value })} />
            </div>
            <div className="field">
              <label>CIDB Grade / Category</label>
              <input className="input" required value={projForm.cidbGrade} onChange={(e) => setProjForm({ ...projForm, cidbGrade: e.target.value })} />
            </div>
            <div className="field full">
              <label>Project Title</label>
              <input className="input" required placeholder="e.g. Subang Jaya Warehouse Extension" value={projForm.name} onChange={(e) => setProjForm({ ...projForm, name: e.target.value })} />
            </div>
            <div className="field full">
              <label>Client Name</label>
              <input className="input" required value={projForm.client} onChange={(e) => setProjForm({ ...projForm, client: e.target.value })} />
            </div>
            <div className="field">
              <label>Site Location</label>
              <input className="input" required value={projForm.location} onChange={(e) => setProjForm({ ...projForm, location: e.target.value })} />
            </div>
            <div className="field">
              <label>State</label>
              <select className="select" value={projForm.state} onChange={(e) => setProjForm({ ...projForm, state: e.target.value })}>
                <option>Selangor</option><option>Kuala Lumpur</option><option>Johor</option>
                <option>Pulau Pinang</option><option>Perak</option><option>Pahang</option>
                <option>Sabah</option><option>Sarawak</option>
              </select>
            </div>
            <div className="field">
              <label>Contract Value (RM)</label>
              <input className="input mono" type="number" required min="1" value={projForm.contractValue} onChange={(e) => setProjForm({ ...projForm, contractValue: e.target.value })} />
            </div>
            <div className="field">
              <label>Retention Rate (%)</label>
              <input className="input mono" type="number" value={projForm.retentionRate} onChange={(e) => setProjForm({ ...projForm, retentionRate: e.target.value })} />
            </div>
          </form>
        </Modal>
      )}

      {showDiaryModal && (
        <Modal
          title="Log Daily Site Diary (Offline-Ready)"
          onClose={() => setShowDiaryModal(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setShowDiaryModal(false)}>Cancel</button>
              <button type="submit" form="diary-form" className="btn btn-primary">Save Site Diary</button>
            </>
          }
        >
          <form id="diary-form" className="form-grid" onSubmit={handleSaveDiary}>
            <div className="field full">
              <label>Project / Site</label>
              <select className="select" value={diaryForm.projectId || projects[0]?.id || ''} onChange={(e) => setDiaryForm({ ...diaryForm, projectId: e.target.value })}>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Date</label>
              <input className="input" type="date" required value={diaryForm.date} onChange={(e) => setDiaryForm({ ...diaryForm, date: e.target.value })} />
            </div>
            <div className="field">
              <label>Weather</label>
              <select className="select" value={diaryForm.weather} onChange={(e) => setDiaryForm({ ...diaryForm, weather: e.target.value as SiteDiary['weather'] })}>
                <option>Sunny</option><option>Cloudy</option><option>Light Rain</option><option>Heavy Rain</option>
              </select>
            </div>
            <div className="field">
              <label>Manpower Count</label>
              <input className="input mono" type="number" min="0" required value={diaryForm.manpowerCount} onChange={(e) => setDiaryForm({ ...diaryForm, manpowerCount: e.target.value })} />
            </div>
            <div className="field">
              <label>Machinery On Site</label>
              <input className="input" placeholder="e.g. 1x Excavator, 1x Crane" value={diaryForm.machinery} onChange={(e) => setDiaryForm({ ...diaryForm, machinery: e.target.value })} />
            </div>
            <div className="field full">
              <label>Work Done Summary</label>
              <textarea className="textarea" required placeholder="Describe activities completed today..." value={diaryForm.workSummary} onChange={(e) => setDiaryForm({ ...diaryForm, workSummary: e.target.value })} />
            </div>
            <div className="field full">
              <label>Issues / Safety / Delays</label>
              <input className="input" placeholder="Optional" value={diaryForm.issues} onChange={(e) => setDiaryForm({ ...diaryForm, issues: e.target.value })} />
            </div>
            <div className="field full">
              <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Camera size={14} /> Site Photos (auto-compressed client-side for offline storage)
              </label>
              <input className="input" type="file" accept="image/*" capture="environment" multiple onChange={(e) => handleDiaryPhotos(e.target.files)} />
              {diaryForm.photos.length > 0 && (
                <div className="photo-grid">
                  {diaryForm.photos.map((src, i) => (
                    <img key={i} src={src} alt={`Upload preview ${i + 1}`} className="photo-thumb" />
                  ))}
                </div>
              )}
            </div>
          </form>
        </Modal>
      )}

      {showPRModal && (
        <Modal
          title="New Purchase Request (PR)"
          onClose={() => setShowPRModal(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setShowPRModal(false)}>Cancel</button>
              <button type="submit" form="pr-form" className="btn btn-primary">Submit PR</button>
            </>
          }
        >
          <form id="pr-form" className="form-grid" onSubmit={handleSavePR}>
            <div className="field full">
              <label>Project / Site</label>
              <select className="select" value={prForm.projectId || projects[0]?.id || ''} onChange={(e) => setPrForm({ ...prForm, projectId: e.target.value })}>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
                ))}
              </select>
            </div>
            <div className="field full">
              <label>Item / Material Description</label>
              <input className="input" required placeholder="e.g. Plywood Formwork 18mm Film Faced" value={prForm.itemDescription} onChange={(e) => setPrForm({ ...prForm, itemDescription: e.target.value })} />
            </div>
            <div className="field">
              <label>Category</label>
              <select className="select" value={prForm.category} onChange={(e) => setPrForm({ ...prForm, category: e.target.value as PurchaseRequest['category'] })}>
                <option>Materials</option><option>Equipment Rental</option><option>Subcon</option><option>Safety PPE</option><option>Fuel</option>
              </select>
            </div>
            <div className="field">
              <label>Urgency</label>
              <select className="select" value={prForm.urgency} onChange={(e) => setPrForm({ ...prForm, urgency: e.target.value as PurchaseRequest['urgency'] })}>
                <option>Normal</option><option>Urgent</option>
              </select>
            </div>
            <div className="field">
              <label>Quantity</label>
              <input className="input mono" type="number" min="1" required value={prForm.quantity} onChange={(e) => setPrForm({ ...prForm, quantity: e.target.value })} />
            </div>
            <div className="field">
              <label>Unit</label>
              <input className="input" required value={prForm.unit} onChange={(e) => setPrForm({ ...prForm, unit: e.target.value })} />
            </div>
            <div className="field">
              <label>Estimated Cost (RM)</label>
              <input className="input mono" type="number" min="0" step="0.01" required value={prForm.estimatedCost} onChange={(e) => setPrForm({ ...prForm, estimatedCost: e.target.value })} />
            </div>
            <div className="field">
              <label>Required Date</label>
              <input className="input" type="date" required value={prForm.requiredDate} onChange={(e) => setPrForm({ ...prForm, requiredDate: e.target.value })} />
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
