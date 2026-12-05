import * as J from './jp.js';
import * as S from './store.js';
import * as U from './ui.js';

const toast = U.toast;
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const view = $('#view');
const VERSION = '0.1（試用版）';
const APP = 'ハーヴェスト日報';

// =========================================================
// 共通
// =========================================================
function confirmBox(msg, ok = '削除') {
  return new Promise(res => {
    const d = $('#confirm');
    $('#confirm-msg').textContent = msg;
    $('#confirm-ok').textContent = ok;
    d.showModal();
    d.onclose = () => res(d.returnValue === 'ok');
  });
}
const num = v => {
  const s = String(v ?? '').replace(/[,，\s]/g, '').replace(/[０-９．]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
  if (s === '') return NaN;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
};
const today = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
const todayStr = () => J.ymd(new Date());
const nowHM = () => { const d = new Date(); return `${J.pad2(d.getHours())}:${J.pad2(d.getMinutes())}`; };
const toMin = t => { if (!t) return null; const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const fmtMin = m => (m == null ? '' : `${Math.floor(m / 60)}:${J.pad2(Math.round(m % 60))}`);
const hm = s => (s ? s.replace(/^0(\d)/, '$1') : '');
const md = s => { const d = J.parseYmd(s); return `${d.getMonth() + 1}/${d.getDate()}(${J.WEEK[d.getDay()]})`; };
const dateLong = d => `${d.getMonth() + 1}月${d.getDate()}日（${J.WEEK[d.getDay()]}）`;
const ymKey = d => `${d.getFullYear()}-${J.pad2(d.getMonth() + 1)}`;
const fmtNum = n => (Number.isFinite(n) ? n.toLocaleString('ja-JP', { maximumFractionDigits: 2 }) : '');
const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
const isStandalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

async function downloadFile(name, blob) {
  const file = new File([blob], name, { type: blob.type });
  if (isMobile && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
function csvBlob(rows) {
  const body = rows.map(r => r.map(v => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(',')).join('\r\n');
  return new Blob(['﻿' + body], { type: 'text/csv' }); // BOMつき：Excelで文字化けしない
}

/** 上のバー。back: 戻り先, action: 右上のボタン */
function setHeader(title, { back, backLabel = '戻る', action } = {}) {
  $('#title').textContent = title;
  document.title = title === APP ? title : `${title}｜${APP}`;
  const b = $('#back');
  b.hidden = !back;
  b.dataset.to = back || '';
  $('#back-label').textContent = backLabel;
  $('#hact').innerHTML = action
    ? `<a class="hbtn" href="${action.href}" ${action.aria ? `aria-label="${action.aria}"` : ''}>${action.icon ? `<svg class="ic"><use href="#i-${action.icon}"/></svg>` : action.label}</a>`
    : '';
}
function setTab(name) {
  $$('#tabs a').forEach(a => a.classList.toggle('on', a.dataset.tab === name));
  $('#tabs').hidden = !name;
}
function monthNav(cur) {
  const [y, m] = cur.split('-').map(Number);
  return `<div class="monthnav">
    <button type="button" data-month="${ymKey(new Date(y, m - 2, 1))}" aria-label="前の月">‹</button>
    <b>${y}年${m}月</b>
    <button type="button" data-month="${ymKey(new Date(y, m, 1))}" aria-label="次の月">›</button>
  </div>`;
}
function dayNav(cur) {
  const d = J.parseYmd(cur);
  return `<div class="monthnav">
    <button type="button" data-day="${J.ymd(J.addDays(d, -1))}" aria-label="前の日">‹</button>
    <b>${dateLong(d)}</b>
    <button type="button" data-day="${J.ymd(J.addDays(d, 1))}" aria-label="次の日">›</button>
  </div>
  ${cur === todayStr() ? '' : '<div class="tc"><button type="button" class="lnk acc" data-day="' + todayStr() + '">今日へ</button></div>'}`;
}
const opts = (list, val) => list.map(x => { const [v, l] = Array.isArray(x) ? x : [x, x]; return `<option value="${esc(v)}" ${String(v) === String(val) ? 'selected' : ''}>${esc(l)}</option>`; }).join('');
function seg(name, list, val) {
  return `<div class="seg" role="radiogroup">${list.map(([v, l]) => `
    <label><input type="radio" name="${name}" value="${v}" ${String(v) === String(val) ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>`;
}
const field = (label, input, unit = '') => `<label class="f"><span>${label}</span>${input}${unit ? `<span class="unit">${unit}</span>` : ''}</label>`;
const timeRow = (label, name, v, now = true) => `<div class="f tp" data-tp="${name}"><span>${label}</span><input type="hidden" name="${name}" value="${esc(v || '')}"><button type="button" class="tp-btn ${v ? '' : 'empty'}" aria-label="${label}の時刻">${v ? hm(v) : '--:--'}</button>${now ? `<button type="button" class="btn sub sm" data-now="${name}">現在時刻を入力</button>` : ''}</div>`;
const segRow = html => `<div class="segrow">${html}</div>`;
const actGroup = items => `<div class="group">${items.filter(Boolean).join('')}</div>`;
const actBtn = (id, label, danger) => `<button type="button" class="r act ${danger ? 'danger' : ''}" id="${id}">${label}</button>`;

// ---------- 名簿の名前 ----------
const D = () => S.get();
const byId = (list, id) => D()[list].find(x => x.id === id);
const staffName = id => byId('staff', id)?.name || '（削除された人）';
const vehName = id => { const v = byId('vehicles', id); return v ? v.name : ''; };
const clientName = id => { const c = byId('clients', id); return c ? c.name + (c.branch ? ' ' + c.branch : '') : ''; };
const plantName = id => byId('plants', id)?.name || '';
const sortJa = (a, b) => a.localeCompare(b, 'ja');
const staffOpts = val => opts(D().staff.map(s => [s.id, s.name]), val);
const vehOpts = val => opts([['', '選択なし'], ...D().vehicles.map(v => [v.id, v.name + (v.plate ? `（${v.plate}）` : '')])], val);
function prefGrouped(list, val, label) {
  const prefs = [...D().settings.prefs, 'その他'];
  const groups = prefs.map(p => [p, list.filter(x => (prefs.includes(x.pref) ? x.pref : 'その他') === p)]).filter(g => g[1].length);
  return `<option value="">${label}</option>` + groups.map(([p, xs]) => `<optgroup label="${esc(p)}">${xs.slice().sort((a, b) => sortJa(a.name, b.name)).map(x => `<option value="${x.id}" ${x.id === val ? 'selected' : ''}>${esc(x.name + (x.branch ? ' ' + x.branch : ''))}</option>`).join('')}</optgroup>`).join('');
}

/** 表示する人（2人以上いるときだけ出す） */
let who = '';
const whoId = () => (who && byId('staff', who) ? who : S.meId());
function whoPicker(all = false) {
  if (D().staff.length < 2) return '';
  const cur = all && who === '*' ? '*' : whoId();
  return `<div class="group who">${field('表示する人', `<select id="who">${all ? `<option value="*" ${cur === '*' ? 'selected' : ''}>全員</option>` : ''}${staffOpts(cur)}</select>`)}</div>`;
}
function bindWho() {
  const w = $('#who', view);
  if (w) w.onchange = () => { who = w.value; render(); };
}

// ---------- 写真 ----------
async function resizeImage(file, max = 1600) {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return file;
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise(r => c.toBlob(b => r(b || file), 'image/jpeg', 0.82));
}
async function fillThumbs(root = view) {
  for (const img of $$('img[data-photo]', root)) {
    if (img.src) continue;
    const b = await S.getPhoto(img.dataset.photo).catch(() => null);
    if (b) img.src = URL.createObjectURL(b);
  }
}
/** 写真を何枚でも。keep: 残す既存の写真, add: 新しい写真 */
function photoPicker(root, ids, label = '写真を撮る・選ぶ') {
  const st = { keep: [...ids], add: [] };
  const box = $('[data-photos]', root);
  const draw = () => {
    box.innerHTML = `${st.keep.length + st.add.length ? `<div class="pgrid">${st.keep.map((id, i) => `<figure><img data-photo="${id}" alt=""><button type="button" data-rk="${i}" aria-label="写真を外す">×</button></figure>`).join('')}${st.add.map((b, i) => `<figure><img src="${URL.createObjectURL(b)}" alt=""><button type="button" data-ra="${i}" aria-label="写真を外す">×</button></figure>`).join('')}</div>` : ''}
      <label class="r act" style="cursor:pointer">${label}<input type="file" accept="image/*" multiple hidden></label>`;
    fillThumbs(box);
    $$('[data-rk]', box).forEach(b => b.onclick = () => { st.keep.splice(Number(b.dataset.rk), 1); draw(); });
    $$('[data-ra]', box).forEach(b => b.onclick = () => { st.add.splice(Number(b.dataset.ra), 1); draw(); });
    $('input[type=file]', box).onchange = async e => {
      for (const f of e.target.files) st.add.push(await resizeImage(f));
      draw();
    };
  };
  draw();
  /** 保存：残した写真の id 一覧を返す（外した写真は消す） */
  st.commit = async (old, prefix) => {
    for (const id of old) if (!st.keep.includes(id)) await S.delPhoto(id);
    const out = [...st.keep];
    for (const b of st.add) { const id = `${prefix}_${S.uid()}`; await S.putPhoto(id, b); out.push(id); }
    return out;
  };
  return st;
}

// =========================================================
// ルーティング
// =========================================================
const routes = [];
const route = (re, fn) => routes.push([re, fn]);
function go(hash) { location.hash = hash; }
let prevHash = '';
let lastPage = '';
function render() {
  U.closeSheet(true);
  let h = location.hash.replace(/^#/, '') || '/home';
  if (!D().staff.length && h !== '/welcome') return location.replace('#/welcome');
  if (D().staff.length && !S.me() && h !== '/whoami') return location.replace('#/whoami');
  const page = h.replace(/^\/(day|alc|attend|master)\/.+$/, '/$1');
  if (page !== lastPage) window.scrollTo(0, 0);
  lastPage = page;
  for (const [re, fn] of routes) {
    const m = h.match(re);
    if (m) { fn(...m.slice(1)); return; }
  }
  go('/home');
}
window.addEventListener('hashchange', e => { prevHash = new URL(e.oldURL).hash; render(); });
$('#back').addEventListener('click', e => {
  const to = e.currentTarget.dataset.to;
  if (to) go(to); else history.back();
});
/** シートを閉じたら元の画面へ */
function backTo(path) {
  if (location.hash === '#' + path) { render(); return; }
  if (prevHash === '#' + path) history.back(); else location.replace('#' + path);
}

// =========================================================
// はじめて使うとき
// =========================================================
route(/^\/welcome$/, () => {
  setHeader(APP); setTab('');
  view.innerHTML = `
    <div class="today"><div class="d">はじめに</div><div class="w">会社名と、このスマホを使う人の名前を入れてください。</div></div>
    <div class="sh"></div>
    <form id="wf">
      <div class="group">
        ${field('会社名', `<input name="company" value="${esc(D().company)}" required>`)}
        ${field('あなたの名前', `<input name="name" placeholder="山田 太郎" required autocomplete="name">`)}
      </div>
      <p class="foot">最初の人は管理者になります。ほかの従業員はあとで「名簿」から追加できます。</p>
      <div class="pad"><button class="btn wide">はじめる</button></div>
    </form>`;
  $('#wf').onsubmit = e => {
    e.preventDefault();
    const f = e.target;
    const s = { id: S.uid(), name: f.name.value.trim(), role: 'admin' };
    D().company = f.company.value.trim() || 'ハーヴェスト';
    D().staff.push(s);
    S.setMe(s.id);
    S.save();
    go('/home');
  };
});
route(/^\/whoami$/, () => {
  setHeader('使う人を選ぶ', S.me() ? { back: '/settings', backLabel: '設定' } : {}); setTab(S.me() ? 'home' : '');
  view.innerHTML = `
    <div class="sh">このスマホを使う人</div>
    <div class="group">${D().staff.map(s => `<button type="button" class="r" data-me="${s.id}"><span class="main">${esc(s.name)}</span>${s.id === S.meId() ? '<span class="v">選択中</span>' : ''}</button>`).join('')}</div>
    <p class="foot">ここで選んだ人の名前で、出退勤やアルコールチェックが記録されます。</p>`;
  $$('[data-me]', view).forEach(b => b.onclick = () => { S.setMe(b.dataset.me); who = ''; toast(`${staffName(b.dataset.me)}さんにしました`); go('/home'); });
});

// =========================================================
// 勤怠の部品（何回でも出勤・退勤、帯グラフ）
// =========================================================
function attOf(staff, day) { return (D().attend[staff] || {})[day]; }
function setAtt(staff, day, rec) {
  const a = D().attend[staff] || (D().attend[staff] = {});
  if (rec) a[day] = rec; else delete a[day];
}
function segsOf(r) {
  if (!r) return [];
  if (Array.isArray(r.segs)) return r.segs;
  return r.in || r.out ? [{ in: r.in || '', out: r.out || '' }] : [];
}
const LATE = 4 * 60; // 4時より前に始まる勤務は「翌日の深夜」
function spanOf(sg) {
  if (!sg.in) return null;
  let a = toMin(sg.in);
  if (a < LATE) a += 1440;
  if (!sg.out) return { a, b: null };
  let dur = toMin(sg.out) - toMin(sg.in);
  if (dur < 0) dur += 1440;
  return { a, b: a + dur };
}
const spansOf = segs => segs.map(spanOf).filter(Boolean).sort((p, q) => p.a - q.a);
function calcDay(segs, brk) {
  const sp = spansOf(segs).filter(x => x.b != null);
  if (!sp.length) return null;
  let work = 0, gap = 0;
  sp.forEach((x, i) => { work += x.b - x.a; if (i) gap += Math.max(0, x.a - sp[i - 1].b); });
  const extra = Number(brk) || 0;
  return { work: Math.max(0, work - extra), brk: gap + extra };
}
function workOf(r) {
  if (!r) return null;
  const c = calcDay(segsOf(r), r.brk);
  return c ? c.work : null;
}
const rangeText = segs => segs.map(x => `${hm(x.in) || '--:--'}–${hm(x.out)}`);
function axisOf(spans) {
  let lo = 8 * 60, hi = 18 * 60;
  for (const x of spans) { lo = Math.min(lo, x.a); hi = Math.max(hi, x.b ?? x.a + 30); }
  return { lo: Math.floor(lo / 60) * 60, hi: Math.ceil(hi / 60) * 60 };
}
function barHTML(segs, ax) {
  const W = ax.hi - ax.lo, pc = v => ((v - ax.lo) / W * 100).toFixed(2);
  return `<div class="tl" style="--h:${W / 60}">${spansOf(segs).map(x => x.b == null
    ? `<i class="open" style="left:${pc(x.a)}%"></i>`
    : `<i style="left:${pc(x.a)}%;width:${((x.b - x.a) / W * 100).toFixed(2)}%"></i>`).join('')}</div>`;
}
function axisHTML(ax) {
  const h = (ax.hi - ax.lo) / 60, step = h <= 8 ? 2 : h <= 15 ? 3 : 4;
  let out = '';
  for (let t = ax.lo; t <= ax.hi; t += step * 60) out += `<span style="left:${((t - ax.lo) / (ax.hi - ax.lo) * 100).toFixed(2)}%">${(t / 60) % 24}</span>`;
  return `<div class="tl-ax">${out}</div>`;
}
function segsHTML(segs, now) {
  const many = segs.length > 1;
  return segs.map((x, i) => `${many ? `<div class="r seghd"><span class="main">${i + 1}回目</span><button type="button" class="lnk" data-del="${i}">削除</button></div>` : ''}
    ${timeRow('出勤', 'in' + i, x.in, now)}
    ${timeRow('退勤', 'out' + i, x.out, now)}`).join('');
}
function attEditor(r) {
  const segs = segsOf(r).map(x => ({ ...x }));
  if (!segs.length) segs.push({ in: '', out: '' });
  return `<div class="segs">${segsHTML(segs, false)}</div>
    <button type="button" class="r act addseg" data-add>勤務を追加（休憩をはさむとき）</button>
    <label class="f"><span data-brk-label>${segs.length > 1 ? 'ほかの休憩' : '休憩'}</span><input name="brk" inputmode="numeric" value="${esc(r && r.brk != null ? r.brk : (segs.length > 1 ? 0 : D().settings.brkDefault))}"><span class="unit">分</span></label>
    <div class="tlbox" data-tl hidden></div>`;
}
function readSegs(f) {
  const out = [];
  for (let i = 0; f.elements['in' + i]; i++) out.push({ in: f.elements['in' + i].value, out: f.elements['out' + i].value });
  return out;
}
function bindAttEditor(f, { now, onChange }) {
  const box = $('.segs', f), tl = $('[data-tl]', f);
  let brkTouched = false;
  const changed = () => onChange && onChange();
  const draw = segs => {
    box.innerHTML = segsHTML(segs, now);
    $('[data-brk-label]', f).textContent = segs.length > 1 ? 'ほかの休憩' : '休憩';
    U.enableTimePickers(f);
    $$('[data-del]', box).forEach(b => b.onclick = () => {
      const cur = readSegs(f);
      cur.splice(Number(b.dataset.del), 1);
      draw(cur); preview(); changed();
    });
  };
  const preview = () => {
    const segs = readSegs(f), c = calcDay(segs, f.brk.value);
    tl.hidden = !spansOf(segs).length;
    if (tl.hidden) return;
    const ax = axisOf(spansOf(segs));
    tl.innerHTML = `${axisHTML(ax)}${barHTML(segs, ax)}
      <div class="tl-sum">${c ? `実働 <b>${fmtMin(c.work)}</b>　休憩 ${fmtMin(c.brk)}` : '退勤を入れると実働を計算します'}</div>`;
  };
  draw(readSegs(f));
  $('[data-add]', f).onclick = () => {
    const cur = readSegs(f);
    cur.push({ in: '', out: '' });
    if (!brkTouched && cur.length === 2) f.brk.value = 0; // あいだの時間が休憩になる
    draw(cur); preview(); changed();
  };
  f.addEventListener('input', e => {
    if (e.target.name === 'brk') brkTouched = true;
    if (e.target.name !== 'note' && e.target.name !== 'day') preview();
    changed();
  });
  preview();
}
async function readAtt(f) {
  const segs = readSegs(f).filter(x => x.in || x.out);
  const night = segs.find(x => x.in && x.out && toMin(x.out) < toMin(x.in));
  if (night && !await confirmBox(`退勤（${hm(night.out)}）が出勤（${hm(night.in)}）より前です。日をまたいだ勤務として記録しますか？`, '記録する')) return null;
  const sp = spansOf(segs).filter(x => x.b != null);
  if (sp.some((x, i) => i && x.a < sp[i - 1].b)) { toast('勤務の時間が重なっています'); return null; }
  return segs.sort((p, q) => (spanOf(p)?.a ?? 9e9) - (spanOf(q)?.a ?? 9e9));
}

// =========================================================
// 今日
// =========================================================
const alcOf = (staff, day, kind) => D().alc.filter(a => a.staff === staff && a.date === day && a.kind === kind).sort((a, b) => b.time.localeCompare(a.time))[0];
const alcLabel = a => (a ? `${hm(a.time)}・${a.detected ? '検知あり' : '検知なし'}` : '未記録');
const jobsOf = (staff, day) => D().jobs.filter(j => j.staff === staff && j.date === day).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
function qtySummary(jobs) {
  const items = D().settings.items, sum = {};
  for (const j of jobs) if (j.kind !== 'deliver') for (const [k, v] of Object.entries(j.qty || {})) sum[k] = (sum[k] || 0) + (Number(v) || 0);
  return items.filter(it => sum[it.name]).map(it => `${it.name} ${fmtNum(sum[it.name])}${it.unit}`).join('・');
}

route(/^\/home$/, () => {
  const d = D(), me = S.me(), day = todayStr(), t = today();
  setHeader(d.company || APP, { action: { icon: 'gear', href: '#/settings', aria: '設定' } }); setTab('home');
  const rec = attOf(me.id, day) || {};
  const before = alcOf(me.id, day, 'before'), after = alcOf(me.id, day, 'after');
  const jobs = jobsOf(me.id, day);
  const hol = J.holidayName(t);
  const attStatus = r => {
    if (!segsOf(r).length) return '未記録';
    const w = workOf(r);
    return w != null ? `記録済み・実働 ${fmtMin(w)}` : '記録済み';
  };
  view.innerHTML = `
    <div class="today">
      <div class="d">${dateLong(t)}</div>
      <div class="w">${esc(me.name)}さん${hol ? `　<span class="hol">${esc(hol)}</span>` : ''}</div>
    </div>

    <div class="sh">出退勤</div>
    <form class="group" id="att">
      ${attEditor(rec)}
      <div class="r"><span class="main s" id="att-st">${attStatus(rec)}</span><button class="btn" id="att-save" disabled>記録する</button></div>
    </form>

    <div class="sh">今日の仕事</div>
    <div class="group">
      <a class="r nav" href="#/alc/new/before"><div class="main">乗務前のアルコールチェック<div class="s ${!before || before.detected ? 'warn-t' : ''}">${alcLabel(before)}</div></div></a>
      <a class="r nav" href="#/day"><div class="main">作業の記録<div class="s">${esc(qtySummary(jobs)) || '　'}</div></div><span class="v">${jobs.length}件</span></a>
      <a class="r nav" href="#/alc/new/after"><div class="main">乗務後のアルコールチェック<div class="s ${after?.detected ? 'warn-t' : ''}">${alcLabel(after)}</div></div></a>
    </div>
    ${before?.detected || after?.detected ? '<p class="foot warn-t">アルコールが検知されています。運転しないでください。</p>' : ''}
    <div class="pad"><a class="btn wide" href="#/day/job/new">作業を記録する</a></div>`;

  const af = $('#att'), st = $('#att-st'), sv = $('#att-save');
  bindAttEditor(af, { now: true, onChange: () => { sv.disabled = false; st.textContent = '未保存の変更があります'; st.classList.add('warn-t'); } });
  af.onsubmit = async e => {
    e.preventDefault();
    const segs = await readAtt(af);
    if (!segs) return;
    const old = attOf(me.id, day) || {};
    setAtt(me.id, day, segs.length || old.note ? { segs, brk: Number(num(af.brk.value)) || 0, note: old.note || '' } : null);
    S.save();
    toast('出退勤を記録しました');
    render();
  };
});

// =========================================================
// 日報（運行と作業）
// =========================================================
let dayCur = todayStr();
const runKey = (day, staff) => `${day}_${staff}`;
function renderDay() {
  const d = D(), staff = whoId();
  setHeader('日報', { action: { label: '追加', href: '#/day/job/new' } }); setTab('day');
  const run = d.runs[runKey(dayCur, staff)] || {};
  const jobs = jobsOf(staff, dayCur);
  const dist = Number.isFinite(num(run.odoEnd)) && Number.isFinite(num(run.odoStart)) ? num(run.odoEnd) - num(run.odoStart) : null;
  const prefCount = {};
  for (const j of jobs) {
    const p = j.kind === 'deliver' ? byId('plants', j.plant)?.pref : byId('clients', j.client)?.pref;
    if (p) prefCount[p] = (prefCount[p] || 0) + 1;
  }
  view.innerHTML = `
    ${dayNav(dayCur)}
    ${whoPicker()}
    <div class="sh">運行</div>
    <form class="group" id="rf">
      ${field('車両', `<select name="vehicle">${vehOpts(run.vehicle)}</select>`)}
      ${field('出庫時メーター', `<input name="odoStart" inputmode="decimal" value="${esc(run.odoStart ?? '')}" placeholder="0">`, 'km')}
      ${field('帰庫時メーター', `<input name="odoEnd" inputmode="decimal" value="${esc(run.odoEnd ?? '')}" placeholder="0">`, 'km')}
      <div class="r"><span class="main">走行距離</span><span class="v strong num" id="dist">${dist != null ? fmtNum(dist) + ' km' : '—'}</span></div>
    </form>
    ${d.vehicles.length ? '' : '<p class="foot">車両は「名簿」で登録できます。</p>'}

    <div class="sh"><span>作業</span>${jobs.length ? `<span>${jobs.length}件</span>` : ''}</div>
    ${jobs.length ? `<div class="group clip">${jobs.map(j => U.swipeRow(`
      <a class="r" href="#/day/job/${j.id}">
        <span class="jt num">${hm(j.time) || '—'}</span>
        <div class="main"><div class="t">${j.kind === 'deliver' ? `搬入：${esc(plantName(j.plant) || '処分先未選択')}` : esc(clientName(j.client) || '店舗未選択')}</div>
        <div class="s">${esc([qtyText(j), j.manifest && `マニフェスト ${j.manifest}`, (j.photos || []).length && `写真${j.photos.length}枚`].filter(Boolean).join('・')) || '　'}</div></div>
      </a>`, { id: j.id, left: { label: '削除', cls: 'del' } })).join('')}</div>` : '<p class="empty">この日の作業はまだありません</p>'}
    <div class="group" style="margin-top:8px">${actBtn('addjob', '作業を追加')}</div>

    ${jobs.length ? `<div class="sh">この日の合計</div>
    <div class="group">
      ${d.settings.items.map(it => { const s = jobs.filter(j => j.kind !== 'deliver').reduce((a, j) => a + (Number(j.qty?.[it.name]) || 0), 0); return s ? `<div class="r"><span class="main">${esc(it.name)}（収集）</span><span class="v num">${fmtNum(s)} ${esc(it.unit)}</span></div>` : ''; }).join('')}
      ${Object.keys(prefCount).length ? `<div class="r"><span class="main">走った県</span><span class="v">${Object.entries(prefCount).map(([p, n]) => `${esc(p)} ${n}件`).join('・')}</span></div>` : ''}
    </div>` : ''}
    <div class="sh"><span></span><button type="button" id="csv">この月の作業をCSVで書き出す</button></div>`;

  $$('[data-day]', view).forEach(b => b.onclick = () => { dayCur = b.dataset.day; render(); });
  bindWho();
  const rf = $('#rf');
  rf.addEventListener('change', () => {
    const fd = Object.fromEntries(new FormData(rf));
    d.runs[runKey(dayCur, staff)] = { vehicle: fd.vehicle, odoStart: fd.odoStart.trim(), odoEnd: fd.odoEnd.trim() };
    S.save();
    const a = num(fd.odoStart), b = num(fd.odoEnd);
    $('#dist').textContent = Number.isFinite(a) && Number.isFinite(b) ? fmtNum(b - a) + ' km' : '—';
    if (Number.isFinite(a) && Number.isFinite(b) && b < a) toast('帰庫時メーターが出庫時より小さくなっています');
  });
  rf.onsubmit = e => { e.preventDefault(); document.activeElement.blur(); };
  $('#addjob').onclick = () => go('/day/job/new');
  U.enableSwipe(view, {
    onLeft: async (id, row) => {
      const item = d.jobs.find(x => x.id === id);
      await U.collapse(row);
      S.remove('jobs', id);
      render();
      toast('削除しました', {
        label: '取り消す',
        fn: () => { D().jobs.push(item); S.save(); render(); },
        expire: () => (item.photos || []).forEach(p => S.delPhoto(p)),
      });
    },
  });
  $('#csv').onclick = () => jobsCsv(dayCur.slice(0, 7));
}
function qtyText(j) {
  return D().settings.items.filter(it => Number(j.qty?.[it.name])).map(it => `${it.name} ${fmtNum(Number(j.qty[it.name]))}${it.unit}`).join('・');
}
function jobsCsv(ym) {
  const d = D(), items = d.settings.items;
  const rows = [['日付', '曜日', '担当', '車両', '時刻', '種類', '排出事業者', '処分先', '県', ...items.map(it => `${it.name}(${it.unit})`), 'マニフェスト番号', 'メモ', '写真']];
  const list = d.jobs.filter(j => j.date.startsWith(ym)).sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  for (const j of list) {
    const pref = j.kind === 'deliver' ? byId('plants', j.plant)?.pref : byId('clients', j.client)?.pref;
    rows.push([j.date.replace(/-/g, '/'), J.WEEK[J.parseYmd(j.date).getDay()], staffName(j.staff), vehName(j.vehicle), j.time, j.kind === 'deliver' ? '搬入' : '収集',
      clientName(j.client), plantName(j.plant), pref || '', ...items.map(it => j.qty?.[it.name] ?? ''), j.manifest, j.memo, (j.photos || []).length || '']);
  }
  const runs = Object.entries(d.runs).filter(([k]) => k.startsWith(ym));
  rows.push([], ['運行', '', '担当', '車両', '出庫時メーター', '帰庫時メーター', '走行距離(km)']);
  for (const [k, r] of runs.sort()) {
    const [day, staff] = k.split('_');
    const a = num(r.odoStart), b = num(r.odoEnd);
    rows.push([day.replace(/-/g, '/'), J.WEEK[J.parseYmd(day).getDay()], staffName(staff), vehName(r.vehicle), r.odoStart, r.odoEnd, Number.isFinite(a) && Number.isFinite(b) ? b - a : '']);
  }
  downloadFile(`作業日報_${ym}.csv`, csvBlob(rows));
}
route(/^\/day$/, renderDay);
route(/^\/day\/job\/(new|[\w]+)$/, id => {
  renderDay();
  const d = D(), staff = whoId(), isNew = id === 'new';
  const run = d.runs[runKey(dayCur, staff)] || {};
  const j0 = isNew
    ? { id: S.uid(), date: dayCur, staff, kind: 'collect', time: dayCur === todayStr() ? nowHM() : '', client: '', plant: '', vehicle: run.vehicle || '', qty: {}, manifest: '', memo: '', photos: [] }
    : d.jobs.find(x => x.id === id);
  if (!j0) return location.replace('#/day');
  const body = U.openSheet({
    title: isNew ? '作業を記録' : '作業',
    save: { label: isNew ? '追加' : '保存', form: 'jf' },
    onClose: () => backTo('/day'),
    html: `<form id="jf">
      <div class="group">
        <div class="r">${seg('kind', [['collect', '収集（店舗）'], ['deliver', '搬入（処分先）']], j0.kind)}</div>
        ${timeRow('時刻', 'time', j0.time, true)}
        <div data-k="collect">${field('排出事業者', `<select name="client">${prefGrouped(d.clients, j0.client, d.clients.length ? '選んでください' : '名簿に店舗がありません')}</select>`)}</div>
        <div data-k="deliver">${field('処分先', `<select name="plant">${prefGrouped(d.plants, j0.plant, d.plants.length ? '選んでください' : '名簿に処分先がありません')}</select>`)}</div>
        ${field('車両', `<select name="vehicle">${vehOpts(j0.vehicle)}</select>`)}
      </div>
      <div class="sh">数量</div>
      <div class="group">
        ${d.settings.items.map(it => field(esc(it.name), `<input name="q_${esc(it.name)}" inputmode="decimal" value="${esc(j0.qty?.[it.name] ?? '')}" placeholder="0" autocomplete="off">`, esc(it.unit))).join('')}
      </div>
      <div class="sh"></div>
      <div class="group">
        ${field('マニフェスト番号', `<input name="manifest" value="${esc(j0.manifest)}" inputmode="numeric" autocomplete="off" placeholder="任意">`)}
        <label class="f col"><span>メモ</span><textarea name="memo" rows="2" placeholder="清掃の状態、次回の連絡事項など">${esc(j0.memo)}</textarea></label>
      </div>
      <div class="sh">写真（清掃前・清掃後など）</div>
      <div class="group" data-photos></div>
    </form>
    ${!d.clients.length || !d.plants.length ? '<p class="foot">店舗や処分先は「名簿」で登録すると選べるようになります。</p>' : ''}
    ${isNew ? '' : `<div class="sh"></div>${actGroup([actBtn('jdel', 'この作業を削除', true)])}`}`,
  });
  const f = $('#jf', body);
  const showKind = () => { const k = f.kind.value; $$('[data-k]', f).forEach(x => { x.hidden = x.dataset.k !== k; }); };
  f.addEventListener('change', e => { if (e.target.name === 'kind') showKind(); });
  showKind();
  U.enableTimePickers(f);
  const ph = photoPicker(body, j0.photos || []);
  f.onsubmit = async e => {
    e.preventDefault();
    const qty = {};
    for (const it of d.settings.items) {
      const raw = f.elements['q_' + it.name].value;
      if (raw.trim() === '') continue;
      const v = num(raw);
      if (!Number.isFinite(v)) { toast(`${it.name}の数量を数字で入力してください`); return; }
      qty[it.name] = v;
    }
    const kind = f.kind.value;
    const item = {
      ...j0, kind, time: f.time.value, vehicle: f.vehicle.value, qty,
      client: kind === 'collect' ? f.client.value : '', plant: kind === 'deliver' ? f.plant.value : '',
      manifest: f.manifest.value.trim(), memo: f.memo.value.trim(),
    };
    item.photos = await ph.commit(j0.photos || [], 'job');
    S.upsert('jobs', item);
    // 運行の車両が空なら、作業の車両を入れておく
    const rk = runKey(item.date, item.staff);
    if (item.vehicle && !(d.runs[rk] || {}).vehicle) { d.runs[rk] = { ...(d.runs[rk] || {}), vehicle: item.vehicle }; S.save(); }
    U.closeSheet();
    toast(isNew ? '作業を記録しました' : '保存しました');
  };
  if (!isNew) $('#jdel', body).onclick = async () => {
    if (!await confirmBox('この作業を削除しますか？')) return;
    (j0.photos || []).forEach(p => S.delPhoto(p));
    S.remove('jobs', j0.id);
    U.closeSheet();
  };
});

// =========================================================
// アルコールチェック
// =========================================================
const ALC_METHODS = ['対面', 'ビデオ通話', '電話（声の調子を確認）', 'その他'];
const KIND_L = { before: '乗務前', after: '乗務後' };
let alcMonth = ymKey(new Date());
function renderAlc() {
  const d = D();
  setHeader('アルコールチェック', { action: { label: '記録', href: '#/alc/new' } }); setTab('alc');
  const sel = who === '*' ? '*' : whoId();
  const list = d.alc.filter(a => a.date.startsWith(alcMonth) && (sel === '*' || a.staff === sel))
    .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
  const byDay = {};
  list.forEach(a => (byDay[a.date] = byDay[a.date] || []).push(a));
  const detected = list.filter(a => a.detected).length;
  view.innerHTML = `
    ${monthNav(alcMonth)}
    ${whoPicker(true)}
    <div class="sh"></div>
    <div class="group stats">
      <div><small>記録</small><b>${list.length}件</b></div>
      <div><small>検知あり</small><b class="${detected ? 'warn-t' : ''}">${detected}件</b></div>
      <div><small>写真つき</small><b>${list.filter(a => a.photo).length}件</b></div>
    </div>
    ${list.length ? Object.entries(byDay).map(([day, xs]) => `
      <div class="sh">${md(day)}</div>
      <div class="group">${xs.map(a => `
        <a class="r" href="#/alc/${a.id}">
          <span class="jt num">${hm(a.time)}</span>
          <div class="main"><div class="t">${KIND_L[a.kind]}${sel === '*' ? `・${esc(staffName(a.staff))}` : ''}</div>
          <div class="s">${esc([`確認：${a.checker || '—'}`, a.method, vehName(a.vehicle)].filter(Boolean).join('・'))}</div></div>
          <span class="v num ${a.detected ? 'warn' : ''}">${a.value !== '' && a.value != null ? `${Number(a.value).toFixed(2)} mg/L` : ''}<br><small>${a.detected ? '検知あり' : '検知なし'}</small></span>
        </a>`).join('')}</div>`).join('') : '<p class="empty">この月の記録はありません</p>'}
    <div class="sh"><span></span><button type="button" id="csv">この月をCSVで書き出す</button></div>
    <p class="foot">アルコールチェックの記録は1年間保存する決まりがあります。定期的にCSVやバックアップで書き出しておくと安心です。</p>`;
  $$('[data-month]', view).forEach(b => b.onclick = () => { alcMonth = b.dataset.month; render(); });
  bindWho();
  $('#csv').onclick = () => {
    const rows = [['日付', '時刻', '種類', '運転者', '車両', '確認方法', '確認者', '測定値(mg/L)', '酒気帯び', '指示事項', '写真']];
    d.alc.filter(a => a.date.startsWith(alcMonth)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).forEach(a => rows.push([
      a.date.replace(/-/g, '/'), a.time, KIND_L[a.kind], staffName(a.staff), vehName(a.vehicle) + (byId('vehicles', a.vehicle)?.plate ? `（${byId('vehicles', a.vehicle).plate}）` : ''),
      a.method, a.checker, a.value, a.detected ? 'あり' : 'なし', a.order, a.photo ? 'あり' : '']));
    downloadFile(`アルコールチェック_${alcMonth}.csv`, csvBlob(rows));
  };
}
route(/^\/alc$/, renderAlc);
route(/^\/alc\/(new|[\w]+)(?:\/(before|after))?$/, (id, kind) => {
  renderAlc();
  const d = D(), isNew = id === 'new', me = S.me();
  const staff = who && who !== '*' && byId('staff', who) ? who : me.id;
  const day = todayStr();
  const lastV = D().runs[runKey(day, staff)]?.vehicle || '';
  const lastC = d.alc.slice().sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))[0];
  const a0 = isNew
    ? { id: S.uid(), date: day, time: nowHM(), staff, kind: kind || (alcOf(staff, day, 'before') ? 'after' : 'before'), vehicle: lastV, value: '', method: lastC?.method || '対面', checker: lastC?.checker || '', order: '', photo: '' }
    : d.alc.find(x => x.id === id);
  if (!a0) return location.replace('#/alc');
  const checkers = [...new Set([...d.staff.map(s => s.name), ...d.alc.map(a => a.checker).filter(Boolean)])];
  const body = U.openSheet({
    title: isNew ? 'アルコールチェック' : `${KIND_L[a0.kind]}のチェック`,
    save: { label: isNew ? '記録' : '保存', form: 'alf' },
    onClose: () => backTo('/alc'),
    html: `<form id="alf">
      <div class="group">
        <div class="r">${seg('kind', [['before', '乗務前'], ['after', '乗務後']], a0.kind)}</div>
        ${field('日付', `<input type="date" name="date" value="${esc(a0.date)}" required>`)}
        ${timeRow('時刻', 'time', a0.time, true)}
        ${field('運転者', `<select name="staff">${staffOpts(a0.staff)}</select>`)}
        ${field('車両', `<select name="vehicle">${vehOpts(a0.vehicle)}</select>`)}
      </div>
      <div class="sh">測定</div>
      <div class="group">
        ${field('測定値', `<input name="value" inputmode="decimal" value="${esc(a0.value)}" placeholder="0.00" autocomplete="off" required>`, 'mg/L')}
        <div class="r"><span class="main">酒気帯び</span><span class="v strong" id="det"></span></div>
      </div>
      <div class="sh">確認</div>
      <div class="group">
        ${field('確認方法', `<select name="method">${opts(ALC_METHODS, a0.method)}</select>`)}
        ${field('確認者', `<input name="checker" value="${esc(a0.checker)}" list="ck" placeholder="安全運転管理者など" required autocomplete="off"><datalist id="ck">${opts(checkers, '')}</datalist>`)}
        ${field('指示事項', `<input name="order" value="${esc(a0.order)}" placeholder="特になし" autocomplete="off">`)}
      </div>
      <div class="sh">測定結果の写真</div>
      <div class="group" data-photos></div>
    </form>
    ${isNew ? '' : `<div class="sh"></div>${actGroup([actBtn('adel', 'この記録を削除', true)])}`}`,
  });
  const f = $('#alf', body);
  U.enableTimePickers(f);
  const det = $('#det', body);
  const showDet = () => {
    const v = num(f.value.value);
    det.textContent = !Number.isFinite(v) ? '—' : v > 0 ? 'あり（運転させないでください）' : 'なし';
    det.classList.toggle('warn-t', v > 0);
  };
  f.value.addEventListener('input', showDet);
  showDet();
  const ph = photoPicker(body, a0.photo ? [a0.photo] : [], '写真を撮る・選ぶ');
  f.onsubmit = async e => {
    e.preventDefault();
    const v = num(f.value.value);
    if (!Number.isFinite(v) || v < 0) { toast('測定値を数字で入力してください（例：0.00）'); return; }
    if (!f.time.value) { toast('時刻を入れてください'); return; }
    const photos = await ph.commit(a0.photo ? [a0.photo] : [], 'alc');
    for (const extra of photos.slice(1)) await S.delPhoto(extra); // 写真は1枚
    const item = {
      ...a0, kind: f.kind.value, date: f.date.value, time: f.time.value, staff: f.staff.value, vehicle: f.vehicle.value,
      value: v, detected: v > 0, method: f.method.value, checker: f.checker.value.trim(), order: f.order.value.trim(),
      photo: photos[0] || '', at: a0.at || new Date().toISOString(),
    };
    S.upsert('alc', item);
    alcMonth = item.date.slice(0, 7);
    U.closeSheet();
    if (item.detected) toast('アルコールが検知されました。運転させないでください');
    else toast('記録しました');
  };
  if (!isNew) $('#adel', body).onclick = async () => {
    if (!await confirmBox('アルコールチェックの記録は1年間の保存が必要です。本当に削除しますか？')) return;
    if (a0.photo) S.delPhoto(a0.photo);
    S.remove('alc', a0.id);
    U.closeSheet();
  };
});

// =========================================================
// 勤怠（月の一覧）
// =========================================================
let attMonth = ymKey(new Date());
function renderAttend() {
  const d = D(), staff = whoId();
  setHeader('勤怠'); setTab('attend');
  const std = (Number(d.settings.stdHours) || 8) * 60;
  const [y, m] = attMonth.split('-').map(Number);
  const days = J.endOfMonth(y, m).getDate();
  let sumW = 0, sumO = 0, cnt = 0;
  const list = [];
  for (let i = 1; i <= days; i++) {
    const dt = new Date(y, m - 1, i), key = J.ymd(dt), r = attOf(staff, key);
    const segs = segsOf(r), w = workOf(r), ot = w != null ? Math.max(0, w - std) : 0;
    if (w != null) { sumW += w; sumO += ot; cnt++; }
    list.push({ i, dt, key, r, segs, w, ot });
  }
  const ax = axisOf(list.flatMap(x => spansOf(x.segs)));
  view.innerHTML = `
    ${monthNav(attMonth)}
    ${whoPicker()}
    <div class="sh"></div>
    <div class="group stats">
      <div><small>出勤</small><b>${cnt}日</b></div>
      <div><small>実働</small><b>${fmtMin(sumW) || '0:00'}</b></div>
      <div><small>残業</small><b>${fmtMin(sumO) || '0:00'}</b></div>
    </div>
    <div class="sh"><span>日別</span><button type="button" id="csv">CSVで書き出す</button></div>
    <div class="group clip attl">
      <div class="al-h"><span>日</span><span>時刻</span>${axisHTML(ax)}<span>実働</span></div>
      ${list.map(({ i, dt, key, r, segs, w, ot }) => `
      <button type="button" class="al-r ${J.isBusinessDay(dt) ? '' : 'off'} ${key === todayStr() ? 'now' : ''}" data-d="${key}">
        <span class="al-d">${i}<small>${J.WEEK[dt.getDay()]}</small></span>
        <span class="al-t">${segs.length ? rangeText(segs).join('<br>') : r?.note ? `<span class="al-n">${esc(r.note)}</span>` : ''}</span>
        ${barHTML(segs, ax)}
        <span class="al-w">${fmtMin(w)}${ot ? `<small>+${fmtMin(ot)}</small>` : ''}</span>
      </button>`).join('')}
    </div>
    <p class="foot">行をタップすると修正できます。実働の下の＋は残業（1日${esc(d.settings.stdHours)}時間を超えた分）です。</p>`;
  $$('[data-month]', view).forEach(b => b.onclick = () => { attMonth = b.dataset.month; render(); });
  bindWho();
  $$('.al-r', view).forEach(row => row.onclick = () => {
    const key = row.dataset.d, r = attOf(staff, key) || {};
    const body = U.openSheet({
      title: `${dateLong(J.parseYmd(key))}${d.staff.length > 1 ? `・${staffName(staff)}` : ''}`,
      save: { label: '保存', form: 'af' },
      html: `<form id="af">
        <div class="group">
          <div class="qd"><button type="button" data-t="08:00-17:00">8:00–17:00</button><button type="button" data-t="09:00-18:00">9:00–18:00</button></div>
          ${attEditor(r)}
          ${field('メモ', `<input name="note" value="${esc(r.note || '')}" placeholder="有給、休みなど">`)}
        </div>
      </form>
      ${attOf(staff, key) ? `<div class="sh"></div>${actGroup([actBtn('aclear', 'この日の記録を削除', true)])}` : ''}`,
    });
    const f = $('#af', body);
    bindAttEditor(f, { now: key === todayStr() });
    $$('[data-t]', body).forEach(b => b.onclick = () => { const [a, z] = b.dataset.t.split('-'); U.setTime(f, 'in0', a); U.setTime(f, 'out0', z); });
    const ac = $('#aclear', body);
    if (ac) ac.onclick = () => {
      const old = attOf(staff, key);
      setAtt(staff, key, null); S.save(); U.closeSheet(); render();
      toast('削除しました', { label: '取り消す', fn: () => { setAtt(staff, key, old); S.save(); render(); } });
    };
    f.onsubmit = async e => {
      e.preventDefault();
      const segs = await readAtt(f);
      if (!segs) return;
      setAtt(staff, key, segs.length || f.note.value ? { segs, brk: Number(num(f.brk.value)) || 0, note: f.note.value } : null);
      S.save(); U.closeSheet(); render();
    };
  });
  $('#csv').onclick = () => {
    const n = Math.max(1, ...list.map(x => x.segs.length));
    const head = ['日付', '曜日'];
    for (let k = 1; k <= n; k++) head.push(n > 1 ? `出勤${k}` : '出勤', n > 1 ? `退勤${k}` : '退勤');
    const out = [[`${staffName(staff)}　${y}年${m}月`], [...head, '休憩', '実働', '残業', 'メモ']];
    for (const { dt, key, r, segs, w, ot } of list) {
      const times = [];
      for (let k = 0; k < n; k++) times.push(segs[k]?.in || '', segs[k]?.out || '');
      const c = calcDay(segs, r?.brk);
      out.push([key.replace(/-/g, '/'), J.WEEK[dt.getDay()] + (J.holidayName(dt) ? '・祝' : ''), ...times, c ? fmtMin(c.brk) : '', fmtMin(w), ot ? fmtMin(ot) : '', r?.note || '']);
    }
    out.push(['合計', '', ...Array(n * 2 + 1).fill(''), fmtMin(sumW), fmtMin(sumO), `出勤${cnt}日`]);
    downloadFile(`勤怠_${staffName(staff)}_${attMonth}.csv`, csvBlob(out));
  };
}
route(/^\/attend$/, renderAttend);

// =========================================================
// 名簿
// =========================================================
const MASTER = {
  clients: { label: '店舗', title: '店舗（排出事業者）' },
  plants: { label: '処分先', title: '処分先' },
  vehicles: { label: '車両', title: '車両' },
  staff: { label: '従業員', title: '従業員' },
};
let masterTab = 'clients';
function masterSub(t, x) {
  if (t === 'clients') return [x.pref, x.addr, x.cycle && `清掃 ${x.cycle}`].filter(Boolean).join('・');
  if (t === 'plants') return [x.pref, x.addr].filter(Boolean).join('・');
  if (t === 'vehicles') return [x.plate, x.memo].filter(Boolean).join('・');
  return [x.role === 'admin' ? '管理者' : 'ドライバー', x.id === S.meId() && 'このスマホ'].filter(Boolean).join('・');
}
function renderMaster() {
  const d = D(), t = masterTab;
  setHeader('名簿', { action: { label: '追加', href: `#/master/${t}/new` } }); setTab('master');
  const list = d[t].slice().sort((a, b) => sortJa(a.name, b.name));
  let groups;
  if (t === 'clients' || t === 'plants') {
    const prefs = [...d.settings.prefs, 'その他'];
    groups = prefs.map(p => [p, list.filter(x => (prefs.includes(x.pref) ? x.pref : 'その他') === p)]).filter(g => g[1].length);
  } else groups = [['', list]];
  view.innerHTML = `
    <div class="pad-t">${seg('mt', Object.entries(MASTER).map(([k, v]) => [k, v.label]), t)}</div>
    ${list.length ? groups.map(([p, xs]) => `
      <div class="sh"><span>${esc(p)}</span><span>${xs.length}件</span></div>
      <div class="group">${xs.map(x => `
        <a class="r nav" href="#/master/${t}/${x.id}"><div class="main"><div class="t">${esc(x.name)}${x.branch ? ' ' + esc(x.branch) : ''}</div><div class="s">${esc(masterSub(t, x)) || '　'}</div></div></a>`).join('')}</div>`).join('')
      : `<p class="empty">${MASTER[t].title}はまだありません</p>`}
    <div class="group" style="margin-top:20px">${actBtn('madd', `${MASTER[t].title}を追加`)}</div>`;
  $$('input[name=mt]', view).forEach(r => r.onchange = () => { masterTab = r.value; render(); });
  $('#madd').onclick = () => go(`/master/${t}/new`);
}
route(/^\/master$/, renderMaster);
route(/^\/master\/(clients|plants|vehicles|staff)\/(new|[\w]+)$/, (t, id) => {
  masterTab = t;
  renderMaster();
  const d = D(), isNew = id === 'new';
  const x0 = isNew ? { id: S.uid(), name: '', pref: d.settings.prefs[0], role: 'driver' } : d[t].find(x => x.id === id);
  if (!x0) return location.replace('#/master');
  const prefSel = `<select name="pref">${opts([...d.settings.prefs, 'その他'], x0.pref || 'その他')}</select>`;
  const inp = (name, ph = '', extra = '') => `<input name="${name}" value="${esc(x0[name] || '')}" placeholder="${ph}" autocomplete="off" ${extra}>`;
  const fields = {
    clients: `
      ${field('店名・会社名', inp('name', 'レストラン〇〇', 'required'))}
      ${field('店舗・支店', inp('branch', '栄店'))}
      ${field('県', prefSel)}
      ${field('住所', inp('addr', '名古屋市中区…'))}
      ${field('電話', inp('tel', '052-…', 'inputmode="tel"'))}
      ${field('担当者', inp('person', '店長 〇〇さん'))}
      ${field('トラップ容量', inp('trap', '例：200L'))}
      ${field('清掃の周期', inp('cycle', '例：月1回'))}
      <label class="f col"><span>メモ</span><textarea name="memo" rows="2" placeholder="鍵の場所、作業できる時間など">${esc(x0.memo || '')}</textarea></label>`,
    plants: `
      ${field('名前', inp('name', '〇〇リサイクルセンター', 'required'))}
      ${field('県', prefSel)}
      ${field('住所', inp('addr'))}
      ${field('電話', inp('tel', '', 'inputmode="tel"'))}
      <label class="f col"><span>メモ</span><textarea name="memo" rows="2" placeholder="受け入れ時間、受け入れ品目など">${esc(x0.memo || '')}</textarea></label>`,
    vehicles: `
      ${field('呼び名', inp('name', '2tバキューム', 'required'))}
      ${field('ナンバー', inp('plate', '名古屋 100 あ 12-34'))}
      ${field('メモ', inp('memo', '車検 2027年5月など'))}`,
    staff: `
      ${field('名前', inp('name', '山田 太郎', 'required'))}
      ${field('役割', `<select name="role">${opts([['driver', 'ドライバー'], ['admin', '管理者']], x0.role)}</select>`)}`,
  }[t];
  const inUse = !isNew && (
    t === 'clients' ? d.jobs.some(j => j.client === id)
      : t === 'plants' ? d.jobs.some(j => j.plant === id)
        : t === 'vehicles' ? d.jobs.some(j => j.vehicle === id) || d.alc.some(a => a.vehicle === id)
          : d.jobs.some(j => j.staff === id) || d.alc.some(a => a.staff === id) || Object.keys(d.attend[id] || {}).length);
  const body = U.openSheet({
    title: isNew ? `${MASTER[t].title}を追加` : MASTER[t].title,
    save: { label: isNew ? '追加' : '保存', form: 'mf' },
    onClose: () => backTo('/master'),
    html: `<form id="mf"><div class="group">${fields}</div></form>
      ${isNew || id === S.meId() ? '' : `<div class="sh"></div>${actGroup([actBtn('mdel', '削除', true)])}
      ${inUse ? '<p class="foot">この名前を使った記録があります。削除すると、記録には「削除された」と表示されます。</p>' : ''}`}`,
  });
  const f = $('#mf', body);
  f.onsubmit = e => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(f));
    for (const k in fd) fd[k] = fd[k].trim();
    if (!fd.name) return;
    S.upsert(t, { ...x0, ...fd });
    U.closeSheet();
    toast(isNew ? '追加しました' : '保存しました');
  };
  const del = $('#mdel', body);
  if (del) del.onclick = async () => {
    if (!await confirmBox(`「${x0.name}」を名簿から削除しますか？`)) return;
    S.remove(t, x0.id);
    U.closeSheet();
  };
});

// =========================================================
// 設定
// =========================================================
let deferredInstall = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; });
route(/^\/settings$/, () => {
  setHeader('設定', { back: '/home', backLabel: '今日' }); setTab('home');
  const d = D(), st = d.settings;
  view.innerHTML = `
    <div class="sh">このスマホ</div>
    <div class="group"><a class="r nav" href="#/whoami"><div class="main">使う人</div><span class="v">${esc(S.me()?.name)}</span></a></div>
    <div class="sh">会社</div>
    <form class="group" id="sf">
      ${field('会社名', `<input name="company" value="${esc(d.company)}">`)}
      ${field('所定労働時間', `<input name="stdHours" inputmode="decimal" value="${esc(st.stdHours)}">`, '時間')}
      ${field('休憩', `<input name="brkDefault" inputmode="numeric" value="${esc(st.brkDefault)}">`, '分')}
      ${field('品目と単位', `<input name="items" value="${esc(st.items.map(i => `${i.name}:${i.unit}`).join('、'))}">`)}
      ${field('許可のある県', `<input name="prefs" value="${esc(st.prefs.join('、'))}">`)}
    </form>
    <p class="foot">品目は「汚泥:L、廃油:L」のように、品目名と単位を「:」でつなぎ「、」で区切ります。</p>
    <div class="sh">データ</div>
    <div class="group">
      ${actBtn('exp', 'バックアップを書き出す')}
      <label class="r act" style="cursor:pointer">バックアップから読み込む<input type="file" accept=".json,application/json" id="imp" hidden></label>
    </div>
    <p class="foot">試用版のため、記録はこのスマホの中だけに保存されています。会社のみんなで共有するしくみは、このあと追加します。</p>
    ${isStandalone ? '' : `<div class="sh">ホーム画面に追加</div>
    <div class="group note"><p>${isIOS
      ? 'Safari の共有ボタンから「ホーム画面に追加」を選ぶと、アプリとして使えます。'
      : 'ブラウザのメニューから「ホーム画面に追加」または「アプリをインストール」を選ぶと、アプリとして使えます。'}</p>
      ${deferredInstall ? '<button type="button" class="btn" id="install">インストール</button>' : ''}</div>`}
    <div class="sh"></div>
    <div class="group">${actBtn('wipe', 'すべてのデータを削除', true)}</div>
    <p class="foot">${APP}　バージョン ${VERSION}</p>`;
  const sf = $('#sf');
  sf.addEventListener('change', () => {
    const fd = Object.fromEntries(new FormData(sf));
    const split = s => s.split(/[、,，\n]/).map(x => x.trim()).filter(Boolean);
    const items = split(fd.items).map(x => { const [name, unit] = x.split(/[:：]/).map(y => (y || '').trim()); return { name, unit: unit || 'L' }; }).filter(i => i.name);
    d.company = fd.company.trim() || 'ハーヴェスト';
    Object.assign(st, {
      stdHours: Number(num(fd.stdHours)) || 8, brkDefault: Number(num(fd.brkDefault)) || 0,
      items: items.length ? items : st.items, prefs: split(fd.prefs).length ? split(fd.prefs) : st.prefs,
    });
    S.save();
    toast('保存しました');
  });
  sf.onsubmit = e => { e.preventDefault(); document.activeElement.blur(); };
  $('#exp').onclick = async () => {
    const obj = await S.exportAll();
    downloadFile(`ハーヴェスト日報_${todayStr()}.json`, new Blob([JSON.stringify(obj)], { type: 'application/json' }));
  };
  $('#imp').onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    if (!await confirmBox('今のデータをバックアップの内容で置き換えますか？', '置き換える')) return;
    try { await S.importAll(JSON.parse(await file.text())); toast('読み込みました'); go('/home'); }
    catch (err) { toast(err.message || '読み込めませんでした'); }
  };
  const ib = $('#install');
  if (ib) ib.onclick = async () => { deferredInstall.prompt(); await deferredInstall.userChoice; deferredInstall = null; render(); };
  $('#wipe').onclick = async () => {
    if (await confirmBox('すべてのデータを削除します。元に戻せません。')) { await S.wipe(); toast('削除しました'); go('/welcome'); }
  };
});

// ---------- 起動 ----------
render();
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js');
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
