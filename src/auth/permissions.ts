import type { UserRole } from '../types/erp';

export type PageId = 'dashboard' | 'checkin' | 'site-ops' | 'procurement' | 'finance' | 'hr' | 'users' | 'sync';

export type Permission =
  | `view:${PageId}`
  | 'project:manage'
  | 'diary:create'
  | 'pr:create'
  | 'pr:approve'
  | 'stock:adjust'
  | 'po:manage'
  | 'qs:manage'
  | 'finance:manage'
  | 'hr:staff'
  | 'hr:payroll'
  | 'hr:leave'
  | 'attendance:team'
  | 'users:manage'
  | 'system:reset';

export const ALL_ROLES: UserRole[] = [
  'Admin',
  'Director',
  'Quantity Surveyor',
  'Site Engineer',
  'Site Supervisor',
  'Procurement',
  'Accounts',
  'HR',
  'Site Worker',
];

const EVERYTHING: Permission[] = [
  'view:dashboard', 'view:checkin', 'view:site-ops', 'view:procurement', 'view:finance', 'view:hr', 'view:users', 'view:sync',
  'project:manage', 'diary:create', 'pr:create', 'pr:approve', 'stock:adjust', 'po:manage', 'qs:manage',
  'finance:manage', 'hr:staff', 'hr:payroll', 'hr:leave', 'attendance:team', 'users:manage', 'system:reset',
];

export const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  Admin: EVERYTHING,
  Director: EVERYTHING.filter((p) => p !== 'system:reset'),
  'Quantity Surveyor': [
    'view:dashboard', 'view:checkin', 'view:site-ops', 'view:procurement', 'view:sync',
    'diary:create', 'pr:create', 'pr:approve', 'qs:manage',
  ],
  'Site Engineer': [
    'view:dashboard', 'view:checkin', 'view:site-ops', 'view:procurement', 'view:sync',
    'diary:create', 'pr:create', 'stock:adjust', 'attendance:team',
  ],
  'Site Supervisor': [
    'view:checkin', 'view:site-ops', 'view:sync',
    'diary:create', 'pr:create', 'stock:adjust', 'attendance:team',
  ],
  Procurement: [
    'view:dashboard', 'view:checkin', 'view:site-ops', 'view:procurement', 'view:sync',
    'pr:approve', 'po:manage', 'stock:adjust',
  ],
  Accounts: [
    'view:dashboard', 'view:checkin', 'view:procurement', 'view:finance', 'view:sync',
    'finance:manage',
  ],
  HR: [
    'view:checkin', 'view:hr', 'view:users', 'view:sync',
    'hr:staff', 'hr:payroll', 'hr:leave', 'attendance:team', 'users:manage',
  ],
  'Site Worker': ['view:checkin', 'view:sync'],
};

export const ROLE_INFO: Record<UserRole, { summary: string; badge: string }> = {
  Admin: { summary: 'Full system control incl. demo reset', badge: 'badge-danger' },
  Director: { summary: 'All modules, approvals and user admin', badge: 'badge-danger' },
  'Quantity Surveyor': { summary: 'BQ, claims, VO, PR approval', badge: 'badge-info' },
  'Site Engineer': { summary: 'Site diary, PR, stock, team attendance', badge: 'badge-info' },
  'Site Supervisor': { summary: 'Site diary, PR, team check-in', badge: 'badge-warning' },
  Procurement: { summary: 'PR approval, PO, DO/GRN, stock', badge: 'badge-info' },
  Accounts: { summary: 'Invoices, SST, MyInvois, petty cash', badge: 'badge-success' },
  HR: { summary: 'Staff onboarding, payroll, leave, user IDs', badge: 'badge-success' },
  'Site Worker': { summary: 'Own check-in / check-out only', badge: 'badge-neutral' },
};

export const PAGE_LABELS: Record<PageId, string> = {
  dashboard: 'Dashboard',
  checkin: 'Check-In',
  'site-ops': 'Site & Project Ops',
  procurement: 'Procurement & QS',
  finance: 'Finance & MyInvois',
  hr: 'HR & Payroll',
  users: 'Users & Access',
  sync: 'Sync Queue',
};

/** Rows shown in the permission matrix on the Users & Access page. */
export const PERMISSION_MATRIX: { label: string; perm: Permission }[] = [
  { label: 'Dashboard (financial KPIs)', perm: 'view:dashboard' },
  { label: 'Own GPS check-in', perm: 'view:checkin' },
  { label: 'Team attendance / mark present', perm: 'attendance:team' },
  { label: 'Site Ops module', perm: 'view:site-ops' },
  { label: 'Create projects', perm: 'project:manage' },
  { label: 'Log site diary', perm: 'diary:create' },
  { label: 'Raise purchase request', perm: 'pr:create' },
  { label: 'Approve purchase request', perm: 'pr:approve' },
  { label: 'Adjust store stock', perm: 'stock:adjust' },
  { label: 'Procurement & QS module', perm: 'view:procurement' },
  { label: 'Issue PO / record DO', perm: 'po:manage' },
  { label: 'BQ, claims & VO', perm: 'qs:manage' },
  { label: 'Finance module', perm: 'view:finance' },
  { label: 'Invoices & MyInvois submit', perm: 'finance:manage' },
  { label: 'HR module', perm: 'view:hr' },
  { label: 'Onboard / edit staff', perm: 'hr:staff' },
  { label: 'View payroll & payslips', perm: 'hr:payroll' },
  { label: 'Approve leave', perm: 'hr:leave' },
  { label: 'Create user IDs / reset PIN', perm: 'users:manage' },
  { label: 'Reset demo database', perm: 'system:reset' },
];

export function hasPermission(role: UserRole, perm: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(perm) ?? false;
}

/** Roles an actor is allowed to grant. Prevents privilege escalation (e.g. HR cannot create a Director). */
export function assignableRoles(actor: UserRole): UserRole[] {
  if (actor === 'Admin') return ALL_ROLES;
  if (actor === 'Director') return ALL_ROLES.filter((r) => r !== 'Admin');
  if (actor === 'HR') return ALL_ROLES.filter((r) => r !== 'Admin' && r !== 'Director');
  return [];
}

const PAGE_ORDER: PageId[] = ['dashboard', 'checkin', 'site-ops', 'procurement', 'finance', 'hr', 'users', 'sync'];

export function allowedPages(role: UserRole): PageId[] {
  return PAGE_ORDER.filter((p) => hasPermission(role, `view:${p}`));
}

export function landingPage(role: UserRole): PageId {
  return allowedPages(role)[0] ?? 'checkin';
}
