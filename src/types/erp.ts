export type UserRole =
  | 'Admin'
  | 'Director'
  | 'Quantity Surveyor'
  | 'Site Engineer'
  | 'Site Supervisor'
  | 'Procurement'
  | 'Accounts'
  | 'HR'
  | 'Site Worker';

export interface UserAccount {
  id: string;
  userId: string; // login ID, e.g. BC-0007
  name: string;
  role: UserRole;
  employeeId?: string;
  phone?: string;
  email?: string;
  pinHash: string;
  status: 'Active' | 'Suspended';
  mustChangePin: boolean;
  failedAttempts: number;
  lockedUntil?: string;
  lastLoginAt?: string;
  createdAt: string;
  createdBy: string;
}

export type ProjectStatus = 'Active' | 'Tendering' | 'On Hold' | 'Completed' | 'DLP';

export interface Project {
  id: string;
  code: string;
  name: string;
  client: string;
  location: string;
  state: string;
  cidbGrade: string;
  contractValue: number;
  retentionRate: number; // e.g., 5 (%)
  startDate: string;
  endDate: string;
  progressPct: number;
  status: ProjectStatus;
  siteManager: string;
  latitude?: number;
  longitude?: number;
  geofenceRadiusM?: number;
  updatedAt: string;
  version: number;
}

export interface SiteDiary {
  id: string;
  projectId: string;
  date: string;
  weather: 'Sunny' | 'Cloudy' | 'Light Rain' | 'Heavy Rain';
  manpowerCount: number;
  machinery: string;
  workSummary: string;
  issues: string;
  photos: string[]; // compressed base64 data URLs
  recordedBy: string;
  syncStatus: 'synced' | 'pending';
  createdAt: string;
}

export type ApprovalStatus = 'Pending' | 'Approved' | 'Rejected' | 'Ordered';

export interface PurchaseRequest {
  id: string;
  prNumber: string;
  projectId: string;
  itemDescription: string;
  category: 'Materials' | 'Equipment Rental' | 'Subcon' | 'Safety PPE' | 'Fuel';
  quantity: number;
  unit: string;
  estimatedCost: number;
  urgency: 'Normal' | 'Urgent';
  requiredDate: string;
  requestedBy: string;
  status: ApprovalStatus;
  syncStatus: 'synced' | 'pending';
  createdAt: string;
}

export interface MaterialStock {
  id: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  projectId: string;
  quantity: number;
  minLevel: number;
  unitCost: number;
  lastUpdated: string;
}

export interface Supplier {
  id: string;
  code: string;
  name: string;
  category: string;
  tin: string; // LHDN Tax Identification Number
  ssmNo: string;
  contactPerson: string;
  phone: string;
  email: string;
  terms: string;
}

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  prId?: string;
  projectId: string;
  supplierId: string;
  description: string;
  amount: number;
  sstRate: number;
  totalAmount: number;
  issueDate: string;
  deliveryDate: string;
  status: 'Draft' | 'Issued' | 'Partially Delivered' | 'Delivered' | 'Closed';
  version: number;
}

export interface DeliveryOrder {
  id: string;
  doNumber: string;
  poNumber: string;
  projectId: string;
  supplierName: string;
  itemsSummary: string;
  receivedDate: string;
  receivedBy: string;
  grnStatus: 'Verified' | 'Discrepancy' | 'Pending Inspection';
  syncStatus: 'synced' | 'pending';
}

export interface BQItem {
  id: string;
  projectId: string;
  itemCode: string;
  trade: string;
  description: string;
  unit: string;
  contractQty: number;
  unitRate: number;
  completedQty: number;
  version: number;
  updatedAt: string;
}

export interface ProgressClaim {
  id: string;
  claimNo: string;
  projectId: string;
  periodEnd: string;
  grossWorkDone: number;
  previousCertified: number;
  thisClaimAmount: number;
  retentionDeduction: number;
  netCertified: number;
  status: 'Draft' | 'Submitted' | 'Certified' | 'Paid';
  notes: string;
}

export interface VariationOrder {
  id: string;
  voNumber: string;
  projectId: string;
  title: string;
  reason: string;
  estimatedAmount: number;
  timeImpactDays: number;
  status: 'Proposed' | 'Submitted' | 'Approved' | 'Rejected';
  submittedDate: string;
}

export interface SubcontractorClaim {
  id: string;
  refNo: string;
  projectId: string;
  subcontractor: string;
  trade: string;
  claimAmount: number;
  retentionPct: number;
  netPayable: number;
  status: 'Pending QS' | 'Verified' | 'Paid';
  claimDate: string;
}

export interface InvoiceLine {
  description: string;
  quantity: number;
  unitPrice: number;
  sstApplicable: boolean;
}

export interface Invoice {
  id: string;
  docType: 'Quotation' | 'Invoice' | 'Credit Note';
  number: string;
  projectId: string;
  clientName: string;
  clientTin: string;
  clientSsm: string;
  issueDate: string;
  dueDate: string;
  lines: InvoiceLine[];
  sstRate: number; // e.g., 6 or 8 (%)
  subtotal: number;
  sstAmount: number;
  totalAmount: number;
  paidAmount: number;
  status: 'Draft' | 'Sent' | 'Partially Paid' | 'Paid' | 'Overdue';
  myInvoisStatus: 'Not Submitted' | 'Queued' | 'Valid' | 'Rejected';
  myInvoisUuid?: string;
  myInvoisSubmittedAt?: string;
}

export interface PettyCashExpense {
  id: string;
  refNo: string;
  projectId: string;
  date: string;
  category: 'Petrol / Toll' | 'Site Consumables' | 'Hardware' | 'Meals' | 'Permit / Fee';
  description: string;
  amount: number;
  receiptPhoto?: string;
  claimedBy: string;
  status: 'Pending' | 'Approved' | 'Reimbursed';
  syncStatus: 'synced' | 'pending';
}

export interface Employee {
  id: string;
  empNo: string;
  name: string;
  icNo: string;
  role: string;
  department: 'Site Ops' | 'QS & Tender' | 'Procurement' | 'Accounts' | 'HR & Admin' | 'Management';
  projectId?: string;
  basicSalary: number;
  allowance: number;
  epfNo: string;
  socsoNo: string;
  taxStatus: 'Single' | 'Married (Spouse Working)' | 'Married (Spouse Not Working)';
  children: number;
  phone: string;
  email?: string;
  joinDate?: string;
  status: 'Active' | 'Inactive';
}

export interface AttendanceLog {
  id: string;
  employeeId: string;
  employeeName: string;
  projectId: string;
  date: string;
  checkIn: string;
  checkOut?: string;
  overtimeHours: number;
  latitude?: number;
  longitude?: number;
  checkInAt?: string;
  checkOutAt?: string;
  checkOutLatitude?: number;
  checkOutLongitude?: number;
  accuracyM?: number;
  distanceM?: number;
  withinGeofence?: boolean;
  selfie?: string;
  note?: string;
  userId?: string;
  method: 'GPS PWA' | 'Manual';
  syncStatus: 'synced' | 'pending';
}

export interface LeaveRequest {
  id: string;
  employeeId: string;
  employeeName: string;
  leaveType: 'Annual' | 'Medical' | 'Emergency' | 'Unpaid';
  startDate: string;
  endDate: string;
  days: number;
  reason: string;
  status: 'Pending' | 'Approved' | 'Rejected';
}

export interface PayrollRecord {
  id: string;
  period: string; // YYYY-MM
  employeeId: string;
  employeeName: string;
  basicSalary: number;
  allowance: number;
  overtimePay: number;
  grossPay: number;
  epfEmployee: number;
  epfEmployer: number;
  socsoEmployee: number;
  socsoEmployer: number;
  eisEmployee: number;
  eisEmployer: number;
  pcbTax: number;
  netPay: number;
  status: 'Draft' | 'Finalized' | 'Paid';
}

export interface SyncQueueItem {
  id: string; // client-generated UUID (idempotency_key)
  entity: string;
  action: 'create' | 'update' | 'delete';
  recordId: string;
  summary: string;
  payload: unknown;
  status: 'pending' | 'synced' | 'failed';
  createdAt: string;
  syncedAt?: string;
  attempts: number;
}
