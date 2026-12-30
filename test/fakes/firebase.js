// A tiny in-memory stand-in for the Firebase calls the app makes. It checks
// the app's own behaviour; the security rules are tested in rules.test.mjs.
const store = (window.__db ??= new Map(Object.entries(JSON.parse(sessionStorage.getItem('fake-db') || '{}'))));
const users = JSON.parse(sessionStorage.getItem('fake-users') || '{}');
const save = () => {
  sessionStorage.setItem('fake-db', JSON.stringify(Object.fromEntries(store)));
  sessionStorage.setItem('fake-users', JSON.stringify(users));
  sessionStorage.setItem('fake-me', JSON.stringify(auth.currentUser && { uid: auth.currentUser.uid, email: auth.currentUser.email, isAnonymous: auth.currentUser.isAnonymous }));
};
const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
const later = (fn) => setTimeout(fn, 0);
export const initializeApp = () => ({});
// auth
const err = (code) => Object.assign(new Error(code), { code });
const makeUser = (u) => u && ({ ...u, emailVerified: !!users[u.email]?.verified, reload() { this.emailVerified = !!users[this.email]?.verified; return Promise.resolve(); }, getIdToken: async () => 't' });
const auth = { currentUser: makeUser(JSON.parse(sessionStorage.getItem('fake-me') || 'null')) };
let authCb = () => {};
const setUser = (u) => { auth.currentUser = makeUser(u); save(); later(() => authCb(auth.currentUser)); return { user: auth.currentUser }; };
export const getAuth = () => auth;
export const initializeAuth = () => auth;
export const indexedDBLocalPersistence = {};
export const onAuthStateChanged = (_, cb) => { authCb = cb; later(() => cb(auth.currentUser)); };
export async function createUserWithEmailAndPassword(_, email, password) {
  if (users[email]) throw err('auth/email-already-in-use');
  users[email] = { password, uid: 'uid' + email.replace(/\W/g, ''), verified: false };
  return setUser({ uid: users[email].uid, email, isAnonymous: false });
}
export async function signInWithEmailAndPassword(_, email, password) {
  if (users[email]?.password !== password) throw err('auth/invalid-credential');
  return setUser({ uid: users[email].uid, email, isAnonymous: false });
}
export const signInAnonymously = async () => setUser({ uid: 'anon' + Date.now(), email: null, isAnonymous: true });
export const signOut = async () => { setUser(null); };
export const sendPasswordResetEmail = async () => {};
export const sendEmailVerification = async () => {};
export const EmailAuthProvider = { credential: (email, password) => ({ email, password }) };
export async function reauthenticateWithCredential(_, c) { if (users[c.email]?.password !== c.password) throw err('auth/wrong-password'); }
export async function deleteUser(u) { delete users[u.email]; setUser(null); }
window.__fake = { users, store, save, verify(email) { users[email].verified = true; save(); } };
// firestore
const DELETE = { __delete: true };
export const deleteField = () => DELETE;
export class FieldPath { constructor(...p) { this.p = p; } }
export const initializeFirestore = () => ({});
export const persistentLocalCache = () => ({}); export const persistentMultipleTabManager = () => ({});
export const clearIndexedDbPersistence = async () => {}; export const terminate = async () => {};
export const doc = (_, ...p) => { const path = p.join('/'); return { path, id: path.split('/').pop() }; };
export const collection = (_, ...p) => ({ col: p.join('/'), filters: [] });
export const where = (f, op, v) => ({ f, v }); export const orderBy = () => ({}); export const limit = () => ({});
export const query = (c, ...f) => ({ ...c, filters: f.filter((x) => x.f) });
const snap = (path) => ({ id: path.split('/').pop(), ref: { path }, exists: () => store.has(path), data: () => clone(store.get(path)) });
const listeners = new Map();
const fire = (path) => { save(); (listeners.get(path) || []).forEach((cb) => later(() => cb(snap(path)))); };
export const getDoc = async (r) => snap(r.path);
export async function setDoc(r, data, opts) {
  if (JSON.stringify(data) !== JSON.stringify(clone(data))) throw new Error('not storable');
  if (opts?.mergeFields) {
    const cur = clone(store.get(r.path)) || {};
    for (const { p } of opts.mergeFields) {
      let from = data, to = cur;
      p.slice(0, -1).forEach((k) => { from = from[k]; to = to[k] ??= {}; });
      to[p.at(-1)] = clone(from[p.at(-1)]);
    }
    store.set(r.path, cur);
  } else store.set(r.path, clone(data));
  fire(r.path);
}
export async function updateDoc(r, ...a) {
  const cur = clone(store.get(r.path));
  for (let i = 0; i < a.length; i += 2) {
    let to = cur; a[i].p.slice(0, -1).forEach((k) => { to = to[k]; });
    if (a[i + 1] === DELETE) delete to[a[i].p.at(-1)]; else to[a[i].p.at(-1)] = a[i + 1];
  }
  store.set(r.path, cur); fire(r.path);
}
export function writeBatch() {
  const ops = [];
  return { set: (r, d) => ops.push(() => setDoc(r, d)), delete: (r) => ops.push(() => deleteDoc(r)), commit: async () => { for (const op of ops) await op(); } };
}
export const deleteDoc = async (r) => { store.delete(r.path); fire(r.path); };
export function onSnapshot(r, cb) {
  listeners.set(r.path, [...(listeners.get(r.path) || []), cb]);
  later(() => cb(snap(r.path)));
  return () => listeners.set(r.path, listeners.get(r.path).filter((x) => x !== cb));
}
export async function getDocs(q) {
  const docs = [...store.keys()].filter((k) => k.startsWith(q.col + '/') && q.filters.every((f) => store.get(k)[f.f] === f.v)).map(snap);
  return { docs, forEach: (f) => docs.forEach(f) };
}
