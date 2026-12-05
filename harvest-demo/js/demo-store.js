// デモ版のデータ保存：ログインなし。記録はこのスマホの中（localStorage と IndexedDB）だけに保存する。
// 画面（../harvest/js/app.js）は本番と同じものを使い、保存先だけをこのファイルに差し替えている。
export const DEMO = true;

const KEY = 'harvest-demo-v1';
const ME_KEY = 'harvest-demo-me';
const SETTINGS = {
  stdHours: 8, brkDefault: 60,
  items: [{ name: '汚泥', unit: 'L' }, { name: '廃油', unit: 'L' }],
  prefs: ['愛知', '岐阜', '三重'],
};
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hhmm = m => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;

// ---------- サンプルデータ（すべて架空） ----------
// 処分先（あとから追加した分。三重・三河にも1つずつ）
const EXTRA_PLANTS = [
  { id: 'p3', name: '三重クリーンプラント', pref: '三重', addr: '津市雲出', tel: '059-000-3000', memo: '受け入れ 9:00〜16:00', lat: 34.6623, lng: 136.5216 },
  { id: 'p4', name: '三河エコセンター', pref: '愛知', addr: '岡崎市上地', tel: '0564-00-4000', memo: '土曜は午前のみ', lat: 34.9283, lng: 137.1550 },
];
function sample() {
  const staff = [
    { id: 'st_admin', name: '山田 太郎', role: 'admin', email: 'yamada@example.com' },
    { id: 'st_sato', name: '佐藤 次郎', role: 'driver', email: 'sato@example.com' },
    { id: 'st_suzuki', name: '鈴木 三郎', role: 'driver', email: 'suzuki@example.com' },
  ];
  const vehicles = [
    { id: 'v1', name: '2tバキューム', plate: '名古屋 100 あ 12-34', memo: '車検 2027年5月' },
    { id: 'v2', name: '4tバキューム', plate: '名古屋 800 か 56-78', memo: '' },
  ];
  const clients = [
    { id: 'c1', name: 'レストラン花', branch: '栄店', pref: '愛知', addr: '名古屋市中区栄3丁目', tel: '052-000-0001', person: '店長 田中さん', trap: '200L', cycle: '月2回', memo: '裏口の鍵は店長から' },
    { id: 'c2', name: '中華 龍門', branch: '', pref: '愛知', addr: '名古屋市千種区今池', tel: '052-000-0002', person: '', trap: '150L', cycle: '月1回', memo: '' },
    { id: 'c3', name: 'カフェ 木もれび', branch: '', pref: '愛知', addr: '一宮市本町', tel: '0586-00-0003', person: '', trap: '80L', cycle: '月1回', memo: '' },
    { id: 'c4', name: 'とんかつ 金華', branch: '岐阜駅前店', pref: '岐阜', addr: '岐阜市橋本町', tel: '058-000-0004', person: '', trap: '200L', cycle: '月2回', memo: '作業は14〜17時' },
    { id: 'c5', name: '焼肉 大垣苑', branch: '', pref: '岐阜', addr: '大垣市高屋町', tel: '0584-00-0005', person: '', trap: '250L', cycle: '月2回', memo: '' },
    { id: 'c6', name: '居酒屋 海の幸', branch: '四日市店', pref: '三重', addr: '四日市市諏訪町', tel: '059-000-0006', person: '', trap: '150L', cycle: '月1回', memo: '' },
    { id: 'c7', name: 'うどん 桑名屋', branch: '', pref: '三重', addr: '桑名市寿町', tel: '0594-00-0007', person: '', trap: '100L', cycle: '月1回', memo: '' },
  ];
  const plants = [
    { id: 'p1', name: '東海リサイクルセンター', pref: '愛知', addr: '名古屋市港区', tel: '052-000-1000', memo: '受け入れ 8:30〜16:30' },
    { id: 'p2', name: '西濃環境プラント', pref: '岐阜', addr: '大垣市', tel: '0584-00-2000', memo: '' },
    ...EXTRA_PLANTS.map(x => ({ ...x })),
  ];
  const geo = { c1: [35.166, 136.907], c2: [35.1683, 136.9372], c3: [35.3032, 136.8013], c4: [35.4093, 136.7566], c5: [35.3627, 136.6209], c6: [34.9663, 136.6219], c7: [35.0657, 136.6866], p1: [35.1082, 136.8848], p2: [35.3594, 136.6129] };
  for (const x of plants) if (x.lat) x.geoKey = `${x.pref}|${x.addr}`;
  for (const x of [...clients, ...plants]) { const g = geo[x.id]; if (g) Object.assign(x, { lat: g[0], lng: g[1], geoKey: `${x.pref}|${x.addr}` }); }
  const settings = { ...structuredClone(SETTINGS), base: { addr: '愛知県名古屋市中区丸の内1丁目', lat: 35.1785, lng: 136.8995 } };
  const d = { v: 2, company: 'ハーヴェスト', owner: 'st_admin', settings, staff, vehicles, clients, plants, jobs: [], alc: [], attend: {}, runs: {} };

  // 決まった並びの「でたらめ」（毎回同じサンプルになるように）
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = a => a[Math.floor(rnd() * a.length)];
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const drivers = [['st_sato', 'v1', 31200], ['st_suzuki', 'v2', 58400]];
  let n = 0;
  for (let back = 14; back >= 1; back--) {
    const day = new Date(today); day.setDate(day.getDate() - back);
    if (day.getDay() === 0) continue; // 日曜は休み
    const date = ymd(day);
    for (const dr of drivers) {
      const [staffId, veh] = dr;
      if (day.getDay() === 6 && staffId === 'st_suzuki') continue; // 土曜は1人
      const start = 7 * 60 + 30 + Math.floor(rnd() * 4) * 10;
      const lunch = 12 * 60 + Math.floor(rnd() * 3) * 10;
      const end = 17 * 60 + Math.floor(rnd() * 6) * 10;
      (d.attend[staffId] = d.attend[staffId] || {})[date] = { segs: [{ in: hhmm(start), out: hhmm(lunch) }, { in: hhmm(lunch + 60), out: hhmm(end) }], brk: 0, note: '' };
      const checker = '山田 太郎';
      d.alc.push({ id: `a${n++}`, date, time: hhmm(start + 5), staff: staffId, kind: 'before', vehicle: veh, value: 0, detected: false, method: '対面', checker, order: '', photo: '', at: '' });
      d.alc.push({ id: `a${n++}`, date, time: hhmm(end - 15), staff: staffId, kind: 'after', vehicle: veh, value: 0, detected: false, method: rnd() < .3 ? '電話（声の調子を確認）' : '対面', checker, order: '', photo: '', at: '' });
      // 店舗を3〜4軒まわって、最後に処分先へ搬入
      const area = staffId === 'st_sato' ? ['c1', 'c2', 'c3', 'c6', 'c7'] : ['c1', 'c4', 'c5', 'c2'];
      let t = start + 40, sludge = 0, oil = 0;
      const visits = 3 + Math.floor(rnd() * 2);
      for (let k = 0; k < visits; k++) {
        if (t >= lunch - 30 && t < lunch + 60) t = lunch + 70;
        const s = 60 + Math.floor(rnd() * 15) * 10, o = rnd() < .6 ? 10 + Math.floor(rnd() * 4) * 5 : 0;
        sludge += s; oil += o;
        d.jobs.push({ id: `j${n++}`, date, staff: staffId, kind: 'collect', time: hhmm(t), client: pick(area), plant: '', vehicle: veh, qty: o ? { 汚泥: s, 廃油: o } : { 汚泥: s }, manifest: '', memo: '', photos: [] });
        t += 70 + Math.floor(rnd() * 4) * 10;
      }
      d.jobs.push({ id: `j${n++}`, date, staff: staffId, kind: 'deliver', time: hhmm(Math.min(t, end - 40)), client: '', plant: staffId === 'st_sato' ? 'p1' : pick(['p1', 'p2']), vehicle: veh, qty: oil ? { 汚泥: sludge, 廃油: oil } : { 汚泥: sludge }, manifest: '', memo: '', photos: [] });
      const km = 60 + Math.floor(rnd() * 90);
      d.runs[`${date}_${staffId}`] = { vehicle: veh, odoStart: String(dr[2]), odoEnd: String(dr[2] + km) };
      dr[2] += km;
    }
  }
  return d;
}

// ---------- 読み書き ----------
function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw);
      // 前のデモのデータには、あとから足した処分先を加える
      if (!d.v) { for (const x of EXTRA_PLANTS) if (!d.plants.some(p => p.id === x.id)) d.plants.push({ ...x, geoKey: `${x.pref}|${x.addr}` }); d.v = 2; localStorage.setItem(KEY, JSON.stringify(d)); }
      return d;
    }
  } catch { /* 壊れていたら作り直す */ }
  const d = sample();
  localStorage.setItem(KEY, JSON.stringify(d));
  return d;
}
let data = load();
const save = () => localStorage.setItem(KEY, JSON.stringify(data));
const stateListeners = new Set();

export const get = () => data;
export const getState = () => 'ready';
export const onState = f => stateListeners.add(f);
export const onChange = () => {};
export const onError = () => {};
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const meId = () => { const id = localStorage.getItem(ME_KEY); return data.staff.some(s => s.id === id) ? id : 'st_admin'; };
export const setMe = id => localStorage.setItem(ME_KEY, id);
export const me = () => data.staff.find(s => s.id === meId()) || data.staff[0];
export const isAdmin = () => me()?.role === 'admin';
export const email = () => me()?.email || '';

// ログインまわりはデモでは使わない
const noop = async () => {};
export const signIn = noop, signUp = noop, signOut = noop, resetPassword = noop, createCompany = noop, join = noop;
export const getInvite = async () => 'DEMO01';
export const renewInvite = async () => 'DEMO01';

export function upsert(list, item) {
  item.updatedAt = new Date().toISOString();
  const arr = data[list];
  const i = arr.findIndex(x => x.id === item.id);
  if (i >= 0) arr[i] = item; else arr.push(item);
  save();
}
export function remove(list, id) { data[list] = data[list].filter(x => x.id !== id); save(); }
export function setAttend(staff, date, rec) {
  const a = data.attend[staff] || (data.attend[staff] = {});
  if (rec) a[date] = rec; else delete a[date];
  save();
}
export function setRun(date, staff, run) { data.runs[`${date}_${staff}`] = { ...(data.runs[`${date}_${staff}`] || {}), ...run }; save(); }
export function setCompany({ name, settings }) { if (name != null) data.company = name; if (settings) data.settings = settings; save(); }
export function updateMember(id, patch) { const s = data.staff.find(x => x.id === id); if (s) Object.assign(s, patch); save(); }
export function removeMember(id) { data.staff = data.staff.filter(x => x.id !== id); save(); }

// ---------- 写真（IndexedDB） ----------
let dbp;
function db() {
  if (!dbp) dbp = new Promise((res, rej) => {
    const r = indexedDB.open('harvest-demo', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('photos');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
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

export const exportAll = () => ({ app: 'harvest-demo', exportedAt: new Date().toISOString(), data });
export const hasTrial = () => false;
export const importTrial = async () => 0;

/** デモを最初の状態に戻す */
export async function resetDemo() {
  data = sample();
  save();
  localStorage.removeItem(ME_KEY);
  await tx('readwrite', s => s.clear());
}
