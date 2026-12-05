// データの保存。
// いまは試用版として、このスマホの中（文字は localStorage、写真は IndexedDB）に保存する。
// あとで会社のみんなと共有するしくみ（Firebase）に切り替えるときは、このファイルを差し替える。

const KEY = 'harvest-v1';
const ME_KEY = 'harvest-me'; // 「このスマホを使う人」は端末ごと（共有しない）
const DEFAULT = {
  company: 'ハーヴェスト',
  staff: [],     // 従業員 { id, name, role:'admin'|'driver' }
  vehicles: [],  // 車両 { id, name, plate, memo }
  clients: [],   // 排出事業者（店舗） { id, name, branch, pref, addr, tel, trap, cycle, memo }
  plants: [],    // 処分先 { id, name, pref, addr, tel, memo }
  attend: {},    // 勤怠 { [staffId]: { 'YYYY-MM-DD': { segs:[{in,out}], brk, note } } }
  runs: {},      // 運行（車両・メーター） { 'YYYY-MM-DD_staffId': { vehicle, odoStart, odoEnd } }
  jobs: [],      // 作業 { id, date, staff, kind:'collect'|'deliver', time, client, plant, qty:{品目:数}, manifest, memo, photos:[] }
  alc: [],       // アルコールチェック { id, date, time, staff, kind:'before'|'after', vehicle, value, detected, method, checker, order, photo, at }
  settings: {
    stdHours: 8, brkDefault: 60,
    items: [{ name: '汚泥', unit: 'L' }, { name: '廃油', unit: 'L' }],
    prefs: ['愛知', '岐阜', '三重'],
  },
};

let data = load();
const listeners = new Set();

function merge(d) {
  return { ...structuredClone(DEFAULT), ...d, settings: { ...structuredClone(DEFAULT.settings), ...(d.settings || {}) } };
}
function load() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? merge(JSON.parse(raw)) : structuredClone(DEFAULT);
  } catch {
    return structuredClone(DEFAULT);
  }
}
export function get() { return data; }
export function save() {
  localStorage.setItem(KEY, JSON.stringify(data));
  listeners.forEach(f => f());
}
export function onChange(f) { listeners.add(f); }
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// ---------- このスマホを使う人 ----------
export function meId() { return localStorage.getItem(ME_KEY) || ''; }
export function setMe(id) { localStorage.setItem(ME_KEY, id); }
export function me() { return data.staff.find(s => s.id === meId()) || null; }

/** 一覧の追加・更新・削除 */
export function upsert(list, item) {
  const arr = data[list];
  const i = arr.findIndex(x => x.id === item.id);
  item.updatedAt = new Date().toISOString();
  if (i >= 0) arr[i] = item; else arr.push(item);
  save();
}
export function remove(list, id) {
  data[list] = data[list].filter(x => x.id !== id);
  save();
}

// ---------- 写真（IndexedDB） ----------
let dbp;
function db() {
  if (!dbp) {
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open('harvest', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('photos');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  return dbp;
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction('photos', mode);
    const req = fn(t.objectStore('photos'));
    t.oncomplete = () => res(req && req.result);
    t.onerror = () => rej(t.error);
  });
}
export const putPhoto = (id, blob) => tx('readwrite', s => s.put(blob, id));
export const getPhoto = id => tx('readonly', s => s.get(id));
export const delPhoto = id => tx('readwrite', s => s.delete(id));
export const allPhotoKeys = () => tx('readonly', s => s.getAllKeys());

// ---------- バックアップ ----------
const blobToDataUrl = b => new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });
const dataUrlToBlob = async u => (await fetch(u)).blob();

export async function exportAll() {
  const photos = {};
  for (const k of await allPhotoKeys()) {
    const b = await getPhoto(k);
    if (b) photos[k] = await blobToDataUrl(b);
  }
  return { app: 'harvest', version: 1, exportedAt: new Date().toISOString(), data, photos };
}
export async function importAll(obj) {
  if (!obj || obj.app !== 'harvest' || !obj.data) throw new Error('ハーヴェスト日報のバックアップファイルではありません');
  data = merge(obj.data);
  for (const [k, u] of Object.entries(obj.photos || {})) await putPhoto(k, await dataUrlToBlob(u));
  save();
}
export async function wipe() {
  data = structuredClone(DEFAULT);
  localStorage.removeItem(ME_KEY);
  for (const k of await allPhotoKeys()) await delPhoto(k);
  save();
}
