# Big Account Security Specification (Zero-Knowledge E2EE Vault)

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every document under `/users/{userId}` and its subcollections (`private`, `products`, `devices`, `security`, `passkeys`, `recovery_questions`) can ONLY be read, listed, created, updated, or deleted when `request.auth != null && request.auth.uid == userId`.
2. **Zero-Knowledge Client-Side PII Encryption**: `/users/{userId}/private/profile` accepts only `vaultVersion: 1` encrypted envelopes (`iv`, `ciphertext`, `wrappedDek`, `wrapIv`, `keySalt`, and optional `recoveryWrappedDek`/`recoveryWrapIv`/`recoverySalt`). First name, last name, email, birthDate, gender, and avatarUrl are AES-256-GCM encrypted client-side before touching Firestore so Firebase Console and sibling apps cannot inspect personal data in plaintext.
3. **Per-Device & Per-Browser Session Privacy**: Device records at `/users/{userId}/devices/{deviceId}` enforce `ownerId == request.auth.uid`, support user-defined custom labels (`deviceName`, `isCustomName`), and prevent passive reactivation after remote session revocation.
4. **Immutable Ownership & Creation Timestamps**: `uid` / `ownerId` and `createdAt` cannot be changed after creation (`incoming().ownerId == existing().ownerId`, `incoming().createdAt == existing().createdAt`).
5. **Server-Side Temporal Integrity**: All `createdAt` (on create) and `updatedAt` / `lastActiveAt` (on write) timestamps MUST equal `request.time`.
6. **12-Hour Scheduled Deletion & Cleanup**: Account deletion uses a 12-hour security window, purges all Firestore subcollections and `/users/{userId}` immediately upon expiration, and removes legacy `/nicknames` exposure entirely.
7. **Real WebAuthn Passkeys & Recovery Questions**: `/users/{userId}/passkeys/{passkeyId}` stores public WebAuthn credential metadata strictly owned by `userId`. `/users/{userId}/recovery_questions/{questionId}` stores salted SHA-256 hashes only.
8. **Ecosystem App Registry (`/apps/{clientId}`) & Admin Registry (`/system/admin_config`)**: Enforce URL/logo validation, scoped claims (`['openid', 'profile', 'email']`), and single-owner admin lock via `/system/admin_config`.
