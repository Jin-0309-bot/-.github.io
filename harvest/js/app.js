import * as J from './jp.js';
import * as S from './store.js';
import * as U from './ui.js';

const toast = U.toast;
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const view = $('#view');
let mapObj = null; // 取引先マップ（開いている間だけ）
const VERSION = '0.4';
const APP = S.DEMO ? 'ハーヴェスト日報 デモ' : 'ハーヴェスト日報';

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
const whoId = () => (S.isAdmin() && who && who !== '*' && byId('staff', who) ? who : S.meId());
function whoPicker(all = false) {
  if (!S.isAdmin() || D().staff.length < 2) return '';
  const cur = all && who === '*' ? '*' : whoId();
  return `<div class="group who">${field('表示する人', `<select id="who">${all ? `<option value="*" ${cur === '*' ? 'selected' : ''}>全員</option>` : ''}${staffOpts(cur)}</select>`)}</div>`;
}
function bindWho() {
  const w = $('#who', view);
  if (w) w.onchange = () => { who = w.value; render(); };
}

// ---------- 写真 ----------
// 写真は共有のため小さくする（1枚 約700KB まで）
async function resizeImage(file, max = 1280) {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return file;
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const enc = q => new Promise(r => c.toBlob(b => r(b), 'image/jpeg', q));
  for (const q of [0.72, 0.55, 0.4]) { const out = await enc(q); if (out && out.size < 700000) return out; }
  return enc(0.3);
}
async function fillThumbs(root = view) {
  for (const img of $$('img[data-photo]', root)) {
    if (img.src) continue;
    const b = await S.getPhoto(img.dataset.photo).catch(() => null);
    if (b) img.src = URL.createObjectURL(b);
  }
}
/** 写真を何枚でも。keep: 残す既存の写真, add: 新しい写真 */
function photoPicker(root, ids, label = '写真を撮る・選ぶ', sel = '[data-photos]') {
  const st = { keep: [...ids], add: [] };
  const box = $(sel, root);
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
  if (mapObj) { mapObj.remove(); mapObj = null; }
  view.classList.remove('mapmode');
  let h = location.hash.replace(/^#/, '') || '/home';
  const st = S.getState();
  if (st === 'loading') return renderLoading();
  const open = ['/rules'];
  if (st === 'signedOut' && !['/login', '/signup', '/reset', ...open].includes(h)) return location.replace('#/login');
  if (st === 'noMember' && !['/join', ...open].includes(h)) return location.replace('#/join');
  if (st === 'ready' && ['/login', '/signup', '/reset', '/join'].includes(h)) return location.replace('#/home');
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
// ログイン・参加
// =========================================================
function renderLoading() {
  setHeader(APP); setTab('');
  view.innerHTML = '<p class="empty">読み込んでいます…</p>';
}
const authForm = (id, rows, btn, foot = '') => `
  <div class="sh"></div>
  <form id="${id}"><div class="group">${rows}</div>
  <p class="foot err" id="${id}-err" hidden></p>
  <div class="pad"><button class="btn wide">${btn}</button></div></form>${foot}`;
/** 送信中は「…中」と出し、つながらないときは知らせる */
async function busy(f, b, fn) {
  const err = $('.err', f), label = b.textContent;
  b.disabled = true; b.textContent = '処理中…'; err.hidden = true;
  const slow = setTimeout(() => { err.textContent = 'Firebase から返事がありません。電波と、Firebase の「Firestore Database」が作成済みかを確かめてください。'; err.hidden = false; }, 12000);
  try { await fn(); } catch (e) { err.textContent = e.message; err.hidden = false; } finally { clearTimeout(slow); b.disabled = false; b.textContent = label; }
}
const submitWith = (f, fn) => busy(f, $('button.btn', f), fn);
route(/^\/login$/, () => {
  setHeader(APP); setTab('');
  view.innerHTML = `
    <div class="today"><div class="d">ログイン</div><div class="w">登録したメールアドレスとパスワードで入ります。</div></div>
    ${authForm('lf', `
      ${field('メール', '<input name="mail" type="email" autocomplete="username" required placeholder="name@example.com">')}
      ${field('パスワード', '<input name="pw" type="password" autocomplete="current-password" required>')}`, 'ログイン', `
    <div class="sh"></div>
    <div class="group">
      <a class="r nav" href="#/signup"><div class="main">はじめて使う（アカウントを作る）</div></a>
      <a class="r nav" href="#/reset"><div class="main">パスワードを忘れた</div></a>
    </div>`)}`;
  const f = $('#lf');
  f.onsubmit = e => { e.preventDefault(); submitWith(f, () => S.signIn(f.mail.value.trim(), f.pw.value)); };
});
route(/^\/signup$/, () => {
  setHeader('アカウントを作る', { back: '/login', backLabel: 'ログイン' }); setTab('');
  view.innerHTML = `
    ${authForm('uf', `
      ${field('メール', '<input name="mail" type="email" autocomplete="username" required placeholder="name@example.com">')}
      ${field('パスワード', '<input name="pw" type="password" autocomplete="new-password" minlength="6" required placeholder="6文字以上">')}`, '次へ')}
    <p class="foot">自分のメールアドレスと、新しいパスワードを決めて入れてください。次の画面で、会社への参加に進みます。</p>`;
  const f = $('#uf');
  f.onsubmit = e => { e.preventDefault(); submitWith(f, () => S.signUp(f.mail.value.trim(), f.pw.value)); };
});
route(/^\/reset$/, () => {
  setHeader('パスワードの再設定', { back: '/login', backLabel: 'ログイン' }); setTab('');
  view.innerHTML = `
    ${authForm('rf', field('メール', '<input name="mail" type="email" autocomplete="username" required>'), '再設定のメールを送る')}
    <p class="foot">届いたメールのリンクから、新しいパスワードを決められます。</p>`;
  const f = $('#rf');
  f.onsubmit = e => { e.preventDefault(); submitWith(f, async () => { await S.resetPassword(f.mail.value.trim()); toast('メールを送りました'); go('/login'); }); };
});
route(/^\/join$/, () => {
  setHeader('会社に参加', { action: { label: 'ログアウト', href: '#/logout' } }); setTab('');
  view.innerHTML = `
    <div class="today"><div class="d">会社に参加</div><div class="w">${esc(S.email())}</div></div>
    ${authForm('jf', `
      ${field('あなたの名前', '<input name="name" required autocomplete="name" placeholder="山田 太郎">')}
      ${field('招待コード', '<input name="code" required autocomplete="off" autocapitalize="characters" placeholder="管理者から聞いた6文字">')}`, '参加する')}
    <div class="sh">管理者の方（最初の1人だけ）</div>
    <div class="group"><button type="button" class="r nav" id="mk"><div class="main">会社を新しく作る</div></button></div>
    <p class="foot">会社を作った人が管理者になり、ほかの人に招待コードを教えられます。作る前に、Firebase の「ルール」を公開しておいてください（<a class="lnk acc" href="#/rules">ルールを見る</a>）。</p>`;
  const f = $('#jf');
  f.onsubmit = e => { e.preventDefault(); submitWith(f, () => S.join(f.code.value, f.name.value.trim())); };
  $('#mk').onclick = () => {
    const body = U.openSheet({
      title: '会社を作る',
      save: { label: '作る', form: 'cf' },
      html: `<form id="cf"><div class="group">
        ${field('会社名', '<input name="company" value="ハーヴェスト" required>')}
        ${field('あなたの名前', '<input name="name" required autocomplete="name" placeholder="山田 太郎">')}
      </div><p class="foot err" hidden></p></form>`,
    });
    const cf = $('#cf', body);
    cf.onsubmit = e => { e.preventDefault(); busy(cf, $('#sheet-save'), () => S.createCompany(cf.company.value.trim(), cf.name.value.trim()).then(() => U.closeSheet(true))); };
  };
});
route(/^\/logout$/, async () => {
  if (await confirmBox('ログアウトしますか？', 'ログアウト')) { await S.signOut(); location.replace('#/login'); }
  else history.back();
});
route(/^\/rules$/, async () => {
  setHeader('Firebase のルール', { back: S.getState() === 'ready' ? '/settings' : '/join', backLabel: '戻る' }); setTab('');
  view.innerHTML = `
    <div class="sh">貼り付け方</div>
    <div class="group note"><p>Firebase の画面で「Database と Storage」→「Firestore Database」→ 上の「ルール」を開き、中身を全部消してから、下のルールを貼り付けて「公開」を押します。</p></div>
    <div class="pad"><button type="button" class="btn wide" id="cp">ルールをコピー</button></div>
    <div class="sh"></div>
    <pre class="code" id="rules">読み込んでいます…</pre>`;
  const text = await fetch('./firestore.rules', { cache: 'no-store' }).then(r => r.text()).catch(() => '読み込めませんでした');
  $('#rules').textContent = text;
  $('#cp').onclick = async () => {
    try { await navigator.clipboard.writeText(text); toast('コピーしました'); } catch { toast('コピーできませんでした。下の文字を長押しして選んでください'); }
  };
});

// =========================================================
// 勤怠の部品（何回でも出勤・退勤、帯グラフ）
// =========================================================
function attOf(staff, day) { return (D().attend[staff] || {})[day]; }
const setAtt = (staff, day, rec) => S.setAttend(staff, day, rec);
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
    ${S.DEMO ? `<a class="demo-bar" href="#/settings">デモ版：${S.isAdmin() ? '管理者' : 'ドライバー'}として使っています。記録はこのスマホの中だけに保存されます。<span>切り替え</span></a>` : ''}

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
    ${routeBox(run.route, jobs)}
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
        <div class="s">${esc([qtyText(j), j.manifest && `マニフェスト ${j.manifest}`, photoNote(j)].filter(Boolean).join('・')) || '　'}</div></div>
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
    S.setRun(dayCur, staff, { ...run, vehicle: fd.vehicle, odoStart: fd.odoStart.trim(), odoEnd: fd.odoEnd.trim() });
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
        fn: () => { S.upsert('jobs', item); render(); },
        expire: () => allPhotos(item).forEach(p => S.delPhoto(p)),
      });
    },
  });
  $('#csv').onclick = () => jobsCsv(dayCur.slice(0, 7));
}
const allPhotos = j => [...(j.photosBefore || []), ...(j.photosAfter || []), ...(j.photos || [])];
function photoNote(j) {
  const b = (j.photosBefore || []).length, a = (j.photosAfter || []).length, o = (j.photos || []).length;
  if (b && a) return '清掃前後の写真あり';
  if (b) return '清掃前の写真のみ';
  if (a) return '清掃後の写真のみ';
  return o ? `写真${o}枚` : '';
}
/** 日報のいちばん上：その日のルート */
function routeBox(rt, jobs) {
  if (!rt || !rt.stops?.length) return `<div class="group" style="margin-top:12px"><a class="r nav" href="#/route"><div class="main">ルートを作る<div class="s">回る店舗を選ぶと、近い順に並べます</div></div></a></div>`;
  const done = new Set(jobs.filter(j => j.kind !== 'deliver').map(j => j.client));
  const left = rt.stops.filter(c => !done.has(c)).length;
  return `<div class="sh"><span>ルート（${rt.stops.length}軒${left ? `・残り${left}軒` : '・すべて完了'}）</span>${rt.km ? `<span>約${fmtNum(Math.round(rt.km))} km</span>` : ''}</div>
    <div class="group">
      ${rt.stops.map((cid, i) => { const c = byId('clients', cid); const j = jobs.find(x => x.client === cid && x.kind !== 'deliver'); return `
      <a class="r nav stop ${j ? 'done' : ''}" href="${j ? `#/day/job/${j.id}` : `#/day/job/new/c/${cid}`}">
        <span class="no">${j ? '✓' : i + 1}</span>
        <div class="main"><div class="t">${esc(c ? clientName(cid) : '（削除された店舗）')}</div><div class="s">${j ? `記録済み ${hm(j.time)}・${esc(qtyText(j))}` : esc(c?.addr || '')}</div></div>
      </a>`; }).join('')}
      ${rt.plant ? `<a class="r nav stop" href="#/day/job/new/p/${rt.plant}"><span class="no">搬</span><div class="main"><div class="t">${esc(plantName(rt.plant))}</div><div class="s">処分先へ搬入</div></div></a>` : ''}
      ${mapLinks(rt).map((u, i, all) => `<a class="r act" href="${u}" target="_blank" rel="noopener">Googleマップでナビ${all.length > 1 ? `（${i + 1}/${all.length}）` : ''}</a>`).join('')}
      <a class="r act" href="#/route">ルートを作り直す</a>
    </div>`;
}
function qtyText(j) {
  return D().settings.items.filter(it => Number(j.qty?.[it.name])).map(it => `${it.name} ${fmtNum(Number(j.qty[it.name]))}${it.unit}`).join('・');
}
function jobsCsv(ym) {
  const d = D(), items = d.settings.items;
  const rows = [['日付', '曜日', '担当', '車両', '時刻', '種類', '排出事業者', '処分先', '県', ...items.map(it => `${it.name}(${it.unit})`), 'マニフェスト番号', 'メモ', '清掃前の写真', '清掃後の写真', 'その他の写真']];
  const list = d.jobs.filter(j => j.date.startsWith(ym)).sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  for (const j of list) {
    const pref = j.kind === 'deliver' ? byId('plants', j.plant)?.pref : byId('clients', j.client)?.pref;
    rows.push([j.date.replace(/-/g, '/'), J.WEEK[J.parseYmd(j.date).getDay()], staffName(j.staff), vehName(j.vehicle), j.time, j.kind === 'deliver' ? '搬入' : '収集',
      clientName(j.client), plantName(j.plant), pref || '', ...items.map(it => j.qty?.[it.name] ?? ''), j.manifest, j.memo, (j.photosBefore || []).length || '', (j.photosAfter || []).length || '', (j.photos || []).length || '']);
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
route(/^\/day\/job\/(new|[\w]+)(?:\/([cp])\/([\w]+))?$/, (id, pre, preId) => {
  renderDay();
  const d = D(), staff = whoId(), isNew = id === 'new';
  const run = d.runs[runKey(dayCur, staff)] || {};
  const j0 = isNew
    ? { id: S.uid(), date: dayCur, staff, kind: pre === 'p' ? 'deliver' : 'collect', time: dayCur === todayStr() ? nowHM() : '', client: pre === 'c' ? preId : '', plant: pre === 'p' ? preId : '', vehicle: run.vehicle || '', qty: {}, manifest: '', memo: '', photos: [], photosBefore: [], photosAfter: [] }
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
        <div data-k="collect">${field('排出事業者', `<select name="client">${prefGrouped(d.clients, j0.client, d.clients.length ? '選んでください' : '店舗を追加してください')}<option value="__new">＋ 新しい店舗を追加</option></select>`)}
          <div class="newc" hidden>
            ${field('店名・会社名', '<input name="nc_name" placeholder="レストラン〇〇" autocomplete="off">')}
            ${field('店舗・支店', '<input name="nc_branch" placeholder="栄店" autocomplete="off">')}
            ${field('県', `<select name="nc_pref">${opts([...d.settings.prefs, 'その他'], d.settings.prefs[0])}</select>`)}
            ${field('住所', '<input name="nc_addr" placeholder="名古屋市中区…" autocomplete="off">')}
          </div>
        </div>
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
      <div data-k="collect">
        <div class="sh">清掃前の写真</div>
        <div class="group" data-photos="before"></div>
        <div class="sh">清掃後の写真</div>
        <div class="group" data-photos="after"></div>
        ${(j0.photosBefore || []).length && (j0.photosAfter || []).length ? `<div class="group" style="margin-top:8px">${actBtn('ba', 'ビフォーアフター画像を作る')}</div><div id="ba-out"></div>` : '<p class="foot">清掃前と清掃後の両方を保存すると、お客様に送れる「ビフォーアフター画像」を作れます。</p>'}
      </div>
      <div ${(j0.photos || []).length ? '' : 'data-k="deliver"'}>
        <div class="sh">${(j0.photos || []).length ? 'その他の写真' : '写真'}</div>
        <div class="group" data-photos="other"></div>
      </div>
    </form>
    ${!d.plants.length ? '<p class="foot">処分先は「名簿」で登録すると選べるようになります。</p>' : ''}
    ${isNew ? '' : `<div class="sh"></div>${actGroup([actBtn('jdel', 'この作業を削除', true)])}`}`,
  });
  const f = $('#jf', body);
  const showKind = () => { const k = f.kind.value; $$('[data-k]', f).forEach(x => { x.hidden = x.dataset.k !== k; }); };
  const showNew = () => { const on = f.client.value === '__new'; $('.newc', f).hidden = !on; f.nc_name.required = on && f.kind.value === 'collect'; if (on) f.nc_name.focus(); };
  f.addEventListener('change', e => { if (e.target.name === 'kind') { showKind(); showNew(); } if (e.target.name === 'client') showNew(); });
  showKind();
  if (!d.clients.length && f.kind.value === 'collect') { f.client.value = '__new'; }
  showNew();
  U.enableTimePickers(f);
  const phB = photoPicker(body, j0.photosBefore || [], '清掃前の写真を撮る・選ぶ', '[data-photos="before"]');
  const phA = photoPicker(body, j0.photosAfter || [], '清掃後の写真を撮る・選ぶ', '[data-photos="after"]');
  const ph = photoPicker(body, j0.photos || [], '写真を撮る・選ぶ', '[data-photos="other"]');
  const ba = $('#ba', body);
  if (ba) ba.onclick = () => beforeAfter(j0, $('#ba-out', body));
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
    let client = kind === 'collect' ? f.client.value : '';
    if (client === '__new') {
      const name = f.nc_name.value.trim();
      if (!name) { toast('店名を入れてください'); return; }
      const c = { id: S.uid(), name, branch: f.nc_branch.value.trim(), pref: f.nc_pref.value, addr: f.nc_addr.value.trim(), tel: '', person: '', trap: '', cycle: '', memo: '' };
      S.upsert('clients', c);
      client = c.id;
      toast(`「${name}」を名簿に追加しました`);
    }
    const item = {
      ...j0, kind, time: f.time.value, vehicle: f.vehicle.value, qty,
      client, plant: kind === 'deliver' ? f.plant.value : '',
      manifest: f.manifest.value.trim(), memo: f.memo.value.trim(),
    };
    item.photosBefore = await phB.commit(j0.photosBefore || [], 'job');
    item.photosAfter = await phA.commit(j0.photosAfter || [], 'job');
    item.photos = await ph.commit(j0.photos || [], 'job');
    S.upsert('jobs', item);
    // 運行の車両が空なら、作業の車両を入れておく
    const rk = runKey(item.date, item.staff);
    if (item.vehicle && !(d.runs[rk] || {}).vehicle) S.setRun(item.date, item.staff, { odoStart: '', odoEnd: '', ...(d.runs[rk] || {}), vehicle: item.vehicle });
    U.closeSheet();
    toast(isNew ? '作業を記録しました' : '保存しました');
  };
  if (!isNew) $('#jdel', body).onclick = async () => {
    if (!await confirmBox('この作業を削除しますか？')) return;
    allPhotos(j0).forEach(p => S.delPhoto(p));
    S.remove('jobs', j0.id);
    U.closeSheet();
  };
});

// =========================================================
// ビフォーアフター画像（お客様に送る1枚の画像）
// =========================================================
async function beforeAfter(j, out) {
  out.innerHTML = '<p class="foot">画像を作っています…</p>';
  try {
    const [a, b] = await Promise.all([S.getPhoto(j.photosBefore[0]), S.getPhoto(j.photosAfter[0])]);
    const [ia, ib] = await Promise.all([createImageBitmap(a), createImageBitmap(b)]);
    const W = 1200, half = W / 2, H = 800, head = 96;
    const c = document.createElement('canvas');
    c.width = W; c.height = head + H;
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, head);
    const font = '"Hiragino Sans","Noto Sans JP",sans-serif';
    g.fillStyle = '#1c1c1e'; g.font = `600 34px ${font}`; g.textBaseline = 'middle';
    g.fillText(`${clientName(j.client) || ''}　グリストラップ清掃`, 28, 38);
    g.fillStyle = '#6b6b70'; g.font = `24px ${font}`;
    const dt = J.parseYmd(j.date);
    g.fillText(`${dt.getFullYear()}年${dt.getMonth() + 1}月${dt.getDate()}日　${D().company || ''}`, 28, 76);
    const cover = (img, x) => { // 枠いっぱいに切り抜いて描く
      const r = Math.max(half / img.width, H / img.height), w = img.width * r, h = img.height * r;
      g.save(); g.beginPath(); g.rect(x, head, half, H); g.clip();
      g.drawImage(img, x + (half - w) / 2, head + (H - h) / 2, w, h); g.restore();
    };
    cover(ia, 0); cover(ib, half);
    g.fillStyle = '#fff'; g.fillRect(half - 2, head, 4, H);
    const label = (text, x, color) => {
      g.font = `600 30px ${font}`;
      const w = g.measureText(text).width + 40;
      g.fillStyle = color; g.fillRect(x + 20, head + 20, w, 52);
      g.fillStyle = '#fff'; g.fillText(text, x + 40, head + 46);
    };
    label('清掃前', 0, 'rgba(0,0,0,.62)');
    label('清掃後', half, 'rgba(35,112,74,.92)');
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.86));
    const url = URL.createObjectURL(blob);
    const name = `ビフォーアフター_${clientName(j.client) || '店舗'}_${j.date}.jpg`.replace(/[\\/:*?"<>|\s]/g, '');
    out.innerHTML = `<div class="photo-box" style="margin:12px 0 0"><img src="${url}" alt="ビフォーアフター画像"></div>
      <div class="group">${actBtn('ba-share', '送る・保存する')}</div>`;
    $('#ba-share', out).onclick = () => downloadFile(name, blob);
  } catch (e) {
    console.error(e);
    out.innerHTML = '<p class="foot warn-t">画像を作れませんでした。写真が読み込めるか確かめてください。</p>';
  }
}

// =========================================================
// ルート（回る順番を近い順に並べる）
// =========================================================
const KM = (a, b) => { // 地図上のまっすぐな距離
  const r = Math.PI / 180, x = Math.sin((b.lat - a.lat) * r / 2), y = Math.sin((b.lng - a.lng) * r / 2);
  return 2 * 6371 * Math.asin(Math.sqrt(x * x + Math.cos(a.lat * r) * Math.cos(b.lat * r) * y * y));
};
const ROAD = 1.3; // 道は曲がっているので、まっすぐな距離の約1.3倍とみる
/** 出発地から、最後に寄る所（なければ自由）まで、店舗を近い順に並べ、入れ替えで短くする */
function orderStops(start, stops, end) {
  const rest = stops.slice(), order = [];
  let cur = start;
  while (rest.length) {
    let bi = 0, bd = Infinity;
    rest.forEach((x, i) => { const dd = KM(cur, x); if (dd < bd) { bd = dd; bi = i; } });
    cur = rest.splice(bi, 1)[0];
    order.push(cur);
  }
  const p = [start, ...order, ...(end ? [end] : [])];
  const last = end ? p.length - 2 : p.length - 1;
  for (let better = true, n = 0; better && n < 50; n++) {
    better = false;
    for (let i = 1; i < last; i++) for (let k = i + 1; k <= last; k++) {
      const before = KM(p[i - 1], p[i]) + (p[k + 1] ? KM(p[k], p[k + 1]) : 0);
      const after = KM(p[i - 1], p[k]) + (p[k + 1] ? KM(p[i], p[k + 1]) : 0);
      if (after + 1e-9 < before) { p.splice(i, k - i + 1, ...p.slice(i, k + 1).reverse()); better = true; }
    }
  }
  return p.slice(1, end ? -1 : undefined);
}
const PREF_FULL = p => (!p || p === 'その他' ? '' : /[都道府県]$/.test(p) ? p : p === '北海' ? '北海道' : `${p}県`);
/** 住所から場所（緯度・経度）を調べる：国土地理院の住所検索 */
async function geocode(pref, addr) {
  const a = String(addr || '').normalize('NFKC').replace(/\s+/g, '');
  if (!a) return null;
  const full = PREF_FULL(pref);
  const q = full && !a.startsWith(full) ? full + a : a;
  const res = await fetch(`https://msearch.gsi.go.jp/address-search/AddressSearch?q=${encodeURIComponent(q)}`);
  const js = await res.json();
  if (!Array.isArray(js) || !js.length) return null;
  const [lng, lat] = js[0].geometry.coordinates;
  return { lat, lng };
}
/** 店舗・処分先の場所（調べたら名簿に覚えておく） */
async function placeOf(list, x) {
  const key = `${x.pref || ''}|${x.addr || ''}`;
  if (Number.isFinite(x.lat) && x.geoKey === key) return x;
  const g = await geocode(x.pref, x.addr).catch(() => null);
  if (!g) return null;
  const y = { ...x, ...g, geoKey: key };
  S.upsert(list, y);
  return y;
}
const pt = x => `${x.lat.toFixed(6)},${x.lng.toFixed(6)}`;
/** Googleマップのナビのリンク（経由地が多いときは分ける） */
function mapLinks(rt) {
  const ps = [];
  if (rt.base?.lat) ps.push(rt.base);
  for (const id of rt.stops) { const c = byId('clients', id); if (c && Number.isFinite(c.lat)) ps.push(c); }
  const pl = rt.plant && byId('plants', rt.plant);
  if (pl && Number.isFinite(pl.lat)) ps.push(pl);
  if (rt.back && rt.base?.lat) ps.push(rt.base);
  if (ps.length < 2) return [];
  const out = [];
  for (let i = 0; i < ps.length - 1; i += 9) {
    const seg = ps.slice(i, i + 10);
    out.push(`https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=${pt(seg[0])}&destination=${pt(seg.at(-1))}${seg.length > 2 ? `&waypoints=${encodeURIComponent(seg.slice(1, -1).map(pt).join('|'))}` : ''}`);
  }
  return out;
}
function lastVisit(cid) {
  let last = '';
  for (const j of D().jobs) if (j.client === cid && j.kind !== 'deliver' && j.date > last) last = j.date;
  return last;
}
route(/^\/route$/, () => {
  const d = D(), staff = whoId(), key = runKey(dayCur, staff);
  const run = d.runs[key] || {};
  const rt0 = run.route || {};
  setHeader('ルートを作る', { back: '/day', backLabel: '日報' }); setTab('day');
  const sel = new Set(rt0.stops || []);
  const today = J.parseYmd(dayCur);
  const prefs = [...d.settings.prefs, 'その他'];
  const since = cid => { const l = lastVisit(cid); return l ? J.diffDays(J.parseYmd(l), today) : null; };
  const rows = prefs.map(p => [p, d.clients.filter(c => (prefs.includes(c.pref) ? c.pref : 'その他') === p)
    .sort((a, b) => (since(b.id) ?? 9999) - (since(a.id) ?? 9999))]).filter(g => g[1].length);
  const base = rt0.base?.addr ?? d.settings.base?.addr ?? '';
  view.innerHTML = `
    <div class="sh">${dateLong(today)}${d.staff.length > 1 ? `・${esc(staffName(staff))}` : ''}</div>
    <form id="rtf">
    <div class="group">
      ${field('出発地', `<input name="base" value="${esc(base)}" placeholder="会社の住所（例：愛知県名古屋市…）" autocomplete="off">`)}
      ${field('最後に寄る処分先', `<select name="plant">${prefGrouped(d.plants, rt0.plant ?? '', 'なし')}</select>`)}
      <label class="toggle"><span>最後は出発地に戻る</span><input type="checkbox" name="back" ${rt0.back === false ? '' : 'checked'}></label>
    </div>
    ${d.clients.length > 8 ? `<div class="group" style="margin-top:12px">${field('店舗をさがす', '<input id="rq" type="search" placeholder="店名・住所" autocomplete="off">')}</div>` : ''}
    ${rows.length ? rows.map(([p, cs]) => `
      <div class="sh"><span>${esc(p)}</span><button type="button" data-all="${esc(p)}">すべて選ぶ</button></div>
      <div class="group">${cs.map(c => { const n = since(c.id); return `
        <label class="r chkrow" data-q="${esc((c.name + (c.branch || '') + (c.addr || '')).normalize('NFKC').toLowerCase())}">
          <input type="checkbox" name="stop" value="${c.id}" data-pref="${esc(p)}" ${sel.has(c.id) ? 'checked' : ''}>
          <div class="main"><div class="t">${esc(clientName(c.id))}</div>
          <div class="s">${esc([c.addr || '住所なし', n == null ? 'まだ回収なし' : n === 0 ? '今日回収' : `前回 ${n}日前`, c.cycle].filter(Boolean).join('・'))}</div></div>
        </label>`; }).join('')}</div>`).join('') : '<p class="empty">店舗がまだありません</p>'}
    </form>
    <div class="group" style="margin-top:8px"><a class="r act" href="#/master/clients/new">店舗を名簿に追加</a></div>
    <p class="foot">前回の回収から日がたっている店舗ほど上に出ます。</p>
    <div class="pad"><button type="button" class="btn wide" id="mk">ルートを作る</button></div>
    <div id="rt-out"></div>`;
  const f = $('#rtf');
  const count = () => { const n = $$('input[name=stop]:checked', f).length; $('#mk').textContent = n ? `選んだ${n}軒でルートを作る` : 'ルートを作る'; };
  f.addEventListener('change', count); count();
  $$('[data-all]', view).forEach(b => b.onclick = () => {
    const boxes = $$(`input[name=stop][data-pref="${CSS.escape(b.dataset.all)}"]`, f);
    const on = boxes.some(x => !x.checked);
    boxes.forEach(x => { x.checked = on; }); count();
  });
  const rq = $('#rq');
  if (rq) rq.oninput = () => { const q = rq.value.normalize('NFKC').toLowerCase().trim(); $$('.chkrow', f).forEach(r => { r.hidden = q && !r.dataset.q.includes(q); }); };
  $('#mk').onclick = async () => {
    const ids = $$('input[name=stop]:checked', f).map(x => x.value);
    if (!ids.length) { toast('回る店舗を選んでください'); return; }
    const out = $('#rt-out'), btn = $('#mk');
    btn.disabled = true; btn.textContent = '場所を調べています…';
    try {
      // 出発地
      const baseAddr = f.base.value.trim();
      let basePt = null;
      if (baseAddr) {
        const cached = [d.settings.base, rt0.base].find(b => b && b.addr === baseAddr && Number.isFinite(b.lat));
        basePt = cached ? { addr: baseAddr, lat: cached.lat, lng: cached.lng } : await geocode('', baseAddr).then(g => g && { addr: baseAddr, ...g }).catch(() => null);
        if (basePt && S.isAdmin() && (!d.settings.base || d.settings.base.addr === baseAddr || !d.settings.base.addr)) S.setCompany({ settings: { ...d.settings, base: basePt } });
      }
      const places = [], missing = [];
      for (const id of ids) { const c = byId('clients', id); const p0 = c && await placeOf('clients', c); if (p0) places.push(p0); else if (c) missing.push(c); }
      const plant = f.plant.value ? await placeOf('plants', byId('plants', f.plant.value)) : null;
      const back = f.back.checked;
      const start = basePt || places[0];
      if (!start) throw new Error('住所から場所が分かりませんでした。店舗の住所を確かめてください。');
      const end = plant || (back && basePt) || null;
      const order = basePt ? orderStops(basePt, places, end) : [places[0], ...orderStops(places[0], places.slice(1), end)];
      // 距離（目安）
      const seq = [...(basePt ? [basePt] : []), ...order, ...(plant ? [plant] : []), ...(back && basePt ? [basePt] : [])];
      const legs = seq.slice(1).map((x, i) => KM(seq[i], x) * ROAD);
      const total = legs.reduce((a, b) => a + b, 0);
      const rt = { base: basePt, stops: [...order.map(x => x.id), ...missing.map(x => x.id)], plant: f.plant.value || '', back, km: Math.round(total * 10) / 10, at: new Date().toISOString() };
      const legOf = i => (basePt ? legs[i] : legs[i - 1]);
      out.innerHTML = `
        <div class="sh"><span>回る順番</span><span>合計 約${fmtNum(Math.round(total))} km</span></div>
        <div class="group">
          ${basePt ? `<div class="r stop"><span class="no">出</span><div class="main"><div class="t">出発地</div><div class="s">${esc(basePt.addr)}</div></div></div>` : ''}
          ${order.map((x, i) => `<div class="r stop"><span class="no">${i + 1}</span><div class="main"><div class="t">${esc(clientName(x.id))}</div><div class="s">${esc(x.addr || '')}</div></div>${legOf(i) != null ? `<span class="v num">${fmtNum(Math.round(legOf(i) * 10) / 10)} km</span>` : ''}</div>`).join('')}
          ${missing.map(x => `<div class="r stop"><span class="no">?</span><div class="main"><div class="t">${esc(clientName(x.id))}</div><div class="s warn-t">住所から場所が分からないため、最後に入れました</div></div></div>`).join('')}
          ${plant ? `<div class="r stop"><span class="no">搬</span><div class="main"><div class="t">${esc(plant.name)}</div><div class="s">処分先へ搬入</div></div></div>` : ''}
          ${back && basePt ? `<div class="r stop"><span class="no">帰</span><div class="main"><div class="t">出発地に戻る</div></div></div>` : ''}
        </div>
        <p class="foot">距離は地図上のまっすぐな距離から見積もった目安です（渋滞や道の形は考えていません）。</p>
        <div class="pad"><button type="button" class="btn wide" id="rsave">この順番で日報に入れる</button></div>
        <div class="group" style="margin-top:8px">${mapLinks(rt).map((u, i, all) => `<a class="r act" href="${u}" target="_blank" rel="noopener">Googleマップでナビ${all.length > 1 ? `（${i + 1}/${all.length}）` : ''}</a>`).join('')}</div>`;
      $('#rsave').onclick = () => {
        S.setRun(dayCur, staff, { ...(D().runs[key] || {}), route: rt });
        toast('日報にルートを入れました');
        go('/day');
      };
      out.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) {
      out.innerHTML = `<p class="foot warn-t">${esc(e.message || 'ルートを作れませんでした。電波のよいところでもう一度お試しください。')}</p>`;
    } finally {
      btn.disabled = false; count();
    }
  };
});

// =========================================================
// 取引先マップ
// =========================================================
let leafletP = null;
function loadLeaflet() {
  if (!leafletP) {
    const css = document.createElement('link');
    css.rel = 'stylesheet'; css.href = new URL('../css/leaflet.css', import.meta.url).href;
    document.head.append(css);
    leafletP = import('./leaflet.js');
  }
  return leafletP;
}
/** 「月2回」「週1回」「2か月に1回」などから、何日ごとかを読む */
function cycleDays(s) {
  const t = String(s || '').normalize('NFKC');
  let m;
  if ((m = t.match(/(\d+)\s*[かヶケカ]?月\s*に?\s*(\d+)\s*回/))) return 30 * m[1] / m[2];
  if ((m = t.match(/月\s*(\d+)\s*回/))) return 30 / m[1];
  if ((m = t.match(/(\d+)\s*週\s*に?\s*(\d+)\s*回/))) return 7 * m[1] / m[2];
  if ((m = t.match(/週\s*(\d+)\s*回/))) return 7 / m[1];
  if (/毎週/.test(t)) return 7;
  if (/毎月/.test(t)) return 30;
  return null;
}
const MAP_COLOR = { ok: '#23704a', due: '#e07b00', none: '#8e8e93', plant: '#6b4f2a', base: '#1f5fbf' };
function navUrl(to, from) {
  return `https://www.google.com/maps/dir/?api=1&travelmode=driving${from ? `&origin=${pt(from)}` : ''}&destination=${pt(to)}`;
}
route(/^\/map$/, async () => {
  const d = D();
  setHeader('取引先マップ', { back: '/master', backLabel: '名簿' }); setTab('master');
  view.classList.add('mapmode');
  view.innerHTML = `
    <div class="mapwrap">
      <div id="map" class="map"></div>
      <div class="map-legend">
        <span><i style="background:${MAP_COLOR.ok}"></i>店舗</span>
        <span><i style="background:${MAP_COLOR.due}"></i>そろそろ清掃</span>
        <span><i style="background:${MAP_COLOR.none}"></i>回収なし</span>
        <span><i style="background:${MAP_COLOR.plant}"></i>処分先</span>
        <span><i style="background:${MAP_COLOR.base}"></i>会社</span>
      </div>
      <div class="map-msg" id="map-msg" hidden></div>
    </div>`;
  const L = await loadLeaflet().catch(() => null);
  if (location.hash !== '#/map') return;
  if (!L) { $('#map').innerHTML = '<p class="empty">地図を読み込めませんでした。電波のよいところで開き直してください。</p>'; return; }
  const map = mapObj = L.map('map', { zoomControl: false, attributionControl: true }).setView([35.18, 136.9], 9);
  L.control.zoom({ position: 'bottomright' }).addTo(map);
  L.tileLayer('https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png', {
    maxZoom: 18, attribution: '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">地理院タイル</a>',
  }).addTo(map);
  const syncLabels = () => map.getContainer().classList.toggle('lbl-on', map.getZoom() >= 11);
  map.on('zoomend', syncLabels); syncLabels();
  map.on('popupopen', () => $('.map-legend')?.classList.add('off'));
  map.on('popupclose', () => $('.map-legend')?.classList.remove('off'));

  const today = new Date(); today.setHours(0, 0, 0, 0);
  let base = d.settings.base;
  const pts = [];
  const msg = $('#map-msg');
  const say = t => { msg.textContent = t || ''; msg.hidden = !t; };
  const pin = (x, color, label, popup, big) => {
    const m = L.circleMarker([x.lat, x.lng], { radius: big ? 10 : 8, color: '#fff', weight: 2, fillColor: color, fillOpacity: 1 }).addTo(map);
    m.bindTooltip(esc(label), { permanent: true, direction: 'right', offset: [8, 0], className: 'map-lbl' });
    m.bindPopup(popup, { maxWidth: 280, minWidth: 220, autoPanPaddingTopLeft: [10, 20], autoPanPaddingBottomRight: [10, 20] });
    pts.push([x.lat, x.lng]);
    return m;
  };
  const navBtns = x => `
    ${base && Number.isFinite(base.lat) ? `<a class="mbtn pri" href="${navUrl(x, base)}" target="_blank" rel="noopener">会社からナビ</a>` : ''}
    <a class="mbtn${base && Number.isFinite(base.lat) ? '' : ' pri'}" href="${navUrl(x)}" target="_blank" rel="noopener">今いる場所からナビ</a>`;
  const addClient = c => {
    const l = lastVisit(c.id);
    const n = l ? J.diffDays(J.parseYmd(l), today) : null;
    const cyc = cycleDays(c.cycle);
    const st = n == null ? 'none' : cyc && n >= cyc - 2 ? 'due' : 'ok';
    pin(c, MAP_COLOR[st], c.name, `
      <div class="mpop">
        <div class="mt">${esc(clientName(c.id))}</div>
        <div class="ms">${esc([c.addr, c.tel].filter(Boolean).join('・'))}</div>
        <div class="ms">${esc([c.trap && `トラップ ${c.trap}`, c.cycle && `清掃 ${c.cycle}`].filter(Boolean).join('・'))}</div>
        <div class="ms${st === 'due' ? ' due' : ''}">${n == null ? 'まだ回収なし' : `前回 ${md(l)}（${n === 0 ? '今日' : `${n}日前`}）`}${st === 'due' ? '・そろそろ清掃' : ''}</div>
        ${c.memo ? `<div class="ms">${esc(c.memo)}</div>` : ''}
        <div class="mbtns">${navBtns(c)}
          ${c.tel ? `<a class="mbtn" href="tel:${esc(c.tel.replace(/[^\d+]/g, ''))}">電話する</a>` : ''}
          <a class="mbtn" href="#/day/job/new/c/${c.id}">作業を記録</a>
          <a class="mbtn" href="#/master/clients/${c.id}">店舗の情報</a></div>
      </div>`);
  };
  const addPlant = p => pin(p, MAP_COLOR.plant, p.name, `
      <div class="mpop">
        <div class="mt">${esc(p.name)}</div>
        <div class="ms">${esc([p.addr, p.tel].filter(Boolean).join('・'))}</div>
        ${p.memo ? `<div class="ms">${esc(p.memo)}</div>` : ''}
        <div class="mbtns">${navBtns(p)}<a class="mbtn" href="#/master/plants/${p.id}">処分先の情報</a></div>
      </div>`);
  const addBase = () => base && Number.isFinite(base.lat) && pin(base, MAP_COLOR.base, '会社', `
      <div class="mpop"><div class="mt">会社（出発地）</div><div class="ms">${esc(base.addr || '')}</div></div>`, true);
  const fit = () => { if (pts.length > 1) map.fitBounds(pts, { padding: [40, 40], maxZoom: 14 }); else if (pts.length) map.setView(pts[0], 13); };

  // 会社の場所（設定の出発地）
  if (base?.addr && !Number.isFinite(base.lat)) {
    const g = await geocode('', base.addr).catch(() => null);
    if (g) { base = { addr: base.addr, ...g }; if (S.isAdmin()) S.setCompany({ settings: { ...d.settings, base } }); }
  }
  addBase();
  const todo = [];
  for (const c of d.clients) (Number.isFinite(c.lat) && c.geoKey === `${c.pref || ''}|${c.addr || ''}` ? addClient(c) : todo.push(['clients', c]));
  for (const p of d.plants) (Number.isFinite(p.lat) && p.geoKey === `${p.pref || ''}|${p.addr || ''}` ? addPlant(p) : todo.push(['plants', p]));
  fit();
  // まだ場所が分からない所を調べる
  const lost = [];
  for (let i = 0; i < todo.length; i++) {
    if (mapObj !== map) return;
    const [list, x] = todo[i];
    if (!x.addr) { lost.push(x); continue; }
    say(`場所を調べています（${i + 1}/${todo.length}）`);
    const y = await placeOf(list, x);
    if (mapObj !== map) return;
    if (y) (list === 'clients' ? addClient : addPlant)(y); else lost.push(x);
  }
  if (todo.length) fit();
  say(lost.length ? `住所から場所が分からない所：${lost.map(x => x.name).join('、')}（名簿で住所を確かめてください）` : '');
  if (!pts.length && !lost.length) say('店舗がまだありません。名簿から追加してください。');
  if (!(base && Number.isFinite(base.lat)) && S.isAdmin()) say((msg.textContent ? msg.textContent + '\n' : '') + '会社の住所を「設定」の出発地に入れると、会社からのナビが使えます。');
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
  const staff = whoId();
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
        ${S.isAdmin() ? field('運転者', `<select name="staff">${staffOpts(a0.staff)}</select>`) : `<input type="hidden" name="staff" value="${esc(a0.staff)}"><div class="r"><span class="main">運転者</span><span class="v">${esc(staffName(a0.staff))}</span></div>`}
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
    ${isNew || !S.isAdmin() ? '' : `<div class="sh"></div>${actGroup([actBtn('adel', 'この記録を削除', true)])}`}`,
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
  if ($('#adel', body)) $('#adel', body).onclick = async () => {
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
      setAtt(staff, key, null); U.closeSheet(); render();
      toast('削除しました', { label: '取り消す', fn: () => { setAtt(staff, key, old); render(); } });
    };
    f.onsubmit = async e => {
      e.preventDefault();
      const segs = await readAtt(f);
      if (!segs) return;
      setAtt(staff, key, segs.length || f.note.value ? { segs, brk: Number(num(f.brk.value)) || 0, note: f.note.value } : null);
      U.closeSheet(); render();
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
  if (t === 'clients') { const l = lastVisit(x.id); return [x.pref, x.addr, x.cycle && `清掃 ${x.cycle}`, l && `前回 ${md(l)}`].filter(Boolean).join('・'); }
  if (t === 'plants') return [x.pref, x.addr].filter(Boolean).join('・');
  if (t === 'vehicles') return [x.plate, x.memo].filter(Boolean).join('・');
  return [x.role === 'admin' ? '管理者' : 'ドライバー', x.email, x.id === S.meId() && 'あなた'].filter(Boolean).join('・');
}
function renderMaster() {
  const d = D(), t = masterTab;
  setHeader('名簿', t === 'staff' && !S.isAdmin() ? {} : { action: { label: t === 'staff' ? '招待' : '追加', href: `#/master/${t}/new` } }); setTab('master');
  const list = d[t].slice().sort((a, b) => sortJa(a.name, b.name));
  let groups;
  if (t === 'clients' || t === 'plants') {
    const prefs = [...d.settings.prefs, 'その他'];
    groups = prefs.map(p => [p, list.filter(x => (prefs.includes(x.pref) ? x.pref : 'その他') === p)]).filter(g => g[1].length);
  } else groups = [['', list]];
  view.innerHTML = `
    <div class="pad-t">${seg('mt', Object.entries(MASTER).map(([k, v]) => [k, v.label]), t)}</div>
    ${t === 'clients' || t === 'plants' ? '<div class="group" style="margin-top:12px"><a class="r nav" href="#/map"><span class="mapic" aria-hidden="true"></span><div class="main"><div class="t">取引先マップ</div><div class="s">地図で場所を見て、タップでナビ</div></div></a></div>' : ''}
    ${list.length ? groups.map(([p, xs]) => `
      <div class="sh"><span>${esc(p)}</span><span>${xs.length}件</span></div>
      <div class="group">${xs.map(x => `
        <a class="r nav" href="#/master/${t}/${x.id}"><div class="main"><div class="t">${esc(x.name)}${x.branch ? ' ' + esc(x.branch) : ''}</div><div class="s">${esc(masterSub(t, x)) || '　'}</div></div></a>`).join('')}</div>`).join('')
      : `<p class="empty">${MASTER[t].title}はまだありません</p>`}
    ${t === 'staff' && !S.isAdmin() ? '' : `<div class="group" style="margin-top:20px">${actBtn('madd', t === 'staff' ? '従業員を招待する' : `${MASTER[t].title}を追加`)}</div>`}`;
  $$('input[name=mt]', view).forEach(r => r.onchange = () => { masterTab = r.value; render(); });
  const ma = $('#madd'); if (ma) ma.onclick = () => go(`/master/${t}/new`);
}
route(/^\/master$/, renderMaster);
route(/^\/master\/staff\/new$/, async () => {
  masterTab = 'staff';
  renderMaster();
  if (!S.isAdmin()) return;
  const body = U.openSheet({
    title: '従業員を招待',
    onClose: () => backTo('/master'),
    html: `<div class="group">
        <div class="r"><span class="main">招待コード</span><span class="v strong code-v" id="ic">…</span></div>
        ${actBtn('icp', '案内文をコピー')}
      </div>
      <div class="group note" style="margin-top:20px"><p>招待する人に、次の順で進めてもらいます。</p>
        <ol><li>このアプリを開く：<br><span class="num">${esc(location.origin + location.pathname)}</span></li><li>「はじめて使う」から、自分のメールとパスワードでアカウントを作る</li><li>名前と招待コードを入れて「参加する」</li></ol></div>
      <div class="sh"></div>
      <div class="group">${actBtn('inew', 'コードを作り直す', true)}</div>
      <p class="foot">作り直すと、前のコードでは参加できなくなります（参加済みの人はそのまま使えます）。</p>`,
  });
  let code = '';
  const show = c => { code = c; $('#ic', body).textContent = c || '—'; };
  S.getInvite().then(show).catch(() => show(''));
  $('#icp', body).onclick = async () => {
    const msg = `${D().company}の業務アプリ「${APP}」に招待します。\n1. ${location.origin + location.pathname} を開く\n2.「はじめて使う」から自分のメールとパスワードでアカウントを作る\n3. 名前と招待コード「${code}」を入れて「参加する」`;
    try { await navigator.clipboard.writeText(msg); toast('コピーしました'); } catch { toast('コピーできませんでした'); }
  };
  $('#inew', body).onclick = async () => {
    if (!await confirmBox('招待コードを作り直しますか？', '作り直す')) return;
    show(await S.renewInvite());
    toast('作り直しました');
  };
});
route(/^\/master\/(clients|plants|vehicles|staff)\/(new|[\w]+)$/, (t, id) => {
  masterTab = t;
  renderMaster();
  const d = D(), isNew = id === 'new';
  if (t === 'staff' && !S.isAdmin() && id !== S.meId()) return;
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
      ${S.isAdmin() && x0.id !== S.meId() ? field('役割', `<select name="role">${opts([['driver', 'ドライバー'], ['admin', '管理者']], x0.role)}</select>`) : ''}
      ${x0.email ? `<div class="r"><span class="main">メール</span><span class="v">${esc(x0.email)}</span></div>` : ''}`,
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
      ${isNew || id === S.meId() || !S.isAdmin() ? '' : `<div class="sh"></div>${actGroup([actBtn('mdel', t === 'staff' ? '会社から外す' : '削除', true)])}
      ${inUse ? '<p class="foot">この名前を使った記録があります。削除すると、記録には「削除された」と表示されます。</p>' : ''}`}`,
  });
  const f = $('#mf', body);
  f.onsubmit = e => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(f));
    for (const k in fd) fd[k] = fd[k].trim();
    if (!fd.name) return;
    if (t === 'staff') S.updateMember(x0.id, { name: fd.name, ...(fd.role ? { role: fd.role } : {}) });
    else S.upsert(t, { ...x0, ...fd });
    U.closeSheet();
    toast(isNew ? '追加しました' : '保存しました');
  };
  const del = $('#mdel', body);
  if (del) del.onclick = async () => {
    if (!await confirmBox(t === 'staff' ? `「${x0.name}」さんを会社から外しますか？このアプリを使えなくなります（記録は残ります）。` : `「${x0.name}」を名簿から削除しますか？`, t === 'staff' ? '外す' : '削除')) return;
    if (t === 'staff') S.removeMember(x0.id); else S.remove(t, x0.id);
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
  const d = D(), st = d.settings, admin = S.isAdmin();
  view.innerHTML = `
    <div class="sh">あなた</div>
    ${S.DEMO ? `<div class="group">${field('デモで使う人', `<select id="demo-me">${D().staff.map(x => `<option value="${x.id}" ${x.id === S.meId() ? 'selected' : ''}>${esc(x.name)}（${x.role === 'admin' ? '管理者' : 'ドライバー'}）</option>`).join('')}</select>`)}</div>
    <p class="foot">管理者とドライバーを切り替えて、それぞれの画面を試せます。</p>
    <div class="sh"></div>` : ''}
    <div class="group">
      <a class="r nav" href="#/master/staff/${S.meId()}"><div class="main">名前</div><span class="v">${esc(S.me()?.name)}</span></a>
      <div class="r"><span class="main">メール</span><span class="v">${esc(S.email())}</span></div>
      <div class="r"><span class="main">役割</span><span class="v">${admin ? '管理者' : 'ドライバー'}</span></div>
    </div>
    <div class="sh">会社</div>
    <form class="group" id="sf">
      ${field('会社名', `<input name="company" value="${esc(d.company)}" ${admin ? '' : 'readonly'}>`)}
      ${field('所定労働時間', `<input name="stdHours" inputmode="decimal" value="${esc(st.stdHours)}" ${admin ? '' : 'readonly'}>`, '時間')}
      ${field('休憩', `<input name="brkDefault" inputmode="numeric" value="${esc(st.brkDefault)}" ${admin ? '' : 'readonly'}>`, '分')}
      ${field('品目と単位', `<input name="items" value="${esc(st.items.map(i => `${i.name}:${i.unit}`).join('、'))}" ${admin ? '' : 'readonly'}>`)}
      ${field('許可のある県', `<input name="prefs" value="${esc(st.prefs.join('、'))}" ${admin ? '' : 'readonly'}>`)}
      ${field('出発地', `<input name="base" value="${esc(st.base?.addr || '')}" placeholder="会社の住所（ルートの出発地）" ${admin ? '' : 'readonly'}>`)}
    </form>
    <p class="foot">${admin ? '品目は「汚泥:L、廃油:L」のように、品目名と単位を「:」でつなぎ「、」で区切ります。' : '会社の設定は管理者だけが変えられます。'}</p>
    ${admin ? `<div class="sh">管理者</div>
    <div class="group">
      <a class="r nav" href="#/master/staff/new"><div class="main">従業員を招待する</div></a>
      ${S.DEMO ? '' : '<a class="r nav" href="#/rules"><div class="main">Firebase のルール</div></a>'}
      ${actBtn('exp', 'すべての記録を書き出す（バックアップ）')}
    </div>` : ''}
    ${S.hasTrial() ? `<div class="sh">試用版の記録</div>
    <div class="group">${actBtn('trial', '試用版の記録を取り込む')}</div>
    <p class="foot">このスマホに、試用版で入れた記録が残っています。取り込むと、名簿と、あなたの記録が会社のデータに入ります。</p>` : ''}
    ${isStandalone ? '' : `<div class="sh">ホーム画面に追加</div>
    <div class="group note"><p>${isIOS
      ? 'Safari の共有ボタンから「ホーム画面に追加」を選ぶと、アプリとして使えます。'
      : 'ブラウザのメニューから「ホーム画面に追加」または「アプリをインストール」を選ぶと、アプリとして使えます。'}</p>
      ${deferredInstall ? '<button type="button" class="btn" id="install">インストール</button>' : ''}</div>`}
    <div class="sh"></div>
    ${S.DEMO ? `<div class="group">${actBtn('demo-reset', 'デモを最初に戻す', true)}</div>
    <p class="foot">${APP}　バージョン ${VERSION}<br>デモ版です。入れた記録はこのスマホの中だけに保存され、本番のデータには入りません。</p>`
    : `<div class="group"><a class="r act danger" href="#/logout">ログアウト</a></div>
    <p class="foot">${APP}　バージョン ${VERSION}<br>記録は会社のみんなで共有され、電波がないときもスマホに一時保存されます。</p>`}`;
  const dm = $('#demo-me');
  if (dm) dm.onchange = () => { S.setMe(dm.value); toast(`${S.me().name}さんにしました`); go('/home'); };
  const dr = $('#demo-reset');
  if (dr) dr.onclick = async () => {
    if (!await confirmBox('デモの記録をすべて消して、最初の状態に戻しますか？', '戻す')) return;
    await S.resetDemo(); toast('最初の状態に戻しました'); go('/home'); render();
  };
  const sf = $('#sf');
  if (admin) sf.addEventListener('change', () => {
    const fd = Object.fromEntries(new FormData(sf));
    const split = x => x.split(/[、,，\n]/).map(y => y.trim()).filter(Boolean);
    const items = split(fd.items).map(x => { const [name, unit] = x.split(/[:：]/).map(y => (y || '').trim()); return { name, unit: unit || 'L' }; }).filter(i => i.name);
    S.setCompany({
      name: fd.company.trim() || 'ハーヴェスト',
      settings: {
        ...st, stdHours: Number(num(fd.stdHours)) || 8, brkDefault: Number(num(fd.brkDefault)) || 0,
        items: items.length ? items : st.items, prefs: split(fd.prefs).length ? split(fd.prefs) : st.prefs,
        base: fd.base.trim() === (st.base?.addr || '') ? (st.base || null) : (fd.base.trim() ? { addr: fd.base.trim() } : null),
      },
    });
    toast('保存しました');
  });
  sf.onsubmit = e => { e.preventDefault(); document.activeElement.blur(); };
  const ex = $('#exp');
  if (ex) ex.onclick = () => downloadFile(`ハーヴェスト日報_${todayStr()}.json`, new Blob([JSON.stringify(S.exportAll())], { type: 'application/json' }));
  const tr = $('#trial');
  if (tr) tr.onclick = async () => {
    if (!await confirmBox('試用版の記録を会社のデータに取り込みますか？', '取り込む')) return;
    const n = await S.importTrial();
    toast(`${n}件を取り込みました`);
    render();
  };
  const ib = $('#install');
  if (ib) ib.onclick = async () => { deferredInstall.prompt(); await deferredInstall.userChoice; deferredInstall = null; render(); };
});

// ---------- 起動 ----------
S.onState(() => { who = ''; render(); });
// ほかの人の更新が届いたら、入力中でなければ画面を新しくする
S.onChange(() => {
  if (S.getState() !== 'ready' || U.sheetOpen()) return;
  const a = document.activeElement;
  if (a && view.contains(a) && /INPUT|SELECT|TEXTAREA/.test(a.tagName)) return;
  if ($('.wheel', view)) return;
  const y = scrollY;
  render();
  scrollTo(0, y);
});
let lastErr = 0;
S.onError(e => {
  if (Date.now() - lastErr < 3000) return;
  lastErr = Date.now();
  toast(e.code === 'permission-denied' ? '保存できませんでした（この操作の権限がありません）' : '保存できませんでした。電波のよいところでもう一度お試しください');
});
render();
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js');
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
