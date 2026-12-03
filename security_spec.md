# Big Account Security Specification (Phase 0)

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every document under `/users/{userId}` and its subcollections (`private`, `products`, `devices`, `security`) can ONLY be read, listed, created, updated, or deleted when `request.auth != null && request.auth.uid == userId`. No user can ever list or inspect another user's devices, sessions, or profile.
2. **Per-Device Dashboard Privacy**: Device records at `/users/{userId}/devices/{deviceId}` enforce `ownerId == request.auth.uid`. Devices belonging to other users never exist in the authenticated user's path and cannot be queried cross-account.
3. **Immutable Ownership & Creation Timestamps**: `uid` / `ownerId` and `createdAt` cannot be changed after creation (`incoming().ownerId == existing().ownerId`, `incoming().createdAt == existing().createdAt`).
4. **Server-Side Temporal Integrity**: All `createdAt` (on create) and `updatedAt` / `lastActiveAt` (on write) timestamps MUST equal `request.time`.
5. **PII Isolation**: Email (for recovery/security), birthDate, full name, and avatarUrl live exclusively inside `/users/{userId}/private/profile` with zero public/blanket `isSignedIn()` reads. Both `avatarUrl` and `logoUrl` accept only `https://`/`http://` URLs or base64 `image/(png|jpeg|webp)` data URLs up to 64 KB.
6. **Real WebAuthn Passkeys & Recovery Questions**: `/users/{userId}/passkeys/{passkeyId}` stores public WebAuthn credential metadata strictly owned by `userId`. `/users/{userId}/recovery_questions/{questionId}` stores only salted SHA-256 `answerHash` + `salt` (never plaintext answers).
7. **Ecosystem App Registry (`/apps/{clientId}`) & Admin Registry (`/system/admin_config`)**: Public/ecosystem platform definitions contain zero PII, enforce strict URL/logoUrl validation and `allowedScopes` bounded to `['openid', 'profile', 'email']` (`size() <= 3`), and enforce single-owner admin lock via `/system/admin_config` (with PBKDF2/scrypt salted passcode hashes) for serverless GitHub Pages deployments as well as Express server mode.
8. **Strict Key Allowlists & Size Bounds**: Every write validates required + allowed keys (`hasAll` + `hasOnly` on create; `affectedKeys().hasOnly(...)` on update) and enforces strict string/number bounds matching `firebase-blueprint.json`.

## 2. The "Dirty Dozen" Payloads (Must All Return PERMISSION_DENIED)
1. **Cross-User Profile Read**: User `uid_B` calls `getDoc(/users/uid_A/private/profile)` -> DENIED.
2. **Unauthenticated Write**: Unauthenticated client attempts `setDoc(/users/uid_A, ...)` -> DENIED.
3. **UID Spoofing on Create**: User `uid_A` creates `/users/uid_A/products/prod-search` with `ownerId: "uid_B"` -> DENIED.
4. **Shadow / Ghost Field Injection**: User `uid_A` updates `/users/uid_A` adding `{ isAdmin: true }` -> DENIED via `hasOnly`.
5. **Client Timestamp Spoofing**: User `uid_A` sets `updatedAt: "2020-01-01T00:00:00Z"` instead of `serverTimestamp()` -> DENIED.
6. **Immutable Owner Tampering**: User `uid_A` updates `/users/uid_A/devices/dev1` changing `ownerId` -> DENIED.
7. **ID Poisoning / Denial of Wallet**: User writes to `/users/uid_A/devices/<1500-char-string>` -> DENIED by `isValidId()`.
8. **Cross-User Device List**: User `uid_B` calls `getDocs(/users/uid_A/devices)` -> DENIED (`allow list` requires `request.auth.uid == userId` & `resource.data.ownerId == request.auth.uid`).
9. **Invalid Product Status Enum**: User sets `status: "hacked"` on `/users/uid_A/products/prod-search` -> DENIED.
10. **Nickname Space Injection**: User reserves `/nicknames/bad name` containing spaces -> DENIED by nickname validation.
11. **Nickname Hijack**: User `uid_B` tries to overwrite or delete `/nicknames/mariarossi` owned by `uid_A` -> DENIED.
12. **App Redirect Hijack / Invalid Scope**: User `uid_B` tries to update `/apps/big-search` owned by `uid_A`, or injects `redirectUri: "javascript:alert(1)"` or `allowedScopes: ["admin"]` -> DENIED.
