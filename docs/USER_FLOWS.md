# TamizhTech ERP — Core User Flows

All flows below reflect the actual route handlers and domain service code in the repository.

---

## 1. Website Lead-to-Cash Flow (Submission -> Invoice -> Payment)

```mermaid
flowchart LR
  Web["Website Form"] -->|"POST /api/public/v1/submissions"| Sub["InboundSubmission (NEW)"]
  Sub -->|"Outbox: Admin + Customer Email"| Email["Resend / Outbox Events"]
  Sub -->|"POST /api/submissions/:id/convert"| Client["Client (TT-CL-XXXX)"]
  Lead["Manual Lead"] -->|"POST /api/leads/convert"| Client
  Client -->|"POST /api/quotations"| Quote["Quotation (DRAFT -> SENT)"]
  Quote -->|"POST /api/sales-orders/from-quotation/:id"| SO["SalesOrder (TTRC-SO-YYYY-XXXX)"]
  Quote -->|"POST /api/quotations/:id/convert"| Inv["Invoice (DRAFT -> ISSUED)"]
  SO -->|"Reserve / Fulfill + Deliver"| Challan["DeliveryChallan (TTRC-DC-YYYY-XXXX)"]
  Challan --> Inv
  Inv -->|"ISSUED: Snapshot + Stock Deduct"| InvLedger["fin2_document_issuer + StockLedgerEntry (SALE)"]
  Inv -->|"POST /api/payments"| Pay["Payment (TTRC-PAY-YYYY-XXXX -> PAID)"]
```

### Step-by-Step Breakdown
1. **Website Ingestion (`app/api/public/v1/submissions/route.ts` & `/api/public/v1/uploads`):**
   - Validates payload with Zod (`lib/validations/submissions.ts`), enforces per-IP rate limits (`checkSubmissionRateLimit`), checks idempotency (`idempotencyKey` + `payloadHash`), and claims any pre-uploaded private resume (`PendingAttachment` -> `ATTACHED`).
   - Allocates sequential reference (`TTRC-RFQ-YYYY-XXXX`, `TTRC-CON-...`, `TTRC-CAR-...`, `TTRC-CLUB-...`), forces `source = "WEBSITE"`, creates `SubmissionAuditLog`, and dispatches `processAllSubmissionSideEffects()`.
2. **Conversion to Customer (`app/api/submissions/[id]/convert/route.ts` or `/api/leads/convert`):**
   - Normalizes mobile (`normalizeMobile`), matches existing `Client` to prevent duplicates or creates a new `Client` (`TT-CL-XXXX`), marks submission/lead `CONVERTED`, and optionally creates a `DRAFT` Quotation (`DRAFT-QTN-...`).
3. **Quotation & Sales Order (`app/api/quotations/*`, `lib/salesOrderService.ts`):**
   - Quotations convert directly to Invoices (`/api/quotations/[id]/convert`) or Sales Orders (`/api/sales-orders/from-quotation/[quotationId]`).
   - Sales Orders allocate `TTRC-SO-YYYY-XXXX` and support stock reservation, release, fulfillment, cancellation, and Project creation.
4. **Invoice Issuance, Branding Snapshot & Tax (`lib/issuerSnapshotService.ts`, `lib/businessDocumentData.ts`):**
   - `DRAFT` invoices use dynamic `SystemSetting` values (`COMPANY_NAME`, `COMPANY_CIN`, `COMPANY_GST_REGISTERED`, bank/UPI).
   - Transitioning to `ISSUED` allocates `TTRC-BILL-YYYY-XXXX`, freezes the issuer identity snapshot in `fin2_document_issuer` (`companyName`, `cin`, `gstin`, `gstRegistered`, title `TAX INVOICE` vs `INVOICE`), and deducts physical inventory (`StockLedgerEntry` type `SALE`). Unpaid invoices keep showing current bank/UPI settings.
   - `CANCELLED` invoices zero receivable `balance`, preserve invoice number continuity for GST reporting, and reverse deducted stock. Only un-issued `DRAFT-*` bills can be permanently deleted by `SUPER_ADMIN`.
5. **Payment Recording (`app/api/payments/route.ts`):**
   - Creates `Payment` (`TTRC-PAY-YYYY-XXXX`), updates invoice `paidAmount` / `balance` / status (`PARTIALLY_PAID` -> `PAID`), and freezes final payment bank/UPI details in `fin2_document_issuer` once settled.
6. **Tax Reporting (`lib/gstr1Service.ts`):**
   - Aggregates issued and cancelled invoice series for GSTR-1 preview and export when `COMPANY_GST_REGISTERED` is active.

---

## 2. Procurement-to-Pay Flow (Request -> PO -> GRN -> Supplier Bill -> Payment)

```mermaid
flowchart LR
  Need["BOM Shortage / Manual Demand"] --> PR["ProcurementRequest (TTRC-PR-YYYY-XXXX)"]
  PR --> PO["PurchaseOrder (TTRC-PO-YYYY-XXXX)"]
  PO -->|"Confirm"| Ordered["Ordered / Receiving"]
  Ordered -->|"POST /api/goods-receipts"| GRN["GoodsReceipt (TTRC-GRN-YYYY-XXXX)"]
  GRN -->|"recordStockMovement (PURCHASE)"| Stock["Stock + Rolling WAC Updated"]
  GRN --> Bill["SupplierBill (TTRC-SB-YYYY-XXXX)"]
  Bill -->|"POST /api/supplier-payments"| SPay["SupplierPayment (TTRC-SPAY-YYYY-XXXX)"]
```

- Managed via `lib/procurementService.ts` across `/api/procurement-requests`, `/api/suppliers/*`, `/api/purchase-orders/*`, `/api/goods-receipts`, `/api/purchase-returns`, `/api/supplier-bills`, and `/api/supplier-payments`.
- Confirming a Goods Receipt Note (`createAndConfirmGoodsReceipt`) atomically increases raw material/component inventory (`PURCHASE` ledger entry) and recalculates rolling Weighted Average Cost (`lib/costService.ts`).
- Voiding sourcing (`POST /api/inventory/sourcing/[id]/void`) or issuing purchase returns creates compensating stock reversal entries without deleting history.

---

## 3. Inventory & BOM / Production Flow

```mermaid
flowchart LR
  Raw["Raw Materials & Components"] -->|"Opening / Purchase / Adjust"| Ledger["StockLedgerEntry (Signed Minor Units)"]
  BOM["Active BOM (lib/bomService.ts)"] -->|"POST /api/bom/:id/requirements"| Check["Shortage & Estimated Material Cost Check"]
  Check -->|"POST /api/bom/:id/assemble"| Build["ProductionRecord (TTRC-PRD-YYYY-XXXX)"]
  Build -->|"Consume Inputs"| Consume["StockLedgerEntry (PRODUCTION_CONSUMPTION)"]
  Build -->|"Add Finished Units"| Finish["StockLedgerEntry (PRODUCTION)"]
  Build -->|"POST /api/production/:id/cancel"| Cancel["Reversal Entries (PRODUCTION_REVERSAL)"]
```

- **Catalog & Valuation (`lib/stockService.ts`, `lib/inventoryMetaService.ts`, `lib/costService.ts`):** Differentiates physical inventory (`RAW_MATERIAL`, `COMPONENT`, `FINISHED_PRODUCT`, `CONSUMABLE`, `PHYSICAL_PRODUCT`) from non-stock `SERVICE` items. Exposes On Hand, Reserved (`SalesOrderMeta.reservedQuantityMap`), Available (`max(0, onHand - reserved)`), rolling Weighted Average Cost, low-stock flags, reorder thresholds & preferred suppliers (`InventoryProductMeta`), 1-click **Draft PO** generation (`/api/products/[id]/draft-po`, never auto-sent), Code-128 `bwip-js` printable barcode labels, `@zxing/browser` camera SKU scanning, and idempotent CSV import (`POST /api/products/import`, backed by `InventoryImportLog`).
- **BOM & Assembly (`lib/bomService.ts`, `lib/productionService.ts`):** Computes per-unit component demand vs available stock (`GET/POST /api/bom/[id]/requirements`), executes atomic batch assembly (`PRODUCTION_CONSUMPTION` on inputs, `PRODUCTION` on finished good with rolled-up unit cost), and supports clean batch reversal (`PRODUCTION_REVERSAL` + `PRODUCTION_CONSUMPTION_REVERSAL`).

---

## 3B. Executive Dashboard, Mobile-First Shell & Kanban Boards
- **Dashboard (`app/api/dashboard/stats/route.ts`, `lib/time.ts`, `app/(dashboard)/page.tsx`):** Computes KPIs and 5 interactive Recharts visualizations directly in MongoDB using Indian Standard Time (`Asia/Kolkata`) bounds including Financial Year (`fy`, Apr 1 – Mar 31) and previous-period delta comparisons. Excludes `DRAFT` and `CANCELLED` invoices across revenue, outstanding, and service-line aggregations; clicking any KPI card or chart navigates to the corresponding filtered list view.
- **Navigation, Theme & PWA (`components/layout/*`, `components/providers/theme-provider.tsx`, `app/manifest.ts`, `public/sw.js`):** Responsive from `360px` to desktop with fixed bottom mobile bar + desktop sidebar, Light/Dark class toggle, `cmdk` Global Search (`Ctrl+K`), Quick Create menu (Lead, Quotation, Invoice, Purchase Order, Stock Entry), `react-hook-form` + `zod` draft-persisting full-screen mobile modals, and an installable PWA Service Worker that strictly excludes `/api/*`, HTML navigation, and private uploads from offline caching.
- **Lead & Order Boards (`components/shared/KanbanBoard.tsx`):** `@dnd-kit` drag-and-drop stage boards on `/followups` (Leads Pipeline) and `/orders` (Sales Orders), paired with a `44px` tap-friendly `Move Stage` dropdown menu for mobile users.

---

## 4. People, HR & Official Letters Flow

```mermaid
flowchart LR
  Intake["Website Career / Club / Manual Entry"] -->|"Dry-Run / Sync (/api/v2/people/ingest/*)"| Person["People Profile + Duplicate Queue"]
  Person -->|"Internships"| Intern["Stage Pipeline -> Attendance / Leave -> Stipend"]
  Person -->|"Robotics Club"| Club["TRC Approval (TRC-NNNN) + Teams + Bookings"]
  Person -->|"Approved Official Document"| Letter["Draft -> Preview -> Approve & Send (300-DPI AES-256 PDF)"]
  Letter -->|"QR / Ref+Date"| Verify["/people-public/verify (VALID / REVOKED / Hash Check)"]
  Staff["Full-Time Staff & Interns (/hr)"] --> HR["Attendance, Leaves & Payroll (/api/employees/*)"]
```

- **Website Ingestion & DPDP:** `/api/v2/people/ingest/sync` (and `/api/v2/people/cron/sync`) ingests career/club submissions idempotently, flags minors lacking guardian consent, supports self-service completion links (`/complete/[token]`), and handles DPDP export/erasure.
- **Tamper-Proof Letters & Verification:** `lib/people/letterIssuanceService.ts` + `lib/people/rasterPdfEngine.ts` generate image-flattened AES-256 PDFs stored with SHA-256 hashes; verified publicly without PII leakage via `/people-public/verify/letter/[verificationId]` and Ref No. + Date lookup (`/people-public/verify`).
