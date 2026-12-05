// 日本の事務で使う計算（祝日・和暦・消費税・源泉徴収・大字）
// 画面に依存しない純粋な関数だけを置く。

export const pad2 = n => String(n).padStart(2, '0');

/** Date → 'YYYY-MM-DD'（ローカル時刻） */
export function ymd(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
/** 'YYYY-MM-DD' → Date（ローカル0時） */
export function parseYmd(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(d, n) {
  const r = new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  return r;
}
/** 2つの日付の差（日数）。b - a */
export function diffDays(a, b) {
  const ua = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const ub = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((ub - ua) / 86400000);
}
export const WEEK = ['日', '月', '火', '水', '木', '金', '土'];

// ---------- 祝日（2020年以降の祝日法にもとづく計算） ----------
function nthMonday(y, m, n) {
  const first = new Date(y, m - 1, 1).getDay();
  const day = 1 + ((8 - first) % 7) + (n - 1) * 7;
  return day;
}
function springEquinox(y) {
  return Math.floor(20.8431 + 0.242194 * (y - 1980) - Math.floor((y - 1980) / 4));
}
function autumnEquinox(y) {
  return Math.floor(23.2488 + 0.242194 * (y - 1980) - Math.floor((y - 1980) / 4));
}
const holidayCache = new Map();
/** その年の祝日 Map<'YYYY-MM-DD', 名前> */
export function holidaysOf(y) {
  if (holidayCache.has(y)) return holidayCache.get(y);
  const base = [];
  const add = (m, d, name) => base.push([m, d, name]);
  add(1, 1, '元日');
  add(1, nthMonday(y, 1, 2), '成人の日');
  add(2, 11, '建国記念の日');
  if (y >= 2020) add(2, 23, '天皇誕生日');
  add(3, springEquinox(y), '春分の日');
  add(4, 29, '昭和の日');
  add(5, 3, '憲法記念日');
  add(5, 4, 'みどりの日');
  add(5, 5, 'こどもの日');
  if (y === 2021) { add(7, 22, '海の日'); add(7, 23, 'スポーツの日'); add(8, 8, '山の日'); }
  else if (y === 2020) { add(7, 23, '海の日'); add(7, 24, 'スポーツの日'); add(8, 10, '山の日'); }
  else {
    add(7, nthMonday(y, 7, 3), '海の日');
    add(8, 11, '山の日');
    add(10, nthMonday(y, 10, 2), 'スポーツの日');
  }
  add(9, nthMonday(y, 9, 3), '敬老の日');
  add(9, autumnEquinox(y), '秋分の日');
  add(11, 3, '文化の日');
  add(11, 23, '勤労感謝の日');

  const map = new Map();
  for (const [m, d, name] of base) map.set(`${y}-${pad2(m)}-${pad2(d)}`, name);
  // 国民の休日：祝日にはさまれた平日
  for (const key of [...map.keys()]) {
    const next2 = ymd(addDays(parseYmd(key), 2));
    const mid = addDays(parseYmd(key), 1);
    if (map.has(next2) && !map.has(ymd(mid)) && mid.getDay() !== 0) map.set(ymd(mid), '国民の休日');
  }
  // 振替休日：日曜の祝日の次の「祝日でない日」
  for (const key of [...map.keys()].sort()) {
    const d = parseYmd(key);
    if (d.getDay() === 0) {
      let n = addDays(d, 1);
      while (map.has(ymd(n))) n = addDays(n, 1);
      map.set(ymd(n), '振替休日');
    }
  }
  holidayCache.set(y, map);
  return map;
}
export function holidayName(d) {
  return holidaysOf(d.getFullYear()).get(ymd(d)) || '';
}
/** 営業日か（土日・祝日・年末年始 12/29〜1/3 を除く。年末年始はオプション） */
export function isBusinessDay(d, { yearEnd = false } = {}) {
  const w = d.getDay();
  if (w === 0 || w === 6) return false;
  if (holidayName(d)) return false;
  if (yearEnd) {
    const m = d.getMonth() + 1, day = d.getDate();
    if ((m === 12 && day >= 29) || (m === 1 && day <= 3)) return false;
  }
  return true;
}
/** a から b までの営業日数（両端を含む） */
export function countBusinessDays(a, b, opt) {
  if (b < a) [a, b] = [b, a];
  let n = 0;
  for (let d = a; d <= b; d = addDays(d, 1)) if (isBusinessDay(d, opt)) n++;
  return n;
}
/** n 営業日後（n<0 なら前）。開始日は数えない */
export function addBusinessDays(d, n, opt) {
  const step = n >= 0 ? 1 : -1;
  let left = Math.abs(n);
  let cur = d;
  while (left > 0) {
    cur = addDays(cur, step);
    if (isBusinessDay(cur, opt)) left--;
  }
  return cur;
}
/** 月末日 */
export function endOfMonth(y, m) { return new Date(y, m, 0); }

// ---------- 和暦 ----------
export const ERAS = [
  { name: '令和', short: 'R', start: [2019, 5, 1] },
  { name: '平成', short: 'H', start: [1989, 1, 8] },
  { name: '昭和', short: 'S', start: [1926, 12, 25] },
  { name: '大正', short: 'T', start: [1912, 7, 30] },
  { name: '明治', short: 'M', start: [1868, 10, 23] },
];
const eraDate = e => new Date(e.start[0], e.start[1] - 1, e.start[2]);
/** Date → { era, year, text } */
export function toWareki(d) {
  for (const e of ERAS) {
    if (d >= eraDate(e)) {
      const year = d.getFullYear() - e.start[0] + 1;
      return { era: e.name, year, text: `${e.name}${year === 1 ? '元' : year}年` };
    }
  }
  return null;
}
/** 西暦年 → その年にある和暦（改元の年は2つ） */
export function warekiOfYear(y) {
  const res = [];
  for (const e of ERAS) {
    const s = e.start[0];
    if (y >= s) {
      const n = y - s + 1;
      res.push(`${e.name}${n === 1 ? '元' : n}年`);
      if (!(y === s && !(e.start[1] === 1 && e.start[2] === 1))) break;
    }
  }
  return res;
}
/** 和暦 → 西暦年 */
export function seirekiOf(eraName, year) {
  const e = ERAS.find(x => x.name === eraName);
  if (!e) return null;
  return e.start[0] + year - 1;
}
/** 満年齢 */
export function ageOn(birth, on) {
  let a = on.getFullYear() - birth.getFullYear();
  if (on.getMonth() < birth.getMonth() || (on.getMonth() === birth.getMonth() && on.getDate() < birth.getDate())) a--;
  return a;
}

// ---------- 金額 ----------
export const yen = n => (Number.isFinite(n) ? Math.round(n).toLocaleString('ja-JP') : '-');

export function roundBy(x, mode) {
  // 浮動小数の誤差（1000*1.1=1100.0000000000002 など）を先に消す
  const v = Math.round(x * 1e6) / 1e6;
  if (mode === 'ceil') return Math.ceil(v);
  if (mode === 'round') return Math.round(v);
  return Math.floor(v);
}
/** 消費税：税抜 → 税込 */
export function taxFromExcl(excl, rate, mode = 'floor') {
  const tax = roundBy(excl * rate / 100, mode);
  return { excl, tax, incl: excl + tax };
}
/** 消費税：税込 → 税抜（税額を端数処理して逆算） */
export function taxFromIncl(incl, rate, mode = 'floor') {
  const tax = roundBy(incl * rate / (100 + rate), mode);
  return { excl: incl - tax, tax, incl };
}

/** 報酬・料金の源泉徴収税額（復興特別所得税込み） */
export function withholding(amount) {
  if (amount <= 0) return 0;
  if (amount <= 1000000) return Math.floor(amount * 0.1021);
  return Math.floor((amount - 1000000) * 0.2042) + 102100;
}
/** 手取り（報酬 − 源泉）から報酬額を逆算。消費税は含めない */
export function grossFromNet(net) {
  let g = net <= 897900 ? Math.floor(net / 0.8979) : Math.floor((net - 897900) / 0.7958) + 1000000;
  // 端数のずれを前後で合わせる
  // 同じ手取りになる額が2つあるときは大きい方（キリのよい額になりやすい）
  for (let i = g + 3; i >= g - 3; i--) if (i - withholding(i) === net) return i;
  for (let i = g - 3; i <= g + 3; i++) if (i - withholding(i) >= net) return i;
  return g;
}

// ---------- 大字（領収書・小切手用） ----------
const DIGITS_DAIJI = ['', '壱', '弐', '参', '四', '伍', '六', '七', '八', '九'];
const DIGITS_KAN = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
function kanjiNumber(n, daiji) {
  if (n === 0) return '零';
  const D = daiji ? DIGITS_DAIJI : DIGITS_KAN;
  const small = daiji ? ['', '拾', '百', '阡'] : ['', '十', '百', '千'];
  const big = daiji ? ['', '萬', '億', '兆'] : ['', '万', '億', '兆'];
  let out = '';
  let gi = 0;
  while (n > 0) {
    const chunk = n % 10000;
    if (chunk) {
      let s = '';
      let c = chunk;
      for (let i = 0; i < 4 && c > 0; i++) {
        const dgt = c % 10;
        if (dgt) {
          // 普通の漢数字では「一十」「一百」「一千」を省く。大字は「壱拾」のように必ず書く
          const head = (!daiji && dgt === 1 && i > 0) ? '' : D[dgt];
          s = head + small[i] + s;
        }
        c = Math.floor(c / 10);
      }
      out = s + big[gi] + out;
    }
    n = Math.floor(n / 10000);
    gi++;
  }
  return out;
}
export function toDaiji(n) { return kanjiNumber(n, true); }
export function toKansuji(n) { return kanjiNumber(n, false); }
