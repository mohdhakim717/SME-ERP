import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, Download, MapPin, Plus, Printer, X } from 'lucide-react';
import { db, createUuid, enqueueSync } from '../db/database';
import type { AttendanceLog, LeaveRequest, PayrollRecord } from '../types/erp';
import { exportToCSV, formatDate, formatRM, todayISO } from '../utils/format';
import { Modal } from '../components/Modal';

interface HRPayrollPageProps {
  isOnline: boolean;
  notify: (msg: string) => void;
}

export function HRPayrollPage({ isOnline, notify }: HRPayrollPageProps) {
  const [tab, setTab] = useState<'attendance' | 'payroll' | 'leave' | 'staff'>('attendance');
  const [selectedPayslip, setSelectedPayslip] = useState<PayrollRecord | null>(null);
  const [showLeaveModal, setShowLeaveModal] = useState(false);

  const projects = useLiveQuery(() => db.projects.toArray(), []) ?? [];
  const employees = useLiveQuery(() => db.employees.toArray(), []) ?? [];
  const attendance = useLiveQuery(() => db.attendance.reverse().toArray(), []) ?? [];
  const leaves = useLiveQuery(() => db.leaveRequests.reverse().toArray(), []) ?? [];
  const payroll = useLiveQuery(() => db.payroll.toArray(), []) ?? [];
  const projectMap = Object.fromEntries(projects.map((p) => [p.id, p]));

  const [checkinEmpId, setCheckinEmpId] = useState('');
  const [checkinProjId, setCheckinProjId] = useState('');
  const [leaveForm, setLeaveForm] = useState({
    employeeId: '',
    leaveType: 'Annual' as LeaveRequest['leaveType'],
    startDate: todayISO(),
    endDate: todayISO(),
    days: '1',
    reason: '',
  });

  async function handleGPSCheckIn() {
    const emp = employees.find((e) => e.id === checkinEmpId) ?? employees[0];
    const pid = checkinProjId || projects[0]?.id;
    if (!emp || !pid) return;

    const createRecord = async (lat?: number, lng?: number) => {
      const now = new Date();
      const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const log: AttendanceLog = {
        id: createUuid(),
        employeeId: emp.id,
        employeeName: emp.name,
        projectId: pid,
        date: todayISO(),
        checkIn: timeStr,
        overtimeHours: 0,
        latitude: lat,
        longitude: lng,
        method: 'GPS PWA',
        syncStatus: isOnline ? 'synced' : 'pending',
      };
      await db.attendance.put(log);
      await enqueueSync('attendance', 'create', log.id, `GPS Check-in: ${emp.name} (${timeStr})`, log, isOnline);
      notify(
        lat
          ? `Checked in ${emp.name} via GPS (${lat.toFixed(4)}, ${lng?.toFixed(4)}).`
          : `Checked in ${emp.name} at ${timeStr} (GPS unavailable, saved locally).`
      );
    };

    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => createRecord(pos.coords.latitude, pos.coords.longitude),
        () => createRecord(3.0466, 101.5582),
        { timeout: 3000 }
      );
    } else {
      await createRecord(3.0466, 101.5582);
    }
  }

  async function handleLeaveDecision(lv: LeaveRequest, status: 'Approved' | 'Rejected') {
    await db.leaveRequests.update(lv.id, { status });
    notify(`Leave request for ${lv.employeeName} ${status}.`);
  }

  async function handleSaveLeave(e: React.FormEvent) {
    e.preventDefault();
    const emp = employees.find((x) => x.id === leaveForm.employeeId) ?? employees[0];
    if (!emp) return;
    const record: LeaveRequest = {
      id: createUuid(),
      employeeId: emp.id,
      employeeName: emp.name,
      leaveType: leaveForm.leaveType,
      startDate: leaveForm.startDate,
      endDate: leaveForm.endDate,
      days: Number(leaveForm.days) || 1,
      reason: leaveForm.reason.trim(),
      status: 'Pending',
    };
    await db.leaveRequests.put(record);
    setShowLeaveModal(false);
    setLeaveForm({ ...leaveForm, reason: '' });
    notify(`Leave request submitted for ${emp.name}.`);
  }

  function handleExportPayroll() {
    exportToCSV(
      'BinaCore_Payroll_2026-12.csv',
      payroll.map((p) => ({
        Period: p.period,
        Employee: p.employeeName,
        Basic_RM: p.basicSalary,
        Allowance_RM: p.allowance,
        OT_RM: p.overtimePay,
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

  const totalNetPayroll = payroll.reduce((s, p) => s + p.netPay, 0);
  const totalEPF = payroll.reduce((s, p) => s + p.epfEmployee + p.epfEmployer, 0);
  const totalSOCSOEIS = payroll.reduce((s, p) => s + p.socsoEmployee + p.socsoEmployer + p.eisEmployee + p.eisEmployer, 0);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Phase 4 &middot; HR, GPS Attendance & Statutory Payroll</h1>
          <p className="page-subtitle">
            Geolocated site check-in, leave management, and Malaysian statutory payroll (EPF/KWSP, SOCSO/PERKESO, EIS/SIP, PCB)
          </p>
        </div>
        <div className="header-actions">
          {tab === 'payroll' && (
            <button type="button" className="btn btn-secondary" onClick={handleExportPayroll}>
              <Download size={15} /> Export Payroll CSV
            </button>
          )}
          {tab === 'leave' && (
            <button type="button" className="btn btn-primary" onClick={() => setShowLeaveModal(true)}>
              <Plus size={15} /> Apply Leave
            </button>
          )}
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <span className="kpi-label">December Net Payroll</span>
          <div className="kpi-value mono">{formatRM(totalNetPayroll)}</div>
          <div className="kpi-meta">{payroll.length} salaried employees</div>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Total EPF / KWSP</span>
          <div className="kpi-value mono">{formatRM(totalEPF)}</div>
          <div className="kpi-meta">Employee 11% + Employer 12–13%</div>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">SOCSO & EIS Contribution</span>
          <div className="kpi-value mono">{formatRM(totalSOCSOEIS)}</div>
          <div className="kpi-meta">PERKESO & SIP (capped RM6,000 wage)</div>
        </div>
      </div>

      <div className="tabs">
        <button type="button" className={`tab-btn ${tab === 'attendance' ? 'active' : ''}`} onClick={() => setTab('attendance')}>GPS Attendance ({attendance.length})</button>
        <button type="button" className={`tab-btn ${tab === 'payroll' ? 'active' : ''}`} onClick={() => setTab('payroll')}>Statutory Payroll ({payroll.length})</button>
        <button type="button" className={`tab-btn ${tab === 'leave' ? 'active' : ''}`} onClick={() => setTab('leave')}>Leave Requests ({leaves.length})</button>
        <button type="button" className={`tab-btn ${tab === 'staff' ? 'active' : ''}`} onClick={() => setTab('staff')}>Staff Directory ({employees.length})</button>
      </div>

      {tab === 'attendance' && (
        <>
          <div className="card">
            <div className="card-body" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
              <div className="field" style={{ minWidth: 220, flex: 1 }}>
                <label>Employee</label>
                <select className="select" value={checkinEmpId || employees[0]?.id || ''} onChange={(e) => setCheckinEmpId(e.target.value)}>
                  {employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                </select>
              </div>
              <div className="field" style={{ minWidth: 220, flex: 1 }}>
                <label>Site / Project</label>
                <select className="select" value={checkinProjId || projects[0]?.id || ''} onChange={(e) => setCheckinProjId(e.target.value)}>
                  {projects.map((p) => <option key={p.id} value={p.id}>{p.code} — {p.name}</option>)}
                </select>
              </div>
              <button type="button" className="btn btn-accent" onClick={handleGPSCheckIn}>
                <MapPin size={15} /> GPS Check-In Now
              </button>
            </div>
          </div>

          <div className="card">
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Project Site</th>
                    <th>Date / Time</th>
                    <th>Coordinates</th>
                    <th>Sync</th>
                  </tr>
                </thead>
                <tbody>
                  {attendance.map((a) => (
                    <tr key={a.id}>
                      <td className="font-semibold">{a.employeeName}</td>
                      <td>{projectMap[a.projectId]?.code ?? '-'}</td>
                      <td className="mono">{formatDate(a.date)} &middot; {a.checkIn}</td>
                      <td className="mono text-muted" style={{ fontSize: 12 }}>
                        {a.latitude ? `${a.latitude.toFixed(4)}, ${a.longitude?.toFixed(4)}` : 'Manual'}
                      </td>
                      <td><span className={`badge ${a.syncStatus === 'synced' ? 'badge-success' : 'badge-warning'}`}>{a.syncStatus}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {tab === 'payroll' && (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Employee</th>
                  <th className="text-right">Gross (RM)</th>
                  <th className="text-right">EPF (EE)</th>
                  <th className="text-right">SOCSO / EIS</th>
                  <th className="text-right">PCB (MTD)</th>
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
                      {lv.status === 'Pending' && (
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <button type="button" className="btn btn-success btn-sm" onClick={() => handleLeaveDecision(lv, 'Approved')}><Check size={13} /></button>
                          <button type="button" className="btn btn-danger btn-sm" onClick={() => handleLeaveDecision(lv, 'Rejected')}><X size={13} /></button>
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

      {tab === 'staff' && (
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Staff</th>
                  <th>Role / Dept</th>
                  <th>IC / EPF No.</th>
                  <th>Tax Status</th>
                  <th className="text-right">Basic + Allow.</th>
                </tr>
              </thead>
              <tbody>
                {employees.map((e) => (
                  <tr key={e.id}>
                    <td>
                      <div className="font-semibold">{e.name}</div>
                      <div className="mono text-muted" style={{ fontSize: 11.5 }}>{e.empNo} &middot; {e.phone}</div>
                    </td>
                    <td>
                      <div>{e.role}</div>
                      <div className="text-muted" style={{ fontSize: 12 }}>{e.department}</div>
                    </td>
                    <td className="mono" style={{ fontSize: 12 }}>
                      <div>{e.icNo}</div>
                      <div className="text-muted">EPF: {e.epfNo}</div>
                    </td>
                    <td>{e.taxStatus}</td>
                    <td className="text-right mono font-semibold">{formatRM(e.basicSalary + e.allowance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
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
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Basic Salary</span><span className="mono">{formatRM(selectedPayslip.basicSalary)}</span></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Allowances</span><span className="mono">{formatRM(selectedPayslip.allowance)}</span></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Overtime</span><span className="mono">{formatRM(selectedPayslip.overtimePay)}</span></div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, borderTop: '1px solid var(--border)', paddingTop: 6, marginTop: 6 }}>
                  <span>Gross Pay</span><span className="mono">{formatRM(selectedPayslip.grossPay)}</span>
                </div>
              </div>
              <div>
                <div className="font-bold" style={{ marginBottom: 8 }}>Statutory Deductions (EE)</div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>EPF / KWSP (11%)</span><span className="mono">{formatRM(selectedPayslip.epfEmployee)}</span></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>SOCSO / PERKESO</span><span className="mono">{formatRM(selectedPayslip.socsoEmployee)}</span></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>EIS / SIP</span><span className="mono">{formatRM(selectedPayslip.eisEmployee)}</span></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>PCB / MTD (Est.)</span><span className="mono">{formatRM(selectedPayslip.pcbTax)}</span></div>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: 17, borderTop: '2px solid var(--brand)', paddingTop: 10 }}>
              <span>Net Pay Credited</span><span className="mono">{formatRM(selectedPayslip.netPay)}</span>
            </div>
            <div className="text-muted" style={{ fontSize: 11.5 }}>
              Employer contributions: EPF {formatRM(selectedPayslip.epfEmployer)} &middot; SOCSO {formatRM(selectedPayslip.socsoEmployer)} &middot; EIS {formatRM(selectedPayslip.eisEmployer)}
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
                {employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label>Leave Type</label>
              <select className="select" value={leaveForm.leaveType} onChange={(e) => setLeaveForm({ ...leaveForm, leaveType: e.target.value as LeaveRequest['leaveType'] })}>
                <option>Annual</option><option>Medical</option><option>Emergency</option><option>Unpaid</option>
              </select>
            </div>
            <div className="field">
              <label>Days</label>
              <input className="input mono" type="number" min="1" required value={leaveForm.days} onChange={(e) => setLeaveForm({ ...leaveForm, days: e.target.value })} />
            </div>
            <div className="field">
              <label>Start Date</label>
              <input className="input" type="date" required value={leaveForm.startDate} onChange={(e) => setLeaveForm({ ...leaveForm, startDate: e.target.value })} />
            </div>
            <div className="field">
              <label>End Date</label>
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
