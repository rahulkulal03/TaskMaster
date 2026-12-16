# TaskMaster Firestore Security Specification

## 1. Data Invariants
1. **Strict Account Ownership (`userId == request.auth.uid`) & Verified Admin RBAC**: Every document in `/users/{userId}` and all subcollections (`/preferences`, `/breakSettings`, `/rankingStats`, `/habits`, `/completions`, `/reminders`, `/workouts`, `/bodyMeasurements`, `/goals`, `/achievements`, `/activities`) belongs strictly to the authenticated, email-verified user whose `uid` equals `userId`, or may be inspected/managed by a verified administrator (`isAdmin()`).
2. **Verified Email Enforcement & Anti-Spoofing**: Unauthenticated requests or requests with `request.auth.token.email_verified != true` must be rejected across all reads and writes, including any admin email match (`cyberelites03@gmail.com`) or `/admins/{uid}` lookup.
3. **Immutable Client Admin Allowlist (`/admins/{adminId}`)**: Client SDKs cannot write, create, or delete `/admins/{adminId}` records, preventing self-assigned privilege escalation.
4. **Master Gate Parent Existence**: Subcollection records cannot be created or updated unless the parent `/users/{userId}` account root document exists (or is created in the same atomic batch via `existsAfter`).
5. **Immutable Identity & Creation Metadata**: `uid`, `id`, and `createdAt` must never change after document creation. `uid` must match `userId` (and `request.auth.uid` for non-admin writes), and `id` must match the path document ID.
6. **Server Timestamp Integrity**: `createdAt` on create and `updatedAt` on create/update must equal `request.time`.
7. **Zero Shadow Fields & Strict Update Scopes**: Every `create` validates exact required and allowed keys (`keys().hasAll(...) && keys().hasOnly(...)`). Every `update` invokes `isValid[Entity](incoming(), userId)` and strictly restricts modifiable fields via `incoming().diff(existing()).affectedKeys().hasOnly(...)`.
8. **PII Isolation & Scoped Listing**: `/users/{userId}` contains PII (`email`, `dob`, `displayName`) and restricts `list` strictly to `isAdmin()` (rejected for all standard users). Public ranking summaries live strictly in the split non-PII collection `/leaderboard/{userId}`. All subcollection `list` rules enforce `resource.data.uid == userId` for verified owners or verified admins.
9. **Volumetric Bounds & ID Hardening**: All document IDs are validated with `isValidId()` (`^[a-zA-Z0-9_-]+$`, `size() <= 128`). All strings, lists (`breakDates`, `exercises`), and maps (`dates`, `measurements`, `unlockedBadges`, `metadata`) enforce explicit upper bounds.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Profile Write**: An anonymous request attempts `setDoc(/users/userA, ...)`. Must return `PERMISSION_DENIED`.
2. **Unverified Email Write**: An authenticated user with `email_verified: false` attempts to create a habit at `/users/userA/habits/hab_1`. Must return `PERMISSION_DENIED`.
3. **Cross-User Read/PII Theft**: Authenticated verified `userB` attempts `getDoc(/users/userA)` or `getDocs(/users/userA/habits)`. Must return `PERMISSION_DENIED`.
4. **Non-Admin Users Collection Enumeration**: Authenticated verified `userA` attempts `getDocs(/users)` to scrape user profiles/emails. Must return `PERMISSION_DENIED`.
5. **Admin Email Spoofing (Unverified Email)**: Authenticated user with `email: "cyberelites03@gmail.com"` and `email_verified: false` attempts `getDocs(/users)` or `getDoc(/users/userA)`. Must return `PERMISSION_DENIED`.
6. **Admin Privilege Self-Escalation**: Authenticated verified `userA` attempts `setDoc(/admins/userA, { uid: "userA", role: "admin", ... })`. Must return `PERMISSION_DENIED`.
7. **UID Spoofing on Create**: `userA` creates `/users/userA/goals/goal_1` with `{ uid: "userB", ... }`. Must return `PERMISSION_DENIED`.
8. **Shadow / Ghost Field Injection**: `userA` creates or updates `/users/userA` or `/users/userA/habits/hab_1` injecting `{ isAdmin: true, role: "superadmin" }`. Must return `PERMISSION_DENIED`.
9. **Client Timestamp Forgery**: `userA` attempts to create `/users/userA/habits/hab_1` with a forged past `createdAt` instead of `request.time`. Must return `PERMISSION_DENIED`.
10. **Immortal Field Mutation (`createdAt` / `uid` / `id`)**: `userA` updates `/users/userA/goals/goal_1` modifying `createdAt` or `uid`. Must return `PERMISSION_DENIED`.
11. **Path Variable ID Poisoning**: `userA` attempts to write to `/users/userA/habits/bad..id$with!junk` or a 300-character ID. Must return `PERMISSION_DENIED`.
12. **Value / Resource Poisoning & Orphaned Subcollection Write**: `userA` writes oversized strings, mistyped arrays (`breakDates: [12345]`), or `userC` creates `/users/userC/habits/hab_1` without parent `/users/userC`. Must return `PERMISSION_DENIED`.
13. **Verified Admin Account Access**: Verified admin (`cyberelites03@gmail.com`, `email_verified: true`) lists `/users`, reads `/users/userA` and subcollections, and updates `/users/userA/habits/hab_ok` safely while schema validation remains enforced.
