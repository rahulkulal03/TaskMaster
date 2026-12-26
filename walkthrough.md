# Security Summary

**Reviewed Files**: 14
**Issues Resolved**: 8

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Over-Privileged Admin Account Access & Writes | `firestore.rules` | 539–882 | Verified admins could read all private user subcollections (workouts, body measurements, goals, preferences, ranking stats, activities, achievements) and modify user data, and the client UI included an account-access mode. | High | Fixed | Removed cross-user admin writes and private subcollection reads from `firestore.rules`, removed account-access/impersonation mode from `App.tsx`, `AdminDashboard.tsx`, and `firestoreSync.ts`, and restricted admin visibility strictly to read-only Profile Data, Daily Tasks (`habits` / `completions`), and Reminders. |
| Cross-User Sync Verification Bypass | `src/services/firestoreSync.ts` | 60–68 | `isCurrentUserVerified(uid)` previously bypassed the UID ownership check when an admin session was active, permitting client sync calls against another user's UID. | High | Fixed | Tightened `isCurrentUserVerified(uid)` to enforce `fbUser.uid === uid` and email verification on all user sync operations. |
| Unsafe URL / Avatar Schemes | `firestore.rules`, `src/utils/urlSafety.ts`, `src/components/AdminNewUpdateModal.tsx`, `src/components/Profile.tsx`, `src/components/ProfileSetupModal.tsx` | `firestore.rules:58–76`, `src/utils/urlSafety.ts:1–52` | Release `downloadUrl` and user `avatarUrl` lacked strict scheme enforcement across both client inputs and Firestore rules, allowing non-HTTP(S) or SVG data URIs to be saved or rendered. | Medium | Fixed | Added `sanitizeHttpUrl` (`http:` / `https:` only) and `sanitizeAvatarUrl` (`https:` or raster `data:image/*` only) across client forms, sync helpers, and image renders, plus matching regex validation in `firestore.rules`. |
| Wildcard `postMessage` Origin | `server.ts` | 133 | The OAuth popup completion HTML used `window.opener.postMessage(payload, '*')`, allowing any cross-origin opener window to intercept the one-time exchange code. | Medium | Fixed | Scoped `window.opener.postMessage(payload, window.location.origin)` so only the same origin receives OAuth exchange messages. |
| Missing Auth Route Rate Limiting & Bounded OAuth State Store | `server.ts` | 42–64, 150–175, 230–236, 370–382 | Authentication endpoints (`/api/auth/login`, `/api/auth/register`, `/api/auth/google/*`, `/api/auth/check-username`) lacked request rate limiting, and `googleOAuthStates` had no maximum entry cap. | Medium | Fixed | Added sliding-window `rateLimitAuth` middleware across all auth routes and capped `googleOAuthStates` at 5,000 entries with oldest-entry eviction. |
| Permissive Auth Store File Permissions & Error Status Handling | `server/authStore.ts` | 66–77, 276–294 | Local `.data/accounts.json` files were written with default OS permissions instead of owner-only modes, and validation failures did not carry explicit `400` status codes. | Medium | Fixed | Enforced `0o700` directory and `0o600` file permissions when writing `.data/accounts.json`, and tagged validation failures with `statusCode = 400`. |
| OAuth Error & Server Stack Disclosure | `server.ts` | 30, 34–38, 298–366 | Express exposed `X-Powered-By` and passed raw OAuth provider/runtime error strings into popup responses. | Low | Fixed | Disabled `x-powered-by`, added `X-Content-Type-Options`, `Referrer-Policy`, and `X-Permitted-Cross-Domain-Policies` headers, and replaced raw internal error strings with static user-safe messages. |
| Unconstrained Feedback Update Fields | `firestore.rules` | 480–512, 895–903 | Admin updates to `/feedback/{feedbackId}` checked `affectedKeys()` without full schema re-validation of the resulting document. | Low | Fixed | Added `isValidFeedbackUpdate()` so feedback status updates validate all document keys, immutable `uid`/`id`/`createdAt`, and valid `status` values. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Firebase Auth & Session Guard | `src/services/firestoreSync.ts` | Requires signed-in, email-verified Firebase user whose `uid` strictly matches the target document path on all personal reads/writes. |
| Scoped Admin Visibility | `src/components/AdminDashboard.tsx`, `firestore.rules` | Admin UI and Firestore security rules allow read-only access solely to `/users/{userId}`, `/habits`, `/completions`, and `/reminders`, plus feedback moderation and release notices. |
| Password & Session Integrity | `server/authStore.ts` | Passwords use `scrypt` with per-account random salts and `timingSafeEqual`; sessions use HMAC-SHA256 tokens signed with `SESSION_SECRET` / local fallback secret. |
| Rules Schema & Ownership | `firestore.rules` | Default-deny root rule, ID regex bounds, `request.time` timestamp checks, `hasOnly` field whitelists, and owner-only write guards across all user collections. |
| Dependencies | `package.json`, `bun.lock` | Checked installed dependencies (`vite 8.3.8`, `express 5.3.0`, `firebase 13.4.0`); remaining advisories exist only in transitive build/SDK packages not reachable in runtime inputs. |

---

## PoC Verification

### 1. Unauthorized Admin Account Write & Private Subcollection Read
#### Summary
| Field | Value |
|---|---|
| Issue Type | Over-Privileged Admin Access |
| Impact | High |
| Affected File | `firestore.rules:539-853`, `src/components/AdminDashboard.tsx:247-430` |
| Test Scenario | Verified admin attempts `getDocs(/users/userA/workouts)`, `getDoc(/users/userA/rankingStats/current)`, or `updateDoc(/users/userA/habits/hab_ok, { title: "Tampered" })` |

#### How It Was Fixed
Removed `|| isAdmin()` from all write (`create`, `update`, `delete`) rules on user documents and subcollections, and removed admin read access from all subcollections except `habits`, `completions`, and `reminders` (plus root `/users/{userId}` profile metadata). Removed account-impersonation buttons and private data fetchers from the admin console.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Admin UI loads `fetchAdminUserFullDetails(targetUid)` in `src/services/firestoreSync.ts:1844` | Fetches only profile, `habits`, `completions`, and `reminders` |
| 2 | Any request to `users/userA/workouts`, `goals`, `rankingStats`, `preferences`, `bodyMeasurements`, `achievements`, or `activities` reaches `firestore.rules:578-852` | Evaluated against `isVerifiedOwner(userId)` only (`request.auth.uid == userId`) |
| 3 | Any admin `update` or `create` on `users/userA` or `users/userA/habits/*` reaches `firestore.rules:548,673` | Denied because `request.auth.uid != 'userA'` |

#### Conclusion
**Fix Verified** - Verified administrators have read-only access strictly to user profile data, daily tasks, and reminders, and cannot read private fitness/account collections or enter/modify user accounts.

---

### 2. Malicious URL / Avatar Script Scheme Injection
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsafe URL Scheme Handling |
| Impact | Medium |
| Affected File | `src/utils/urlSafety.ts:1-52`, `firestore.rules:58-76` |
| Test Scenario | Submitting `javascript:alert(1)` in `downloadUrl` on release modal or `data:image/svg+xml;base64,...` in `avatarUrl` |

#### How It Was Fixed
Added strict client-side validators (`isValidOptionalHttpUrlInput`, `sanitizeHttpUrl`, `sanitizeAvatarUrl`) and server-side Firestore rule regex helpers (`isOptSafeAvatarUrl`, `isOptSafeHttpUrl`).

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Payload `javascript:alert(1)` is submitted to `AdminNewUpdateModal` (`src/components/AdminNewUpdateModal.tsx:69`) | `isValidOptionalHttpUrlInput` rejects non-`http(s)://` protocol and blocks form submission |
| 2 | Direct Firestore write of `avatarUrl: "javascript:alert(1)"` or `"data:image/svg+xml;base64,..."` reaches `firestore.rules:58-68` | `isOptSafeAvatarUrl(data)` requires `^https://.*` or raster `^data:image/(png\|jpeg\|jpg\|webp\|gif);base64,...$` |
| 3 | Final result at client & Firestore rule boundary | **Handled Safely** |

#### Conclusion
**Fix Verified** - Unsafe URL protocols and SVG payloads are rejected both in UI forms/rendering helpers and in Firestore security rules.

---

### 3. Cross-Origin OAuth `postMessage` & Auth Endpoint Abuse
#### Summary
| Field | Value |
|---|---|
| Issue Type | Cross-Origin Message Leakage & Unthrottled Auth Endpoints |
| Impact | Medium |
| Affected File | `server.ts:42-64,133` |
| Test Scenario | Cross-origin opener receives popup completion event, or automated client sends >25 requests/10m to `/api/auth/login` |

#### How It Was Fixed
Replaced wildcard `'*'` target origin in `window.opener.postMessage` with `window.location.origin` and wrapped `/api/auth/*` endpoints in `rateLimitAuth`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | OAuth callback finishes in popup at `server.ts:133` | Browser `postMessage` delivers payload only if `window.opener` matches `window.location.origin` |
| 2 | Repeated requests hit `/api/auth/login` (`server.ts:175`) exceeding 25 requests in 10 minutes | `rateLimitAuth` (`server.ts:42-64`) returns HTTP `429` with `Retry-After` header |
| 3 | Final result | **Handled Safely** |

#### Conclusion
**Fix Verified** - OAuth exchange codes stay confined to the application origin and auth endpoints resist rapid brute-force bursts.
