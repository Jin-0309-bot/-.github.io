// データの保存：Firebase（Firestore）に保存し、会社のみんなで共有する。
// 電波がないときもスマホの中に一時保存され、つながったときに送られる。
// 画面からは、手元の写し（data）を読み、書き込みはこのファイルの関数を通す。
import * as F from './fb.js';
import { firebaseConfig } from './firebase-config.js';

const CID = 'harvest'; // 会社のID
const DEFAULT_SETTINGS = {
  stdHours: 8, brkDefault: 60,
  items: [{ name: '汚泥', unit: 'L' }, { name: '廃油', unit: 'L' }],
  prefs: ['愛知', '岐阜', '三重'],
};
const LISTS = ['vehicles', 'clients', 'plants', 'jobs', 'alc'];
const empty = () => ({
  company: '', owner: '', settings: structuredClone(DEFAULT_SETTINGS),
  staff: [], vehicles: [], clients: [], plants: [], jobs: [], alc: [],
  attend: {}, // { [uid]: { 'YYYY-MM-DD': { segs, brk, note } } }
  runs: {},   // { 'YYYY-MM-DD_uid': { vehicle, odoStart, odoEnd } }
});

const app = F.initializeApp(firebaseConfig);
const auth = F.getAuth(app);
const db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
// 動作確認用（自分のパソコンで ?emu を付けたときだけ）
if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && new URLSearchParams(location.search).has('emu')) {
  F.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  F.connectFirestoreEmulator(db, '127.0.0.1', 8080);
}
const ref = (...p) => F.doc(db, 'companies', CID, ...p);
const col = name => F.collection(db, 'companies', CID, name);

let data = empty();
let state = 'loading'; // loading | signedOut | noMember | ready
let user = null;
let memberDoc = null;
let unsubs = [];
const stateListeners = new Set(), changeListeners = new Set(), errorListeners = new Set();

export const get = () => data;
export const getState = () => state;
export const onState = f => stateListeners.add(f);
export const onChange = f => changeListeners.add(f);   // ほかの人の更新が届いたとき
export const onError = f => errorListeners.add(f);
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const meId = () => user?.uid || '';
export const me = () => data.staff.find(s => s.id === meId()) || null;
export const isAdmin = () => me()?.role === 'admin';
export const email = () => user?.email || '';

function setState(s) { if (s !== state) { state = s; stateListeners.forEach(f => f(s)); } }
let changeTimer;
function changed(fromServer) {
  if (!fromServer) return;
  clearTimeout(changeTimer);
  changeTimer = setTimeout(() => changeListeners.forEach(f => f()), 250);
}
function fail(e) {
  console.error(e);
  errorListeners.forEach(f => f(e));
}
/** Firestore は undefined を受け付けないので、ふつうのデータにしてから送る */
const plain = o => JSON.parse(JSON.stringify(o));
const write = p => p.catch(fail); // 書き込みは待たない（電波がなくても先へ進む）

// ---------- ログインと会社への参加 ----------
F.onAuthStateChanged(auth, u => {
  stopListening();
  user = u;
  data = empty();
  if (!u) { setState('signedOut'); return; }
  setState('loading');
  // 自分が会社のメンバーかどうか
  const un = F.onSnapshot(ref('members', u.uid), { includeMetadataChanges: true }, snap => {
    if (snap.metadata.hasPendingWrites) return; // 参加の書き込みがサーバーに届くまで待つ
    memberDoc = snap.exists() ? snap.data() : null;
    if (!memberDoc) { stopListening(un); setState('noMember'); return; }
    if (!listening) startListening();
  }, e => { fail(e); setState('noMember'); });
  unsubs.push(un);
});

let listening = false, retryTimer;
function stopListening(keep) {
  listening = false;
  unsubs.forEach(f => f !== keep && f());
  unsubs = keep ? [keep] : [];
}
function startListening() {
  listening = true;
  let pending = 3 + LISTS.length; // 最初のデータがそろったら ready
  const first = () => { if (--pending === 0) setState('ready'); };
  const once = fn => { let done = false; return (...a) => { fn(...a); if (!done) { done = true; first(); } }; };
  const opts = { includeMetadataChanges: false };
  // 読めなかったとき（参加した直後など）は少し待ってからやり直す
  const err = e => {
    console.warn(e);
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => { if (listening && memberDoc) { const keep = unsubs[0]; stopListening(keep); startListening(); } }, 3000);
  };
  unsubs.push(F.onSnapshot(ref(), opts, once(snap => {
    const c = snap.data() || {};
    data.company = c.name || '';
    data.owner = c.owner || '';
    data.settings = { ...structuredClone(DEFAULT_SETTINGS), ...(c.settings || {}) };
    changed(!snap.metadata.hasPendingWrites);
  }), err));
  unsubs.push(F.onSnapshot(col('members'), opts, once(snap => {
    data.staff = snap.docs.map(d => ({ id: d.id, name: d.data().name, role: d.data().role, email: d.data().email || '' }));
    changed(!snap.metadata.hasPendingWrites);
  }), err));
  for (const name of LISTS) {
    unsubs.push(F.onSnapshot(col(name), opts, once(snap => {
      data[name] = snap.docs.map(d => ({ ...d.data(), id: d.id }));
      changed(!snap.metadata.hasPendingWrites);
    }), err));
  }
  unsubs.push(F.onSnapshot(col('attend'), opts, once(snap => {
    const a = {};
    snap.docs.forEach(d => { const r = d.data(); (a[r.staff] = a[r.staff] || {})[r.date] = { segs: r.segs || [], brk: r.brk ?? 0, note: r.note || '' }; });
    data.attend = a;
    changed(!snap.metadata.hasPendingWrites);
  }), err));
  unsubs.push(F.onSnapshot(col('runs'), opts, once(snap => {
    const r = {};
    snap.docs.forEach(d => { const x = d.data(); r[`${x.date}_${x.staff}`] = { vehicle: x.vehicle || '', odoStart: x.odoStart || '', odoEnd: x.odoEnd || '', route: x.route || null }; });
    data.runs = r;
    changed(!snap.metadata.hasPendingWrites);
  }), err));
}

const authMsg = e => ({
  'auth/invalid-email': 'メールアドレスの形が正しくありません',
  'auth/invalid-credential': 'メールアドレスかパスワードが違います',
  'auth/wrong-password': 'メールアドレスかパスワードが違います',
  'auth/user-not-found': 'このメールアドレスは登録されていません',
  'auth/email-already-in-use': 'このメールアドレスはもう登録されています。ログインしてください',
  'auth/weak-password': 'パスワードは6文字以上にしてください',
  'auth/too-many-requests': '何度も失敗したため、しばらく待ってからやり直してください',
  'auth/network-request-failed': 'インターネットにつながっていません',
  'permission-denied': '招待コードが違います',
  'company-exists': '会社を作れませんでした。すでに作られているか、Firebaseのルールがまだ公開されていません',
}[e.code] || `うまくいきませんでした（${e.code || e.message}）`);
const wrap = async fn => { try { return await fn(); } catch (e) { console.error(e); throw new Error(authMsg(e)); } };

export const signIn = (mail, pw) => wrap(() => F.signInWithEmailAndPassword(auth, mail, pw));
export const signUp = (mail, pw) => wrap(() => F.createUserWithEmailAndPassword(auth, mail, pw));
export const signOut = () => F.signOut(auth);
export const resetPassword = mail => wrap(() => F.sendPasswordResetEmail(auth, mail));
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('');

/** 最初の1人：会社を作って管理者になる */
export const createCompany = (company, name) => wrap(async () => {
  try {
  const b = F.writeBatch(db);
  b.set(ref(), { name: company, owner: user.uid, settings: DEFAULT_SETTINGS, createdAt: F.serverTimestamp() });
  b.set(ref('members', user.uid), { name, role: 'admin', email: user.email, at: F.serverTimestamp() });
  b.set(ref('secret', 'invite'), { code: newCode() });
  await b.commit();
  } catch (e) {
    if (e.code === 'permission-denied') throw Object.assign(new Error(), { code: 'company-exists' });
    throw e;
  }
});
/** 2人目から：招待コードで参加 */
export const join = (code, name) => wrap(() => F.setDoc(ref('members', user.uid), {
  name, role: 'driver', email: user.email, code: String(code).trim().toUpperCase(), at: F.serverTimestamp(),
}));
export const getInvite = async () => (await F.getDoc(ref('secret', 'invite'))).data()?.code || '';
export async function renewInvite() { const code = newCode(); await F.setDoc(ref('secret', 'invite'), { code }); return code; }

// ---------- 書き込み ----------
/** 一覧（名簿・作業・アルコール）の追加・更新 */
export function upsert(list, item) {
  item.updatedAt = new Date().toISOString();
  const arr = data[list];
  const i = arr.findIndex(x => x.id === item.id);
  if (i >= 0) arr[i] = item; else arr.push(item);
  const { id, ...rest } = item;
  write(F.setDoc(ref(list, id), plain(rest)));
}
export function remove(list, id) {
  data[list] = data[list].filter(x => x.id !== id);
  write(F.deleteDoc(ref(list, id)));
}
/** 勤怠（rec が null なら消す） */
export function setAttend(staff, date, rec) {
  const a = data.attend[staff] || (data.attend[staff] = {});
  const id = `${staff}_${date}`;
  if (rec) { a[date] = rec; write(F.setDoc(ref('attend', id), plain({ staff, date, ...rec, updatedAt: new Date().toISOString() }))); }
  else { delete a[date]; write(F.deleteDoc(ref('attend', id))); }
}
/** 運行（車両・メーター） */
export function setRun(date, staff, run) {
  run = { ...(data.runs[`${date}_${staff}`] || {}), ...run };
  data.runs[`${date}_${staff}`] = run;
  write(F.setDoc(ref('runs', `${date}_${staff}`), plain({ staff, date, ...run, updatedAt: new Date().toISOString() })));
}
/** 会社名・設定（管理者） */
export function setCompany({ name, settings }) {
  if (name != null) data.company = name;
  if (settings) data.settings = settings;
  write(F.updateDoc(ref(), plain({ ...(name != null ? { name } : {}), ...(settings ? { settings } : {}) })));
}
/** 従業員の名前・役割 */
export function updateMember(id, patch) {
  const s = data.staff.find(x => x.id === id);
  if (s) Object.assign(s, patch);
  write(F.updateDoc(ref('members', id), plain(patch)));
}
export function removeMember(id) {
  data.staff = data.staff.filter(x => x.id !== id);
  write(F.deleteDoc(ref('members', id)));
}

// ---------- 写真（小さくした画像を Firestore に保存） ----------
const photoCache = new Map();
const blobToDataUrl = b => new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });
export async function putPhoto(id, blob) {
  photoCache.set(id, blob);
  const url = await blobToDataUrl(blob);
  write(F.setDoc(ref('photos', id), { data: url, staff: meId(), at: new Date().toISOString() }));
}
export async function getPhoto(id) {
  if (photoCache.has(id)) return photoCache.get(id);
  const snap = await F.getDoc(ref('photos', id));
  if (!snap.exists()) return null;
  const blob = await (await fetch(snap.data().data)).blob();
  photoCache.set(id, blob);
  return blob;
}
export function delPhoto(id) {
  photoCache.delete(id);
  return write(F.deleteDoc(ref('photos', id)));
}

// ---------- 書き出し・試用版からの取り込み ----------
export function exportAll() {
  return { app: 'harvest', version: 2, exportedAt: new Date().toISOString(), data };
}
const TRIAL_KEY = 'harvest-v1';
export const hasTrial = () => !!localStorage.getItem(TRIAL_KEY);
/** 試用版（スマホの中だけ）の記録を取り込む。試用版で「このスマホを使う人」だった人の記録を自分の記録にする */
export async function importTrial() {
  const t = JSON.parse(localStorage.getItem(TRIAL_KEY) || '{}');
  const oldMe = localStorage.getItem('harvest-me');
  const myId = meId(), mine = s => s === oldMe;
  let n = 0;
  const idb = await new Promise(res => { const r = indexedDB.open('harvest', 1); r.onupgradeneeded = () => r.result.createObjectStore('photos'); r.onsuccess = () => res(r.result); r.onerror = () => res(null); });
  const oldPhoto = id => idb && new Promise(res => { const q = idb.transaction('photos').objectStore('photos').get(id); q.onsuccess = () => res(q.result); q.onerror = () => res(null); });
  const copyPhotos = async ids => { for (const p of ids || []) { const b = await oldPhoto(p); if (b) await putPhoto(p, b); } };
  for (const list of ['vehicles', 'clients', 'plants']) for (const x of t[list] || []) { if (!data[list].some(y => y.id === x.id)) { upsert(list, { ...x }); n++; } }
  for (const j of t.jobs || []) if (mine(j.staff)) { await copyPhotos(j.photos); upsert('jobs', { ...j, staff: myId }); n++; }
  for (const a of t.alc || []) if (mine(a.staff)) { await copyPhotos([a.photo].filter(Boolean)); upsert('alc', { ...a, staff: myId }); n++; }
  for (const [day, rec] of Object.entries((t.attend || {})[oldMe] || {})) { setAttend(myId, day, { segs: rec.segs || [], brk: rec.brk ?? 0, note: rec.note || '' }); n++; }
  for (const [k, r] of Object.entries(t.runs || {})) { const [day, s] = k.split('_'); if (mine(s)) { setRun(day, myId, r); n++; } }
  localStorage.setItem(TRIAL_KEY + '-imported', new Date().toISOString());
  localStorage.removeItem(TRIAL_KEY);
  return n;
}
