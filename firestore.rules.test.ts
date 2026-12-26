import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';

let testEnv: RulesTestEnvironment;

const verifiedUserA = { uid: 'userA', email: 'a@example.com', email_verified: true };
const verifiedUserB = { uid: 'userB', email: 'b@example.com', email_verified: true };
const unverifiedUserA = { uid: 'userA', email: 'a@example.com', email_verified: false };
const spoofedAdmin = {
  uid: 'spoofAdmin',
  email: 'cyberelites03@gmail.com',
  email_verified: false,
};
const verifiedAdmin = {
  uid: 'adminUid',
  email: 'cyberelites03@gmail.com',
  email_verified: true,
};

function validProfilePayload(uid: string) {
  return {
    uid,
    username: 'alex_99',
    displayName: 'Alex Rivera',
    email: 'a@example.com',
    authProvider: 'password',
    isProfileCreated: true,
    onboardingCompleted: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function validHabitPayload(uid: string, id = 'hab_1') {
  return {
    id,
    uid,
    title: 'Morning Run',
    isStarred: true,
    archived: false,
    clientCreatedAt: '2026-12-01T00:00:00.000Z',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

export async function runSecurityRulesTests() {
  testEnv = await initializeTestEnvironment({
    projectId: 'taskmaster-com',
    firestore: {
      rules: readFileSync('firestore.rules', 'utf8'),
    },
  });

  try {
    // Seed valid parent userA document
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'users', 'userA'), {
        ...validProfilePayload('userA'),
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
      });
    });

    // 1: Unauthenticated write
    await assertFails(
      setDoc(
        doc(testEnv.unauthenticatedContext().firestore(), 'users', 'userX'),
        validProfilePayload('userX')
      )
    );

    // 2: Unverified email write
    await assertFails(
      setDoc(
        doc(
          testEnv.authenticatedContext('userA', unverifiedUserA).firestore(),
          'users/userA/habits/hab_1'
        ),
        validHabitPayload('userA')
      )
    );

    // 3: Cross-user PII / subcollection read
    const dbB = testEnv.authenticatedContext('userB', verifiedUserB).firestore();
    await assertFails(getDoc(doc(dbB, 'users', 'userA')));
    await assertFails(getDocs(collection(dbB, 'users/userA/habits')));

    // 4: Non-admin users root collection listing
    const dbA = testEnv.authenticatedContext('userA', verifiedUserA).firestore();
    await assertFails(getDocs(collection(dbA, 'users')));

    // 5: Admin email spoofing (email matches admin, email_verified == false)
    const dbSpoofAdmin = testEnv.authenticatedContext('spoofAdmin', spoofedAdmin).firestore();
    await assertFails(getDocs(collection(dbSpoofAdmin, 'users')));
    await assertFails(getDoc(doc(dbSpoofAdmin, 'users', 'userA')));

    // 6: Self-escalation to /admins collection
    await assertFails(
      setDoc(doc(dbA, 'admins', 'userA'), {
        uid: 'userA',
        email: 'a@example.com',
        role: 'admin',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // 7: UID spoofing on create
    await assertFails(
      setDoc(doc(dbA, 'users/userA/goals/goal_1'), {
        id: 'goal_1',
        uid: 'userB',
        title: 'Spoofed Goal',
        description: '',
        category: 'Fitness',
        targetDate: '2026-12-31',
        priority: 'High',
        progress: 0,
        completed: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // 8: Shadow / Ghost field injection
    await assertFails(
      setDoc(doc(dbA, 'users/userA/habits/hab_shadow'), {
        ...validHabitPayload('userA', 'hab_shadow'),
        isAdmin: true,
      })
    );

    // 9: Client timestamp forgery
    await assertFails(
      setDoc(doc(dbA, 'users/userA/habits/hab_time'), {
        ...validHabitPayload('userA', 'hab_time'),
        createdAt: Timestamp.fromMillis(1000),
      })
    );

    // 10: Immortal field mutation
    await assertSucceeds(
      setDoc(doc(dbA, 'users/userA/habits/hab_ok'), validHabitPayload('userA', 'hab_ok'))
    );
    await assertFails(
      updateDoc(doc(dbA, 'users/userA/habits/hab_ok'), {
        uid: 'userB',
        updatedAt: serverTimestamp(),
      })
    );

    // 11: Path variable ID poisoning
    await assertFails(
      setDoc(doc(dbA, 'users/userA/habits/invalid$id!'), validHabitPayload('userA', 'invalid$id!'))
    );

    // 12: Value / resource poisoning, mistyped array, and orphaned subcollection write
    await assertFails(
      setDoc(doc(dbA, 'users/userA/habits/hab_huge'), {
        ...validHabitPayload('userA', 'hab_huge'),
        title: 'x'.repeat(500),
      })
    );
    await assertFails(
      setDoc(doc(dbA, 'users/userA/breakSettings/current'), {
        uid: 'userA',
        sundayBreakEnabled: true,
        breakDates: [12345],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    const dbC = testEnv
      .authenticatedContext('userC', { uid: 'userC', email: 'c@example.com', email_verified: true })
      .firestore();
    await assertFails(
      setDoc(doc(dbC, 'users/userC/habits/hab_orphan'), validHabitPayload('userC', 'hab_orphan'))
    );
    await assertFails(
      updateDoc(doc(dbA, 'users', 'userA'), {
        avatarUrl: 'javascript:alert(1)',
        updatedAt: serverTimestamp(),
      })
    );

    // 13: Verified admin has read-only access to profiles, habits, completions, and reminders ONLY
    const dbAdmin = testEnv.authenticatedContext('adminUid', verifiedAdmin).firestore();
    await assertSucceeds(getDocs(collection(dbAdmin, 'users')));
    await assertSucceeds(getDoc(doc(dbAdmin, 'users', 'userA')));
    await assertSucceeds(getDocs(collection(dbAdmin, 'users/userA/habits')));
    await assertSucceeds(
      getDocs(query(collection(dbAdmin, 'users/userA/habits'), where('uid', '==', 'userA')))
    );
    await assertSucceeds(getDocs(collection(dbAdmin, 'users/userA/completions')));
    await assertSucceeds(getDocs(collection(dbAdmin, 'users/userA/reminders')));
    await assertSucceeds(getDoc(doc(dbA, 'users', 'userA', 'rankingStats', 'current')));

    // Admin cannot read private subcollections (rankingStats, workouts, goals, preferences, etc.)
    await assertFails(getDoc(doc(dbAdmin, 'users', 'userA', 'rankingStats', 'current')));
    await assertFails(getDocs(collection(dbAdmin, 'users/userA/workouts')));
    await assertFails(getDocs(collection(dbAdmin, 'users/userA/goals')));
    await assertFails(getDocs(collection(dbAdmin, 'users/userA/preferences')));

    // Admin cannot modify another user's profile or tasks
    await assertFails(
      updateDoc(doc(dbAdmin, 'users', 'userA'), {
        displayName: 'Tampered',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(dbAdmin, 'users/userA/habits/hab_ok'), {
        title: 'Updated by Admin',
        updatedAt: serverTimestamp(),
      })
    );
  } finally {
    await testEnv.cleanup();
  }
}
