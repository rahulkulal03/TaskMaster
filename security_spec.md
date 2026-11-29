# Security Specification — TaskMaster Cloud Firestore

## 1. Data Invariants
1. Every user document lives under `users/{username}{uid}` (where `uid == request.auth.uid` is the original Firebase Authentication UID; e.g. `users/rahulkarkala0cugWrReryWYSi7n4C2fRPxr2xo2`). Plaintext passwords are NEVER stored in Firestore or client storage.
2. Initial user document creation on registration requires `request.auth != null`, `userDocId == incoming().username + request.auth.uid`, `incoming().uid == request.auth.uid`, valid username format (`^[a-zA-Z0-9_]{3,24}$`), `authProvider == 'password'`, `isProfileCreated == false`, `onboardingCompleted == false`, and server `request.time` timestamps.
3. All profile updates, queries (`list`), and subcollections (`habits`, `habitCompletions`, `ranking`, `reminders`, `workouts`, `bodyMeasurements`, `settings`, `achievements`, `activityLogs`) require `request.auth != null && request.auth.token.email_verified == true`, parent ownership verified using `request.auth.uid`, and immutable `uid` + `username` + `accountCreatedAt`.
4. Safe legacy migration: verified owners may delete a legacy `users/{uid}` or `users/{username}_{uid}` document ONLY after the canonical `users/{username}{uid}` document already exists, preventing duplicate user documents.
5. Every subcollection under `users/{username}{uid}` enforces:
   - Parent user existence (`exists(/databases/$(database)/documents/users/$(userDocId))`) and ownership (`data.uid == request.auth.uid`) on single-document `get`, `create`, `update`, and `delete`.
   - Secure `allow list` rules checking `isOwner(userDocId) && existing().uid == request.auth.uid` without calling `get()`/`exists()` inside `allow list`.
   - Standalone `isValid<Entity>()` helpers called on BOTH `create` and `update` with `hasAll` / `hasOnly` allowlists, type validation, string/list size caps, and regex ID checks (`^[a-zA-Z0-9_\\-]+$`).
   - Immutable ownership/identity fields (`uid`, doc ID, `createdAt`) and `affectedKeys().hasOnly(...)` on every `update`.
   - Permanent retention protections: `achievements` and `activityLogs` forbid client `delete` (and `activityLogs` forbids `update`), and `habitCompletions` are never deleted when habits are archived.

## 2. "Dirty Dozen" Adversarial Test Payloads
1. **Unverified email subcollection write**: `create /users/rahulkarkala_u1/habits/h1` when `request.auth.token.email_verified == false` -> `PERMISSION_DENIED`.
2. **Mismatched user document ID format**: `create /users/u1` or `/users/othernameu1` -> `PERMISSION_DENIED`.
3. **Cross-user profile read (PII leak)**: `get /users/victim_victimUid` authenticated as `attackerUid` -> `PERMISSION_DENIED`.
4. **Cross-user subcollection list**: `list /users/victim_victimUid/habits` or `/users/victim_victimUid/reminders` as `attackerUid` -> `PERMISSION_DENIED`.
5. **Pre-verification profile spoofing**: unverified `create /users/alexu1` with `isProfileCreated: true` or `uid: 'other'` -> `PERMISSION_DENIED`.
6. **Shadow / ghost field injection**: `create /users/alexu1/habits/h1` with `{ ..., isAdmin: true }` -> `PERMISSION_DENIED`.
7. **Immutable field tampering**: `update /users/alexu1` attempting to modify `uid`, `username`, or `accountCreatedAt` -> `PERMISSION_DENIED`.
8. **Client timestamp forgery**: `create /users/alexu1/activityLogs/log1` with arbitrary timestamp instead of `request.time` -> `PERMISSION_DENIED`.
9. **Oversized document ID / payload poisoning**: `create /users/alexu1/habits/<200-char-id>` or `title.size() > 200` -> `PERMISSION_DENIED`.
10. **Unbounded array / invalid element DoS**: `create /users/alexu1/settings/breakDays` with `selectedBreakDates.size() > 500` or `selectedBreakDates: [123]` -> `PERMISSION_DENIED`.
11. **Canonical user document deletion**: `delete /users/alexu1` -> `PERMISSION_DENIED` (only migrated legacy docs may be deleted after canonical doc exists).
12. **Destructive achievement/history tampering**: `delete /users/alexu1/achievements/awakening` or `update /users/alexu1/activityLogs/a1` -> `PERMISSION_DENIED`.
