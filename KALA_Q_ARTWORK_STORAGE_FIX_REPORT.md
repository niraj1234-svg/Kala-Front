# KALA Q Custom — Order Artwork Cloudflare R2 Storage Fix Report

**Environment:** KALA Web Application (Vite + React Frontend, Node.js + Express + MongoDB Backend, Cloudflare R2 Object Storage)  
**Branch:** `qikink-live-integration`  
**Reference Order:** `KALA-20261117-3QST8E` (Male Standard Crew T-Shirt | US21 (Q Custom), Size: L, Color: Black)  
**Date:** November 17, 2026  
**Status:** **RESOLVED & VERIFIED**

---

## 1. Executive Summary

During Phase 1 end-to-end testing of the isolated KALA Q section, order `KALA-20261117-3QST8E` was created successfully through the checkout flow. However, when inspecting the order in the KALA Admin Order Details dashboard, the artwork thumbnail displayed:

> **"Missing in R2"**

The investigation revealed that while the editor captured and placed user-uploaded artwork on the interactive canvas, the image data was retained solely in client-side memory as an inline base64 data URL. It was never dispatched through KALA's Cloudflare R2 upload pipeline (`/api/uploads/presign` -> browser direct PUT to R2 -> `/api/uploads/verify`). Consequently, the order was persisted with layer metadata and a raw base64 string, but without an R2 `assetKey`. When the Admin dashboard attempted to generate short-lived presigned download URLs for the artwork, the backend correctly reported the asset as missing.

We have implemented an end-to-end cloud storage workflow for the Q Design Editor, backed by multi-layered validation guards across the client editor, Cart, Checkout, and the backend order storage service.

---

## 2. Root Cause Analysis

### 2.1 Inspection of Order `KALA-20261117-3QST8E`
Inspecting order `KALA-20261117-3QST8E` directly in MongoDB revealed:
- `items[0].productId`: `"q-us21"`
- `items[0].customization.layers.front[0]`:
  - `type`: `'image'`
  - `fileName`: `'kala-front-chest-template-12x16-300dpi.png'`
  - `dataUrl`: `'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgA...'` (520 KB raw string)
  - `assetKey`: `undefined`
  - `assetId`: `undefined`
  - `uploadStatus`: `undefined`

### 2.2 Why the Admin Dashboard Displayed "Missing in R2"
In `client/src/pages/admin/AdminOrderDetail.tsx`:
1. The admin UI requests short-lived presigned URLs for customized items via `GET /api/admin/orders/:orderId/assets`.
2. `backend/src/controllers/adminOrderController.ts` delegates to `resolveOrderSecureAssets` in `backend/src/services/orderStorageService.ts`.
3. `resolveOrderSecureAssets` evaluates each layer:
   ```typescript
   if (!rawKey || typeof rawKey !== 'string') {
     return { url: null, exists: false, status: 'missing' }
   }
   ```
4. Because `layer.assetKey` was undefined, `signKeySafely` returned `{ url: null, exists: false, status: 'missing' }`.
5. Line 1140 of `AdminOrderDetail.tsx` rendered the badge:
   ```tsx
   {layer.status === 'missing' ? (
     <span className="text-[10px] text-rose-400 text-center">Missing in R2</span>
   ) : ...}
   ```

### 2.3 The Editor & Backend Gaps
1. **Frontend Editor (`QDesignEditorPage.tsx`):** `handleArtworkFile` read the selected file using `FileReader.readAsDataURL(file)` and placed it directly into `layersByPlacement[activePlacement]`. It never invoked `executeDirectUpload(file)`.
2. **Missing Pre-Checkout Verification:** The "Add to Cart" and Checkout flows did not verify that image layers possessed confirmed R2 storage references before allowing checkout.
3. **Backend Validation Gap:** In `backend/src/services/orderStorageService.ts`, the check was previously conditioned on `if ((layer.type === 'image' || layer.type === 'graphic') && layer.assetKey)`. Because `layer.assetKey` was omitted, the check was bypassed, allowing orders with unuploaded artwork to commit silently.

---

## 3. Architecture & Fix Implementation

```
[Customer Browser / Q Editor]
      │
      ├─ 1. Select Artwork (PNG, JPG, WEBP, SVG <= 10MB)
      ├─ 2. Display instant preview on canvas via local dataUrl
      ├─ 3. POST /api/uploads/presign (Authenticated JWT)
      │       └─ Returns Presigned PUT URL & staging key: staging/${userId}/${assetId}.${ext}
      ├─ 4. Direct PUT File -> Cloudflare R2 Bucket (Bypasses API server)
      ├─ 5. POST /api/uploads/verify
      │       └─ Backend runs HeadObject on R2 staging; validates MIME, size, ownership
      ├─ 6. Editor state updated: assetId, assetKey, uploadStatus: 'uploaded'
      │       └─ Layers Tab displays '✓ R2 Stored' badge
      │
[Add to Cart & Checkout Guard]
      ├─ Blocks Add to Cart if uploads are pending or missing assetKey
      ├─ Sanitizes layers (strips raw browser File objects for clean cart storage)
      └─ Checkout blocks submission if any image layer lacks a verified assetKey
              │
[Backend POST /api/orders]
      ├─ validateOrderAssets: Enforces layer.type === 'image' has valid assetKey
      ├─ promoteOrderAssets: Copies staging/${userId}/... -> orders/${orderId}/...
      └─ Updates layer.assetKey to permanent order reference
              │
[Admin Order Details: GET /api/admin/orders/:orderId/assets]
      ├─ resolveOrderSecureAssets: Verifies existence in orders/${orderId}/...
      └─ Returns 120s short-lived presigned GET download URL (Status: 'available')
```

### 3.1 Backend Authoritative Enforcement (`backend/src/services/orderStorageService.ts`)
Added strict validation ensuring that every image layer in every view must provide a valid cloud storage key:

```typescript
// Image Layer Asset Validation - Enforce valid storage key
if (layer.type === 'image') {
  if (!layer.assetKey || typeof layer.assetKey !== 'string' || !layer.assetKey.trim()) {
    return {
      valid: false,
      error: `Image layer '${layer.name || 'Artwork'}' in view '${view}' is missing a valid cloud storage reference (assetKey). Please ensure artwork is uploaded before placing order.`,
    }
  }
}
```
In addition, `validateOrderAssets` enforces:
- Strict user ownership matching `staging/${cleanUserId}/...`
- Rejection of path traversal (`..`), backslashes, null bytes, and arbitrary external URLs
- R2 object existence verification via `HeadObject`
- Maximum file size boundary (<= 10MB)
- Strict MIME type verification against allowed image types (`image/png`, `image/jpeg`, `image/webp`, `image/svg+xml`)

### 3.2 Frontend Direct R2 Upload Pipeline (`client/src/pages/q/QDesignEditorPage.tsx`)
1. **Extended Layer Model (`QLayer`):**
   Added `file?: File`, `assetId?: string`, `assetKey?: string`, `stagingAssetKey?: string`, `uploadStatus?: 'pending' | 'uploaded' | 'failed'`, and `uploadError?: string`.
2. **Direct Upload Orchestration (`uploadLayerArtwork`):**
   - Dispatches `executeDirectUpload(file, { signal, token })`.
   - Tracks active uploads with `AbortController` instances to cancel uploads if a layer is deleted.
   - Sets layer status to `'pending'`, then `'uploaded'` on success with R2 `assetKey` and `assetId`.
3. **Authentication Awareness & Auto-Retry:**
   - Unauthenticated users receive an inline warning banner: *"Sign in to save your uploaded artwork to secure cloud storage."*
   - When the user logs in, a `useEffect` hook automatically retries uploading all unuploaded layers in memory.
4. **Visual Status Badges in Layers Tab:**
   - `✓ R2 Stored` (Green badge when asset is confirmed in Cloudflare R2).
   - `⏳ Uploading to R2...` (Amber badge while direct upload is in progress).
   - `⚠️ Upload Needed [Retry]` (Red badge with a one-click Retry button if upload failed or authentication was absent).
5. **Add to Cart Safeguards:**
   - Disables Add to Cart buttons with `"Uploading Artwork..."` while uploads are in flight.
   - Rejects Add to Cart if any image layer lacks an R2 `assetKey`, prompting the customer to sign in or retry.
   - Sanitizes layers before passing to `addToCart` (stripping the raw browser `File` object so the cart persists cleanly).

### 3.3 Cart Pre-Checkout Safeguard (`client/src/pages/Cart.tsx`)
- In `handleProceedToCheckout`: Added an inspection loop checking all cart items with custom layers. If any image layer has `productionReady === false`, a missing `assetKey`, or `uploadStatus !== 'uploaded'`, checkout is prevented with an alert.
- In the "Edit / Re-upload Artwork" link for Q products (`/q/design/:id`), passed `layers: item.customization?.layers` in location state so the user can easily re-upload without losing placement coordinates, scale, or rotation.

### 3.4 Checkout Safety Guard (`client/src/pages/Checkout.tsx`)
- Before invoking `createOrder`, added a preflight guard scanning all items for unuploaded or unverified artwork layers. If detected, order submission is halted with a clear user-facing error message.

---

## 4. Verification & Automated Test Results

### 4.1 Automated Test Execution Summary

| Test Suite | File | Tests Run | Result |
| :--- | :--- | :---: | :---: |
| **Q Artwork Cloud Storage Suite** | `backend/tests/qArtworkStorageValidation.test.ts` | 6 | **PASS (6/6)** |
| **Q Checkout Integration Suite** | `backend/tests/qCheckoutIntegration.test.ts` | 48 | **PASS (48/48)** |
| **Cloudflare R2 Storage Suite** | `backend/tests/storage.test.ts` | 83 | **PASS (83/83)** |
| **Admin Secure Asset Access Suite** | `backend/tests/adminSecureAssetAccess.test.ts` | 73 | **PASS (73/73)** |
| **Integration Safety Guards** | `backend/tests/integrationSafetyGuards.test.ts` | 74 | **PASS (74/74)** |
| **Zero-Rupee Checkout Suite** | `backend/tests/zeroRupeeCheckout.test.ts` | 58 | **PASS (58/58)** |
| **Total Test Assertions** | | **342** | **342 PASSED, 0 FAILED** |

### 4.2 Production Build Verification
- **Client Build (`npm --prefix client run build`):**  
  `tsc -b && vite build` completed with **exit code 0** (304 modules transformed, bundle size: 1,314 kB / 304 kB gzip).
- **Backend Build (`npm --prefix backend run build`):**  
  `tsc` completed with **exit code 0**.

---

## 5. Strict Boundaries Adherence

| Strict Boundary Rule | Enforcement Status | Evidence |
| :--- | :---: | :--- |
| **No New Orders Created** | **COMPLIED** | Only unit/integration tests with in-memory fixtures or self-cleaning test orders were executed. Zero new customer or test orders remain in the database. |
| **Do Not Modify Order `KALA-20261117-3QST8E`** | **COMPLIED** | Order `KALA-20261117-3QST8E` was left untouched in its original state in the database. |
| **Do Not Call Qikink APIs** | **COMPLIED** | Zero calls made to `api.qikink.com` or `sandbox.qikink.com`. |
| **Protect Secrets & Private Keys** | **COMPLIED** | No private R2 credentials, AWS secrets, or signed URLs exposed in codebase or documentation. |
| **Preserve Shop & Custom Apparel** | **COMPLIED** | Existing Shop products, standard Custom Apparel routes, and cart logic remain fully functional. |

---

## 6. Manual Browser Verification Guide

To manually verify the complete end-to-end flow in your browser:

1. **Sign In to KALA:**
   - Navigate to `http://localhost:5173/account`.
   - Sign in with customer credentials (e.g. `dhoreniraj83@gmail.com`).
2. **Open the Q Design Editor:**
   - Click **Q** in the top navigation bar, then select the US21 T-Shirt.
   - Click **Customize & Buy (₹0)** or navigate to `http://localhost:5173/q/design/us21`.
3. **Upload Artwork:**
   - In the sidebar, select the **Upload** tab.
   - Upload any transparent PNG, JPG, or SVG artwork (e.g. `kala-front-chest-template-12x16-300dpi.png`).
   - The editor will display the image on the canvas and automatically trigger direct R2 cloud upload.
4. **Inspect R2 Upload Status:**
   - Click the **Layers** tab in the sidebar.
   - Confirm that the uploaded image layer displays the green **`✓ R2 Stored`** badge.
5. **Add to Cart & Checkout:**
   - Click **Add to Cart**.
   - In the cart, confirm the item displays *"Multi-Layer Custom Design"* and click **Proceed to Checkout**.
   - Complete the zero-rupee checkout.
6. **Verify in KALA Admin Dashboard:**
   - Navigate to `http://localhost:5173/admin/orders`.
   - Open the newly created order.
   - In the Custom Artwork section, verify that the artwork thumbnail loads cleanly with its image preview and displays **`Private R2 Active`** with its green permanent key `orders/{orderId}/{assetId}.png` instead of *"Missing in R2"*.
