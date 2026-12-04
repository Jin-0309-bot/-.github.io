// データの保存：文字のデータは localStorage、写真は IndexedDB に入れる。
// どちらも端末の中だけに保存され、外には送られない。

const KEY = 'jimu-box-v1';
const DEFAULT = {
  memos: [],     // 伝言
  todos: [],     // 期限
  expenses: [],  // 経費
  attend: {},    // 勤怠 { 'YYYY-MM-DD': { in:'09:00', out:'18:00', brk:60, note:'' } }
  settings: { stdHours: 8, brkDefault: 60, taxMode: 'floor', name: '' },
};

let data = load();
const listeners = new Set();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return structuredClone(DEFAULT);
    const d = JSON.parse(raw);
    return { ...structuredClone(DEFAULT), ...d, settings: { ...DEFAULT.settings, ...(d.settings || {}) } };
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

/** 一覧の追加・更新・削除 */
export function upsert(list, item) {
  const arr = data[list];
  const i = arr.findIndex(x => x.id === item.id);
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
      const r = indexedDB.open('jimu-box', 1);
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
  return { app: 'jimu-box', version: 1, exportedAt: new Date().toISOString(), data, photos };
}
export async function importAll(obj) {
  if (!obj || obj.app !== 'jimu-box' || !obj.data) throw new Error('道具箱のバックアップファイルではありません');
  data = { ...structuredClone(DEFAULT), ...obj.data, settings: { ...DEFAULT.settings, ...(obj.data.settings || {}) } };
  for (const [k, u] of Object.entries(obj.photos || {})) await putPhoto(k, await dataUrlToBlob(u));
  save();
}
export async function wipe() {
  data = structuredClone(DEFAULT);
  for (const k of await allPhotoKeys()) await delPhoto(k);
  save();
}
