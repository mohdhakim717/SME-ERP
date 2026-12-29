import type { AttendanceLog } from '../types/erp';

export function hhmm(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function attendanceStartMs(l: AttendanceLog): number {
  return l.checkInAt ? Date.parse(l.checkInAt) : new Date(`${l.date}T${l.checkIn}:00`).getTime();
}

export function attendanceEndMs(l: AttendanceLog): number | undefined {
  if (l.checkOutAt) return Date.parse(l.checkOutAt);
  if (l.checkOut) return new Date(`${l.date}T${l.checkOut}:00`).getTime();
  return undefined;
}

/** Worked hours, deducting a 1-hour meal break for shifts longer than 5 hours. */
export function attendanceWorkedHours(l: AttendanceLog, nowMs = Date.now()): number {
  const end = attendanceEndMs(l) ?? nowMs;
  let h = (end - attendanceStartMs(l)) / 3_600_000;
  if (h > 5) h -= 1;
  return Math.max(0, h);
}

/** Overtime beyond a normal 8-hour working day, rounded down to the nearest 0.5h. */
export function overtimeFromHours(h: number): number {
  return Math.max(0, Math.floor((h - 8) * 2) / 2);
}

export function greetingFor(d: Date): string {
  const h = d.getHours();
  if (h < 12) return 'Selamat pagi';
  if (h < 15) return 'Selamat tengah hari';
  if (h < 19) return 'Selamat petang';
  return 'Selamat malam';
}
