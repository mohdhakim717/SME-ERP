# BinaCore ERP — Malaysian SME Contractor PWA

An offline-first **Progressive Web App (PWA)** ERP system designed for Malaysian SME construction and engineering contractors. Built with **React + TypeScript + Vite + vite-plugin-pwa + Dexie.js (IndexedDB)**, Vanilla CSS, and a companion **PostgreSQL + Node.js API** scaffold.

## Modules (All 4 Phases Implemented)

| Phase | Module | Capabilities |
|---|---|---|
| **Phase 1** | Core Site & Project Ops | Project registry (CIDB grade, retention rate, progress), offline **Daily Site Diary** with client-side photo compression, **Purchase Requests (PR)** with role-based approval workflow, and **Store & Materials** low-stock tracker. |
| **Phase 2** | Procurement & QS | **Suppliers** (LHDN TIN / SSM), **Purchase Orders (PO)**, **Delivery Orders / GRN**, **Bill of Quantities (BQ)** with optimistic-locking version tracking & CSV export, **Progress Claims (IPC)** with 5% retention sum calculation, **Variation Orders (VO)**, and **Subcontractor Claims**. |
| **Phase 3** | Finance & MY Compliance | **Quotations & Tax Invoices**, **SST (6% / 8% / Exempt)** calculation, printable PDF view, **LHDN MyInvois (UBL 2.1 JSON)** payload builder & sandbox submission flow, and **Petty Cash** claims with receipt photo capture. |
| **Phase 4** | HR & Statutory Payroll | **GPS Site Check-In** attendance (Geolocation API), **Leave Requests**, staff directory, and Malaysian statutory payroll calculator (**EPF/KWSP**, **SOCSO/PERKESO**, **EIS/SIP**, estimated **PCB/MTD**) with printable payslips & CSV export. |

## Offline-First PWA Architecture

- **Installable** on Android, iOS/iPadOS (with Safari *Add to Home Screen* guidance banner), Windows, and macOS via `vite-plugin-pwa` + Workbox caching.
- **IndexedDB storage (Dexie.js)** pre-seeded with realistic Malaysian contractor demo data.
- **Outbox Sync Queue (`Sync Queue` page)** with client-generated **UUID idempotency keys**, simulated offline mode toggle, manual *Sync Now*, and automatic flush on reconnection.
- **Client-side image compression** (`canvas`) shrinks site photos & receipts before offline storage.

## Quick Start

```bash
npm install
npm run dev
```

Build production PWA bundle:

```bash
npm run build
npm run preview
```

### Optional Backend & PostgreSQL Scaffold

```bash
# Start PostgreSQL 16 with server/schema.sql loaded automatically
docker compose up -d

# Start reference API server (idempotent /api/sync/batch + /api/myinvois/submit hook)
node server/index.mjs
```

## Notes for Production Deployment

- **LHDN MyInvois:** Connect your company's `LHDN_CLIENT_ID` / `LHDN_CLIENT_SECRET` and digital signing (XAdES) on the backend before live e-Invoice submission.
- **Statutory Payroll:** Verify EPF/SOCSO/EIS/PCB deductions against the latest official KWSP, PERKESO, and LHDN schedule tables before filing.
- **Auth & RBAC:** Replace the demo role-switcher with JWT/session authentication (or Firebase Auth / SSO) on the backend API.
