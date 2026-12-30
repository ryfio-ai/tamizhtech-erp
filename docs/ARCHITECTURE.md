# TamizhTech ERP — System Architecture

## 1. High-Level Overview

TamizhTech ERP is a Next.js 14 (App Router) monolithic web application backed by MongoDB Atlas (via both Prisma ORM and the native `mongodb` driver), NextAuth.js for interactive sessions, an OAuth 2.1 + JSON-RPC MCP server for AI/external tool integrations, and Vercel Blob / Resend / Nodemailer adapters for file storage and outbound email.

```mermaid
flowchart TB
  Website["tamizh-tech Website"] -->|"HTTPS JSON + Signed IP Proxy Header"| PublicAPI["Public Ingestion APIs (/api/public/v1/*)"]
  PublicForms["Public People Forms (/people-public/*)"] -->|"Rate-limited REST"| PeoplePublicAPI["People Public APIs (/api/v2/people/public/*)"]
  StaffBrowser["ERP Web Users"] -->|"NextAuth Cookie Session"| Middleware["middleware.ts Auth Gate"]
  Middleware --> DashboardApp["App Router Dashboard UI"]
  DashboardApp --> InternalAPI["Protected ERP REST APIs (/api/*)"]
  MCPClient["MCP / AI Clients"] -->|"OAuth 2.1 Bearer JWT"| MCPServer["MCP Endpoint (/api/mcp)"]

  PublicAPI --> Prisma["Prisma ORM + MongoDB"]
  PeoplePublicAPI --> MongoNative["Native MongoDB Driver"]
  InternalAPI --> Prisma
  InternalAPI --> MongoNative
  MCPServer --> Prisma
  MCPServer --> MongoNative

  Prisma --> MongoDB[("MongoDB Atlas")]
  MongoNative --> MongoDB
  InternalAPI --> Blob["Vercel Private Blob / Local Fallback"]
  InternalAPI --> Mail["Resend API / Gmail SMTP"]
```

---

## 2. Tech Stack & Directory Layout

- **Framework:** Next.js `14.2.35` (App Router, React 18, TypeScript, Tailwind CSS with CSS-variable Light/Dark theme tokens + Radix UI primitives, `@tanstack/react-query`, `@tanstack/react-table`, `react-hook-form` + `zod`, `cmdk`, `@dnd-kit`, `papaparse`, `bwip-js`, `@zxing/browser`, Recharts)
- **Database:** MongoDB Atlas via `@prisma/client` (`prisma/schema.prisma`) and `mongodb` (`lib/mongodb.ts`)
- **PWA & Offline Policy:** Installable Web App (`app/manifest.ts` + `public/sw.js`) that caches only immutable build static assets & icons and strictly never caches `/api/*`, HTML routes, RSC payloads, or private files.
- **PDF Rendering:** `@react-pdf/renderer` for business documents (`BusinessDocumentPDFTemplate`, `DeliveryChallanPDFTemplate`, `CertificatePDFTemplate`) and `pngjs` + `fontkit` 300-DPI image-flattened AES-256 PDF engine (`lib/people/rasterPdfEngine.ts`) for People Letters & Certificates
- **Key Source Directories:**
  - `app/(dashboard)/` — Authenticated UI routes (`/`, `/submissions`, `/clients`, `/quotations`, `/orders`, `/invoices`, `/payments`, `/finance`, `/products`, `/procurement`, `/challans`, `/projects`, `/hr`, `/reports`, `/settings`, `/audit`)
  - `app/people/` & `app/people-public/` — Students & Employees (People Registry, Internships, Robotics Club, Letters & Certificates, Letterhead builder, Public forms & letter verification)
  - `app/api/` — Authenticated REST endpoints, public ingestion endpoints, OAuth 2.1 endpoints, `/api/mcp`, and scheduled cron triggers (`/api/cron/reminders`, `/api/v2/people/cron/sync`)
  - `lib/` — Domain services (`sequence.ts`, `stockService.ts`, `bomService.ts`, `productionService.ts`, `procurementService.ts`, `salesOrderService.ts`, `issuerSnapshotService.ts`, `gstr1Service.ts`, `costService.ts`, `money.ts`, `settings.ts`, `rbac.ts`, `auth.ts`), `lib/people/`, `lib/mcp/`, `lib/storage/`, `lib/email/`

---

## 3. Core Modules

| Module | UI Routes | Key Services & APIs |
|---|---|---|
| **CRM & Website Intake** | `/submissions`, `/clients`, `/followups`, `/applications` | `/api/submissions/*`, `/api/public/v1/*`, `/api/clients/*`, `/api/leads/*`, `/api/followups/*` |
| **Sales & Quotations** | `/quotations`, `/orders` | `lib/salesOrderService.ts`, `/api/quotations/*`, `/api/sales-orders/*` |
| **Invoicing, Payments & Tax** | `/invoices`, `/payments`, `/finance`, `/reports` | `lib/issuerSnapshotService.ts`, `lib/businessDocumentData.ts`, `lib/gstr1Service.ts`, `/api/invoices/*`, `/api/payments/*`, `/api/reports/gstr1*` |
| **Inventory & Manufacturing** | `/products` | `lib/stockService.ts`, `lib/inventoryMetaService.ts`, `lib/bomService.ts`, `lib/productionService.ts`, `lib/costService.ts`, `components/products/*`, `/api/products/*`, `/api/bom/*`, `/api/production/*` |
| **Procurement & Suppliers** | `/procurement`, `/suppliers` | `lib/procurementService.ts`, `/api/suppliers/*`, `/api/purchase-orders/*`, `/api/goods-receipts`, `/api/supplier-bills`, `/api/supplier-payments` |
| **Logistics & Delivery** | `/challans`, `/projects` | `/api/challans/*`, `/api/projects/*` |
| **Students, Employees & HR** | `/people*`, `/hr`, `/certificates` | `lib/people/*`, `/api/employees/*`, `/api/v2/people/*` |
| **Settings & Audit** | `/settings`, `/audit` | `lib/settings.ts`, `/api/settings`, `/api/audit`, `/api/search` |

---

## 4. Data Model & Money / Sequence Conventions

1. **Hybrid Persistence (`Prisma + Native MongoDB`):**
   - `prisma/schema.prisma` manages core relational-style Mongo models: `User`, `Client`, `Lead`, `Quotation`, `SalesOrder`, `Invoice`, `Payment`, `Expense`, `ChartOfAccount`, `JournalEntry`, `Product`, `StockLedgerEntry`, `ProductionRecord` (`ProductionItem`), `Vendor`, `PurchaseOrder` (`PurchaseOrderItem`), `Project`, `Task`, `Employee` (`Attendance`, `LeaveRequest`, `Payroll`), `SystemSetting`, `BusinessSequence`, `AuditLog`, `InboundSubmission`, `SubmissionEvent`, `SubmissionAuditLog`, `PendingAttachment`.
   - Native MongoDB collections extend without schema migrations for newer domain engines:
     - Finance snapshots: `fin2_document_issuer` (identity + payment snapshots frozen at issue/settlement)
     - Logistics / Procurement / Manufacturing / Inventory: `DeliveryChallan`, `SalesOrderMeta`, `GoodsReceipt`, `PurchaseReturn`, `SupplierBill`, `SupplierPayment`, `ProcurementRequest`, `SupplierMeta`, `PurchaseOrderMeta`, `BOM`, `InventoryProductMeta` (preferred suppliers & reorder defaults), `InventoryImportLog` (idempotent CSV batch hashes)
     - People & Learning (`lib/people/config.ts`): `people_profiles`, `people_internship_programs`, `people_internship_applications`, `people_intern_attendance`, `people_intern_leaves`, `people_stipend_runs`, `people_trc_memberships`, `people_issued_letters`, `people_letter_settings`, `people_consent_records`, `people_ingest_log`, `people_public_rate_limits`
     - OAuth 2.1: `McpOAuthClient`, `McpOAuthCode`
2. **Integer Money & Fixed-Point Quantities (`lib/money.ts`):**
   - New ledger/cost computations store minor currency units (`*Paise`) and scaled quantities (`stockQuantityMinor`, `quantityScale`) alongside display floats.
3. **Atomic Concurrency-Safe Sequences (`lib/sequence.ts`):**
   - `BusinessSequence` documents allocate sequential numbers inside transactions (`withTxRetry`):
     - `TTRC-BILL-YYYY-XXXX` (on invoice issue; drafts use `DRAFT-BILL-YYYY-NNNN`)
     - `TTRC-QTN-YYYY-XXXX`, `TTRC-SO-YYYY-XXXX`, `TTRC-DC-YYYY-XXXX`
     - `TTRC-PO-YYYY-XXXX`, `TTRC-GRN-YYYY-XXXX`, `TTRC-PR-YYYY-XXXX`, `TTRC-SB-YYYY-XXXX`, `TTRC-SPAY-YYYY-XXXX`
     - `TTRC-PAY-YYYY-XXXX`, `TTRC-EXP-YYYY-XXXX`, `TTRC-PRD-YYYY-XXXX`, `TTRC-SRC-YYYY-XXXX`, `TT-CL-XXXX`, `TT-EMP-XXXX`
     - `TTRC-RFQ-YYYY-XXXX`, `TTRC-CON-YYYY-XXXX`, `TTRC-CAR-YYYY-XXXX`, `TTRC-CLUB-YYYY-XXXX`
     - People prefixes: `TTPL/INT/`, `TTPL/FT/`, `TTPL/ICERT/`, `TTPL/EX/`, `TTPL/BON/`, `TTPL/LTR/`, `TTPL/CERT/`, `TRC-NNNN`

---

## 5. Authentication, Authorization & Security

```mermaid
flowchart LR
  Req["Incoming HTTP Request"] --> PublicCheck{"Public Route?"}
  PublicCheck -->|"/api/public/v1/*"| RateLimit["IP Rate Limit + Signed Proxy Secret + Zod"]
  PublicCheck -->|"/api/v2/people/public/*"| PeopleRate["Public Rate Limit + Token / Lookup Verification"]
  PublicCheck -->|"/api/cron/* or /api/v2/people/cron/*"| CronAuth["Bearer CRON_SECRET Check"]
  PublicCheck -->|"/api/mcp"| BearerJWT["OAuth 2.1 Bearer JWT (lib/mcp/oauth.ts)"]
  PublicCheck -->|"App / Internal API"| NextAuth["NextAuth JWT Cookie (lib/auth.ts)"]
  NextAuth --> RBAC["requireAuth(permission) (lib/rbac.ts)"]
  BearerJWT --> ToolRBAC["canUserAccessTool (lib/mcp/types.ts)"]
```

- **Interactive Auth:** `middleware.ts` enforces NextAuth JWT session cookies on dashboard routes while allowing `/login`, `/api/auth/*`, `/.well-known/*`, `/oauth/*`, `/people-public/*`, and static assets.
- **Role-Based Access (`lib/rbac.ts` & `lib/people/config.ts`):**
  - Roles: `SUPER_ADMIN`, `ADMIN`, `MANAGER`, `OPERATIONS`, `ENGINEERING`, `SALES`, `ACCOUNTANT`, `VIEWER`.
  - `/api/settings`, permanent deletion of `DRAFT` invoices / inbound submissions, and all `/api/v2/people/*` management routes restrict sensitive actions to `SUPER_ADMIN`.
- **Field & File Encryption (`lib/people/crypto.ts`):**
  - AES-256-GCM encryption for People PAN, bank accounts, uploaded files, and signatory assets (`PEOPLE_ENCRYPTION_KEY`, fallback-free in production).

---

## 6. MCP Server & OAuth 2.1

- **Discovery & Authorization:** `/oauth/authorize`, `/api/oauth/register`, `/api/oauth/authorize`, `/api/oauth/token`, plus `/.well-known/*` metadata.
- **Transport & Protocol:** `POST /api/mcp` speaks JSON-RPC 2.0 (`2025-03-26` / `2024-11-05`) backed by `handleMcpJsonRpcRequest()` (`lib/mcp/server.ts`).
- **Tool Domains (`lib/mcp/tools/index.ts`):** `overviewTools`, `crmTools`, `salesTools`, `financeTools`, `inventoryMfgTools`, `procurementTools`, `deliveryProjectsTools`, and `hrSupportAdminTools`, filtered per user role via `canUserAccessTool()`.

---

## 7. Deployment & Environment Variables

- **Hosting:** Deployed on Vercel (`next build` runs `prisma generate && next build`). `.env*` files are gitignored except `.env.example`.
- **Required Production Environment Variables:**
  - Database & Auth: `DATABASE_URL`, `NEXTAUTH_SECRET`, `NEXTAUTH_URL`, `MCP_JWT_SECRET`
  - Storage & Email: `BLOB_READ_WRITE_TOKEN` (Vercel Private Blob for resumes & private uploads), `RESEND_API_KEY` / `MAIL_FROM`, optional Gmail fallback
  - Public Integration & Cron: `PUBLIC_ALLOWED_ORIGINS`, `PUBLIC_PROXY_SECRET` (signed visitor IP forwarding from website proxy), `ERP_PUBLIC_URL`, `CRON_SECRET`
  - People Module: `PEOPLE_MODULE_ENABLED`, `PEOPLE_ENCRYPTION_KEY`, `PEOPLE_ENCRYPTION_KEY_VERSION`, optional DSC (`PEOPLE_SIGNING_CERT_P12` / password)
