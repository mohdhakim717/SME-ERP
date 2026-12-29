import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, KeyRound, Lock, Search, ShieldCheck, UserCog, UserPlus } from 'lucide-react';
import { db } from '../db/database';
import type { UserAccount, UserRole } from '../types/erp';
import {
  ALL_ROLES,
  assignableRoles,
  hasPermission,
  PERMISSION_MATRIX,
  ROLE_INFO,
} from '../auth/permissions';
import { createUserAccount, resetUserPin } from '../auth/auth';
import { formatDate } from '../utils/format';
import { Modal } from '../components/Modal';
import { CredentialModal } from '../components/CredentialModal';

interface UsersPageProps {
  user: UserAccount;
  notify: (msg: string) => void;
}

export function UsersPage({ user, notify }: UsersPageProps) {
  const [tab, setTab] = useState<'accounts' | 'matrix'>('accounts');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [credential, setCredential] = useState<{ title: string; name: string; userId: string; pin: string } | null>(null);
  const [roleTarget, setRoleTarget] = useState<UserAccount | null>(null);
  const [newRole, setNewRole] = useState<UserRole>('Site Worker');
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({ employeeId: '', name: '', role: 'Site Worker' as UserRole });

  const users = useLiveQuery(() => db.users.toArray(), []) ?? [];
  const employees = useLiveQuery(() => db.employees.toArray(), []) ?? [];
  const assignable = assignableRoles(user.role);
  const linkedIds = new Set(users.map((u) => u.employeeId).filter(Boolean));
  const unlinkedEmployees = employees.filter((e) => e.status === 'Active' && !linkedIds.has(e.id));

  const canManage = (target: UserAccount) => target.id !== user.id && assignable.includes(target.role);
  const isLocked = (u: UserAccount) => !!u.lockedUntil && Date.parse(u.lockedUntil) > Date.now();

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const emp = employees.find((x) => x.id === createForm.employeeId);
    const name = emp?.name ?? createForm.name.trim();
    if (!name) return;
    const { account, pin } = await createUserAccount({
      name,
      role: createForm.role,
      employeeId: emp?.id,
      phone: emp?.phone,
      email: emp?.email,
      createdBy: `${user.name} (${user.userId})`,
    });
    setShowCreate(false);
    setCreateForm({ employeeId: '', name: '', role: 'Site Worker' });
    setCredential({ title: 'User ID created', name, userId: account.userId, pin });
    notify(`Created ${account.userId} (${account.role}).`);
  }

  async function handleReset(target: UserAccount) {
    const pin = await resetUserPin(target);
    setCredential({ title: 'PIN reset', name: target.name, userId: target.userId, pin });
    notify(`PIN reset for ${target.userId}.`);
  }

  async function handleToggle(target: UserAccount) {
    const next = target.status === 'Active' ? 'Suspended' : 'Active';
    await db.users.update(target.id, { status: next, failedAttempts: 0, lockedUntil: undefined });
    notify(`${target.userId} ${next === 'Active' ? 'reactivated' : 'suspended'}.`);
  }

  async function handleUnlock(target: UserAccount) {
    await db.users.update(target.id, { failedAttempts: 0, lockedUntil: undefined });
    notify(`${target.userId} unlocked.`);
  }

  async function handleRoleSave() {
    if (!roleTarget) return;
    await db.users.update(roleTarget.id, { role: newRole });
    notify(`${roleTarget.userId} is now ${newRole}.`);
    setRoleTarget(null);
  }

  const q = search.toLowerCase();
  const visible = users
    .filter((u) => roleFilter === 'all' || u.role === roleFilter)
    .filter((u) => !q || `${u.userId} ${u.name} ${u.role}`.toLowerCase().includes(q))
    .sort((a, b) => a.userId.localeCompare(b.userId));

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Users & Access</h1>
          <p className="page-subtitle">Issue User IDs, assign roles, reset PINs and suspend access</p>
        </div>
        <div className="header-actions">
          <button id="btn-create-user" type="button" className="btn btn-primary" onClick={() => setShowCreate(true)} disabled={assignable.length === 0}>
            <UserPlus size={15} /> Create User ID
          </button>
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <span className="kpi-label">Accounts</span>
          <div className="kpi-value mono">{users.length}</div>
          <div className="kpi-meta">{users.filter((u) => u.status === 'Active').length} active</div>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Awaiting first sign-in</span>
          <div className="kpi-value mono">{users.filter((u) => u.mustChangePin).length}</div>
          <div className="kpi-meta">Temporary PIN not yet changed</div>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Suspended / locked</span>
          <div className="kpi-value mono">{users.filter((u) => u.status === 'Suspended' || isLocked(u)).length}</div>
          <div className="kpi-meta">Locked after 5 wrong PINs for 5 minutes</div>
        </div>
      </div>

      <div className="tabs">
        <button type="button" className={`tab-btn ${tab === 'accounts' ? 'active' : ''}`} onClick={() => setTab('accounts')}>Accounts</button>
        <button type="button" className={`tab-btn ${tab === 'matrix' ? 'active' : ''}`} onClick={() => setTab('matrix')}>Role permissions</button>
      </div>

      {tab === 'accounts' && (
        <>
          <div className="toolbar">
            <div className="search-box">
              <Search size={15} />
              <input className="input" placeholder="Search User ID or name…" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <select className="select" style={{ width: 'auto' }} value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} aria-label="Role filter">
              <option value="all">All roles</option>
              {ALL_ROLES.map((r) => <option key={r}>{r}</option>)}
            </select>
          </div>
          <div className="card">
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>User ID</th>
                    <th>Name</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th>Last sign-in</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((u) => {
                    const manageable = canManage(u);
                    const locked = isLocked(u);
                    return (
                      <tr key={u.id}>
                        <td className="mono font-semibold">{u.userId}</td>
                        <td>
                          <div className="font-semibold">
                            {u.name} {u.id === user.id && <span className="text-muted" style={{ fontWeight: 400 }}>(you)</span>}
                          </div>
                          <div className="text-muted" style={{ fontSize: 12 }}>
                            {u.employeeId ? employees.find((e) => e.id === u.employeeId)?.empNo ?? 'Linked staff' : 'No staff record'}
                          </div>
                        </td>
                        <td>
                          <span className={`badge ${ROLE_INFO[u.role].badge}`}>{u.role}</span>
                        </td>
                        <td>
                          {u.status === 'Suspended' ? (
                            <span className="badge badge-danger">Suspended</span>
                          ) : locked ? (
                            <span className="badge badge-warning">Locked</span>
                          ) : u.mustChangePin ? (
                            <span className="badge badge-info">Pending first sign-in</span>
                          ) : (
                            <span className="badge badge-success">Active</span>
                          )}
                        </td>
                        <td className="text-muted" style={{ fontSize: 12.5 }}>{u.lastLoginAt ? formatDate(u.lastLoginAt) : 'Never'}</td>
                        <td className="text-right">
                          {manageable ? (
                            <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                              <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setRoleTarget(u); setNewRole(u.role); }} title="Change role">
                                <UserCog size={13} /> Role
                              </button>
                              <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleReset(u)} title="Reset PIN">
                                <KeyRound size={13} /> PIN
                              </button>
                              {locked && (
                                <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleUnlock(u)} title="Unlock">
                                  <Lock size={13} />
                                </button>
                              )}
                              <button
                                type="button"
                                className={`btn btn-sm ${u.status === 'Active' ? 'btn-danger' : 'btn-success'}`}
                                onClick={() => handleToggle(u)}
                              >
                                {u.status === 'Active' ? 'Suspend' : <><Check size={13} /> Activate</>}
                              </button>
                            </div>
                          ) : (
                            <span className="text-muted" style={{ fontSize: 12 }}>{u.id === user.id ? 'Use profile menu' : 'Restricted'}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {tab === 'matrix' && (
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">What each role can do</h2>
              <p className="card-desc">Enforced in the app navigation and on every action button.</p>
            </div>
          </div>
          <div className="table-wrap">
            <table className="matrix-table">
              <thead>
                <tr>
                  <th>Capability</th>
                  {ALL_ROLES.map((r) => (
                    <th key={r} className="matrix-role">{r}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {PERMISSION_MATRIX.map((row) => (
                  <tr key={row.perm}>
                    <td className="font-semibold" style={{ whiteSpace: 'nowrap' }}>{row.label}</td>
                    {ALL_ROLES.map((r) => (
                      <td key={r} className="matrix-cell">
                        {hasPermission(r, row.perm) ? <ShieldCheck size={15} className="matrix-yes" /> : <span className="matrix-no">–</span>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showCreate && (
        <Modal
          title="Create User ID"
          onClose={() => setShowCreate(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setShowCreate(false)}>Cancel</button>
              <button type="submit" form="create-user-form" className="btn btn-primary">Create & Show PIN</button>
            </>
          }
        >
          <form id="create-user-form" className="form-grid" onSubmit={handleCreate}>
            <div className="field full">
              <label htmlFor="cu-emp">Link to staff record</label>
              <select id="cu-emp" className="select" value={createForm.employeeId} onChange={(e) => setCreateForm({ ...createForm, employeeId: e.target.value })}>
                <option value="">— Not linked (e.g. external consultant) —</option>
                {unlinkedEmployees.map((e) => <option key={e.id} value={e.id}>{e.name} · {e.empNo}</option>)}
              </select>
            </div>
            {!createForm.employeeId && (
              <div className="field full">
                <label htmlFor="cu-name">Display name</label>
                <input id="cu-name" className="input" required value={createForm.name} onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })} />
              </div>
            )}
            <div className="field full">
              <label htmlFor="cu-role">Role</label>
              <select id="cu-role" className="select" value={createForm.role} onChange={(e) => setCreateForm({ ...createForm, role: e.target.value as UserRole })}>
                {assignable.map((r) => <option key={r} value={r}>{r} — {ROLE_INFO[r].summary}</option>)}
              </select>
            </div>
            <p className="full text-muted" style={{ fontSize: 12 }}>
              A sequential User ID and random 6-digit temporary PIN will be generated. The user must change the PIN on first sign-in.
            </p>
          </form>
        </Modal>
      )}

      {roleTarget && (
        <Modal
          title={`Change role — ${roleTarget.userId}`}
          onClose={() => setRoleTarget(null)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setRoleTarget(null)}>Cancel</button>
              <button type="button" className="btn btn-primary" onClick={handleRoleSave} disabled={newRole === roleTarget.role}>Save role</button>
            </>
          }
        >
          <div className="role-options">
            {assignable.map((r) => (
              <label key={r} className={`role-option ${newRole === r ? 'selected' : ''}`}>
                <input type="radio" name="role" checked={newRole === r} onChange={() => setNewRole(r)} />
                <div>
                  <div className="font-semibold">{r}</div>
                  <div className="text-muted" style={{ fontSize: 12 }}>{ROLE_INFO[r].summary}</div>
                </div>
              </label>
            ))}
          </div>
        </Modal>
      )}

      {credential && (
        <CredentialModal
          title={credential.title}
          name={credential.name}
          userId={credential.userId}
          pin={credential.pin}
          onClose={() => setCredential(null)}
        />
      )}
    </>
  );
}
