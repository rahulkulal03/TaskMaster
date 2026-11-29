/**
 * Security Rules Specification Verification Tests ("Dirty Dozen" Adversarial Suite)
 * Run with Firebase Emulator Suite when available:
 *   @firebase/rules-unit-testing against firestore.rules
 */
export const DIRTY_DOZEN_CASES = [
  {
    name: '1. Unverified email cannot write to subcollections or update profile',
    auth: { uid: 'u1', token: { email_verified: false } },
    op: 'create',
    path: 'users/alex_devu1/habits/h1',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '2. Creating user doc with mismatched {username}{uid} ID is denied',
    auth: { uid: 'u1', token: { email_verified: false } },
    op: 'create',
    path: 'users/u1',
    payload: { uid: 'u1', username: 'alex_dev' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '3. Unverified user cannot spoof isProfileCreated or another uid on registration',
    auth: { uid: 'u1', token: { email_verified: false } },
    op: 'create',
    path: 'users/alex_devu1',
    payload: { uid: 'u1', username: 'alex_dev', isProfileCreated: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '4. Cross-user profile read is denied (PII isolation)',
    auth: { uid: 'attacker', token: { email_verified: true } },
    op: 'get',
    path: 'users/victimvictimUid',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '5. Cross-user subcollection list is denied',
    auth: { uid: 'attacker', token: { email_verified: true } },
    op: 'list',
    path: 'users/victimvictimUid/habits',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '6. Shadow/ghost field injection fails strict hasOnly blueprint',
    auth: { uid: 'u1', token: { email_verified: true } },
    op: 'create',
    path: 'users/alex_devu1/habits/h1',
    payload: { habitId: 'h1', uid: 'u1', title: 'Read', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '7. Mutating immutable uid/username/accountCreatedAt fails update',
    auth: { uid: 'u1', token: { email_verified: true } },
    op: 'update',
    path: 'users/alex_devu1',
    payload: { username: 'hijacked' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '8. Forging client timestamps fails request.time enforcement',
    auth: { uid: 'u1', token: { email_verified: true } },
    op: 'create',
    path: 'users/alex_devu1/activityLogs/log1',
    payload: { activityId: 'log1', uid: 'u1', timestamp: new Date(0) },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '9. Oversized document ID or string exceeds length guard',
    auth: { uid: 'u1', token: { email_verified: true } },
    op: 'create',
    path: `users/alex_devu1/habits/${'a'.repeat(160)}`,
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. Unbounded or invalid-type array in breakDays is rejected',
    auth: { uid: 'u1', token: { email_verified: true } },
    op: 'create',
    path: 'users/alex_devu1/settings/breakDays',
    payload: { uid: 'u1', sundayBreakEnabled: true, selectedBreakDates: [12345] },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11. Deleting canonical {username}{uid} user document is denied',
    auth: { uid: 'u1', token: { email_verified: true } },
    op: 'delete',
    path: 'users/alex_devu1',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. Deleting permanent achievements or mutating activityLogs is denied',
    auth: { uid: 'u1', token: { email_verified: true } },
    op: 'delete',
    path: 'users/alex_devu1/achievements/awakening',
    expected: 'PERMISSION_DENIED',
  },
] as const;
