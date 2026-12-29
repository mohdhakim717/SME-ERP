import Dexie, { type Table } from 'dexie';
import type {
  AttendanceLog,
  BQItem,
  DeliveryOrder,
  Employee,
  Invoice,
  LeaveRequest,
  MaterialStock,
  PayrollRecord,
  PettyCashExpense,
  ProgressClaim,
  Project,
  PurchaseOrder,
  PurchaseRequest,
  SiteDiary,
  SubcontractorClaim,
  Supplier,
  SyncQueueItem,
  UserAccount,
  VariationOrder,
} from '../types/erp';

export class BinaCoreDB extends Dexie {
  projects!: Table<Project, string>;
  siteDiaries!: Table<SiteDiary, string>;
  purchaseRequests!: Table<PurchaseRequest, string>;
  materialStock!: Table<MaterialStock, string>;
  suppliers!: Table<Supplier, string>;
  purchaseOrders!: Table<PurchaseOrder, string>;
  deliveryOrders!: Table<DeliveryOrder, string>;
  bqItems!: Table<BQItem, string>;
  progressClaims!: Table<ProgressClaim, string>;
  variationOrders!: Table<VariationOrder, string>;
  subcontractorClaims!: Table<SubcontractorClaim, string>;
  invoices!: Table<Invoice, string>;
  pettyCash!: Table<PettyCashExpense, string>;
  employees!: Table<Employee, string>;
  attendance!: Table<AttendanceLog, string>;
  leaveRequests!: Table<LeaveRequest, string>;
  payroll!: Table<PayrollRecord, string>;
  syncQueue!: Table<SyncQueueItem, string>;
  users!: Table<UserAccount, string>;

  constructor() {
    super('BinaCoreERP_MY');
    this.version(1).stores({
      projects: 'id, code, status, state',
      siteDiaries: 'id, projectId, date, syncStatus',
      purchaseRequests: 'id, prNumber, projectId, status, syncStatus',
      materialStock: 'id, sku, projectId, category',
      suppliers: 'id, code, category',
      purchaseOrders: 'id, poNumber, projectId, supplierId, status',
      deliveryOrders: 'id, doNumber, poNumber, projectId, grnStatus',
      bqItems: 'id, projectId, itemCode, trade',
      progressClaims: 'id, claimNo, projectId, status',
      variationOrders: 'id, voNumber, projectId, status',
      subcontractorClaims: 'id, refNo, projectId, status',
      invoices: 'id, number, docType, projectId, status, myInvoisStatus',
      pettyCash: 'id, refNo, projectId, date, status, syncStatus',
      employees: 'id, empNo, department, status',
      attendance: 'id, employeeId, projectId, date, syncStatus',
      leaveRequests: 'id, employeeId, status',
      payroll: 'id, period, employeeId, status',
      syncQueue: 'id, entity, status, createdAt',
    });
    // v2: login accounts with unique User IDs (e.g. BC-0007)
    this.version(2).stores({
      users: 'id, &userId, role, employeeId, status',
    });
  }
}

export const db = new BinaCoreDB();

/** Site coordinates used for GPS geofenced check-in (radius in metres). */
const SITE_GEOFENCES: Record<string, { latitude: number; longitude: number; geofenceRadiusM: number }> = {
  'proj-1': { latitude: 3.0466, longitude: 101.5582, geofenceRadiusM: 300 },
  'proj-2': { latitude: 2.9613, longitude: 101.7556, geofenceRadiusM: 250 },
  'proj-3': { latitude: 1.5353, longitude: 103.657, geofenceRadiusM: 200 },
  'proj-4': { latitude: 5.3991, longitude: 100.3638, geofenceRadiusM: 300 },
};

export async function ensureSiteGeofences(): Promise<void> {
  const projects = await db.projects.toArray();
  for (const p of projects) {
    const fence = SITE_GEOFENCES[p.id];
    if (fence && p.latitude == null) {
      await db.projects.update(p.id, fence);
    }
  }
}

export function createUuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export async function enqueueSync(
  entity: string,
  action: 'create' | 'update' | 'delete',
  recordId: string,
  summary: string,
  payload: unknown,
  isOnline: boolean
): Promise<SyncQueueItem> {
  const item: SyncQueueItem = {
    id: createUuid(),
    entity,
    action,
    recordId,
    summary,
    payload,
    status: isOnline ? 'synced' : 'pending',
    createdAt: new Date().toISOString(),
    syncedAt: isOnline ? new Date().toISOString() : undefined,
    attempts: isOnline ? 1 : 0,
  };
  await db.syncQueue.put(item);
  return item;
}

export async function flushSyncQueue(): Promise<number> {
  const pending = await db.syncQueue.where('status').equals('pending').toArray();
  const now = new Date().toISOString();

  await db.transaction(
    'rw',
    [db.syncQueue, db.siteDiaries, db.purchaseRequests, db.deliveryOrders, db.pettyCash, db.attendance],
    async () => {
      for (const item of pending) {
        await db.syncQueue.update(item.id, {
          status: 'synced',
          syncedAt: now,
          attempts: item.attempts + 1,
        });

        if (item.entity === 'siteDiary') {
          await db.siteDiaries.update(item.recordId, { syncStatus: 'synced' });
        } else if (item.entity === 'purchaseRequest') {
          await db.purchaseRequests.update(item.recordId, { syncStatus: 'synced' });
        } else if (item.entity === 'deliveryOrder') {
          await db.deliveryOrders.update(item.recordId, { syncStatus: 'synced' });
        } else if (item.entity === 'pettyCash') {
          await db.pettyCash.update(item.recordId, { syncStatus: 'synced' });
        } else if (item.entity === 'attendance') {
          await db.attendance.update(item.recordId, { syncStatus: 'synced' });
        }
      }
    }
  );

  return pending.length;
}
