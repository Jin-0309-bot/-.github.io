import * as J from './jp.js';
import * as S from './store.js';
import * as U from './ui.js';
const toast = U.toast;

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const view = $('#view');
const titleEl = $('#title');
const backBtn = $('#back');

// ---------- 共通の小物 ----------
function confirmBox(msg, ok = '削除する') {
  return new Promise(res => {
    const d = $('#confirm');
    $('#confirm-msg').textContent = msg;
    $('#confirm-ok').textContent = ok;
    d.showModal();
    d.onclose = () => res(d.returnValue === 'ok');
  });
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('コピーしました'); }
  catch { toast('コピーできませんでした'); }
}
const num = v => {
  const n = Number(String(v).replace(/[,，\s円¥￥]/g, '').replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)));
  return Number.isFinite(n) ? n : NaN;
};
const today = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
const todayStr = () => J.ymd(new Date());
const nowHM = () => { const d = new Date(); return `${J.pad2(d.getHours())}:${J.pad2(d.getMinutes())}`; };
const toMin = hm => { if (!hm) return null; const [h, m] = hm.split(':').map(Number); return h * 60 + m; };
const fmtMin = m => (m == null ? '-' : `${Math.floor(m / 60)}:${J.pad2(Math.round(m % 60))}`);
const md = s => { const d = J.parseYmd(s); return `${d.getMonth() + 1}/${d.getDate()}(${J.WEEK[d.getDay()]})`; };
const dateLong = d => `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日（${J.WEEK[d.getDay()]}）`;
const ymKey = d => `${d.getFullYear()}-${J.pad2(d.getMonth() + 1)}`;
const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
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
function setHeader(title, back) {
  titleEl.textContent = title;
  document.title = title === '事務の道具箱' ? title : `${title}｜事務の道具箱`;
  backBtn.hidden = !back;
  backBtn.dataset.to = back || '';
}
function setTab(name) {
  $$('#tabs a').forEach(a => a.classList.toggle('on', a.dataset.tab === name));
}
const icon = name => `<svg class="ic" aria-hidden="true"><use href="#i-${name}"/></svg>`;
function monthNav(cur) {
  const [y, m] = cur.split('-').map(Number);
  return `<div class="monthnav">
    <button type="button" class="btn ghost" data-month="${ymKey(new Date(y, m - 2, 1))}" aria-label="前の月">‹</button>
    <b>${y}年${m}月</b>
    <button type="button" class="btn ghost" data-month="${ymKey(new Date(y, m, 1))}" aria-label="次の月">›</button>
  </div>`;
}

// ---------- ルーティング ----------
const routes = [];
const route = (re, fn) => routes.push([re, fn]);
function go(hash) { location.hash = hash; }
let prevHash = '';
let lastPage = '';
/** anim=true のときは画面に入るアニメーションをつける */
function render(anim = false) {
  U.closeSheet(true);
  const h = location.hash.replace(/^#/, '') || '/home';
  // 一覧の上に出すシート（/memo/xxx など）は、一覧と同じ画面として扱う
  const page = h.replace(/^\/(memo|todo|exp)\/.+$/, '/$1');
  const changed = page !== lastPage;
  lastPage = page;
  for (const [re, fn] of routes) {
    const m = h.match(re);
    if (m) {
      if (changed) window.scrollTo(0, 0);
      fn(...m.slice(1));
      if (anim && changed) U.enter(view);
      flashId = null;
      return;
    }
  }
  go('/home');
}
window.addEventListener('hashchange', e => { prevHash = new URL(e.oldURL).hash; render(true); });
backBtn.addEventListener('click', () => {
  if (backBtn.dataset.to) go(backBtn.dataset.to); else history.back();
});

// =========================================================
// ホーム
// =========================================================
function dueInfo(t) {
  if (!t.due) return { cls: '', label: '期限なし', days: Infinity };
  const n = J.diffDays(today(), J.parseYmd(t.due));
  if (n < 0) return { cls: 'over', label: `${-n}日すぎています`, days: n };
  if (n === 0) return { cls: 'today', label: '今日まで', days: 0 };
  if (n === 1) return { cls: 'soon', label: '明日まで', days: 1 };
  if (n <= 3) return { cls: 'soon', label: `あと${n}日`, days: n };
  return { cls: '', label: `あと${n}日`, days: n };
}
route(/^\/home$/, () => {
  setHeader('事務の道具箱'); setTab('home');
  const d = S.get();
  const t = today();
  const hol = J.holidayName(t);
  const w = J.toWareki(t);
  const rec = d.attend[todayStr()] || {};
  const openMemos = d.memos.filter(m => !m.done).sort((a, b) => b.at.localeCompare(a.at));
  const urgent = d.todos.filter(x => !x.done && x.due && dueInfo(x).days <= 3).sort((a, b) => a.due.localeCompare(b.due));
  const ym = ymKey(t);
  const monthTotal = d.expenses.filter(e => e.date.startsWith(ym)).reduce((s, e) => s + e.amount, 0);

  let punch;
  if (!rec.in) punch = `<button type="button" class="btn primary big" data-punch="in">${icon('in')}出勤</button>`;
  else if (!rec.out) punch = `<div class="punched">出勤 <b>${rec.in}</b></div><button type="button" class="btn accent big" data-punch="out">${icon('out')}退勤</button>`;
  else {
    const work = toMin(rec.out) - toMin(rec.in) - (rec.brk ?? 0);
    punch = `<div class="punched">出勤 <b>${rec.in}</b> ／ 退勤 <b>${rec.out}</b> ／ 実働 <b>${fmtMin(work)}</b></div>`;
  }

  view.innerHTML = `
    <section class="hero">
      <div class="date">${t.getMonth() + 1}月${t.getDate()}日<small>（${J.WEEK[t.getDay()]}）</small></div>
      <div class="sub">${t.getFullYear()}年・${w.text}${hol ? `<span class="hol">${esc(hol)}</span>` : ''}</div>
    </section>

    ${isStandalone || localStorage.getItem('jimu-hide-install') ? '' : `
    <section class="card install">
      <h2>${icon('phone')}ホーム画面に追加しよう</h2>
      <p>${/iPhone|iPad|iPod/.test(navigator.userAgent)
        ? 'Safari の下にある <b>共有ボタン（□に↑）</b> →「<b>ホーム画面に追加</b>」で、アプリのように使えます。'
        : 'ブラウザのメニュー（︙）→「<b>ホーム画面に追加</b>」または「<b>アプリをインストール</b>」で、アプリのように使えます。'}</p>
      <div class="row"><button type="button" class="btn" id="install-btn" hidden>インストール</button><button type="button" class="btn ghost" id="install-hide">閉じる</button></div>
    </section>`}

    <section class="card">
      <div class="card-h"><h2>${icon('clock')}今日の勤怠</h2><a href="#/attend" class="more">一覧</a></div>
      <div class="punch">${punch}</div>
    </section>

    <section class="card">
      <div class="card-h"><h2>${icon('phone')}未対応の伝言 <span class="badge">${openMemos.length}</span></h2><a href="#/memo/new" class="more">＋ 伝言を書く</a></div>
      ${openMemos.length ? `<ul class="mini">${openMemos.slice(0, 3).map(m => `
        <li><a href="#/memo/${m.id}"><b>${esc(m.to || '（宛先なし）')}</b> さんへ：${esc(m.fromCompany ? m.fromCompany + ' ' : '')}${esc(m.fromName)}<span class="tag">${esc(m.kind)}</span></a></li>`).join('')}</ul>
        ${openMemos.length > 3 ? `<a href="#/memo" class="more block">ほか ${openMemos.length - 3} 件</a>` : ''}` : '<p class="empty">未対応の伝言はありません</p>'}
    </section>

    <section class="card">
      <div class="card-h"><h2>${icon('flag')}近い締め切り</h2><a href="#/todo/new" class="more">＋ 追加</a></div>
      ${urgent.length ? `<ul class="mini">${urgent.slice(0, 5).map(x => { const i = dueInfo(x); return `
        <li><a href="#/todo/${x.id}"><span class="due ${i.cls}">${i.label}</span>${esc(x.title)}</a></li>`; }).join('')}</ul>` : '<p class="empty">3日以内の締め切りはありません</p>'}
    </section>

    <section class="card">
      <div class="card-h"><h2>${icon('yen')}今月の経費</h2><a href="#/exp/new" class="more">＋ 記録</a></div>
      <a class="total" href="#/exp">¥<span id="home-total">${J.yen(monthTotal)}</span><small>${d.expenses.filter(e => e.date.startsWith(ym)).length}件</small></a>
    </section>

    <section class="quick">
      <a href="#/tools/tax">${icon('calc')}消費税</a>
      <a href="#/tools/gensen">${icon('calc')}源泉徴収</a>
      <a href="#/tools/days">${icon('cal')}日数計算</a>
      <a href="#/tools/wareki">${icon('cal')}和暦</a>
    </section>
  `;

  U.countUp($('#home-total'), monthTotal, J.yen);
  $$('[data-punch]').forEach(b => b.onclick = () => {
    const key = todayStr();
    const r = { ...(S.get().attend[key] || {}) };
    if (b.dataset.punch === 'in') { r.in = nowHM(); toast(`出勤 ${r.in} を記録しました`); }
    else { r.out = nowHM(); if (r.brk == null) r.brk = S.get().settings.brkDefault; toast(`退勤 ${r.out} を記録しました。おつかれさまでした！`); }
    S.get().attend[key] = r;
    S.save();
    render();
  });
  const hide = $('#install-hide');
  if (hide) hide.onclick = () => { localStorage.setItem('jimu-hide-install', '1'); render(); };
  const ib = $('#install-btn');
  if (ib && deferredInstall) {
    ib.hidden = false;
    ib.onclick = async () => { deferredInstall.prompt(); await deferredInstall.userChoice; deferredInstall = null; render(); };
  }
});
let deferredInstall = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; if (location.hash === '' || location.hash === '#/home') render(); });

// =========================================================
// 計算ツール
// =========================================================
const TOOLS = [
  ['tax', '消費税', '税込⇔税抜、8%・10%、端数処理'],
  ['gensen', '源泉徴収', '報酬・料金の源泉税と請求額'],
  ['days', '日数・営業日', '期間の日数、N営業日後、祝日'],
  ['wareki', '和暦・年齢', '西暦⇔和暦、満年齢、早見表'],
  ['daiji', '金額の大字', '領収書用「金壱萬円也」'],
  ['percent', '割合・割引', 'N%引き、前年比、構成比'],
];
route(/^\/tools$/, () => {
  setHeader('計算'); setTab('tools');
  view.innerHTML = `<div class="grid">${TOOLS.map(([k, n, s]) => `
    <a class="tool" href="#/tools/${k}"><b>${n}</b><small>${s}</small></a>`).join('')}</div>`;
});

function bindLive(fn) {
  $$('input,select', view).forEach(e => { e.addEventListener('input', fn); e.addEventListener('change', fn); });
  fn();
}
function seg(name, opts, val) {
  return `<div class="seg" role="radiogroup">${opts.map(([v, l]) => `
    <label><input type="radio" name="${name}" value="${v}" ${String(v) === String(val) ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>`;
}
const radio = name => $(`input[name="${name}"]:checked`, view)?.value;
function resultRows(rows) {
  return rows.map(([k, v, strong]) => `<div class="rr${strong ? ' strong' : ''}"><span>${k}</span><b data-copy="${esc(String(v).replace(/[¥,−]/g, ''))}">${v}</b></div>`).join('');
}
view.addEventListener('click', e => {
  const c = e.target.closest('[data-copy]');
  if (c) copy(c.dataset.copy);
});

// 消費税
route(/^\/tools\/tax$/, () => {
  setHeader('消費税', '/tools'); setTab('tools');
  const st = S.get().settings;
  view.innerHTML = `
    <section class="card">
      <label class="field"><span>金額</span><input id="amt" inputmode="decimal" placeholder="例）10000" autocomplete="off"></label>
      <div class="field"><span>入力した金額は</span>${seg('dir', [['excl', '税抜'], ['incl', '税込']], 'excl')}</div>
      <div class="field"><span>税率</span>${seg('rate', [[10, '10%（標準）'], [8, '8%（軽減）']], 10)}</div>
      <div class="field"><span>端数処理</span>${seg('mode', [['floor', '切り捨て'], ['round', '四捨五入'], ['ceil', '切り上げ']], st.taxMode)}</div>
    </section>
    <section class="card result" id="res"></section>
    <p class="hint">結果の数字をタップするとコピーできます。</p>`;
  $('#amt').focus();
  bindLive(() => {
    const a = num($('#amt').value);
    const rate = Number(radio('rate'));
    const mode = radio('mode');
    if (mode !== st.taxMode) { st.taxMode = mode; S.save(); }
    if (!a && a !== 0 || Number.isNaN(a)) { $('#res').innerHTML = '<p class="empty">金額を入れてください</p>'; return; }
    const r = radio('dir') === 'excl' ? J.taxFromExcl(a, rate, mode) : J.taxFromIncl(a, rate, mode);
    $('#res').innerHTML = resultRows([
      ['税抜', `¥${J.yen(r.excl)}`, radio('dir') === 'incl'],
      [`消費税（${rate}%）`, `¥${J.yen(r.tax)}`],
      ['税込', `¥${J.yen(r.incl)}`, radio('dir') === 'excl'],
    ]);
  });
});

// 源泉徴収
route(/^\/tools\/gensen$/, () => {
  setHeader('源泉徴収', '/tools'); setTab('tools');
  view.innerHTML = `
    <section class="card">
      <div class="field"><span>計算のしかた</span>${seg('gm', [['gross', '報酬額から'], ['net', '手取り額から']], 'gross')}</div>
      <label class="field"><span id="amt-l">報酬額（税抜）</span><input id="amt" inputmode="decimal" placeholder="例）100000" autocomplete="off"></label>
      <label class="check"><input type="checkbox" id="ctax" checked> 消費税（10%）も請求する</label>
    </section>
    <section class="card result" id="res"></section>
    <details class="card note"><summary>計算のルール</summary>
      <p>個人へ支払う原稿料・デザイン料・講演料などの報酬・料金の場合です（復興特別所得税を含む）。</p>
      <ul><li>100万円以下の部分：<b>10.21%</b></li><li>100万円を超える部分：<b>20.42%</b></li>
      <li>請求書で消費税が分けて書かれているときは、税抜の金額にかけます。</li><li>1円未満は切り捨てます。</li></ul>
      <p>給与の源泉徴収（月額表）とは計算が違います。</p>
    </details>`;
  bindLive(() => {
    const netMode = radio('gm') === 'net';
    $('#amt-l').textContent = netMode ? '手取りにしたい額（源泉を引いた額・税抜）' : '報酬額（税抜）';
    const a = num($('#amt').value);
    if (!a || Number.isNaN(a)) { $('#res').innerHTML = '<p class="empty">金額を入れてください</p>'; return; }
    const gross = netMode ? J.grossFromNet(a) : a;
    const w = J.withholding(gross);
    const tax = $('#ctax').checked ? Math.floor(gross * 0.1) : 0;
    $('#res').innerHTML = resultRows([
      ['報酬額（税抜）', `¥${J.yen(gross)}`, netMode],
      ...(tax ? [['消費税（10%）', `¥${J.yen(tax)}`]] : []),
      ['源泉徴収税額', `−¥${J.yen(w)}`],
      ['お支払い額（振込額）', `¥${J.yen(gross + tax - w)}`, !netMode],
    ]);
  });
});

// 日数・営業日
route(/^\/tools\/days$/, () => {
  setHeader('日数・営業日', '/tools'); setTab('tools');
  const t = todayStr();
  const y = new Date().getFullYear();
  view.innerHTML = `
    <section class="card">
      <h2>2つの日付のあいだ</h2>
      <div class="two"><label class="field"><span>開始日</span><input type="date" id="d1" value="${t}"></label>
      <label class="field"><span>終了日</span><input type="date" id="d2" value="${J.ymd(J.endOfMonth(y, new Date().getMonth() + 1))}"></label></div>
      <div id="r1" class="result"></div>
    </section>
    <section class="card">
      <h2>N日後・N営業日後</h2>
      <div class="two"><label class="field"><span>基準日</span><input type="date" id="b" value="${t}"></label>
      <label class="field"><span>日数（前なら −）</span><input id="n" inputmode="numeric" value="10"></label></div>
      <div id="r2" class="result"></div>
    </section>
    <label class="check pad"><input type="checkbox" id="ye"> 年末年始（12/29〜1/3）も休みとして数える</label>
    <details class="card note"><summary>${y}年の祝日</summary><table class="tbl">${[...J.holidaysOf(y)].sort().map(([k, n]) => `<tr><td>${md(k)}</td><td>${esc(n)}</td></tr>`).join('')}</table></details>`;
  bindLive(() => {
    const opt = { yearEnd: $('#ye').checked };
    const v1 = $('#d1').value, v2 = $('#d2').value;
    if (v1 && v2) {
      const a = J.parseYmd(v1), b = J.parseYmd(v2);
      const diff = J.diffDays(a, b);
      const biz = J.countBusinessDays(a, b, opt);
      const total = Math.abs(diff) + 1;
      $('#r1').innerHTML = resultRows([
        ['日数（開始日を含めない）', `${J.yen(Math.abs(diff))}日`],
        ['日数（両方の日を含める）', `${J.yen(total)}日`, true],
        ['うち営業日（土日祝を除く）', `${biz}日`, true],
        ['うち休日', `${total - biz}日`],
        ['週にすると', `${Math.floor(total / 7)}週と${total % 7}日`],
      ]);
    }
    const bv = $('#b').value, n = parseInt(num($('#n').value), 10);
    if (bv && Number.isFinite(n)) {
      const base = J.parseYmd(bv);
      const d1 = J.addDays(base, n), d2 = J.addBusinessDays(base, n, opt);
      const lbl = d => `${dateLong(d)}${J.holidayName(d) ? `・${J.holidayName(d)}` : ''}`;
      $('#r2').innerHTML = resultRows([
        [`${Math.abs(n)}日${n < 0 ? '前' : '後'}`, lbl(d1)],
        [`${Math.abs(n)}営業日${n < 0 ? '前' : '後'}`, lbl(d2), true],
      ]);
    }
  });
});

// 和暦・年齢
route(/^\/tools\/wareki$/, () => {
  setHeader('和暦・年齢', '/tools'); setTab('tools');
  const y = new Date().getFullYear();
  const ETO = '子丑寅卯辰巳午未申酉戌亥';
  view.innerHTML = `
    <section class="card">
      <h2>西暦 → 和暦</h2>
      <label class="field"><span>西暦年</span><input id="sy" inputmode="numeric" value="${y}"></label>
      <div id="r1" class="result"></div>
    </section>
    <section class="card">
      <h2>和暦 → 西暦</h2>
      <div class="two"><label class="field"><span>元号</span><select id="era">${J.ERAS.map(e => `<option>${e.name}</option>`).join('')}</select></label>
      <label class="field"><span>年（元年は1）</span><input id="wy" inputmode="numeric" value="1"></label></div>
      <div id="r2" class="result"></div>
    </section>
    <section class="card">
      <h2>満年齢</h2>
      <div class="two"><label class="field"><span>生年月日</span><input type="date" id="bd" value="1990-04-01"></label>
      <label class="field"><span>基準日</span><input type="date" id="on" value="${todayStr()}"></label></div>
      <div id="r3" class="result"></div>
    </section>
    <details class="card note"><summary>早見表（西暦・和暦・今年の年齢）</summary>
      <table class="tbl"><tr><th>西暦</th><th>和暦</th><th>干支</th><th>今年なる年齢</th></tr>
      ${Array.from({ length: 90 }, (_, i) => y - i).map(yy => `<tr><td>${yy}</td><td>${J.warekiOfYear(yy).join('<br>')}</td><td>${ETO[((yy - 4) % 12 + 12) % 12]}</td><td>${y - yy}歳</td></tr>`).join('')}
      </table></details>`;
  bindLive(() => {
    const sy = parseInt(num($('#sy').value), 10);
    $('#r1').innerHTML = sy > 1868 && sy < 3000 ? resultRows([['和暦', J.warekiOfYear(sy).join(' ／ '), true]]) : '<p class="empty">1869〜の西暦を入れてください</p>';
    const wy = parseInt(num($('#wy').value), 10);
    $('#r2').innerHTML = wy > 0 ? resultRows([['西暦', `${J.seirekiOf($('#era').value, wy)}年`, true]]) : '';
    const bd = $('#bd').value, on = $('#on').value;
    if (bd && on) {
      const b = J.parseYmd(bd), o = J.parseYmd(on);
      const w = J.toWareki(b);
      $('#r3').innerHTML = resultRows([
        ['満年齢', `${J.ageOn(b, o)}歳`, true],
        ['生年月日（和暦）', w ? `${w.text}${b.getMonth() + 1}月${b.getDate()}日` : '-'],
      ]);
    }
  });
});

// 大字
route(/^\/tools\/daiji$/, () => {
  setHeader('金額の大字', '/tools'); setTab('tools');
  view.innerHTML = `
    <section class="card">
      <label class="field"><span>金額</span><input id="amt" inputmode="numeric" placeholder="例）123000" autocomplete="off"></label>
    </section>
    <section class="card result" id="res"></section>
    <p class="hint">領収書や小切手では、書きかえを防ぐため「壱・弐・参・拾」などの大字を使います。数字をタップするとコピーできます。</p>`;
  $('#amt').focus();
  bindLive(() => {
    const a = Math.floor(num($('#amt').value));
    if (!(a > 0) || a >= 1e16) { $('#res').innerHTML = '<p class="empty">金額を入れてください</p>'; return; }
    $('#res').innerHTML = resultRows([
      ['大字', `金${J.toDaiji(a)}円也`, true],
      ['漢数字', `金${J.toKansuji(a)}円`],
      ['数字', `金${J.yen(a)}円也`],
      ['数字（記号）', `¥${J.yen(a)}-`],
    ]);
  });
});

// 割合
route(/^\/tools\/percent$/, () => {
  setHeader('割合・割引', '/tools'); setTab('tools');
  view.innerHTML = `
    <section class="card">
      <h2>N%引き・N%増し</h2>
      <div class="two"><label class="field"><span>元の金額</span><input id="p1" inputmode="decimal" value="10000"></label>
      <label class="field"><span>%</span><input id="p2" inputmode="decimal" value="20"></label></div>
      <div id="r1" class="result"></div>
    </section>
    <section class="card">
      <h2>AはBの何%？（前年比・構成比・達成率）</h2>
      <div class="two"><label class="field"><span>A（今年・部分）</span><input id="a" inputmode="decimal" value="120"></label>
      <label class="field"><span>B（前年・全体）</span><input id="b" inputmode="decimal" value="100"></label></div>
      <div id="r2" class="result"></div>
    </section>`;
  bindLive(() => {
    const v = num($('#p1').value), p = num($('#p2').value);
    $('#r1').innerHTML = Number.isFinite(v) && Number.isFinite(p) ? resultRows([
      [`${p}%引き`, `¥${J.yen(v * (1 - p / 100))}`, true],
      ['引かれる額', `¥${J.yen(v * p / 100)}`],
      [`${p}%増し`, `¥${J.yen(v * (1 + p / 100))}`],
    ]) : '';
    const a = num($('#a').value), b = num($('#b').value);
    $('#r2').innerHTML = b ? resultRows([
      ['割合（A÷B）', `${(a / b * 100).toFixed(1)}%`, true],
      ['増減', `${a - b >= 0 ? '+' : ''}${J.yen(a - b)}（${a - b >= 0 ? '+' : ''}${((a - b) / b * 100).toFixed(1)}%）`],
    ]) : '';
  });
});

// =========================================================
// 一覧＋ボトムシートの共通部分
// =========================================================
let flashId = null; // 保存した直後の行を光らせる
/** シートを閉じたら一覧へ戻す（一覧から来たときは「戻る」で、そうでなければ置きかえで） */
function backToList(listPath) {
  if (location.hash === '#' + listPath) { render(); return; }
  if (prevHash === '#' + listPath) history.back(); else location.replace('#' + listPath);
}
function checkRadio(root, name, value) {
  const r = root.querySelector(`input[name="${name}"][value="${CSS.escape(value)}"]`);
  if (r) r.checked = true;
}
/** 消してから「元に戻す」を出す */
async function deleteWithUndo(list, id, label, rowEl, onExpire) {
  const item = S.get()[list].find(x => x.id === id);
  if (!item) return;
  await U.collapse(rowEl);
  S.remove(list, id);
  if (!U.sheetOpen()) render();
  U.toast(`${label}を削除しました`, {
    label: '元に戻す',
    fn: () => { S.get()[list].push(item); S.save(); flashId = item.id; render(); },
    expire: onExpire ? () => onExpire(item) : null,
  });
}
const flashCls = id => (flashId === id ? 'flash' : '');

// =========================================================
// 伝言
// =========================================================
const KINDS = ['折り返し電話がほしい', 'また電話します', '伝言のみ', '来客がありました', 'メールを見てほしい'];
let memoFilter = 'open';
function memoText(m) {
  const d = new Date(m.at);
  return [
    `【伝言】${m.to ? m.to + ' さんへ' : ''}`,
    `${d.getMonth() + 1}/${d.getDate()}(${J.WEEK[d.getDay()]}) ${J.pad2(d.getHours())}:${J.pad2(d.getMinutes())}`,
    `${m.fromCompany ? m.fromCompany + ' ' : ''}${m.fromName} 様より`,
    `用件：${m.kind}`,
    m.phone ? `電話：${m.phone}` : '',
    m.body ? `内容：${m.body}` : '',
    m.taker ? `受付：${m.taker}` : '',
  ].filter(Boolean).join('\n');
}
async function shareText(text) {
  if (navigator.share && isMobile) { try { await navigator.share({ text }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  copy(text);
}
function toggleMemo(id) {
  const m = S.get().memos.find(x => x.id === id);
  m.done = !m.done;
  S.save();
  toast(m.done ? '対応済にしました' : '未対応に戻しました', { label: '元に戻す', fn: () => { m.done = !m.done; S.save(); render(); } });
  return m;
}
function renderMemoList() {
  setHeader('伝言メモ'); setTab('memo');
  const all = S.get().memos.slice().sort((a, b) => b.at.localeCompare(a.at));
  const list = memoFilter === 'open' ? all.filter(m => !m.done) : all;
  view.innerHTML = `
    <div class="toolbar">${seg('mf', [['open', `未対応（${all.filter(m => !m.done).length}）`], ['all', `すべて（${all.length}）`]], memoFilter)}</div>
    ${list.length ? `<p class="hint swipe-hint">→ 右へスワイプで対応済　← 左へスワイプで削除</p>` : ''}
    ${list.length ? list.map(m => {
      const d = new Date(m.at);
      return U.swipeRow(`<article class="item memo ${m.done ? 'done' : ''}">
        <a href="#/memo/${m.id}" class="item-main">
          <div class="meta">${md(J.ymd(d))} ${J.pad2(d.getHours())}:${J.pad2(d.getMinutes())}　<span class="tag">${esc(m.kind)}</span></div>
          <div class="ttl"><b>${esc(m.to || '（宛先なし）')}</b> さんへ</div>
          <div class="from">${esc(m.fromCompany)} ${esc(m.fromName)} 様${m.body ? `：${esc(m.body)}` : ''}</div>
        </a>
        <div class="item-act">
          ${m.phone ? `<a class="btn sm ghost" href="tel:${esc(m.phone)}" aria-label="電話する">${icon('phone')}</a>` : ''}
          <button type="button" class="btn sm ghost" data-share="${m.id}" aria-label="共有">${icon('share')}</button>
        </div>
      </article>`, {
        id: m.id, cls: flashCls(m.id),
        right: { label: m.done ? '↩︎ 未対応に戻す' : '✓ 対応済', cls: 'ok' },
        left: { label: '削除', cls: 'del' },
      });
    }).join('') : `<p class="empty big">${memoFilter === 'open' ? '未対応の伝言はありません 🎉' : 'まだ伝言はありません'}</p>`}
    <a class="fab" href="#/memo/new" aria-label="伝言を書く">＋</a>`;
  $$('input[name="mf"]', view).forEach(r => r.onchange = () => { memoFilter = r.value; render(); });
  $$('[data-share]', view).forEach(b => b.onclick = () => shareText(memoText(S.get().memos.find(x => x.id === b.dataset.share))));
  U.enableSwipe(view, {
    onRight: async (id, row) => {
      const m = S.get().memos.find(x => x.id === id);
      if (memoFilter === 'open' && !m.done) await U.collapse(row);
      toggleMemo(id); render();
    },
    onLeft: (id, row) => deleteWithUndo('memos', id, '伝言', row),
  });
}
route(/^\/memo$/, renderMemoList);
route(/^\/memo\/(new|[\w]+)$/, id => {
  renderMemoList();
  const d = S.get();
  const isNew = id === 'new';
  const m = isNew ? { id: S.uid(), at: new Date().toISOString(), to: '', fromCompany: '', fromName: '', phone: '', kind: KINDS[0], body: '', taker: d.settings.name, done: false } : d.memos.find(x => x.id === id);
  if (!m) return location.replace('#/memo');
  const at = new Date(m.at);
  const body = U.openSheet({
    title: isNew ? '伝言を書く' : '伝言',
    onClose: () => backToList('/memo'),
    html: `
    <form class="form" id="f">
      <label class="field"><span>だれ宛て？</span><input name="to" value="${esc(m.to)}" placeholder="例）田中"></label>
      <div class="two">
        <label class="field"><span>相手の会社</span><input name="fromCompany" value="${esc(m.fromCompany)}" placeholder="例）山田商事"></label>
        <label class="field"><span>相手の名前 <em>必須</em></span><input name="fromName" value="${esc(m.fromName)}" placeholder="例）佐藤" required></label>
      </div>
      <label class="field"><span>電話番号</span><input name="phone" type="tel" value="${esc(m.phone)}" placeholder="例）03-1234-5678" autocomplete="off"></label>
      <div class="field"><span>用件</span><div class="chips">${KINDS.map(k => `<label><input type="radio" name="kind" value="${k}" ${k === m.kind ? 'checked' : ''}><span>${k}</span></label>`).join('')}</div></div>
      <label class="field"><span>内容・メモ</span><textarea name="body" rows="3" placeholder="例）見積書の件。15時以降なら在席とのこと">${esc(m.body)}</textarea></label>
      <div class="two">
        <label class="field"><span>受けた日時</span><input name="at" type="datetime-local" value="${J.ymd(at)}T${J.pad2(at.getHours())}:${J.pad2(at.getMinutes())}"></label>
        <label class="field"><span>受けた人</span><input name="taker" value="${esc(m.taker)}" placeholder="自分の名前" autocomplete="off"></label>
      </div>
      <div class="actions">
        ${isNew ? '' : '<button type="button" class="btn danger ghost" id="del">削除</button>'}
        ${isNew ? '' : '<button type="button" class="btn ghost" id="sh">共有</button>'}
        ${isNew ? '' : `<button type="button" class="btn ghost" id="tg">${m.done ? '未対応に戻す' : '対応済にする'}</button>`}
        <button class="btn primary">保存</button>
      </div>
    </form>`,
  });
  const f = $('#f', body);
  // 入力候補：過去の伝言から
  const past = d.memos.filter(x => x.id !== m.id);
  U.autocomplete(f.to, U.rank(past, x => x.to, x => x.at));
  const companies = U.rank(past, x => x.fromCompany, x => x.at);
  U.autocomplete(f.fromCompany, q => companies(q).map(e => ({ ...e, sub: `前回：${e.last.fromName} 様${e.last.phone ? '・' + e.last.phone : ''}` })), e => {
    if (!f.fromName.value) f.fromName.value = e.last.fromName;
    if (!f.phone.value) f.phone.value = e.last.phone || '';
  });
  const people = U.rank(past, x => (x.fromName ? `${x.fromName}\t${x.fromCompany || ''}` : ''), x => x.at);
  U.autocomplete(f.fromName, q => people(q).map(e => ({ value: e.last.fromName, sub: [e.last.fromCompany, e.last.phone].filter(Boolean).join('・'), last: e.last })), e => {
    if (!f.fromCompany.value) f.fromCompany.value = e.last.fromCompany || '';
    if (!f.phone.value) f.phone.value = e.last.phone || '';
  });
  if (isNew) setTimeout(() => f.to.focus(), 300);
  f.onsubmit = e => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(f));
    const item = { ...m, ...fd, at: fd.at ? new Date(fd.at).toISOString() : m.at };
    if (fd.taker && !d.settings.name) d.settings.name = fd.taker;
    S.upsert('memos', item);
    flashId = item.id;
    U.closeSheet();
    toast('伝言を保存しました');
  };
  if (!isNew) {
    $('#del', body).onclick = () => { U.closeSheet(); deleteWithUndo('memos', m.id, '伝言'); };
    $('#sh', body).onclick = () => shareText(memoText(m));
    $('#tg', body).onclick = () => { toggleMemo(m.id); U.closeSheet(); };
  }
});

// =========================================================
// 期限（ToDo）
// =========================================================
const TODO_CATS = ['請求書', '支払い', '申請・届出', '提出物', '連絡', 'その他'];
const REPEATS = [['', 'しない'], ['week', '毎週'], ['month', '毎月（同じ日）'], ['monthEnd', '毎月末'], ['year', '毎年']];
function nextDue(due, rep) {
  const d = J.parseYmd(due);
  if (rep === 'week') return J.ymd(J.addDays(d, 7));
  if (rep === 'monthEnd') return J.ymd(J.endOfMonth(d.getFullYear(), d.getMonth() + 2));
  if (rep === 'month') {
    const last = J.endOfMonth(d.getFullYear(), d.getMonth() + 2).getDate();
    return J.ymd(new Date(d.getFullYear(), d.getMonth() + 1, Math.min(d.getDate(), last)));
  }
  if (rep === 'year') return J.ymd(new Date(d.getFullYear() + 1, d.getMonth(), d.getDate()));
  return null;
}
function toggleTodo(id) {
  const d = S.get();
  const t = d.todos.find(x => x.id === id);
  t.done = !t.done;
  t.doneAt = t.done ? new Date().toISOString() : null;
  let spawnedId = null;
  if (t.done && t.repeat && t.due && !t.spawned) {
    t.spawned = true;
    spawnedId = S.uid();
    d.todos.push({ ...t, id: spawnedId, due: nextDue(t.due, t.repeat), done: false, doneAt: null, spawned: false });
  }
  S.save();
  const undo = () => {
    t.done = !t.done; t.doneAt = t.done ? new Date().toISOString() : null;
    if (spawnedId) { t.spawned = false; d.todos = d.todos.filter(x => x.id !== spawnedId); }
    S.save(); render();
  };
  toast(spawnedId ? `完了！次回（${md(nextDue(t.due, t.repeat))}）を登録しました` : (t.done ? '完了にしました' : '未完了に戻しました'), { label: '元に戻す', fn: undo });
}
function renderTodoList() {
  setHeader('締め切り'); setTab('todo');
  const all = S.get().todos;
  const open = all.filter(x => !x.done).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  const done = all.filter(x => x.done).sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || ''));
  const row = x => { const i = dueInfo(x); return U.swipeRow(`
    <article class="item todo ${x.done ? 'done' : ''}">
      <button type="button" class="chk" data-tg="${x.id}" aria-label="${x.done ? '未完了に戻す' : '完了にする'}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></button>
      <a href="#/todo/${x.id}" class="item-main">
        <div class="ttl">${esc(x.title)}</div>
        <div class="meta">${x.due ? `${md(x.due)}　` : ''}${x.done ? '' : `<span class="due ${i.cls}">${i.label}</span>`}<span class="tag">${esc(x.cat)}</span>${x.repeat ? `<span class="tag">${icon('repeat')}${REPEATS.find(r => r[0] === x.repeat)[1]}</span>` : ''}</div>
      </a>
    </article>`, {
      id: x.id, cls: flashCls(x.id),
      right: { label: x.done ? '↩︎ 戻す' : '✓ 完了', cls: 'ok' },
      left: { label: '削除', cls: 'del' },
    }); };
  view.innerHTML = `
    ${open.length ? `<p class="hint swipe-hint">→ 右へスワイプで完了　← 左へスワイプで削除</p>${open.map(row).join('')}` : '<p class="empty big">締め切りはありません 🎉</p>'}
    ${done.length ? `<details class="donebox"><summary>完了したもの（${done.length}）</summary>${done.slice(0, 50).map(row).join('')}
      <button type="button" class="btn ghost sm" id="clear-done">完了したものを消す</button></details>` : ''}
    <a class="fab" href="#/todo/new" aria-label="締め切りを追加">＋</a>`;
  $$('[data-tg]', view).forEach(b => b.onclick = async () => {
    const sw = b.closest('.sw');
    sw.classList.add('completing');
    await new Promise(r => setTimeout(r, U.reduceMotion() ? 0 : 380));
    if (!sw.querySelector('.done')) await U.collapse(sw);
    toggleTodo(b.dataset.tg); render();
  });
  U.enableSwipe(view, {
    onRight: async (id, row) => { await U.collapse(row); toggleTodo(id); render(); },
    onLeft: (id, row) => deleteWithUndo('todos', id, '締め切り', row),
  });
  const cd = $('#clear-done');
  if (cd) cd.onclick = async () => {
    if (await confirmBox('完了したものをすべて削除しますか？')) { S.get().todos = S.get().todos.filter(x => !x.done); S.save(); render(); }
  };
}
route(/^\/todo$/, renderTodoList);
route(/^\/todo\/(new|[\w]+)$/, id => {
  renderTodoList();
  const d = S.get();
  const isNew = id === 'new';
  const t = isNew ? { id: S.uid(), title: '', due: todayStr(), cat: TODO_CATS[0], repeat: '', memo: '', done: false } : d.todos.find(x => x.id === id);
  if (!t) return location.replace('#/todo');
  const body = U.openSheet({
    title: isNew ? '締め切りを追加' : '締め切り',
    onClose: () => backToList('/todo'),
    html: `
    <form class="form" id="f">
      <label class="field"><span>やること <em>必須</em></span><input name="title" value="${esc(t.title)}" placeholder="例）〇〇社へ請求書を送る" required></label>
      <div class="two">
        <label class="field"><span>期限</span><input name="due" type="date" value="${esc(t.due)}"></label>
        <label class="field"><span>くり返し</span><select name="repeat">${REPEATS.map(([v, l]) => `<option value="${v}" ${v === t.repeat ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      </div>
      <div class="quickdue">
        <button type="button" data-q="0">今日</button><button type="button" data-q="1">明日</button>
        <button type="button" data-q="b5">5営業日後</button><button type="button" data-q="eom">月末</button><button type="button" data-q="nm10">翌月10日</button>
      </div>
      <div class="field"><span>種類</span><div class="chips">${TODO_CATS.map(c => `<label><input type="radio" name="cat" value="${c}" ${c === t.cat ? 'checked' : ''}><span>${c}</span></label>`).join('')}</div></div>
      <label class="field"><span>メモ</span><textarea name="memo" rows="3">${esc(t.memo)}</textarea></label>
      <div class="actions">
        ${isNew ? '' : '<button type="button" class="btn danger ghost" id="del">削除</button>'}
        ${isNew ? '' : `<button type="button" class="btn ghost" id="tg">${t.done ? '未完了に戻す' : '完了にする'}</button>`}
        <button class="btn primary">保存</button>
      </div>
    </form>`,
  });
  const f = $('#f', body);
  const titles = U.rank(d.todos.filter(x => x.id !== t.id), x => x.title, x => x.due || '');
  U.autocomplete(f.title, q => titles(q).map(e => ({ ...e, sub: `${e.last.cat}${e.last.repeat ? '・' + REPEATS.find(r => r[0] === e.last.repeat)[1] : ''}` })), e => {
    checkRadio(f, 'cat', e.last.cat);
    if (e.last.repeat && !f.repeat.value) f.repeat.value = e.last.repeat;
  });
  if (isNew) setTimeout(() => f.title.focus(), 300);
  $$('[data-q]', body).forEach(b => b.onclick = () => {
    const q = b.dataset.q, now = today();
    let r;
    if (q === 'b5') r = J.addBusinessDays(now, 5);
    else if (q === 'eom') r = J.endOfMonth(now.getFullYear(), now.getMonth() + 1);
    else if (q === 'nm10') r = new Date(now.getFullYear(), now.getMonth() + 1, 10);
    else r = J.addDays(now, Number(q));
    f.due.value = J.ymd(r);
    f.due.classList.remove('pulse'); void f.due.offsetWidth; f.due.classList.add('pulse');
  });
  f.onsubmit = e => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(f));
    S.upsert('todos', { ...t, ...fd });
    flashId = t.id;
    U.closeSheet();
    toast('保存しました');
  };
  if (!isNew) {
    $('#del', body).onclick = () => { U.closeSheet(); deleteWithUndo('todos', t.id, '締め切り'); };
    $('#tg', body).onclick = () => { toggleTodo(t.id); U.closeSheet(); };
  }
});

// =========================================================
// 経費
// =========================================================
const EXP_CATS = ['旅費交通費', '消耗品費', '会議費', '接待交際費', '通信費', '新聞図書費', '事務用品費', '荷造運賃', '支払手数料', '雑費'];
const PAYS = ['現金', 'クレジットカード', '電子マネー・QR', '立替（自分のお金）', '振込'];
let expMonth = ymKey(new Date());
async function resizeImage(file, max = 1600) {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return file;
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise(r => c.toBlob(b => r(b || file), 'image/jpeg', 0.82));
}
async function fillThumbs() {
  for (const img of $$('img[data-photo]', view)) {
    const b = await S.getPhoto(img.dataset.photo).catch(() => null);
    if (b) { img.src = URL.createObjectURL(b); img.hidden = false; img.previousElementSibling?.remove(); }
  }
}
function renderExpList() {
  setHeader('経費'); setTab('exp');
  const items = S.get().expenses.filter(e => e.date.startsWith(expMonth)).sort((a, b) => b.date.localeCompare(a.date));
  const total = items.reduce((s, e) => s + e.amount, 0);
  const byCat = {};
  items.forEach(e => { byCat[e.cat] = (byCat[e.cat] || 0) + e.amount; });
  const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  const tatekae = items.filter(e => e.pay === '立替（自分のお金）').reduce((s, e) => s + e.amount, 0);
  view.innerHTML = `
    ${monthNav(expMonth)}
    <section class="card">
      <div class="total">¥<span id="exp-total">${J.yen(total)}</span><small>${items.length}件</small></div>
      ${tatekae ? `<p class="sub">うち立替（精算してもらう額）：<b>¥${J.yen(tatekae)}</b></p>` : ''}
      ${cats.length ? `<div class="bars">${cats.map(([c, v], i) => `
        <div class="bar"><span>${esc(c)}</span><i style="--w:${Math.max(2, v / cats[0][1] * 100)}%;--i:${i}"></i><b>¥${J.yen(v)}</b></div>`).join('')}</div>` : ''}
      <div class="row end"><button type="button" class="btn ghost sm" id="csv" ${items.length ? '' : 'disabled'}>${icon('down')}CSVで書き出す</button></div>
    </section>
    ${items.length ? `<p class="hint swipe-hint">→ 右へスワイプで今日の日付でコピー　← 左へスワイプで削除</p>` : ''}
    ${items.length ? items.map(e => U.swipeRow(`
      <a class="item exp" href="#/exp/${e.id}">
        ${e.photo ? `<div class="noimg skel"></div><img data-photo="${e.photo}" alt="" hidden>` : `<div class="noimg">${icon('yen')}</div>`}
        <div class="item-main"><div class="meta">${md(e.date)}　<span class="tag">${esc(e.cat)}</span></div>
        <div class="ttl">${esc(e.payee || e.memo || '（支払先なし）')}</div>${e.payee && e.memo ? `<div class="from">${esc(e.memo)}</div>` : ''}</div>
        <b class="amt">¥${J.yen(e.amount)}</b>
      </a>`, {
        id: e.id, cls: flashCls(e.id),
        right: { label: '⧉ 今日でコピー', cls: 'info' },
        left: { label: '削除', cls: 'del' },
      })).join('') : '<p class="empty big">この月の経費はありません</p>'}
    <a class="fab" href="#/exp/new" aria-label="経費を記録">＋</a>`;
  U.countUp($('#exp-total'), total, J.yen);
  $$('[data-month]', view).forEach(b => b.onclick = () => { expMonth = b.dataset.month; render(); U.enter(view); });
  $('#csv').onclick = () => {
    const rows = [['日付', '勘定科目', '支払先', '内容', '支払方法', '金額', '写真']];
    items.slice().reverse().forEach(e => rows.push([e.date.replace(/-/g, '/'), e.cat, e.payee, e.memo, e.pay, e.amount, e.photo ? 'あり' : '']));
    rows.push(['', '', '', '', '合計', total, '']);
    downloadFile(`経費_${expMonth}.csv`, csvBlob(rows));
  };
  U.enableSwipe(view, {
    onRight: id => {
      const src = S.get().expenses.find(x => x.id === id);
      const copyItem = { ...src, id: S.uid(), date: todayStr(), photo: '' };
      S.upsert('expenses', copyItem);
      expMonth = ymKey(new Date());
      flashId = copyItem.id;
      render();
      toast("今日の日付でコピーしました", { label: '元に戻す', fn: () => { S.remove('expenses', copyItem.id); render(); } });
    },
    onLeft: (id, row) => deleteWithUndo('expenses', id, '経費', row, item => { if (item.photo) S.delPhoto(item.photo); }),
  });
  fillThumbs();
}
route(/^\/exp$/, renderExpList);
route(/^\/exp\/(new|[\w]+)$/, id => {
  renderExpList();
  const d = S.get();
  const isNew = id === 'new';
  const e0 = isNew ? { id: S.uid(), date: todayStr(), amount: '', cat: EXP_CATS[0], payee: '', memo: '', pay: PAYS[0], photo: '' } : d.expenses.find(x => x.id === id);
  if (!e0) return location.replace('#/exp');
  let newPhoto = null;
  let removePhoto = false;
  const body = U.openSheet({
    title: isNew ? '経費を記録' : '経費',
    onClose: () => backToList('/exp'),
    html: `
    <form class="form" id="f">
      <label class="photo" id="ph">
        <input type="file" accept="image/*" id="file" hidden>
        <img id="pv" alt="レシートの写真" hidden>
        <span id="ph-l">${icon('camera')}レシートを撮る・選ぶ</span>
      </label>
      <button type="button" class="btn ghost sm" id="rmph" ${e0.photo ? '' : 'hidden'}>写真を外す</button>
      <div class="two">
        <label class="field"><span>日付</span><input name="date" type="date" value="${esc(e0.date)}" required></label>
        <label class="field"><span>金額（税込） <em>必須</em></span><input name="amount" inputmode="numeric" value="${esc(e0.amount)}" placeholder="例）1280" required autocomplete="off"></label>
      </div>
      <label class="field"><span>支払先</span><input name="payee" value="${esc(e0.payee)}" placeholder="例）JR東日本、文具店"></label>
      <div class="field"><span>勘定科目</span><div class="chips">${EXP_CATS.map(c => `<label><input type="radio" name="cat" value="${c}" ${c === e0.cat ? 'checked' : ''}><span>${c}</span></label>`).join('')}</div></div>
      <label class="field"><span>内容</span><input name="memo" value="${esc(e0.memo)}" placeholder="例）〇〇社訪問 新宿⇔品川"></label>
      <label class="field"><span>支払方法</span><select name="pay">${PAYS.map(p => `<option ${p === e0.pay ? 'selected' : ''}>${p}</option>`).join('')}</select></label>
      <div class="actions">
        ${isNew ? '' : '<button type="button" class="btn danger ghost" id="del">削除</button>'}
        <button class="btn primary">保存</button>
      </div>
    </form>`,
  });
  const f = $('#f', body);
  const payees = U.rank(d.expenses.filter(x => x.id !== e0.id), x => x.payee, x => x.date);
  U.autocomplete(f.payee, q => payees(q).map(e => ({ ...e, sub: `前回：${e.last.cat}・¥${J.yen(e.last.amount)}${e.last.memo ? '・' + e.last.memo : ''}` })), e => {
    checkRadio(f, 'cat', e.last.cat);
    f.pay.value = e.last.pay;
    if (!f.memo.value) f.memo.value = e.last.memo || '';
    if (!f.amount.value) f.amount.value = e.last.amount;
    toast('前回の内容を入れました。金額を確かめてください');
  });
  const pv = $('#pv', body);
  if (e0.photo) S.getPhoto(e0.photo).then(b => { if (b) { pv.src = URL.createObjectURL(b); pv.hidden = false; $('#ph-l', body).hidden = true; } });
  $('#file', body).onchange = async ev => {
    const file = ev.target.files[0];
    if (!file) return;
    newPhoto = await resizeImage(file);
    removePhoto = false;
    pv.src = URL.createObjectURL(newPhoto); pv.hidden = false; $('#ph-l', body).hidden = true; $('#rmph', body).hidden = false;
  };
  $('#rmph', body).onclick = () => { newPhoto = null; removePhoto = true; pv.hidden = true; $('#ph-l', body).hidden = false; $('#rmph', body).hidden = true; };
  f.onsubmit = async ev => {
    ev.preventDefault();
    const fd = Object.fromEntries(new FormData(f));
    const amount = Math.round(num(fd.amount));
    if (!Number.isFinite(amount)) { toast('金額を数字で入れてください'); return; }
    const item = { ...e0, ...fd, amount };
    if (newPhoto) {
      if (e0.photo) await S.delPhoto(e0.photo);
      item.photo = 'p_' + item.id + '_' + Date.now().toString(36);
      await S.putPhoto(item.photo, newPhoto);
    } else if (removePhoto && e0.photo) { await S.delPhoto(e0.photo); item.photo = ''; }
    S.upsert('expenses', item);
    expMonth = item.date.slice(0, 7);
    flashId = item.id;
    U.closeSheet();
    toast('経費を保存しました');
  };
  if (!isNew) $('#del', body).onclick = () => {
    U.closeSheet();
    deleteWithUndo('expenses', e0.id, '経費', null, item => { if (item.photo) S.delPhoto(item.photo); });
  };
});

// =========================================================
// 勤怠
// =========================================================
let attMonth = ymKey(new Date());
function workOf(r) {
  if (!r || !r.in || !r.out) return null;
  let w = toMin(r.out) - toMin(r.in);
  if (w < 0) w += 24 * 60; // 日をまたいだ場合
  return Math.max(0, w - (Number(r.brk) || 0));
}
route(/^\/attend$/, () => {
  setHeader('勤怠', '/home'); setTab('home');
  const d = S.get();
  const std = (Number(d.settings.stdHours) || 8) * 60;
  const [y, m] = attMonth.split('-').map(Number);
  const days = J.endOfMonth(y, m).getDate();
  let sumW = 0, sumO = 0, cnt = 0;
  const rows = [];
  for (let i = 1; i <= days; i++) {
    const dt = new Date(y, m - 1, i);
    const key = J.ymd(dt);
    const r = d.attend[key];
    const w = workOf(r);
    const ot = w != null ? Math.max(0, w - std) : null;
    if (w != null) { sumW += w; sumO += ot; cnt++; }
    const off = !J.isBusinessDay(dt);
    rows.push(`<tr class="${off ? 'off' : ''} ${key === todayStr() ? 'now' : ''} ${flashId === key ? 'flash' : ''}" data-day="${key}">
      <td>${i}<small>${J.WEEK[dt.getDay()]}</small></td><td>${r?.in || ''}</td><td>${r?.out || ''}</td>
      <td>${r && (r.in || r.out) ? fmtMin(Number(r.brk) || 0) : ''}</td><td>${w != null ? fmtMin(w) : ''}</td><td>${ot ? fmtMin(ot) : ''}</td></tr>`);
  }
  view.innerHTML = `
    ${monthNav(attMonth)}
    <section class="card stats">
      <div><small>出勤日数</small><b>${cnt}日</b></div>
      <div><small>実働合計</small><b>${fmtMin(sumW)}</b></div>
      <div><small>残業合計</small><b>${fmtMin(sumO)}</b></div>
    </section>
    <p class="hint">日付の行をタップすると、時刻を直せます。残業は 1日 ${d.settings.stdHours}時間 をこえた分です（設定で変更できます）。</p>
    <table class="tbl att"><thead><tr><th>日</th><th>出勤</th><th>退勤</th><th>休憩</th><th>実働</th><th>残業</th></tr></thead><tbody>${rows.join('')}</tbody></table>
    <div class="row end"><button type="button" class="btn ghost sm" id="csv">${icon('down')}CSVで書き出す</button></div>`;
  $$('[data-month]', view).forEach(b => b.onclick = () => { attMonth = b.dataset.month; render(); U.enter(view); });
  $$('tr[data-day]', view).forEach(tr => tr.onclick = () => {
    const key = tr.dataset.day;
    const r = d.attend[key] || {};
    const body = U.openSheet({
      title: dateLong(J.parseYmd(key)) + (J.holidayName(J.parseYmd(key)) ? `・${J.holidayName(J.parseYmd(key))}` : ''),
      html: `<form class="form" id="af">
        <div class="two"><label class="field"><span>出勤</span><input type="time" name="in" value="${esc(r.in || '')}"></label><label class="field"><span>退勤</span><input type="time" name="out" value="${esc(r.out || '')}"></label></div>
        <div class="quickdue"><button type="button" data-t="9:00-18:00">9:00〜18:00</button><button type="button" data-t="8:30-17:30">8:30〜17:30</button><button type="button" data-t="10:00-19:00">10:00〜19:00</button></div>
        <div class="two"><label class="field"><span>休憩（分）</span><input name="brk" inputmode="numeric" value="${esc(r.brk ?? d.settings.brkDefault)}"></label><label class="field"><span>メモ</span><input name="note" value="${esc(r.note || '')}" placeholder="例）有給、直行"></label></div>
        <div class="actions"><button type="button" class="btn danger ghost" id="aclear">消す</button><button class="btn primary">保存</button></div>
      </form>`,
    });
    const f = $('#af', body);
    $$('[data-t]', body).forEach(b => b.onclick = () => {
      const [a, z] = b.dataset.t.split('-');
      f.in.value = a.padStart(5, '0'); f.out.value = z.padStart(5, '0');
    });
    const done = () => { flashId = key; U.closeSheet(); render(); };
    $('#aclear', body).onclick = () => {
      const old = d.attend[key];
      delete d.attend[key]; S.save(); done();
      if (old) toast('この日の記録を消しました', { label: '元に戻す', fn: () => { d.attend[key] = old; S.save(); render(); } });
    };
    f.onsubmit = e => {
      e.preventDefault();
      if (!f.in.value && !f.out.value && !f.note.value) delete d.attend[key];
      else d.attend[key] = { in: f.in.value, out: f.out.value, brk: Number(num(f.brk.value)) || 0, note: f.note.value };
      S.save(); done();
      toast('保存しました');
    };
  });
  $('#csv').onclick = () => {
    const out = [['日付', '曜日', '出勤', '退勤', '休憩(分)', '実働', '残業', 'メモ']];
    for (let i = 1; i <= days; i++) {
      const dt = new Date(y, m - 1, i), key = J.ymd(dt), r = d.attend[key] || {}, w = workOf(r);
      out.push([key.replace(/-/g, '/'), J.WEEK[dt.getDay()] + (J.holidayName(dt) ? '・祝' : ''), r.in || '', r.out || '', r.in ? (r.brk ?? '') : '', w != null ? fmtMin(w) : '', w != null && w > std ? fmtMin(w - std) : '', r.note || '']);
    }
    out.push(['合計', '', '', '', '', fmtMin(sumW), fmtMin(sumO), `出勤${cnt}日`]);
    downloadFile(`勤怠_${attMonth}.csv`, csvBlob(out));
  };
});

// =========================================================
// 設定
// =========================================================
route(/^\/settings$/, () => {
  setHeader('設定', '/home'); setTab('home');
  const st = S.get().settings;
  view.innerHTML = `
    <form class="card form" id="sf">
      <h2>基本</h2>
      <label class="field"><span>自分の名前（伝言の「受けた人」に入ります）</span><input name="name" value="${esc(st.name)}" autocomplete="off"></label>
      <div class="two">
        <label class="field"><span>1日の所定労働時間</span><input name="stdHours" inputmode="decimal" value="${esc(st.stdHours)}"></label>
        <label class="field"><span>ふだんの休憩（分）</span><input name="brkDefault" inputmode="numeric" value="${esc(st.brkDefault)}"></label>
      </div>
      <div class="actions"><button class="btn primary">保存</button></div>
    </form>
    <section class="card">
      <h2>バックアップ</h2>
      <p class="sub">データはこの端末の中だけに保存されています。機種変更や念のための保存に、ファイルへ書き出してください。</p>
      <div class="row"><button type="button" class="btn" id="exp">${icon('down')}書き出す</button>
      <label class="btn ghost">${icon('up')}読み込む<input type="file" accept=".json,application/json" id="imp" hidden></label></div>
    </section>
    <section class="card">
      <h2>すべて消す</h2>
      <p class="sub">伝言・締め切り・経費・勤怠・写真をすべて削除します。元に戻せません。</p>
      <button type="button" class="btn danger" id="wipe">すべてのデータを削除</button>
    </section>
    <p class="hint center">事務の道具箱 v1.1 ／ データは外部に送信されません</p>`;
  $('#sf').onsubmit = e => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target));
    Object.assign(st, { name: fd.name, stdHours: Number(num(fd.stdHours)) || 8, brkDefault: Number(num(fd.brkDefault)) || 0 });
    S.save(); toast('設定を保存しました');
  };
  $('#exp').onclick = async () => {
    const obj = await S.exportAll();
    downloadFile(`事務の道具箱_バックアップ_${todayStr()}.json`, new Blob([JSON.stringify(obj)], { type: 'application/json' }));
  };
  $('#imp').onchange = async e => {
    const f = e.target.files[0];
    if (!f) return;
    if (!await confirmBox('今のデータを、このバックアップの内容に置きかえますか？', '読み込む')) return;
    try { await S.importAll(JSON.parse(await f.text())); toast('読み込みました'); go('/home'); }
    catch (err) { toast(err.message || '読み込めませんでした'); }
  };
  $('#wipe').onclick = async () => {
    if (await confirmBox('本当にすべてのデータを削除しますか？元に戻せません。')) { await S.wipe(); toast('削除しました'); go('/home'); }
  };
});

// ---------- 起動 ----------
render(true);
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js');
}
// 永続化をお願いする（ブラウザが勝手にデータを消さないように）
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
