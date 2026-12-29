import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  LocateFixed,
  LogIn,
  LogOut,
  MapPin,
  RefreshCw,
  UserCheck,
  X,
} from 'lucide-react';
import { db, createUuid, enqueueSync } from '../db/database';
import type { AttendanceLog, Project, UserAccount } from '../types/erp';
import type { Permission } from '../auth/permissions';
import {
  compressImageFile,
  distanceMeters,
  formatDate,
  formatDistance,
  formatDuration,
  todayISO,
} from '../utils/format';
import {
  attendanceStartMs,
  attendanceWorkedHours,
  greetingFor,
  hhmm,
  overtimeFromHours,
} from '../utils/attendance';

interface CheckInPageProps {
  user: UserAccount;
  isOnline: boolean;
  can: (p: Permission) => boolean;
  notify: (msg: string) => void;
}

type GeoState = {
  status: 'locating' | 'ok' | 'denied' | 'unavailable';
  lat?: number;
  lng?: number;
  accuracy?: number;
};

export function CheckInPage({ user, isOnline, can, notify }: CheckInPageProps) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);

  const today = todayISO();
  const personId = user.employeeId ?? user.id;

  const projects = useLiveQuery(() => db.projects.toArray(), []) ?? [];
  const sites = projects.filter((p) => p.status === 'Active' || p.status === 'DLP');
  const employee = useLiveQuery(
    async () => (user.employeeId ? db.employees.get(user.employeeId) : undefined),
    [user.employeeId]
  );
  const myLogs = useLiveQuery(() => db.attendance.where('employeeId').equals(personId).toArray(), [personId]) ?? [];
  const sortedLogs = useMemo(
    () => [...myLogs].sort((a, b) => attendanceStartMs(b) - attendanceStartMs(a)),
    [myLogs]
  );
  const openLog = sortedLogs.find((l) => !l.checkOut);
  const todayLogs = sortedLogs.filter((l) => l.date === today);
  const lastToday = todayLogs[0];

  const [siteId, setSiteId] = useState('');
  const effectiveSiteId = openLog?.projectId ?? (siteId || employee?.projectId || sites[0]?.id || '');
  const site = projects.find((p) => p.id === effectiveSiteId);

  // --- GPS ---
  const [geo, setGeo] = useState<GeoState>({ status: 'locating' });
  const locate = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setGeo({ status: 'unavailable' });
      return;
    }
    setGeo((g) => ({ ...g, status: 'locating' }));
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        setGeo({
          status: 'ok',
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy),
        }),
      (err) => setGeo({ status: err.code === err.PERMISSION_DENIED ? 'denied' : 'unavailable' }),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 }
    );
  }, []);
  useEffect(() => {
    locate();
  }, [locate]);

  const radius = site?.geofenceRadiusM ?? 300;
  const distance =
    geo.status === 'ok' && geo.lat != null && geo.lng != null && site?.latitude != null && site.longitude != null
      ? distanceMeters(geo.lat, geo.lng, site.latitude, site.longitude)
      : undefined;
  const within = distance !== undefined && distance <= radius;
  const needsReason = !within;

  const geoTone = geo.status === 'locating' ? 'neutral' : geo.status !== 'ok' ? 'bad' : within ? 'ok' : 'warn';

  // --- Form state ---
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState(false);
  const [selfie, setSelfie] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState<{ type: 'in' | 'out'; time: string; detail: string } | null>(null);
  const noteRef = useRef<HTMLInputElement>(null);
  const selfieRef = useRef<HTMLInputElement>(null);

  function flashSuccess(s: { type: 'in' | 'out'; time: string; detail: string }) {
    setSuccess(s);
    window.setTimeout(() => setSuccess(null), 3200);
  }

  async function handleCheckIn() {
    if (!site) {
      notify('Select a site first.');
      return;
    }
    if (needsReason && !note.trim()) {
      setNoteError(true);
      noteRef.current?.focus();
      notify(geo.status === 'ok' ? 'You are outside the site geofence — add a reason.' : 'GPS unavailable — add a reason to continue.');
      return;
    }
    setBusy(true);
    const d = new Date();
    const log: AttendanceLog = {
      id: createUuid(),
      employeeId: personId,
      employeeName: employee?.name ?? user.name,
      userId: user.userId,
      projectId: site.id,
      date: todayISO(),
      checkIn: hhmm(d),
      checkInAt: d.toISOString(),
      overtimeHours: 0,
      latitude: geo.lat,
      longitude: geo.lng,
      accuracyM: geo.accuracy,
      distanceM: distance,
      withinGeofence: geo.status === 'ok' ? within : undefined,
      selfie,
      note: note.trim() || undefined,
      method: 'GPS PWA',
      syncStatus: isOnline ? 'synced' : 'pending',
    };
    await db.attendance.put(log);
    await enqueueSync('attendance', 'create', log.id, `Check-in: ${log.employeeName} @ ${site.code} (${log.checkIn})`, log, isOnline);
    setBusy(false);
    setNote('');
    setNoteError(false);
    setSelfie(undefined);
    flashSuccess({
      type: 'in',
      time: log.checkIn,
      detail: within ? `Verified on site · ${formatDistance(distance)} from ${site.code}` : 'Recorded with reason — flagged for supervisor review',
    });
  }

  async function handleCheckOut() {
    if (!openLog) return;
    setBusy(true);
    const d = new Date();
    const closed: AttendanceLog = { ...openLog, checkOut: hhmm(d), checkOutAt: d.toISOString() };
    const hours = attendanceWorkedHours(closed, d.getTime());
    const ot = overtimeFromHours(hours);
    await db.attendance.update(openLog.id, {
      checkOut: closed.checkOut,
      checkOutAt: closed.checkOutAt,
      overtimeHours: ot,
      checkOutLatitude: geo.lat,
      checkOutLongitude: geo.lng,
      syncStatus: isOnline ? 'synced' : 'pending',
    });
    await enqueueSync('attendance', 'update', openLog.id, `Check-out: ${openLog.employeeName} (${closed.checkOut})`, { id: openLog.id, checkOut: closed.checkOut, overtimeHours: ot }, isOnline);
    setBusy(false);
    flashSuccess({
      type: 'out',
      time: closed.checkOut!,
      detail: `Worked ${formatDuration(hours)}${ot > 0 ? ` · ${ot}h overtime` : ''}`,
    });
  }

  // --- Derived display values ---
  const workedNow = openLog ? attendanceWorkedHours(openLog, now.getTime()) : lastToday ? attendanceWorkedHours(lastToday) : 0;
  const staleOpen = openLog && openLog.date !== today;
  const firstName = (employee?.name ?? user.name).replace(/^(Ir\.|Dato'|Encik|Puan)\s+/i, '').split(' ')[0];

  const weekStart = new Date(now);
  weekStart.setDate(now.getDate() - 6);
  const weekStartISO = `${weekStart.getFullYear()}-${String(weekStart.getMonth() + 1).padStart(2, '0')}-${String(weekStart.getDate()).padStart(2, '0')}`;
  const weekLogs = sortedLogs.filter((l) => l.date >= weekStartISO);
  const weekHours = weekLogs.reduce((s, l) => s + attendanceWorkedHours(l, now.getTime()), 0);
  const weekOT = weekLogs.reduce((s, l) => s + (l.overtimeHours || 0), 0);
  const weekDays = new Set(weekLogs.map((l) => l.date)).size;

  let hint = '';
  if (openLog) hint = `Tap to end your shift at ${site?.code ?? 'site'}.`;
  else if (geo.status === 'locating') hint = 'Getting your location…';
  else if (within) hint = 'You are inside the site geofence. Tap to check in.';
  else if (geo.status === 'ok') hint = 'Outside geofence — add a reason below to check in.';
  else hint = 'Location unavailable — add a reason below to check in.';

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Site Check-In</h1>
          <p className="page-subtitle">
            GPS-verified attendance &middot; <span className="mono">{user.userId}</span> &middot; {employee?.role ?? user.role}
          </p>
        </div>
      </div>

      <div className="checkin-layout">
        <section className="card checkin-main">
          <div className="checkin-hero">
            <div className="checkin-greeting">
              {greetingFor(now)}, {firstName}
            </div>
            <div className="checkin-clock mono" aria-live="off">
              {hhmm(now)}
              <span>:{String(now.getSeconds()).padStart(2, '0')}</span>
            </div>
            <div className="checkin-date">
              {now.toLocaleDateString('en-MY', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            </div>
            <div className={`checkin-status ${openLog ? 'is-on' : ''}`}>
              <span className="sync-dot" />
              {openLog
                ? `On site since ${openLog.checkIn} · ${formatDuration(workedNow)}`
                : lastToday?.checkOut
                ? `Checked out at ${lastToday.checkOut} · ${formatDuration(workedNow)} worked`
                : 'Not checked in yet'}
            </div>
          </div>

          <div className="checkin-body">
            {staleOpen && (
              <div className="banner">
                <AlertTriangle size={16} />
                <span>
                  You did not check out on {formatDate(openLog.date)}. Check out now to close that shift.
                </span>
              </div>
            )}

            <div className="field">
              <label htmlFor="checkin-site">Site</label>
              <select
                id="checkin-site"
                className="select"
                value={effectiveSiteId}
                disabled={!!openLog}
                onChange={(e) => setSiteId(e.target.value)}
              >
                {sites.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div className={`geo-panel geo-${geoTone}`}>
              <div className="geo-icon">
                {geo.status === 'locating' ? (
                  <LocateFixed size={18} className="spin-slow" />
                ) : geoTone === 'ok' ? (
                  <CheckCircle2 size={18} />
                ) : geoTone === 'warn' ? (
                  <MapPin size={18} />
                ) : (
                  <AlertTriangle size={18} />
                )}
              </div>
              <div className="geo-text">
                <div className="geo-title">
                  {geo.status === 'locating' && 'Locating you…'}
                  {geo.status === 'ok' && within && 'Inside site geofence'}
                  {geo.status === 'ok' && !within && 'Outside site geofence'}
                  {geo.status === 'denied' && 'Location permission blocked'}
                  {geo.status === 'unavailable' && 'Location unavailable'}
                </div>
                <div className="geo-sub">
                  {geo.status === 'ok' && distance !== undefined
                    ? `${formatDistance(distance)} from ${site?.code ?? 'site'} · allowed radius ${formatDistance(radius)} · accuracy ±${geo.accuracy} m`
                    : geo.status === 'denied'
                    ? 'Enable location for this site in your browser settings, then refresh.'
                    : geo.status === 'unavailable'
                    ? 'Move to an open area or check that GPS is turned on.'
                    : 'Using high-accuracy GPS'}
                </div>
                {geo.status === 'ok' && distance !== undefined && (
                  <div className="geo-meter" aria-hidden="true">
                    <div
                      className="geo-meter-fill"
                      style={{ width: `${Math.max(4, Math.min(100, 100 - (distance / (radius * 3)) * 100))}%` }}
                    />
                  </div>
                )}
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={locate} aria-label="Refresh location">
                <RefreshCw size={14} />
              </button>
            </div>

            {!openLog && (
              <div className="checkin-extras">
                <div className="selfie-slot">
                  {selfie ? (
                    <div className="selfie-preview">
                      <img src={selfie} alt="Check-in selfie" />
                      <button type="button" onClick={() => setSelfie(undefined)} aria-label="Remove selfie">
                        <X size={12} />
                      </button>
                    </div>
                  ) : (
                    <button type="button" className="selfie-btn" onClick={() => selfieRef.current?.click()}>
                      <Camera size={18} />
                      <span>Selfie</span>
                    </button>
                  )}
                  <input
                    ref={selfieRef}
                    type="file"
                    accept="image/*"
                    capture="user"
                    hidden
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) setSelfie(await compressImageFile(f, 480, 0.7));
                      e.target.value = '';
                    }}
                  />
                </div>
                <div className="field" style={{ flex: 1 }}>
                  <label htmlFor="checkin-note">
                    {needsReason ? 'Reason (required)' : 'Note (optional)'}
                  </label>
                  <input
                    id="checkin-note"
                    ref={noteRef}
                    className={`input ${noteError && needsReason && !note.trim() ? 'input-error' : ''}`}
                    placeholder={needsReason ? 'e.g. Collecting materials at supplier yard' : 'e.g. Started at Zone B'}
                    value={note}
                    onChange={(e) => {
                      setNote(e.target.value);
                      setNoteError(false);
                    }}
                  />
                </div>
              </div>
            )}

            <div className="checkin-action">
              <button
                id="checkin-primary"
                type="button"
                className={`checkin-btn ${openLog ? 'is-out' : 'is-in'} ${!openLog && within ? 'is-ready' : ''}`}
                onClick={openLog ? handleCheckOut : handleCheckIn}
                disabled={busy || (!openLog && !site)}
              >
                {openLog ? <LogOut size={30} /> : <LogIn size={30} />}
                <span>{openLog ? 'Check Out' : 'Check In'}</span>
                <small className="mono">{hhmm(now)}</small>
              </button>
              <p className="checkin-hint">{hint}</p>
            </div>
          </div>

          {success && (
            <div className={`checkin-success ${success.type === 'out' ? 'is-out' : ''}`} role="status">
              <CheckCircle2 size={44} />
              <div className="checkin-success-title">
                {success.type === 'in' ? 'Checked in' : 'Checked out'} at <span className="mono">{success.time}</span>
              </div>
              <div className="checkin-success-sub">{success.detail}</div>
              {!isOnline && <div className="checkin-success-sub">Saved offline — will sync automatically.</div>}
            </div>
          )}
        </section>

        <aside className="checkin-side">
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Today</h2>
              <span className="text-muted" style={{ fontSize: 12 }}>{formatDate(today)}</span>
            </div>
            <div className="card-body today-grid">
              <div>
                <div className="stat-label">Check in</div>
                <div className="stat-value mono">{(openLog?.date === today ? openLog : lastToday)?.checkIn ?? '--:--'}</div>
              </div>
              <div>
                <div className="stat-label">Check out</div>
                <div className="stat-value mono">{openLog?.date === today ? '--:--' : lastToday?.checkOut ?? '--:--'}</div>
              </div>
              <div>
                <div className="stat-label">Worked</div>
                <div className="stat-value mono">{formatDuration(workedNow)}</div>
              </div>
              <div>
                <div className="stat-label">Overtime</div>
                <div className="stat-value mono">{overtimeFromHours(workedNow)}h</div>
              </div>
            </div>
            <div className="card-body" style={{ paddingTop: 0 }}>
              <div className="progress-track">
                <div
                  className={`progress-fill ${workedNow >= 8 ? 'success' : 'accent'}`}
                  style={{ width: `${Math.min(100, (workedNow / 8) * 100)}%` }}
                />
              </div>
              <div className="text-muted" style={{ fontSize: 11.5, marginTop: 6 }}>
                {workedNow >= 8 ? 'Normal 8-hour day completed' : `${formatDuration(Math.max(0, 8 - workedNow))} to complete 8 hours`}
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Last 7 days</h2>
            </div>
            <div className="card-body week-stats">
              <div>
                <div className="stat-value mono">{weekDays}</div>
                <div className="stat-label">Days</div>
              </div>
              <div>
                <div className="stat-value mono">{weekHours.toFixed(1)}</div>
                <div className="stat-label">Hours</div>
              </div>
              <div>
                <div className="stat-value mono">{weekOT}</div>
                <div className="stat-label">OT hrs</div>
              </div>
            </div>
            <ul className="history-list">
              {weekLogs.length === 0 && <li className="text-muted" style={{ padding: '4px 0 12px' }}>No attendance yet this week.</li>}
              {weekLogs.slice(0, 7).map((l) => (
                <li key={l.id}>
                  <div>
                    <div className="font-semibold">{formatDate(l.date)}</div>
                    <div className="text-muted" style={{ fontSize: 12 }}>
                      {projects.find((p) => p.id === l.projectId)?.code ?? '-'} &middot;{' '}
                      <span className="mono">{l.checkIn}–{l.checkOut ?? 'now'}</span>
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="mono font-semibold">{formatDuration(attendanceWorkedHours(l, now.getTime()))}</div>
                    <GeofenceBadge log={l} />
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>

      {can('attendance:team') && (
        <TeamAttendancePanel
          actor={user}
          isOnline={isOnline}
          notify={notify}
          projects={projects}
          defaultSiteId={employee?.projectId}
          today={today}
        />
      )}
    </>
  );
}

export function GeofenceBadge({ log }: { log: AttendanceLog }) {
  if (log.method === 'Manual') return <span className="badge badge-neutral">Manual</span>;
  if (log.withinGeofence === true) return <span className="badge badge-success">On site</span>;
  if (log.withinGeofence === false) return <span className="badge badge-warning">Off-site {formatDistance(log.distanceM)}</span>;
  return <span className="badge badge-danger">No GPS</span>;
}

interface TeamPanelProps {
  actor: UserAccount;
  isOnline: boolean;
  notify: (msg: string) => void;
  projects: Project[];
  defaultSiteId?: string;
  today: string;
}

function TeamAttendancePanel({ actor, isOnline, notify, projects, defaultSiteId, today }: TeamPanelProps) {
  const employees = useLiveQuery(() => db.employees.where('status').equals('Active').toArray(), []) ?? [];
  const todayLogs = useLiveQuery(() => db.attendance.where('date').equals(today).toArray(), [today]) ?? [];
  const [siteFilter, setSiteFilter] = useState<string>(defaultSiteId ?? 'all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'onsite' | 'absent' | 'done'>('all');

  const rows = employees
    .filter((e) => siteFilter === 'all' || e.projectId === siteFilter)
    .map((e) => {
      const logs = todayLogs.filter((l) => l.employeeId === e.id).sort((a, b) => attendanceStartMs(b) - attendanceStartMs(a));
      const log = logs[0];
      const state: 'onsite' | 'absent' | 'done' = !log ? 'absent' : log.checkOut ? 'done' : 'onsite';
      return { e, log, state };
    });

  const counts = {
    onsite: rows.filter((r) => r.state === 'onsite').length,
    done: rows.filter((r) => r.state === 'done').length,
    absent: rows.filter((r) => r.state === 'absent').length,
  };

  async function markPresent(empId: string, name: string, projectId?: string) {
    const pid = projectId ?? (siteFilter !== 'all' ? siteFilter : projects[0]?.id);
    if (!pid) return;
    const d = new Date();
    const log: AttendanceLog = {
      id: createUuid(),
      employeeId: empId,
      employeeName: name,
      projectId: pid,
      date: today,
      checkIn: hhmm(d),
      checkInAt: d.toISOString(),
      overtimeHours: 0,
      note: `Marked present by ${actor.name} (${actor.userId})`,
      method: 'Manual',
      syncStatus: isOnline ? 'synced' : 'pending',
    };
    await db.attendance.put(log);
    await enqueueSync('attendance', 'create', log.id, `Manual check-in: ${name}`, log, isOnline);
    notify(`${name} marked present at ${log.checkIn}.`);
  }

  async function checkOutFor(log: AttendanceLog) {
    const d = new Date();
    const closed = { ...log, checkOut: hhmm(d), checkOutAt: d.toISOString() };
    const ot = overtimeFromHours(attendanceWorkedHours(closed, d.getTime()));
    await db.attendance.update(log.id, { checkOut: closed.checkOut, checkOutAt: closed.checkOutAt, overtimeHours: ot });
    await enqueueSync('attendance', 'update', log.id, `Check-out by supervisor: ${log.employeeName}`, { id: log.id, checkOut: closed.checkOut }, isOnline);
    notify(`${log.employeeName} checked out at ${closed.checkOut}.`);
  }

  const visible = rows.filter((r) => statusFilter === 'all' || r.state === statusFilter);

  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Team attendance today</h2>
          <p className="card-desc">Mark workers without a phone present, or close forgotten shifts.</p>
        </div>
        <select className="select" style={{ width: 'auto' }} value={siteFilter} onChange={(e) => setSiteFilter(e.target.value)} aria-label="Filter by site">
          <option value="all">All sites</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>{p.code}</option>
          ))}
        </select>
      </div>
      <div className="card-body" style={{ paddingBottom: 8 }}>
        <div className="segmented">
          {([
            ['all', `All ${rows.length}`],
            ['onsite', `On site ${counts.onsite}`],
            ['done', `Checked out ${counts.done}`],
            ['absent', `Not in ${counts.absent}`],
          ] as const).map(([key, label]) => (
            <button key={key} type="button" className={statusFilter === key ? 'active' : ''} onClick={() => setStatusFilter(key)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Staff</th>
              <th>Site</th>
              <th>In / Out</th>
              <th>Verification</th>
              <th className="text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 && (
              <tr>
                <td colSpan={5} className="text-muted" style={{ textAlign: 'center', padding: 24 }}>No staff match this filter.</td>
              </tr>
            )}
            {visible.map(({ e, log, state }) => (
              <tr key={e.id}>
                <td>
                  <div className="font-semibold">{e.name}</div>
                  <div className="text-muted" style={{ fontSize: 12 }}>{e.role}</div>
                </td>
                <td className="mono">{projects.find((p) => p.id === (log?.projectId ?? e.projectId))?.code ?? '-'}</td>
                <td className="mono">
                  {log ? `${log.checkIn} – ${log.checkOut ?? '…'}` : <span className="text-muted">—</span>}
                </td>
                <td>
                  {log ? <GeofenceBadge log={log} /> : <span className="badge badge-neutral">Not in</span>}
                  {log?.note && <div className="text-muted" style={{ fontSize: 11.5, marginTop: 3 }}>{log.note}</div>}
                </td>
                <td className="text-right">
                  {state === 'absent' && (
                    <button type="button" className="btn btn-success btn-sm" onClick={() => markPresent(e.id, e.name, e.projectId)}>
                      <UserCheck size={13} /> Mark present
                    </button>
                  )}
                  {state === 'onsite' && log && (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => checkOutFor(log)}>
                      <LogOut size={13} /> Check out
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
