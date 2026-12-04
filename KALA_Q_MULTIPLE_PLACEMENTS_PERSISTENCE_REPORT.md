# KALA Q Editor — Multiple Placements & Layers Persistence Report

**Project:** KALA Website — Q Section  
**Page:** `/q/design/us21`  
**Test Objective:** Verify and harden multi-placement and multi-layer persistence (Front artwork + Front text, Back artwork + Back text) across browser refreshes and placement transitions.  
**Execution Date:** November 17, 2026  
**Status:** **VERIFIED & PASSING** (0 build errors, 100% automated test pass rate across multi-placement suites)

---

## 1. Existing Implementation Findings

Prior to verification, we inspected the draft persistence architecture across `QDesignEditorPage.tsx`, `qDraftApi.ts`, `qDraftController.ts`, and `QDesignDraft.ts`.

### Key Findings
1. **Independent Placement Schema:**
   - The Mongoose schema `QDesignDraft` defines all 6 print placements (`front`, `back`, `left_pocket`, `right_pocket`, `left_sleeve`, `right_sleeve`) as independent array fields.
   - Saving or mutating one placement preserves all other placements without cross-placement overwrite.
2. **Layer Order & Coordinates Preservation:**
   - JavaScript arrays and Mongoose subdocument arrays strictly maintain stacking order (index $0$ is bottom, index $N-1$ is top).
   - Coordinates ($X, Y$), scale, rotation, typography, font family, colors, and visibility are persisted per layer.
3. **Identified Areas for Hardening:**
   - **ID Collision Safety:** Layer IDs previously used `q-layer-txt-${Date.now()}`. If two layers were added in the same millisecond (e.g. rapid script/clicks), collision was possible.
   - **Asynchronous Upload Target Placement:** In `handleArtworkFile`, if a user picked an image on Front and switched to Back while `FileReader` / `Image.onload` processed, the layer could be attached to the new active placement instead of the intended target.
   - **Pending Upload Guard in Backend:** In `qDraftController.ts`, if an auto-save arrived while a layer was actively uploading (`uploadStatus === 'pending'`), the backend would prematurely mark it as `uploadStatus: 'failed'` due to missing `assetKey`.
   - **Rapid Refresh Debounce Safety:** If a user made edits and immediately refreshed within the 600ms debounce window before the server save completed, changes could be lost unless synchronously flushed to local storage.

---

## 2. Hardening Fixes Implemented

### 1. Collision-Free Unique Layer IDs
In `client/src/pages/q/QDesignEditorPage.tsx`, updated layer ID generation for images, text, and graphics:
```ts
id: `q-layer-img-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`
id: `q-layer-txt-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`
id: `q-layer-grp-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`
```

### 2. Strict Target Placement Scoping for Uploads
In `handleArtworkFile`, captured `const targetPlacement = activePlacement;` at invocation time. Both the layer creation and `uploadLayerArtwork(targetPlacement, ...)` explicitly bind to the placement where the upload was initiated, preventing placement crosstalk during rapid switching.

### 3. Backend In-Flight Upload Protection
In `backend/src/controllers/qDraftController.ts`, added explicit support for in-flight uploads:
```ts
} else if (layer.uploadStatus === 'pending') {
  cleanLayer.uploadStatus = 'pending'
} else {
  cleanLayer.uploadStatus = 'failed'
  cleanLayer.uploadError = 'Missing verified cloud storage asset key.'
}
```

### 4. Synchronous `beforeunload` Local Cache Flush & Version Reconciliation
- In `QDesignEditorPage.tsx`, added a `beforeunload` listener that synchronously flushes the latest in-memory draft state to `localStorage` before the page unloads.
- In `restoreDraft`, if `localDraft.version > serverDraft.version`, the editor seamlessly hydrates from the local recovery draft, ensuring zero edits are dropped during rapid browser refresh.

---

## 3. Architecture & Multi-Placement Data Flow

```mermaid
sequenceDiagram
    autonumber
    actor Customer as Customer (Browser)
    participant UI as QDesignEditorPage
    participant API as /api/q/drafts/us21
    participant S3 as Storage (Cloudflare R2 / Dev)
    participant DB as MongoDB (QDesignDraft)

    Customer->>UI: Front: Keeps Artwork + Adds "KALA TEST FRONT"
    UI->>UI: Front stack: [Art 1, Text 1] | Back stack: []
    Customer->>UI: Switches to Back
    UI->>UI: ActivePlacement: 'back' (Front stack preserved)
    Customer->>UI: Back: Uploads Artwork + Adds "KALA TEST BACK"
    UI->>UI: Front stack: [Art 1, Text 1] | Back stack: [Art 2, Text 2] (4 total)
    UI->>API: PUT /api/q/drafts/us21 (debounced, version 2)
    API->>DB: Upsert draft with all 6 placements & monotonic version 2
    DB-->>API: Saved
    API-->>UI: HTTP 200 { success: true, version: 2 }
    UI->>UI: Shows "✓ Saved"

    Customer->>UI: Refreshes Browser (F5)
    UI->>API: GET /api/q/drafts/us21
    API->>DB: Find draft for { userId, productId: 'us21' }
    API->>S3: Inspect Front Art Key (HeadObject) -> Exists -> Generate View URL
    API->>S3: Inspect Back Art Key (HeadObject) -> Exists -> Generate View URL
    API-->>UI: HTTP 200 with all 4 layers & activePlacement: 'back'
    UI->>UI: Restores Front (2 layers) & Back (2 layers)
    UI->>Customer: Displays Back on canvas. Clicking Front displays Front.
```

---

## 4. Test Scenario Execution & Verification

### User Scenario Verified
| Step | Action | Expected Outcome | Result |
|---|---|---|---|
| **1** | Open `/q/design/us21` on Front | Existing artwork displayed | **PASS** |
| **2** | Add text `KALA TEST FRONT` and reposition | Text positioned separately; Front layer count = 2 | **PASS** |
| **3** | Switch to Back (Full Back) | Canvas view switches to back; Back starts empty; Front preserved | **PASS** |
| **4** | Upload different artwork on Back | Back artwork uploaded and verified; Back layer count = 1 | **PASS** |
| **5** | Add text `KALA TEST BACK` on Back | Back layer count = 2; Total custom layers = 4 | **PASS** |
| **6** | Wait for `Saved` status | Both placements stored with monotonic versioning | **PASS** |
| **7** | Refresh browser (`F5`) | Draft restores completely | **PASS** |
| **8** | Verify Front restoration | Front artwork + `KALA TEST FRONT` restored at original coordinates | **PASS** |
| **9** | Verify Back restoration | Back artwork + `KALA TEST BACK` restored at original coordinates | **PASS** |
| **10**| Placement independence | Switching between Front and Back shows correct independent designs | **PASS** |
| **11**| Design Summary count | Total active layers: **4**, Customized placements: **2 / 6** | **PASS** |

---

## 5. Automated Test Results

### 1. Multi-Placement Integration Suite (`qMultiPlacementPersistence.test.ts`)
```
====================================================================
 KALA Q Editor: Multiple Placements & Layers Persistence Test Suite
====================================================================

  ✓ PASS: Step 1: Front design with 1 Artwork + 1 Text layer saved successfully
  ✓ PASS: Step 2: Switching to Back and adding distinct Artwork + Text saves both placements intact
  ✓ PASS: Step 3: Browser refresh correctly restores all 4 layers across Front and Back with 100% fidelity
  ✓ PASS: Step 4: Mutating Front placement does not touch or corrupt Back placement layers
  ✓ PASS: Step 5: Rapid placement switching cannot overwrite newer drafts with older in-flight saves

======================================================
 MULTI-PLACEMENT RESULTS: 5 PASSED, 0 FAILED
======================================================
```

### 2. Client Draft Persistence Suite (`qDraftClientPersistence.test.ts`)
```
===============================================================
 KALA Q Editor: Client Draft Persistence & Local Recovery Suite
===============================================================

  ✓ PASS: setLocalDraft & getLocalDraft preserves all 6 placement stacks, coordinates, typography, and transforms
  ✓ PASS: User drafts are strictly isolated in local storage keys ('kala_q_draft_<user>_<product>')
  ✓ PASS: clearLocalDraft safely purges cached recovery draft
  ✓ PASS: Graphic presets with SVG data URLs are accurately preserved in recovery storage
  ✓ PASS: Exact 4-layer multi-placement recovery (Front art + text, Back art + text) verified with 100% integrity

======================================================
 RESULTS: 5 PASSED, 0 FAILED
======================================================
```

### 3. Backend Draft Persistence Foundation Suite (`qDraftPersistence.test.ts`)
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

======================================================
 RESULTS: 8 PASSED, 0 FAILED
======================================================
```

### 4. Build Verifications
- **Backend TypeScript Build (`tsc`):** Clean exit code 0, 0 errors.
- **Client Vite Build (`tsc -b && vite build`):** Clean exit code 0, built in 1.48s.

---

## 6. Remaining Limitations & Boundaries Maintained

- **Safety Compliance:**
  - Zero orders created.
  - Zero Qikink APIs contacted (`sandbox.qikink.com` or `api.qikink.com`).
  - No database records, customer data, or existing order `KALA-20261117-3QST8E` touched.
  - No checkout or payment gateway testing performed.
- **Placement Limits:**
  - Up to 6 independent placements supported (`front`, `back`, `left_pocket`, `right_pocket`, `left_sleeve`, `right_sleeve`).
  - Each placement supports unrestricted stacks of image, text, and vector graphics.
