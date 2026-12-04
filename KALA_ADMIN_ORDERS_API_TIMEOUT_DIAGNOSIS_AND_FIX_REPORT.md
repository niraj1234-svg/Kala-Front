# KALA Admin — Orders Management API Timeout Diagnosis & Fix Report

**Report Date:** 2026-11-18  
**Status:** Resolved & Verified  
**Target Order ID:** `KALA-20261118-DMWTNJ`  
**API Endpoint:** `GET /api/admin/orders`  

---

## Executive Summary

Following the placement of a ₹0 Q Custom test order (`KALA-20261118-DMWTNJ`), accessing the administrative orders table at `http://localhost:5173/admin/orders` produced an immediate timeout error:
> *"Request timed out. Please check your connection and try again."*

A thorough, non-destructive diagnostic investigation was performed across MongoDB Atlas, backend controllers, and the frontend client service. The root cause was isolated to **unprojected query payload bloat**: historical custom apparel orders in the database (specifically legacy order `KALA-20261110-HYKVBU` measuring **9.13 MB** alone due to embedded raw base64 data URLs) caused the unprojected Mongoose query `Order.find(filter)` to fetch ~10 MB of BSON data across the WAN from MongoDB Atlas. This choked the network socket, delayed Mongoose document hydration beyond 35 seconds, and consistently exceeded the frontend `adminFetch` 8-second `AbortController` timeout.

By introducing a high-performance, lean projection (`listProjection`) in `adminOrderController.ts` and adding `.lean()`, the list query payload was reduced from **~10,000 KB down to 8.45 KB** (a **99.9% reduction**), and query execution time plummeted from **>35,000ms down to ~74ms - 527ms**. Target test order `KALA-20261118-DMWTNJ` exists in full fidelity and now renders at the very top of the Admin Orders table.

---

## 1. Exact Root Cause Analysis

### A. The Failure Sequence

1. **Frontend Call:** When mounting `/admin/orders`, `AdminOrders.tsx` invokes `fetchAdminOrders({ page: 1, limit: 15, status: 'all', approvalStatus: 'all' })`.
2. **Client Abort Timeout:** In `client/src/services/adminApi.ts`, `adminFetch` instantiates an `AbortController` configured with an 8,000ms timeout (`setTimeout(() => controller.abort(), 8000)`).
3. **Unbounded Mongoose Query:** In `backend/src/controllers/adminOrderController.ts` (lines 237–240), the query was previously executed without field projection and without `.lean()`:
   ```typescript
   // PREVIOUS SLOW IMPLEMENTATION
   const [total, orders] = await Promise.all([
     Order.countDocuments(filter),
     Order.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
   ])
   ```
4. **Historical Document Payload Bloat:** The top 15 orders sorted by `createdAt: -1` included legacy order `KALA-20261110-HYKVBU`, which contains raw base64 data URLs in `items.image` (760 KB each) and `items.customization` (`artworkUrl`, `frontPreviewUrl`, `backPreviewUrl`, etc. totaling 8+ MB). The BSON document size for this single order was measured at **9,347,523 bytes (9.13 MB)**:
   - Order `KALA-20261110-HYKVBU`: 9,128.44 KB
   - Order `KALA-20261117-3QST8E`: 519.19 KB
   - Total payload for Page 1 without projection: **~10+ MB**
5. **Network & Deserialization Delay:** Transferring 10 MB of uncompressed BSON from the remote MongoDB Atlas cluster over WAN took >35 seconds. Mongoose was forced to hydrate deeply nested Mongoose `Document` models for all 10 MB.
6. **Premature Abort:** At 8,000ms, the frontend `AbortController` aborted the request, triggering an `AbortError`, which threw:
   `"Request timed out. Please check your connection and try again."`

---

## 2. API Endpoint & Failure Details

* **Endpoint:** `GET /api/admin/orders?page=1&limit=15`
* **Route Handler:** `getAdminOrders` in `backend/src/controllers/adminOrderController.ts`
* **HTTP Failure Mode:** Client-side abort (`AbortError`) due to backend response latency exceeding 8,000ms.
* **Database State:** MongoDB query was neither deadlocked nor missing critical sorting indexes (`createdAt_-1`, `status_1`, `orderId_1` all exist); it was transferring excessive unprojected megabytes of legacy embedded images.

---

## 3. Test Order Verification (`KALA-20261118-DMWTNJ`)

A strict, read-only database query verified that order `KALA-20261118-DMWTNJ` exists in MongoDB with 100% integrity:

| Field | Stored Value | Status |
| :--- | :--- | :--- |
| **Order ID** | `KALA-20261118-DMWTNJ` | Verified |
| **Product ID** | `q-us21` | Verified |
| **Product Name** | `Male Standard Crew T-Shirt \| US21 (Q Custom)` | Verified |
| **Size / Color** | `L` / `Black` | Verified |
| **Quantity** | `1` | Verified |
| **Price** | `₹0` (Authoritative server test price) | Verified |
| **Order Status** | `confirmed` | Verified |
| **Approval Status** | `pending_review` | Verified |
| **Payment Method** | `zero_value_checkout` | Verified |
| **Payment Status** | `paid` | Verified |
| **Test Designation** | `isTestOrder: true` | Verified |
| **Customization** | `schemaVersion: 1`, layers metadata intact | Verified |
| **Customer PII** | Redacted in all logs; preserved in database | Verified |

---

## 4. Files Modified & Changes Made

### 1. `backend/src/controllers/adminOrderController.ts`
* **Lean List Projection Added:** Defined `listProjection` specifying only the lightweight fields required by the admin orders table:
  - Root fields: `orderId`, `userId`, `customer`, `shippingAddress`, `pricing`, `payment`, `status`, `approvalStatus`, `approvalAudit`, `approvalHistory`, `isTestOrder`, `testDesignation`, `tracking`, `statusHistory`, `createdAt`, `updatedAt`
  - Item fields: `'items.productId'`, `'items.name'`, `'items.size'`, `'items.color'`, `'items.quantity'`, `'items.price'`
  - **Excluded:** Legacy multi-megabyte base64 strings (`items.image`, `items.customization.artworkUrl`, `layers`, `previewAssets`) which are only required on the detail page (`/admin/orders/:orderId`).
* **Optimized Execution:** Appended `.lean()` to bypass Mongoose model hydration overhead for the listing query:
  ```typescript
  const listProjection = {
    orderId: 1,
    userId: 1,
    customer: 1,
    shippingAddress: 1,
    pricing: 1,
    payment: 1,
    status: 1,
    approvalStatus: 1,
    approvalAudit: 1,
    approvalHistory: 1,
    isTestOrder: 1,
    testDesignation: 1,
    tracking: 1,
    statusHistory: 1,
    createdAt: 1,
    updatedAt: 1,
    'items.productId': 1,
    'items.name': 1,
    'items.size': 1,
    'items.color': 1,
    'items.quantity': 1,
    'items.price': 1,
  }

  const [total, orders] = await Promise.all([
    Order.countDocuments(filter),
    Order.find(filter, listProjection).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
  ])
  ```

### 2. `client/src/services/adminApi.ts`
* Increased client abort timeout from 8,000ms to **15,000ms** in `adminFetch` and `adminLogin` as defense-in-depth against mobile network jitter and cold TLS handshakes.
* Note: The primary fix remains the **99.9% backend payload reduction**, which dropped response times to ~74ms - 527ms.

---

## 5. Automated Test Results

### Dedicated Admin Orders Timeout Test Suite (`qAdminOrderTimeoutDiagnosis.test.ts`)
Run command: `npx tsx backend/tests/qAdminOrderTimeoutDiagnosis.test.ts`
```
====================================================================
 KALA Admin: Orders API Timeout Diagnosis & Fix Test Suite
====================================================================

  ✓ PASS: 1. Target Order KALA-20261118-DMWTNJ exists with product q-us21 and ₹0 price
  ✓ PASS: 2. getAdminOrders executes within < 3000ms with lean projection (no timeout)
  ✓ PASS: 3. Search by order ID finds KALA-20261118-DMWTNJ
  ✓ PASS: 4. Fulfillment filter (confirmed) and approval filter (pending_review) work
  ✓ PASS: 5. Existing legacy orders coexist safely and getAdminOrderById returns full details
  ✓ PASS: 6. Admin authorization guards strictly reject unauthorized requests

====================================================================
 Test Run Summary: 6 Passed, 0 Failed
====================================================================
```

### Live HTTP Round-Trip Benchmark
A live HTTP test against the running development server (`http://localhost:5000/api/admin/orders?page=1&limit=15`) verified:
* **HTTP Status:** `200 OK`
* **Round-trip Response Time:** **527ms** (down from >35,000ms)
* **Total Orders in Database:** 34
* **First Order in Table:** `KALA-20261118-DMWTNJ` (Status: `confirmed`, Approval: `pending_review`, Price: `₹0`)

### Regression Verification
* `qCartIntegration.test.ts`: **5 Passed, 0 Failed**
* `qEditorClientAudit.test.ts`: **5 Passed, 0 Failed**

---

## 6. Build Results

| Component | Command | Output | Status |
| :--- | :--- | :--- | :--- |
| **Backend** | `npm --prefix backend run build` (`tsc`) | `0 errors` | **PASS** |
| **Client** | `npm --prefix client run build` (`tsc -b && vite build`) | Built in 3.17s, `0 errors` | **PASS** |

---

## 7. Manual Browser Verification Instructions

Both local development servers are running:
* **Frontend:** [http://localhost:5173](http://localhost:5173)
* **Backend:** [http://localhost:5000](http://localhost:5000)

### Steps to Verify:

1. **Sign in to KALA Admin:**
   * Open [http://localhost:5173/admin/login](http://localhost:5173/admin/login).
   * Sign in using your administrator credentials (`admin@kala.com`).
2. **Open Administrative Orders Page:**
   * Navigate to [http://localhost:5173/admin/orders](http://localhost:5173/admin/orders).
   * Confirm the page loads immediately **without** any timeout banner or error message.
3. **Verify Target Order:**
   * Confirm the first order in the table is **`KALA-20261118-DMWTNJ`**.
   * Verify the columns:
     - **Date:** Today's date (18 Nov 2026)
     - **Amount:** `₹0`
     - **Payment:** `PAID`
     - **Approval Status:** `PENDING REVIEW`
     - **Fulfillment Status:** `ORDER CONFIRMED`
4. **Test Controls & Filters:**
   * **Search:** Enter `KALA-20261118-DMWTNJ` in the search box and click **Search**. Confirm only the target order is returned. Click **Clear Filters**.
   * **Approval Filter:** Select `Pending Review`. Confirm order `KALA-20261118-DMWTNJ` remains visible.
   * **Fulfillment Filter:** Select `Confirmed`. Confirm order remains visible.
   * **Refresh:** Click the **Refresh** button. Confirm the table refreshes seamlessly.
5. **View Order Details:**
   * Click **View Details** on `KALA-20261118-DMWTNJ` to open [http://localhost:5173/admin/orders/KALA-20261118-DMWTNJ](http://localhost:5173/admin/orders/KALA-20261118-DMWTNJ).
   * Confirm the detailed order page displays item `q-us21` with fulfillment review metrics.
