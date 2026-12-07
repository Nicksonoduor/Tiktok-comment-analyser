# Maoni Pulse Firestore Security Specification

## 1. Data Invariants
1. **Default Deny & Verified Identity**: All unmatched paths deny reads and writes. Every authenticated write requires `request.auth != null && request.auth.token.email_verified == true`.
2. **PII Isolation (Split Collection)**: User email, display name, and avatar live strictly in `/users/{userId}/private/profile`, readable/writable only by `request.auth.uid == userId` or verified admin (`noduor122@gmail.com`). No user can read or list another user's profile.
3. **Workspace Isolation & Trial Integrity**: `/userWorkspaces/{userId}` can only be read/written by `userId` (or admin). Free trial counters (`extractorFreeLeft`, `sentimentFreeLeft`, `lyricsFreeLeft`) are bounded `0..5` and can never be incremented above `5` or reset by the user.
4. **Access Token Anti-Tampering & Cross-Device Portability**:
   - `/accessTokens/{tokenId}` prohibits blanket `list` (list queries strictly require `existing().ownerUid == request.auth.uid || isAdmin()`).
   - Single-document `get` requires knowing the exact 11-character token ID (`MP-XXXX-XXXX`) and verified auth.
   - Creation requires an existing parent `/mpesaClaims/{claimId}` document (`exists(...)`), `ownerUid == request.auth.uid`, and `request.time` timestamps.
   - Non-admin updates can ONLY decrement `creditsRemaining` by exactly `1` when `existing().status == 'active'` and `existing().creditsRemaining > 0` (`affectedKeys().hasOnly(['creditsRemaining', 'status', 'lastUsedByUid', 'updatedAt'])`). Users cannot mint credits, extend expiry, or reactivate `revoked`/`exhausted` tokens.
5. **M-Pesa Claims Immutability & Admin Cash Reconciliation**:
   - Users can read/list only their own `/mpesaClaims` (`resource.data.ownerUid == request.auth.uid`).
   - Only verified admin (`noduor122@gmail.com`) can update claim `status` (`verified_prototype`, `pending_review`, `flagged`).
   - Users can never self-approve a `pending_review` or `flagged` claim.
6. **Saved Reports Isolation**: `/savedReports/{reportId}` restricts `get`, `list`, `create`, `update`, and `delete` strictly to `ownerUid == request.auth.uid`.
7. **Temporal Integrity**: All `createdAt` fields must equal `request.time` on create and remain immutable on update; `updatedAt` must equal `request.time`.
8. **Hot-Patch Runtime Config Integrity (`/appConfig/runtime`)**: Verified users can `get` `/appConfig/runtime` (and backend REST reads forward the caller's verified Firebase ID token), blanket `list` is denied, and only verified admin (`noduor122@gmail.com`) can write bounded, allowlisted AI provider orders, YouTube/TikTok keyword lists, and `tiktokCommentAid` rules (`isValidRuntimeConfig`).

## 2. The "Dirty Dozen" Attack Payloads (All Must Yield PERMISSION_DENIED)
1. **Unverified Admin Email Spoof**: User with `email: "noduor122@gmail.com"` and `email_verified: false` tries to list `/mpesaClaims` or update `/appConfig/billing` or `/appConfig/runtime`. -> **DENIED** (`email_verified == true` check).
2. **Cross-User PII Read**: User B tries `get(/users/userA/private/profile)`. -> **DENIED** (`isOwner(userId)` check).
3. **Trial Counter Reset**: User A updates `/userWorkspaces/userA` setting `sentimentFreeLeft: 5` when existing was `0`. -> **DENIED** (monotonic decrement rule `incoming() <= existing()`).
4. **Ghost Field Injection (Shadow Update)**: User A creates `/userWorkspaces/userA` with an extra `{ isAdmin: true }` field. -> **DENIED** (`hasOnly(...)` schema check).
5. **Orphan Access Token Forge**: Attacker creates `/accessTokens/MP-FREE-9999` with `claimId: "nonexistent"` and `creditsRemaining: 99`. -> **DENIED** (`exists(.../mpesaClaims/...)` & `creditsTotal <= 50` checks).
6. **Credit Inflation on Redeem**: User A updates `/accessTokens/MP-ABCD-1234` setting `creditsRemaining: 50` instead of `existing - 1`. -> **DENIED** (`incoming().creditsRemaining == existing().creditsRemaining - 1`).
7. **Self-Approve M-Pesa Claim**: User A updates `/mpesaClaims/claim1` from `pending_review` to `verified_prototype`. -> **DENIED** (claim `update` restricted to `isAdmin()`).
8. **Blanket Token Enumeration**: User B executes `list` on `/accessTokens` without `where('ownerUid', '==', userB)`. -> **DENIED** (`allow list` evaluates `resource.data.ownerUid == request.auth.uid || isAdmin()`).
9. **Blanket Claims Scraping**: User B runs unfiltered `getDocs(collection(db, 'mpesaClaims'))`. -> **DENIED** (`allow list` enforces `resource.data.ownerUid == request.auth.uid || isAdmin()`).
10. **ID Poisoning**: User A writes `/savedReports/{2KB_junk_id}` exceeding 128 chars or containing invalid characters. -> **DENIED** (`isValidId(reportId)` regex & size guard).
11. **Backdated Timestamp Tampering**: User A creates `/mpesaClaims/claim1` with `createdAt: "2020-01-01"` instead of server `request.time`. -> **DENIED** (`incoming().createdAt == request.time`).
12. **Terminal Flagged Claim Hijack**: Non-admin attempts to update or delete a `flagged` M-Pesa claim to erase scam evidence. -> **DENIED** (no non-admin update/delete allowed).
