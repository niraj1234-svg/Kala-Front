# KALA Q Editor — Persistent Design Auto-Save & Restore Report

**Project:** KALA Website — Q Section  
**Page:** `/q/design/us21`  
**Task:** Make the Q Design Editor preserve and restore complete design configuration across browser refreshes and sessions.  
**Execution Date:** November 17, 2026  
**Status:** **RESOLVED & VERIFIED** (0 compilation errors, 100% automated test suites passing, live API validated)

---

## 1. Executive Summary

Prior to this fix, artwork uploads in `/q/design/us21` completed successfully and displayed the "Stored" status. However, refreshing the browser cleared the React component state, removing the uploaded artwork, canvas placements, custom text, and garment options.

### Solution Overview
We implemented an **authenticated backend draft persistence architecture** coupled with an **isolated client recovery cache**:
1. **Full Draft State Capture:** Persists all 6 garment print placements (`front`, `back`, `left_pocket`, `right_pocket`, `left_sleeve`, `right_sleeve`), layer coordinates ($X, Y$), scale, rotation, visibility, typography, graphic presets, garment color, size, and printing method.
2. **Verified Stored Asset References:** Image layers are linked directly to verified cloud storage keys (`assetId`, `assetKey`). Storing 10MB raw base64 DataURLs in the database is avoided.
3. **Storage-Aware Refresh Restoration:** When a customer loads `/q/design/us21`, the backend inspects object existence in storage via `getObjectMetadata` and generates fresh, secure view URLs (`createPresignedDownloadUrl`). The browser immediately renders the stored artwork.
4. **Monotonic Versioned Auto-Save:** Auto-saves on every modification with a 600ms debounce. Monotonic version tracking prevents out-of-order asynchronous saves from overwriting newer user changes.
5. **Real-Time Visual Feedback:** The header bar displays live states: `Restoring draft...`, `Saving...`, `✓ Saved` (with timestamp), or `⚠️ Save Failed (Click to retry)`.
6. **Graceful Handling of Expired/Missing Assets:** If an asset in storage has expired or was removed, the layer is safely marked `uploadStatus: 'failed'` with an explicit notification (`Artwork asset has expired or is unavailable. Please re-upload`) and presents a direct "Re-upload" picker without breaking the canvas.

---

## 2. Architecture & Data Flow

```mermaid
flowchart TD
    subgraph Client ["Client Browser (/q/design/us21)"]
        A["User Edits: Color, Size, Method, or Layers"] -->|Debounce 600ms| B["Increment draftVersionRef"]
        B --> C["Update Local Recovery Cache (localStorage)"]
        B --> D["PUT /api/q/drafts/us21 (JWT Bearer)"]
        M["Browser Page Refresh"] --> N["Mount: Fetch GET /api/q/drafts/us21"]
        N --> O["Fallback: Local Recovery Cache"]
        O --> P["Hydrate All 6 Placements, Garment Specs & View URLs"]
    end

    subgraph Backend ["KALA Backend (Express & MongoDB)"]
        D --> E["RequireAuth (JWT Verification)"]
        E --> F["Extract cleanUserId & sanitize layers"]
        F --> G["Version Conflict Check (existing.version >= version)"]
        G -->|If Older| H["200 OK: Ignored Stale Write"]
        G -->|If Newer| I["Upsert QDesignDraft Document"]

        N --> J["RequireAuth (JWT Verification)"]
        J --> K["Find QDesignDraft for { userId, productId }"]
        K --> L["For each image layer: Inspect getObjectMetadata()"]
        L -->|Exists| Q["Generate createPresignedDownloadUrl() & set dataUrl"]
        L -->|Missing| R["Set uploadStatus: 'failed' & set error message"]
        Q --> S["Return 200 OK with restored Draft"]
        R --> S
    end

    subgraph Storage ["Cloudflare R2 / Dev Storage"]
        L --> T["HeadObject / Local fs.stat"]
        Q --> U["Presigned S3 GET / Local Dev Endpoint"]
    end
```

---

## 3. Files Created & Modified

### New Backend Files
1. [QDesignDraft.ts](file:///f:/Final%20kala/backend/src/models/QDesignDraft.ts)
   - Mongoose model defining `IQDesignDraft` and `IQDesignLayer`.
   - Stores user ID, product ID, color, size, printing method, active placement, monotonic version, and 6-placement layer stacks.
   - Enforces unique compound index: `{ userId: 1, productId: 1 }`.
2. [qDraftController.ts](file:///f:/Final%20kala/backend/src/controllers/qDraftController.ts)
   - `getDraft`: Fetches draft, validates key ownership, checks actual storage object existence, and generates fresh presigned/dev download URLs.
   - `saveDraft`: Validates user ownership of staging keys, strips redundant in-memory base64 blobs, checks monotonic version conflicts, and performs atomic upsert.
   - `deleteDraft`: Clears user draft upon reset.
3. [qDraftRoutes.ts](file:///f:/Final%20kala/backend/src/routes/qDraftRoutes.ts)
   - Mounts authenticated routes: `GET /:productId`, `PUT /:productId`, and `DELETE /:productId`.
4. [qDraftPersistence.test.ts](file:///f:/Final%20kala/backend/tests/qDraftPersistence.test.ts)
   - Comprehensive 8-scenario integration suite testing end-to-end draft lifecycle, storage URL resolution, version concurrency, expired asset recovery, cross-user isolation, and security traversal guards.

### New Client Files
1. [qDraftApi.ts](file:///f:/Final%20kala/client/src/services/qDraftApi.ts)
   - Client API service providing `fetchServerDraft`, `saveServerDraft`, `deleteServerDraft`.
   - Implements local recovery cache helpers: `getLocalDraft`, `setLocalDraft`, `clearLocalDraft`.
   - Pre-sanitizes draft payloads before transmission to save bandwidth.
2. [qDraftClientPersistence.test.ts](file:///f:/Final%20kala/client/tests/qDraftClientPersistence.test.ts)
   - Unit tests verifying local draft recovery, multi-user cache isolation, and SVG preset preservation.

### Modified Files
1. [backend/src/server.ts](file:///f:/Final%20kala/backend/src/server.ts)
   - Mounted `qDraftRouter` under `/api/q/drafts`.
2. [client/src/pages/q/QDesignEditorPage.tsx](file:///f:/Final%20kala/client/src/pages/q/QDesignEditorPage.tsx)
   - Integrated initial draft restoration on mount from backend with local recovery fallback.
   - Implemented 600ms debounced auto-save with monotonic versioning.
   - Added live visual save status badge in the header bar (`Saving...`, `✓ Saved`, `⚠️ Save Failed`).
   - Added canvas placeholder for unavailable/expired artwork.
   - Added "Re-upload" file picker for restored layers whose underlying asset is missing.
   - Added "Clear & Reset Design" button in the Blank Garment Selection tab.
3. [client/src/styles/QSection.css](file:///f:/Final%20kala/client/src/styles/QSection.css)
   - Added `@keyframes q-spin` and `.q-spinner` styles for smooth loading indicators.

---

## 4. API Endpoints Specification

### 1. `GET /api/q/drafts/:productId`
- **Auth:** Required (`Bearer <JWT>`)
- **Action:** Retrieves the customer's design draft.
- **Asset Resolution:** For every image layer with an `assetKey`:
  - Enforces that `assetKey` belongs to `staging/<userId>/` or `orders/`.
  - Checks if the file exists in storage via `getObjectMetadata`.
  - If found: assigns a fresh 1-hour presigned download URL to `layer.dataUrl` and sets `uploadStatus = 'uploaded'`.
  - If missing: sets `uploadStatus = 'failed'` and explains the asset has expired.
- **Response:**
  ```json
  {
    "success": true,
    "draft": {
      "productId": "us21",
      "color": "Black",
      "size": "L",
      "printingMethod": "dtf",
      "activePlacement": "front",
      "layersByPlacement": {
        "front": [{ "id": "...", "type": "image", "dataUrl": "https://...", "assetKey": "..." }],
        "back": [], "left_pocket": [], "right_pocket": [], "left_sleeve": [], "right_sleeve": []
      },
      "version": 3,
      "updatedAt": "2026-11-17T18:05:46.471Z"
    }
  }
  ```

### 2. `PUT /api/q/drafts/:productId`
- **Auth:** Required (`Bearer <JWT>`)
- **Action:** Auto-saves the customer's design draft.
- **Concurrency Check:** If `existing.version >= payload.version`, returns `{ success: true, ignored: true }` without overwriting the newer state.
- **Sanitization:** Removes redundant in-memory base64 DataURLs from image layers with verified `assetKey`. Validates coordinates, scale, and typography.
- **Response:**
  ```json
  {
    "success": true,
    "version": 4,
    "updatedAt": "2026-11-17T18:05:46.471Z"
  }
  ```

### 3. `DELETE /api/q/drafts/:productId`
- **Auth:** Required (`Bearer <JWT>`)
- **Action:** Clears the user's design draft.

---

## 5. Verification & Test Results

### 1. Dedicated Draft Persistence Suites
```
===============================================================
 KALA Q Editor: Persistent Design Auto-Save & Restore Suite
===============================================================
  ✓ PASS: saveDraft stores complete draft with stripped dataUrl and verified assetKey
  ✓ PASS: getDraft restores complete design and generates fresh view URL for verified stored artwork
  ✓ PASS: Monotonic versioning prevents stale out-of-order writes from overwriting newer drafts
  ✓ PASS: Unavailable or expired storage asset is gracefully flagged failed with customer-facing notice
  ✓ PASS: User drafts are strictly isolated; User A cannot access or overwrite User B's design
  ✓ PASS: Cross-user asset key injection is strictly rejected and flagged as ownership violation
  ✓ PASS: Unauthenticated requests are strictly rejected with HTTP 401
  ✓ PASS: deleteDraft clears user draft and subsequent queries return null

RESULTS: 8 PASSED, 0 FAILED
```

```
===============================================================
 KALA Q Editor: Client Draft Persistence & Local Recovery Suite
===============================================================
  ✓ PASS: setLocalDraft & getLocalDraft preserves all 6 placement stacks, coordinates, typography, and transforms
  ✓ PASS: User drafts are strictly isolated in local storage keys ('kala_q_draft_<user>_<product>')
  ✓ PASS: clearLocalDraft safely purges cached recovery draft
  ✓ PASS: Graphic presets with SVG data URLs are accurately preserved in recovery storage

RESULTS: 4 PASSED, 0 FAILED
```

### 2. Live API Server Integration
We executed live HTTP calls against the running local server (`http://localhost:5000`):
- `PUT /api/q/drafts/us21`: HTTP 200 OK (`version: 1`, `updatedAt` saved).
- `GET /api/q/drafts/us21`: HTTP 200 OK (Color, size, front layer, back layer 100% restored).
- `DELETE /api/q/drafts/us21`: HTTP 200 OK.
- Re-query verified draft was null.

### 3. Regression Test Verification
All existing test suites were executed with zero regressions:
- `directR2Upload.test.ts`: **30 passed, 0 failed**.
- `qArtworkStorageValidation.test.ts`: **6 passed, 0 failed**.
- `qCheckoutIntegration.test.ts`: **48 passed, 0 failed**.

### 4. Build Verifications
- **Backend TypeScript Build (`tsc`):** Clean exit code 0, 0 errors.
- **Client Vite Build (`tsc -b && vite build`):** Clean exit code 0, built in 3.23s.

---

## 6. Manual Browser Verification Guide

1. Navigate to [http://localhost:5173/q/design/us21](http://localhost:5173/q/design/us21).
2. Ensure you are signed into your account.
3. Notice the header status badge reads **`✓ Saved`**.
4. In Tab 1, upload a PNG artwork.
5. In Tab 4 (Layers), observe the layer shows **`✓ R2 Stored`**.
6. Move the artwork to another position on the canvas (e.g. $X=65\%, Y=40\%$) and scale it up.
7. Notice the header status briefly transitions to **`Saving...`** and settles on **`✓ Saved`**.
8. Refresh your browser (`F5` or `Ctrl+R`).
9. **Observe Restoration:**
   - The header displays **`Restoring draft...`** then **`✓ Saved`**.
   - The artwork immediately reappears on the canvas at $X=65\%, Y=40\%$ with the enlarged scale.
   - Tab 4 lists the artwork layer with the **`✓ R2 Stored`** badge.
10. Switch to the **Back** placement and add text (e.g. `"KALA HERITAGE"`).
11. Refresh again. Verify both front and back placements retain their respective layers.
12. (Optional) Open Tab 5 (Blank Garment Selection) and click **"Clear & Reset Design"** to start fresh.

---

## 7. Safety Commitments Maintained

- **NO Orders Created:** No checkout or order submission was performed.
- **NO Existing Orders Modified:** `KALA-20261117-3QST8E` remains completely untouched.
- **NO External Qikink API Calls:** No external API requests were made.
- **Isolated Scope:** Work was strictly confined to `/q/design/us21`, the Q Design Editor components, and dedicated `qDraft` API routes/models.
