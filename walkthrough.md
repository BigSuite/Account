# Security Summary

## Overview & Threat Model
Big Account (`Big Project`) serves as the central identity provider and federated consent controller (`Big Connect`) for web platforms (custom domains, GitHub Pages) and Android applications (`.APK` custom URI schemes and App Links). Key assets protected across client, Express backend, and Cloud Firestore include:

1. **User Identity & PII**: Profile details (`firstName`, `lastName`, `email`, `birthDate`, `gender`, `avatarUrl`), email verification state, password, and biometric passkeys.
2. **Account Recovery Controls**: Salted SHA-256 recovery question answers, verified recovery emails, and 24-hour delayed account deletion.
3. **Device Sessions & Per-Device Revocation**: Active device records, hardware-bound 1-Tap passkey unlock entries (WebAuthn PRF + AES-GCM wrapped device secret), and per-device platform authorization revocation.
4. **Big Connect Platform Registry (`/apps/{clientId}`) & Admin Access**: Global platform registrations, icons/logos, redirect URI allowlists, and the secret Admin Connect dashboard (`ADMIN_SESSION_SECRET`, server/cloud passcode lock).

## Key Security Controls Implemented & Audited

1. **Removal of All Mock/Demo Fallbacks & Non-Cloud Bypass Paths**:
   - Eliminated legacy `identityService` and unused mock `ApiContractModal` so no modal (`ReauthModal`, `ChangePasswordModal`, `DeleteAccountModal`, `ManagePasskeysModal`, `RecoveryQuestionsModal`, `EditProfileModal`) or dashboard action can silently succeed without an active authenticated Firebase session.
   - Wired automatic finalized account cleanup (`finalizeExpiredCloudDeletion`) once the 24-hour deletion safety window expires, deleting PII subcollections, nickname reservation, and the Firebase Auth user record (with mandatory re-authentication handling if `auth/requires-recent-login` triggers).

2. **URI Scheme, Redirect & Origin Validation (Anti-Open-Redirect / XSS)**:
   - Both `server.ts` (`/api/admin/apps`), `bigEcosystemService.ts` (`isSafeRedirectUri`, `doesRedirectMatchApp`), and `firestore.rules` (`isValidRedirectOrAppUri`, `isValidLogoUrl`) strictly block unsafe URI schemes (`javascript:`, `data:`, `vbscript:`, `file:`, `blob:`, `about:`, `intent:`, `filesystem:`), restrict plaintext `http://` redirects/logos to `localhost`/`127.0.0.1`, allow `https://` and valid custom Android `.APK` deep-link schemes (`myapp://callback`), and validate external/data image logos against strict raster MIME allowlists and byte caps.
   - `BigAuthorizeScreen.tsx` validates popup `window.opener.postMessage` targets to explicit HTTP/HTTPS origins (`parsedTarget.origin !== 'null'`) before emitting consent payloads.
   - `emailTemplates.ts` HTML-escapes all interpolated base URLs with `escapeHtml()`.

3. **Backend API Hardening (`server.ts`)**:
   - Disabled `x-powered-by` header and added `X-Content-Type-Options: nosniff` + `Referrer-Policy: strict-origin-when-cross-origin` middleware.
   - Added per-IP sliding-window rate limiting (`8` requests / `5 minutes`, returning HTTP `429` + `Retry-After`) on `/api/admin/login` and `/api/admin/claim` using constant-time HMAC (`crypto.timingSafeEqual`) + scrypt passcode verification.
   - Protected first-time local passcode claim (`wx` atomic exclusive file creation catching `EEXIST` -> HTTP `409`).

4. **Firestore Security Rules (`firestore.rules`)**:
   - Enforced default deny (`match /{document=**}`), strict UID ownership isolation (`request.auth.uid == userId`), immutable ownership fields, explicit field allowlists (`hasOnly`, `affectedKeys().hasOnly(...)`), server timestamp enforcement (`request.time`), PII isolation (`/users/{userId}/private/profile`), and owner-scoped `list` filters.
   - Hardened `/apps/{clientId}` `update` and `delete` rules so that once `/system/admin_config` is claimed, modifications/deletions require `isBigAdmin()`.
   - Validated cleanly with `@firebase/eslint-plugin-security-rules` (0 errors) and deployed to the provisioned database.

5. **WebAuthn Passkeys & Cryptography**:
   - Real hardware WebAuthn (`navigator.credentials.create` / `.get` with `userVerification: 'required'`), SPKI ECDSA P-256 signature + `rpIdHash` verification via Web Crypto, and optional WebAuthn PRF -> HKDF-SHA256 -> AES-GCM-256 hardware-sealed 1-Tap device vault (`passkeyService.ts`), without exposing cryptographic/storage internals in user-facing UI copy.

## PoC Verification

### Verification Checks Executed
1. **TypeScript & Production Bundle Verification**:
   - Ran `npm run build` (`vite build`) and `tsc --noEmit` (`npm run lint`) after all code and service changes; both completed with zero errors.
2. **Firestore Security Rules Linting & Deployment**:
   - Ran `npx eslint firestore.rules DRAFT_firestore.rules` with `@firebase/eslint-plugin-security-rules` returning exit code 0 (`ESLINT_RULES_OK`), and deployed rules via `DeployRules` RPC to Firebase project `acquired-invention-3bvhw` (database `ai-studio-bigaccount-3177c49c-bbc1-407e-9b14-b84230e880e5`).
3. **Codebase Hygiene & Leftover Audit**:
   - Executed `grep -rnE` across `src/`, `index.html`, and `server.ts` confirming zero references remain to the old placeholder logo, `identityService`, `ApiContractModal`, or demo strings (`dimostrativo`, `simula`).

### External Production Prerequisites (Outside Application Code)
- Enable the **Email/Password** provider and add every production/preview origin (e.g., `bigsuite.github.io`) under **Firebase Console -> Authentication -> Sign-in method / Authorized domains**.
- Claim the **Admin Connect** passcode immediately on initial deployment (or configure `BIG_ADMIN_PASSCODE` + `ADMIN_SESSION_SECRET` on an Express deployment) so the administrator lock cannot be claimed by an arbitrary first visitor.
- Configure Italian **Authentication -> Templates** (Sender name `Big Account`, ending with `by The Big Project`) and **Project Settings -> Public-facing name** (`Big Account`) in Firebase Console.
