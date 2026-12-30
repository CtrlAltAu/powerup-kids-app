// The real app bundle, pointed at the local Firebase emulators instead of
// the live project. Used only by test/e2e.test.mjs.
import { connectAuthEmulator, getAuth as realGetAuth } from 'firebase/auth';
import { connectFirestoreEmulator, initializeFirestore as realInitializeFirestore } from 'firebase/firestore';
export * from '../../src/vendor.js';

export function getAuth(app) {
  const auth = realGetAuth(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  return auth;
}
export function initializeFirestore(app, options) {
  const db = realInitializeFirestore(app, options);
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  return db;
}
