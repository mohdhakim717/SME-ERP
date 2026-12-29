import { db } from '../db/database';
import type { Employee, UserAccount, UserRole } from '../types/erp';

const SESSION_KEY = 'binacore.session.v1';
const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 5;

/** Demo-only PIN for seeded accounts. New accounts always get a random PIN and must change it on first login. */
export const DEMO_PIN = '123456';

export const DEMO_ACCOUNTS: { userId: string; name: string; role: UserRole }[] = [
  { userId: 'BC-0001', name: 'System Administrator', role: 'Admin' },
  { userId: 'BC-0002', name: "Dato' Ir. Razali Hamid", role: 'Director' },
  { userId: 'BC-0003', name: 'Ir. Ahmad Faiz', role: 'Site Engineer' },
  { userId: 'BC-0004', name: 'Nur Aina', role: 'Quantity Surveyor' },
  { userId: 'BC-0005', name: 'Darren Tan', role: 'Site Supervisor' },
  { userId: 'BC-0006', name: 'Kavitha', role: 'Accounts' },
  { userId: 'BC-0007', name: 'Farah Izzati', role: 'HR' },
  { userId: 'BC-0008', name: 'Lee Mei Ling', role: 'Procurement' },
  { userId: 'BC-0009', name: 'Muthu Rajan', role: 'Site Worker' },
];

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function fallbackHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0;
  }
  return `fnv:${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

/** PIN hash salted with the User ID. Demo-grade only — production must verify on the server (bcrypt/argon2). */
export async function hashPin(userId: string, pin: string): Promise<string> {
  const input = `binacore:${userId.toUpperCase()}:${pin}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
    return toHex(buf);
  }
  return fallbackHash(input);
}

export function normalizeUserId(raw: string): string {
  const v = raw.trim().toUpperCase().replace(/\s+/g, '');
  const m = /^BC-?(\d{1,4})$/.exec(v);
  return m ? `BC-${m[1].padStart(4, '0')}` : v;
}

export function validateNewPin(pin: string): string | null {
  if (!/^\d{6}$/.test(pin)) return 'PIN must be exactly 6 digits.';
  if (/^(\d)\1{5}$/.test(pin)) return 'PIN cannot be the same digit repeated.';
  const digits = pin.split('').map(Number);
  const asc = digits.every((d, i) => i === 0 || d === (digits[i - 1] + 1) % 10);
  const desc = digits.every((d, i) => i === 0 || d === (digits[i - 1] + 9) % 10);
  if (asc || desc) return 'PIN cannot be a running sequence like 123456.';
  return null;
}

export function generatePin(): string {
  for (;;) {
    const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000;
    const pin = String(n).padStart(6, '0');
    if (!validateNewPin(pin)) return pin;
  }
}

export async function nextUserId(): Promise<string> {
  const all = await db.users.toArray();
  const max = all.reduce((m, u) => Math.max(m, Number(u.userId.replace(/\D/g, '')) || 0), 0);
  return `BC-${String(max + 1).padStart(4, '0')}`;
}

export async function createUserAccount(input: {
  name: string;
  role: UserRole;
  employeeId?: string;
  phone?: string;
  email?: string;
  createdBy: string;
}): Promise<{ account: UserAccount; pin: string }> {
  const userId = await nextUserId();
  const pin = generatePin();
  const account: UserAccount = {
    id: `usr-${userId.slice(3)}`,
    userId,
    name: input.name,
    role: input.role,
    employeeId: input.employeeId,
    phone: input.phone,
    email: input.email,
    pinHash: await hashPin(userId, pin),
    status: 'Active',
    mustChangePin: true,
    failedAttempts: 0,
    createdAt: new Date().toISOString(),
    createdBy: input.createdBy,
  };
  await db.users.add(account);
  return { account, pin };
}

export async function resetUserPin(user: UserAccount): Promise<string> {
  const pin = generatePin();
  await db.users.update(user.id, {
    pinHash: await hashPin(user.userId, pin),
    mustChangePin: true,
    failedAttempts: 0,
    lockedUntil: undefined,
  });
  return pin;
}

export type LoginResult = { ok: true; user: UserAccount } | { ok: false; error: string };

export async function login(rawUserId: string, pin: string): Promise<LoginResult> {
  const userId = normalizeUserId(rawUserId);
  const user = await db.users.where('userId').equals(userId).first();
  const generic = 'Invalid User ID or PIN.';
  if (!user) return { ok: false, error: generic };

  if (user.status !== 'Active') {
    return { ok: false, error: 'This account is suspended. Please contact HR or your administrator.' };
  }
  if (user.lockedUntil && Date.parse(user.lockedUntil) > Date.now()) {
    const mins = Math.ceil((Date.parse(user.lockedUntil) - Date.now()) / 60000);
    return { ok: false, error: `Too many failed attempts. Try again in ${mins} minute${mins > 1 ? 's' : ''}.` };
  }

  const hash = await hashPin(user.userId, pin);
  if (hash !== user.pinHash) {
    const attempts = user.failedAttempts + 1;
    if (attempts >= MAX_ATTEMPTS) {
      await db.users.update(user.id, {
        failedAttempts: 0,
        lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60000).toISOString(),
      });
      return { ok: false, error: `Account locked for ${LOCK_MINUTES} minutes after ${MAX_ATTEMPTS} failed attempts.` };
    }
    await db.users.update(user.id, { failedAttempts: attempts });
    return { ok: false, error: `${generic} ${MAX_ATTEMPTS - attempts} attempt(s) left.` };
  }

  const updated: Partial<UserAccount> = {
    failedAttempts: 0,
    lockedUntil: undefined,
    lastLoginAt: new Date().toISOString(),
  };
  await db.users.update(user.id, updated);
  return { ok: true, user: { ...user, ...updated } };
}

export async function changePin(user: UserAccount, currentPin: string | null, newPin: string): Promise<string | null> {
  if (currentPin !== null) {
    const currentHash = await hashPin(user.userId, currentPin);
    if (currentHash !== user.pinHash) return 'Current PIN is incorrect.';
  }
  const invalid = validateNewPin(newPin);
  if (invalid) return invalid;
  const newHash = await hashPin(user.userId, newPin);
  if (newHash === user.pinHash) return 'New PIN must be different from the current PIN.';
  await db.users.update(user.id, { pinHash: newHash, mustChangePin: false });
  return null;
}

export function persistSession(accountId: string): void {
  localStorage.setItem(SESSION_KEY, accountId);
}

export function clearSession(): void {
  localStorage.removeItem(SESSION_KEY);
}

export async function restoreSession(): Promise<UserAccount | null> {
  const id = localStorage.getItem(SESSION_KEY);
  if (!id) return null;
  const user = await db.users.get(id);
  if (!user || user.status !== 'Active') {
    clearSession();
    return null;
  }
  return user;
}

const EXTRA_EMPLOYEES: Employee[] = [
  {
    id: 'emp-6',
    empNo: 'EMP-006',
    name: 'Muthu a/l Rajan',
    icNo: '880305-07-5517',
    role: 'General Worker',
    department: 'Site Ops',
    projectId: 'proj-1',
    basicSalary: 1900,
    allowance: 300,
    epfNo: '25118302',
    socsoNo: '880305075517',
    taxStatus: 'Married (Spouse Not Working)',
    children: 3,
    phone: '011-2345 6671',
    joinDate: '2024-02-01',
    status: 'Active',
  },
  {
    id: 'emp-7',
    empNo: 'EMP-007',
    name: 'Farah Izzati binti Kamal',
    icNo: '940612-10-6214',
    role: 'HR & Admin Executive',
    department: 'HR & Admin',
    basicSalary: 4100,
    allowance: 300,
    epfNo: '23901184',
    socsoNo: '940612106214',
    taxStatus: 'Single',
    children: 0,
    phone: '012-778 9012',
    joinDate: '2022-08-15',
    status: 'Active',
  },
  {
    id: 'emp-8',
    empNo: 'EMP-008',
    name: 'Lee Mei Ling',
    icNo: '920921-14-5508',
    role: 'Procurement Executive',
    department: 'Procurement',
    basicSalary: 4400,
    allowance: 350,
    epfNo: '22661048',
    socsoNo: '920921145508',
    taxStatus: 'Married (Spouse Working)',
    children: 1,
    phone: '016-330 4471',
    joinDate: '2023-04-03',
    status: 'Active',
  },
];

const DEMO_EMPLOYEE_LINK: Record<string, string | undefined> = {
  'BC-0003': 'emp-1',
  'BC-0004': 'emp-2',
  'BC-0005': 'emp-4',
  'BC-0006': 'emp-5',
  'BC-0007': 'emp-7',
  'BC-0008': 'emp-8',
  'BC-0009': 'emp-6',
};

export async function seedUsersIfEmpty(): Promise<void> {
  if ((await db.users.count()) > 0) return;

  for (const emp of EXTRA_EMPLOYEES) {
    if (!(await db.employees.get(emp.id))) await db.employees.put(emp);
  }

  const now = new Date().toISOString();
  const accounts: UserAccount[] = [];
  for (const demo of DEMO_ACCOUNTS) {
    const employeeId = DEMO_EMPLOYEE_LINK[demo.userId];
    const emp = employeeId ? await db.employees.get(employeeId) : undefined;
    accounts.push({
      id: `usr-${demo.userId.slice(3)}`,
      userId: demo.userId,
      name: emp?.name ?? demo.name,
      role: demo.role,
      employeeId,
      phone: emp?.phone,
      pinHash: await hashPin(demo.userId, DEMO_PIN),
      status: 'Active',
      mustChangePin: false,
      failedAttempts: 0,
      createdAt: now,
      createdBy: 'System Seed',
    });
  }
  await db.users.bulkPut(accounts);
}
