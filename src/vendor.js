// Everything the app needs from npm, bundled into the app itself. Apple does
// not allow store apps to load code from the web, and this also means the app
// opens with no signal.
export { initializeApp } from 'firebase/app';
export {
  getAuth, initializeAuth, indexedDBLocalPersistence, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  signInAnonymously, onAuthStateChanged, signOut, sendPasswordResetEmail, sendEmailVerification,
  EmailAuthProvider, reauthenticateWithCredential, deleteUser
} from 'firebase/auth';
export {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, clearIndexedDbPersistence, terminate,
  doc, getDoc, setDoc, writeBatch, updateDoc, deleteDoc, deleteField, onSnapshot, collection, query, where, getDocs, orderBy, limit, FieldPath
} from 'firebase/firestore';
export * from './platform.js';
export * from './routines.js';
export { CONFIG } from './config.js';
