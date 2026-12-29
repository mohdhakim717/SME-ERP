import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, Download, KeyRound, Plus, Printer, Search, UserMinus, UserPlus, X } from 'lucide-react';
import { db, createUuid } from '../db/database';
import type { Employee, LeaveRequest, PayrollRecord, UserAccount, UserRole } from '../types/erp';
import { assignableRoles, ROLE_INFO, type Permission } from '../auth/permissions';
import { createUserAccount, nextUserId } from '../auth/auth';
import { exportToCSV, formatDate, formatDuration, formatRM, todayISO } from '../utils/format';
import { attendanceWorkedHours } from '../utils/attendance';
import { Modal } from '../components/Modal';
import { CredentialModal } from '../components/CredentialModal';
import { GeofenceBadge } from './CheckInPage';

interface HRPayrollPageProps {
  user: UserAccount;
  can: (p: Permission) => boolean;
  notify: (msg: string) => void;
}

type Tab = 'staff' | 'attendance' | 'leave' | 'payroll';

const DEPARTMENTS: Employee['department'][] = ['Site Ops', 'QS & Tender', 'Procurement', 'Accounts', 'HR & Admin', 'Management'];

const EMPTY_STAFF = {
  name: '',
  icNo: '',
  phone: '',
  email: '',
  role: '',
  department: 'Site Ops' as Employee['department'],
  projectId: '',
  joinDate: todayISO(),
  basicSalary: '',
  allowance: '0',
  epfNo: '',
  socsoNo: '',
  taxStatus: 'Single' as Employee['taxStatus'],
  children: '0',
  createLogin: true,
  systemRole: 'Site Worker' as UserRole,
};

export function HRPayrollPage({ user, can, notify }: HRPayrollPageProps) {
  const [tab, setTab] = useState<Tab>('staff');
  const [selectedPayslip, setSelectedPayslip] = useState<PayrollRecord | null>(null);
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [showStaffModal, setShowStaffModal] = useState(false);
  const [credential, setCredential] = useState<{ name: string; userId: string; pin: string } | null>(null);
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [attDate, setAttDate] = useState(todayISO());
  const [staffForm, setStaffForm] = useState(EMPTY_STAFF);
  const [staffError, setStaffError] = useState('');
  const [previewUserId, setPreviewUserId] = useState('');

  const projects = useLiveQuery(() => db.projects.toArray(), []) ?? [];
  const employees = useLiveQuery(() => db.employees.toArray(), []) ?? [];
  const users = useLiveQuery(() => db.users.toArray(), []) ?? [];
  const attendance = useLiveQuery(() => db.attendance.where('date').equals(attDate).toArray(), [attDate]) ?? [];
  const leaves = useLiveQuery(() => db.leaveRequests.reverse().toArray(), []) ?? [];
  const payroll = useLiveQuery(() => db.payroll.toArray(), []) ?? [];
  const projectMap = Object.fromEntries(projects.map((p) => [p.id, p]));
  const userByEmployee = Object.fromEntries(users.filter((u) => u.employeeId).map((u) => [u.employeeId!, u]));
  const roleOptions = assignableRoles(user.role);
  const canCreateLogin = can('users:manage') && roleOptions.length > 0;

  const [leaveForm, setLeaveForm] = useState({
    employeeId: '',
    leaveType: 'Annual' as LeaveRequest['leaveType'],
    startDate: todayISO(),
    endDate: todayISO(),
    days: '1',
    reason: '',
  });

  const tabs: { id: Tab; label: string; show: boolean }[] = [
    { id: 'staff', label: `Staff (${employees.length})`, show: true },
    { id: 'attendance', label: 'Attendance', show: true },
    { id: 'leave', label: `Leave (${leaves.length})`, show: true },
    { id: 'payroll', label: `Payroll (${payroll.length})`, show: can('hr:payroll') },
  ];

  async function openStaffModal() {
    setStaffForm({ ...EMPTY_STAFF, joinDate: todayISO(), createLogin: canCreateLogin });
    setStaffError('');
    setPreviewUserId(await nextUserId());
    setShowStaffModal(true);
  }

  async function handleSaveStaff(e: React.FormEvent) {
    e.preventDefault();
    const ic = staffForm.icNo.trim();
    if (!/^\d{6}-\d{2}-\d{4}$/.test(ic)) {
      setStaffError('IC number must follow the MyKad format 900101-14-5678.');
      return;
    }
    if (employees.some((x) => x.icNo === ic)) {
      setStaffError('A staff record with this IC number already exists.');
      return;
    }
    if (!/^0\d{1,2}-?\d{3,4}\s?\d{4}$/.test(staffForm.phone.trim())) {
      setStaffError('Enter a valid Malaysian phone number, e.g. 012-345 6789.');
      return;
    }
    const maxNo = employees.reduce((m, x) => Math.max(m, Number(x.empNo.replace(/\D/g, '')) || 0), 0);
    const emp: Employee = {
      id: createUuid(),
      empNo: `EMP-${String(maxNo + 1).padStart(3, '0')}`,
      name: staffForm.name.trim(),
      icNo: ic,
      role: staffForm.role.trim(),
      department: staffForm.department,
      projectId: staffForm.projectId || undefined,
      basicSalary: Number(staffForm.basicSalary) || 0,
      allowance: Number(staffForm.allowance) || 0,
      epfNo: staffForm.epfNo.trim(),
      socsoNo: staffForm.socsoNo.trim() || ic.replace(/-/g, ''),
      taxStatus: staffForm.taxStatus,
      children: Number(staffForm.children) || 0,
      phone: staffForm.phone.trim(),
      email: staffForm.email.trim() || undefined,
      joinDate: staffForm.joinDate,
      status: 'Active',
    };
    await db.employees.add(emp);

    if (staffForm.createLogin && canCreateLogin) {
      const { account, pin } = await createUserAccount({
        name: emp.name,
        role: staffForm.systemRole,
        employeeId: emp.id,
        phone: emp.phone,
        email: emp.email,
        createdBy: `${user.name} (${user.userId})`,
      });
      setCredential({ name: emp.name, userId: account.userId, pin });
    }
    setShowStaffModal(false);
    notify(`${emp.name} onboarded as ${emp.empNo}.`);
  }

  async function handleCreateLoginFor(emp: Employee) {
    const role: UserRole = roleOptions.includes('Site Worker') ? 'Site Worker' : roleOptions[0];
    const { account, pin } = await createUserAccount({
      name: emp.name,
      role,
      employeeId: emp.id,
      phone: emp.phone,
      email: emp.email,
      createdBy: `${user.name} (${user.userId})`,
    });
    setCredential({ name: emp.name, userId: account.userId, pin });
    notify(`Created ${account.userId} as ${role}. Change the role in Users & Access if needed.`);
  }

  async function toggleEmployeeStatus(emp: Employee) {
    const next = emp.status === 'Active' ? 'Inactive' : 'Active';
    await db.employees.update(emp.id, { status: next });
    const acct = userByEmployee[emp.id];
    if (acct && next === 'Inactive' && acct.id !== user.id) {
      await db.users.update(acct.id, { status: 'Suspended' });
    }
    notify(next === 'Inactive' ? `${emp.name} deactivated${acct ? ' and login suspended' : ''}.` : `${emp.name} reactivated.`);
  }

  async function handleLeaveDecision(lv: LeaveRequest, status: 'Approved' | 'Rejected') {
    await db.leaveRequests.update(lv.id, { status });
    notify(`Leave request for ${lv.employeeName} ${status.toLowerCase()}.`);
  }

  async function handleSaveLeave(e: React.FormEvent) {
    e.preventDefault();
    const emp = employees.find((x) => x.id === leaveForm.employeeId) ?? employees[0];
    if (!emp) return;
    await db.leaveRequests.put({
      id: createUuid(),
      employeeId: emp.id,
      employeeName: emp.name,
      leaveType: leaveForm.leaveType,
      startDate: leaveForm.startDate,
      endDate: leaveForm.endDate,
      days: Number(leaveForm.days) || 1,
      reason: leaveForm.reason.trim(),
      status: 'Pending',
    });
    setShowLeaveModal(false);
    setLeaveForm({ ...leaveForm, reason: '' });
    notify(`Leave request submitted for ${emp.name}.`);
  }

  function handleExportPayroll() {
    exportToCSV(
      'BinaCore_Payroll.csv',
      payroll.map((p) => ({
        Period: p.period,
        Employee: p.employeeName,
        Gross_RM: p.grossPay,
        EPF_Employee_RM: p.epfEmployee,
        EPF_Employer_RM: p.epfEmployer,
        SOCSO_Employee_RM: p.socsoEmployee,
        SOCSO_Employer_RM: p.socsoEmployer,
        EIS_Employee_RM: p.eisEmployee,
        EIS_Employer_RM: p.eisEmployer,
        PCB_RM: p.pcbTax,
        NetPay_RM: p.netPay,
      }))
    );
    notify('Exported statutory payroll CSV.');
  }

  function handleExportAttendance() {
    exportToCSV(
      `BinaCore_Attendance_${attDate}.csv`,
      attendance.map((a) => ({
        Date: a.date,
        Employee: a.employeeName,
        Site: projectMap[a.projectId]?.code ?? '',
        CheckIn: a.checkIn,
        CheckOut: a.checkOut ?? '',
        WorkedHours: attendanceWorkedHours(a).toFixed(2),
        OT: a.overtimeHours,
        Method: a.method,
        WithinGeofence: a.withinGeofence === undefined ? '' : a.withinGeofence ? 'Yes' : 'No',
        DistanceM: a.distanceM ? Math.round(a.distanceM) : '',
        Note: a.note ?? '',
      }))
    );
    notify('Exported attendance CSV.');
  }

  const q = search.toLowerCase();
  const visibleStaff = employees
    .filter((e) => deptFilter === 'all' || e.department === deptFilter)
    .filter((e) => !q || `${e.name} ${e.empNo} ${e.icNo} ${e.role} ${userByEmployee[e.id]?.userId ?? ''}`.toLowerCase().includes(q));

  const activeCount = employees.filter((e) => e.status === 'Active').length;
  const withLogin = employees.filter((e) => userByEmployee[e.id]).length;
  const offsiteCount = attendance.filter((a) => a.withinGeofence === false || (a.method === 'GPS PWA' && a.withinGeofence === undefined)).length;

  return (
    <>
      <div className="page-header">
        <div>
          <h1>HR, Attendance & Payroll</h1>
          <p className="page-subtitle">Onboard staff, issue User IDs, review GPS attendance, leave and statutory payroll</p>
        </div>
        <div className="header-actions">
          {tab === 'staff' && can('hr:staff') && (
            <button id="btn-add-staff" type="button" className="btn btn-primary" onClick={openStaffModal}>
              <UserPlus size={15} /> Add New Staff
            </button>
          )}
          {tab === 'attendance' && (
            <button type="button" className="btn btn-secondary" onClick={handleExportAttendance}>
              <Download size={15} /> Export CSV
            </button>
          )}
          {tab === 'leave' && (
            <button type="button" className="btn btn-primary" onClick={() => setShowLeaveModal(true)}>
              <Plus size={15} /> Apply Leave
            </button>
          )}
          {tab === 'payroll' && (
            <button type="button" className="btn btn-secondary" onClick={handleExportPayroll}>
              <Download size={15} /> Export Payroll CSV
            </button>
          )}
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <span className="kpi-label">Active staff</span>
          <div className="kpi-value mono">{activeCount}</div>
          <div className="kpi-meta">{employees.length - activeCount} inactive</div>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">With login (User ID)</span>
          <div className="kpi-value mono">{withLogin}/{employees.length}</div>
          <div className="kpi-meta">{employees.length - withLogin} staff without app access</div>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Attendance {attDate === todayISO() ? 'today' : formatDate(attDate)}</span>
          <div className="kpi-value mono">{new Set(attendance.map((a) => a.employeeId)).size}</div>
          <div className="kpi-meta">{offsiteCount} flagged off-site / no GPS</div>
        </div>
      </div>

      <div className="tabs">
        {tabs.filter((t) => t.show).map((t) => (
          <button key={t.id} type="button" className={`tab-btn ${tab === t.id ? 'active' : ''}`} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'staff' && (
        <>
          <div className="toolbar">
            <div className="search-box">
              <Search size={15} />
              <input className="input" placeholder="Search name, IC, EMP or User ID…" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <select className="select" style={{ width: 'auto' }} value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)} aria-label="Department filter">
              <option value="all">All departments</option>
              {DEPARTMENTS.map((d) => <option key={d}>{d}</option>)}
            </select>
          </div>
          <div className="card">
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Staff</th>
                    <th>Position</th>
                    <th>Site</th>
                    <th>App login</th>
                    <th>Status</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleStaff.map((e) => {
                    const acct = userByEmployee[e.id];
                    return (
                      <tr key={e.id} style={{ opacity: e.status === 'Active' ? 1 : 0.6 }}>
                        <td>
                          <div className="font-semibold">{e.name}</div>
                          <div className="mono text-muted" style={{ fontSize: 11.5 }}>{e.empNo} &middot; {e.icNo}</div>
                        </td>
                        <td>
                          <div>{e.role}</div>
                          <div className="text-muted" style={{ fontSize: 12 }}>{e.department}{e.joinDate ? ` · joined ${formatDate(e.joinDate)}` : ''}</div>
                        </td>
                        <td className="mono">{e.projectId ? projectMap[e.projectId]?.code ?? '-' : 'HQ'}</td>
                        <td>
                          {acct ? (
                            <div>
                              <span className="mono font-semibold">{acct.userId}</span>{' '}
                              <span className={`badge ${ROLE_INFO[acct.role].badge}`}>{acct.role}</span>
                              {acct.mustChangePin && <div className="text-muted" style={{ fontSize: 11.5 }}>Awaiting first sign-in</div>}
                              {acct.status === 'Suspended' && <div style={{ fontSize: 11.5, color: 'var(--danger)' }}>Suspended</div>}
                            </div>
                          ) : (
                            <span className="text-muted" style={{ fontSize: 12 }}>No login</span>
                          )}
                        </td>
                        <td>
                          <span className={`badge ${e.status === 'Active' ? 'badge-success' : 'badge-neutral'}`}>{e.status}</span>
                        </td>
                        <td className="text-right">
                          <div style={{ display: 'inline-flex', gap: 6 }}>
                            {!acct && canCreateLogin && e.status === 'Active' && (
                              <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleCreateLoginFor(e)}>
                                <KeyRound size={13} /> Create login
                              </button>
                            )}
                            {can('hr:staff') && (
                              <button
                                type="button"
                                className={`btn btn-sm ${e.status === 'Active' ? 'btn-danger' : 'btn-success'}`}
                                onClick={() => toggleEmployeeStatus(e)}
                                title={e.status === 'Active' ? 'Deactivate (resigned / terminated)' : 'Reactivate'}
                              >
                                {e.status === 'Active' ? <UserMinus size={13} /> : <Check size={13} />}
                              </button>
                            )}
                          </div>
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

      {tab === 'attendance' && (
        <>
          <div className="toolbar">
            <div className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <label htmlFor="att-date" style={{ whiteSpace: 'nowrap' }}>Date</label>
              <input id="att-date" className="input" type="date" value={attDate} onChange={(e) => setAttDate(e.target.value)} style={{ width: 'auto' }} />
            </div>
          </div>
          <div className="card">
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Site</th>
                    <th>In / Out</th>
                    <th className="text-right">Worked</th>
                    <th>Verification</th>
                    <th>Note</th>
                  </tr>
                </thead>
                <tbody>
                  {attendance.length === 0 && (
                    <tr><td colSpan={6} className="text-muted" style={{ textAlign: 'center', padding: 28 }}>No attendance recorded for this date.</td></tr>
                  )}
                  {attendance.map((a) => (
                    <tr key={a.id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          {a.selfie ? <img src={a.selfie} alt="" className="avatar-photo" /> : <div className="avatar avatar-light">{a.employeeName.slice(0, 2).toUpperCase()}</div>}
                          <span className="font-semibold">{a.employeeName}</span>
                        </div>
                      </td>
                      <td className="mono">{projectMap[a.projectId]?.code ?? '-'}</td>
                      <td className="mono">{a.checkIn} – {a.checkOut ?? '…'}</td>
                      <td className="text-right mono">
                        {formatDuration(attendanceWorkedHours(a))}
                        {a.overtimeHours > 0 && <div className="text-muted" style={{ fontSize: 11.5 }}>OT {a.overtimeHours}h</div>}
                      </td>
                      <td><GeofenceBadge log={a} /></td>
                      <td className="text-secondary" style={{ fontSize: 12.5, maxWidth: 240 }}>{a.note ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {tab === 'leave' && (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Type & Dates</th>
                  <th>Reason</th>
                  <th>Status</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {leaves.map((lv) => (
                  <tr key={lv.id}>
                    <td className="font-semibold">{lv.employeeName}</td>
                    <td>
                      <div>{lv.leaveType} ({lv.days}d)</div>
                      <div className="text-muted" style={{ fontSize: 12 }}>{formatDate(lv.startDate)} – {formatDate(lv.endDate)}</div>
                    </td>
                    <td>{lv.reason}</td>
                    <td><span className={`badge ${lv.status === 'Approved' ? 'badge-success' : lv.status === 'Rejected' ? 'badge-danger' : 'badge-warning'}`}>{lv.status}</span></td>
                    <td className="text-right">
                      {lv.status === 'Pending' && can('hr:leave') && (
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <button type="button" className="btn btn-success btn-sm" onClick={() => handleLeaveDecision(lv, 'Approved')} aria-label="Approve"><Check size={13} /></button>
                          <button type="button" className="btn btn-danger btn-sm" onClick={() => handleLeaveDecision(lv, 'Rejected')} aria-label="Reject"><X size={13} /></button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'payroll' && can('hr:payroll') && (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Employee</th>
                  <th className="text-right">Gross</th>
                  <th className="text-right">EPF (EE)</th>
                  <th className="text-right">SOCSO / EIS</th>
                  <th className="text-right">PCB</th>
                  <th className="text-right">Net Pay</th>
                  <th className="text-right">Payslip</th>
                </tr>
              </thead>
              <tbody>
                {payroll.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <div className="font-semibold">{p.employeeName}</div>
                      <div className="mono text-muted" style={{ fontSize: 11.5 }}>{p.period} &middot; Employer EPF {formatRM(p.epfEmployer)}</div>
                    </td>
                    <td className="text-right mono">{formatRM(p.grossPay)}</td>
                    <td className="text-right mono text-muted">-{formatRM(p.epfEmployee)}</td>
                    <td className="text-right mono text-muted">-{formatRM(p.socsoEmployee + p.eisEmployee)}</td>
                    <td className="text-right mono text-muted">-{formatRM(p.pcbTax)}</td>
                    <td className="text-right mono font-bold">{formatRM(p.netPay)}</td>
                    <td className="text-right">
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelectedPayslip(p)}>
                        <Printer size={13} /> View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showStaffModal && (
        <Modal
          title="Onboard New Staff"
          large
          onClose={() => setShowStaffModal(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setShowStaffModal(false)}>Cancel</button>
              <button id="btn-save-staff" type="submit" form="staff-form" className="btn btn-primary">
                <UserPlus size={15} /> {staffForm.createLogin && canCreateLogin ? 'Save & Issue User ID' : 'Save Staff'}
              </button>
            </>
          }
        >
          <form id="staff-form" className="form-grid" onSubmit={handleSaveStaff}>
            <div className="form-section full">1 &middot; Personal details</div>
            <div className="field full">
              <label htmlFor="sf-name">Full name (as per MyKad)</label>
              <input id="sf-name" className="input" required value={staffForm.name} onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="sf-ic">IC number</label>
              <input
                id="sf-ic"
                className="input mono"
                required
                placeholder="900101-14-5678"
                value={staffForm.icNo}
                onChange={(e) => {
                  const d = e.target.value.replace(/\D/g, '').slice(0, 12);
                  const fmt = d.length > 8 ? `${d.slice(0, 6)}-${d.slice(6, 8)}-${d.slice(8)}` : d.length > 6 ? `${d.slice(0, 6)}-${d.slice(6)}` : d;
                  setStaffForm({ ...staffForm, icNo: fmt });
                }}
              />
            </div>
            <div className="field">
              <label htmlFor="sf-phone">Phone</label>
              <input id="sf-phone" className="input mono" required placeholder="012-345 6789" value={staffForm.phone} onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })} />
            </div>
            <div className="field full">
              <label htmlFor="sf-email">Email (optional)</label>
              <input id="sf-email" className="input" type="email" value={staffForm.email} onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })} />
            </div>

            <div className="form-section full">2 &middot; Employment</div>
            <div className="field">
              <label htmlFor="sf-role">Job title</label>
              <input id="sf-role" className="input" required placeholder="e.g. Site Supervisor" value={staffForm.role} onChange={(e) => setStaffForm({ ...staffForm, role: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="sf-dept">Department</label>
              <select id="sf-dept" className="select" value={staffForm.department} onChange={(e) => setStaffForm({ ...staffForm, department: e.target.value as Employee['department'] })}>
                {DEPARTMENTS.map((d) => <option key={d}>{d}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="sf-site">Assigned site</label>
              <select id="sf-site" className="select" value={staffForm.projectId} onChange={(e) => setStaffForm({ ...staffForm, projectId: e.target.value })}>
                <option value="">HQ / Office</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.code} — {p.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="sf-join">Join date</label>
              <input id="sf-join" className="input" type="date" required value={staffForm.joinDate} onChange={(e) => setStaffForm({ ...staffForm, joinDate: e.target.value })} />
            </div>
            {can('hr:payroll') && (
              <>
                <div className="field">
                  <label htmlFor="sf-basic">Basic salary (RM)</label>
                  <input id="sf-basic" className="input mono" type="number" min="1500" step="50" required value={staffForm.basicSalary} onChange={(e) => setStaffForm({ ...staffForm, basicSalary: e.target.value })} />
                </div>
                <div className="field">
                  <label htmlFor="sf-allow">Allowance (RM)</label>
                  <input id="sf-allow" className="input mono" type="number" min="0" step="50" value={staffForm.allowance} onChange={(e) => setStaffForm({ ...staffForm, allowance: e.target.value })} />
                </div>
              </>
            )}

            <div className="form-section full">3 &middot; Statutory</div>
            <div className="field">
              <label htmlFor="sf-epf">EPF / KWSP no.</label>
              <input id="sf-epf" className="input mono" value={staffForm.epfNo} onChange={(e) => setStaffForm({ ...staffForm, epfNo: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="sf-socso">SOCSO no. (defaults to IC)</label>
              <input id="sf-socso" className="input mono" value={staffForm.socsoNo} placeholder={staffForm.icNo.replace(/-/g, '')} onChange={(e) => setStaffForm({ ...staffForm, socsoNo: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="sf-tax">Tax status</label>
              <select id="sf-tax" className="select" value={staffForm.taxStatus} onChange={(e) => setStaffForm({ ...staffForm, taxStatus: e.target.value as Employee['taxStatus'] })}>
                <option>Single</option>
                <option>Married (Spouse Working)</option>
                <option>Married (Spouse Not Working)</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="sf-children">Children</label>
              <input id="sf-children" className="input mono" type="number" min="0" value={staffForm.children} onChange={(e) => setStaffForm({ ...staffForm, children: e.target.value })} />
            </div>

            <div className="form-section full">4 &middot; App access</div>
            {canCreateLogin ? (
              <>
                <label className="check-row full">
                  <input type="checkbox" checked={staffForm.createLogin} onChange={(e) => setStaffForm({ ...staffForm, createLogin: e.target.checked })} />
                  <span>
                    Create login now &mdash; User ID <strong className="mono">{previewUserId}</strong> with a one-time PIN
                  </span>
                </label>
                {staffForm.createLogin && (
                  <div className="field full">
                    <label htmlFor="sf-sysrole">System role (controls what they can see)</label>
                    <select id="sf-sysrole" className="select" value={staffForm.systemRole} onChange={(e) => setStaffForm({ ...staffForm, systemRole: e.target.value as UserRole })}>
                      {roleOptions.map((r) => (
                        <option key={r} value={r}>{r} — {ROLE_INFO[r].summary}</option>
                      ))}
                    </select>
                  </div>
                )}
              </>
            ) : (
              <p className="full text-muted">Your role cannot issue User IDs. Ask HR or an administrator to create the login.</p>
            )}

            {staffError && <div className="form-error full">{staffError}</div>}
          </form>
        </Modal>
      )}

      {credential && (
        <CredentialModal
          title="Login issued"
          name={credential.name}
          userId={credential.userId}
          pin={credential.pin}
          onClose={() => setCredential(null)}
        />
      )}

      {selectedPayslip && (
        <Modal
          title={`Payslip — ${selectedPayslip.period}`}
          onClose={() => setSelectedPayslip(null)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setSelectedPayslip(null)}>Close</button>
              <button type="button" className="btn btn-primary" onClick={() => window.print()}>
                <Printer size={15} /> Print PDF Payslip
              </button>
            </>
          }
        >
          <div className="doc-preview">
            <div className="doc-header">
              <div>
                <h3>BinaCore Construction Sdn Bhd</h3>
                <div className="text-muted" style={{ fontSize: 12 }}>Employee Pay Advice &middot; Period {selectedPayslip.period}</div>
              </div>
              <div className="font-bold">{selectedPayslip.employeeName}</div>
            </div>
            <div className="grid-2">
              <div>
                <div className="font-bold" style={{ marginBottom: 8 }}>Earnings</div>
                <div className="row-between"><span>Basic Salary</span><span className="mono">{formatRM(selectedPayslip.basicSalary)}</span></div>
                <div className="row-between"><span>Allowances</span><span className="mono">{formatRM(selectedPayslip.allowance)}</span></div>
                <div className="row-between"><span>Overtime</span><span className="mono">{formatRM(selectedPayslip.overtimePay)}</span></div>
                <div className="row-between font-bold" style={{ borderTop: '1px solid var(--border)', paddingTop: 6, marginTop: 6 }}>
                  <span>Gross Pay</span><span className="mono">{formatRM(selectedPayslip.grossPay)}</span>
                </div>
              </div>
              <div>
                <div className="font-bold" style={{ marginBottom: 8 }}>Statutory Deductions</div>
                <div className="row-between"><span>EPF / KWSP (11%)</span><span className="mono">{formatRM(selectedPayslip.epfEmployee)}</span></div>
                <div className="row-between"><span>SOCSO / PERKESO</span><span className="mono">{formatRM(selectedPayslip.socsoEmployee)}</span></div>
                <div className="row-between"><span>EIS / SIP</span><span className="mono">{formatRM(selectedPayslip.eisEmployee)}</span></div>
                <div className="row-between"><span>PCB / MTD (Est.)</span><span className="mono">{formatRM(selectedPayslip.pcbTax)}</span></div>
              </div>
            </div>
            <div className="row-between font-bold" style={{ fontSize: 17, borderTop: '2px solid var(--brand)', paddingTop: 10 }}>
              <span>Net Pay</span><span className="mono">{formatRM(selectedPayslip.netPay)}</span>
            </div>
          </div>
        </Modal>
      )}

      {showLeaveModal && (
        <Modal
          title="Apply Employee Leave"
          onClose={() => setShowLeaveModal(false)}
          footer={<><button type="button" className="btn btn-secondary" onClick={() => setShowLeaveModal(false)}>Cancel</button><button type="submit" form="leave-form" className="btn btn-primary">Submit Leave</button></>}
        >
          <form id="leave-form" className="form-grid" onSubmit={handleSaveLeave}>
            <div className="field full">
              <label>Employee</label>
              <select className="select" value={leaveForm.employeeId || employees[0]?.id || ''} onChange={(e) => setLeaveForm({ ...leaveForm, employeeId: e.target.value })}>
                {employees.filter((e) => e.status === 'Active').map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label>Leave type</label>
              <select className="select" value={leaveForm.leaveType} onChange={(e) => setLeaveForm({ ...leaveForm, leaveType: e.target.value as LeaveRequest['leaveType'] })}>
                <option>Annual</option><option>Medical</option><option>Emergency</option><option>Unpaid</option>
              </select>
            </div>
            <div className="field">
              <label>Days</label>
              <input className="input mono" type="number" min="1" required value={leaveForm.days} onChange={(e) => setLeaveForm({ ...leaveForm, days: e.target.value })} />
            </div>
            <div className="field">
              <label>Start date</label>
              <input className="input" type="date" required value={leaveForm.startDate} onChange={(e) => setLeaveForm({ ...leaveForm, startDate: e.target.value })} />
            </div>
            <div className="field">
              <label>End date</label>
              <input className="input" type="date" required value={leaveForm.endDate} onChange={(e) => setLeaveForm({ ...leaveForm, endDate: e.target.value })} />
            </div>
            <div className="field full">
              <label>Reason</label>
              <input className="input" required value={leaveForm.reason} onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })} />
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
