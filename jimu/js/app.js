import * as J from './jp.js';
import * as S from './store.js';
import * as U from './ui.js';

const toast = U.toast;
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const view = $('#view');
const VERSION = '1.5';

// ---------- 共通 ----------
function confirmBox(msg, ok = '削除') {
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
  const n = Number(String(v).replace(/[,，\s円¥￥]/g, '').replace(/[０-９．]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)));
  return Number.isFinite(n) ? n : NaN;
};
const today = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
const todayStr = () => J.ymd(new Date());
const nowHM = () => { const d = new Date(); return `${J.pad2(d.getHours())}:${J.pad2(d.getMinutes())}`; };
const toMin = hm => { if (!hm) return null; const [h, m] = hm.split(':').map(Number); return h * 60 + m; };
const fmtMin = m => (m == null ? '' : `${Math.floor(m / 60)}:${J.pad2(Math.round(m % 60))}`);
const hm = s => (s ? s.replace(/^0(\d)/, '$1') : '');
const md = s => { const d = J.parseYmd(s); return `${d.getMonth() + 1}/${d.getDate()}(${J.WEEK[d.getDay()]})`; };
const dateLong = d => `${d.getMonth() + 1}月${d.getDate()}日（${J.WEEK[d.getDay()]}）`;
const ymKey = d => `${d.getFullYear()}-${J.pad2(d.getMonth() + 1)}`;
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
  document.title = title === '事務の道具箱' ? title : `${title}｜事務の道具箱`;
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
}
function monthNav(cur) {
  const [y, m] = cur.split('-').map(Number);
  return `<div class="monthnav">
    <button type="button" data-month="${ymKey(new Date(y, m - 2, 1))}" aria-label="前の月">‹</button>
    <b>${y}年${m}月</b>
    <button type="button" data-month="${ymKey(new Date(y, m, 1))}" aria-label="次の月">›</button>
  </div>`;
}
const opts = (list, val) => list.map(x => { const [v, l] = Array.isArray(x) ? x : [x, x]; return `<option value="${esc(v)}" ${String(v) === String(val) ? 'selected' : ''}>${esc(l)}</option>`; }).join('');
function seg(name, list, val) {
  return `<div class="seg" role="radiogroup">${list.map(([v, l]) => `
    <label><input type="radio" name="${name}" value="${v}" ${String(v) === String(val) ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>`;
}

// ---------- ルーティング ----------
const routes = [];
const route = (re, fn) => routes.push([re, fn]);
function go(hash) { location.hash = hash; }
let prevHash = '';
let lastPage = '';
function render() {
  U.closeSheet(true);
  const h = location.hash.replace(/^#/, '') || '/home';
  const page = h.replace(/^\/(memo|todo|exp)\/.+$/, '/$1'); // 一覧の上に出すシートは一覧と同じ画面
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

// =========================================================
// ホーム
// =========================================================
function dueInfo(t) {
  if (!t.due) return { warn: false, label: '', days: Infinity };
  const n = J.diffDays(today(), J.parseYmd(t.due));
  if (n < 0) return { warn: true, label: `${-n}日超過`, days: n };
  if (n === 0) return { warn: true, label: '今日', days: 0 };
  if (n === 1) return { warn: false, label: '明日', days: 1 };
  return { warn: false, label: `あと${n}日`, days: n };
}
route(/^\/home$/, () => {
  setHeader('事務の道具箱', { action: { icon: 'gear', href: '#/settings', aria: '設定' } }); setTab('home');
  const d = S.get();
  const t = today();
  const hol = J.holidayName(t);
  const day = homeDay || todayStr();
  const rec = d.attend[day] || {};
  const openMemos = d.memos.filter(m => !m.done).length;
  const urgent = d.todos.filter(x => !x.done && x.due && dueInfo(x).days <= 3).sort((a, b) => a.due.localeCompare(b.due));
  const ym = ymKey(t);
  const monthTotal = d.expenses.filter(e => e.date.startsWith(ym)).reduce((s, e) => s + e.amount, 0);

  const attStatus = r => {
    if (!segsOf(r).length) return '未記録';
    const w = workOf(r);
    return w != null ? `記録済み・実働 ${fmtMin(w)}` : '記録済み';
  };

  view.innerHTML = `
    <div class="today">
      <div class="d">${dateLong(t)}</div>
      <div class="w">${t.getFullYear()}年・${J.toWareki(t).text}${hol ? `　<span class="hol">${esc(hol)}</span>` : ''}</div>
    </div>

    <div class="sh">勤怠</div>
    <form class="group" id="att">
      ${field('日付', `<input type="date" name="day" value="${day}" required>`)}
      ${attEditor(rec, d.settings.brkDefault)}
      <div class="r"><span class="main s" id="att-st">${attStatus(rec)}</span><button class="btn" id="att-save" disabled>記録する</button></div>
    </form>
    <div class="group" style="margin-top:8px"><a class="r nav" href="#/attend"><div class="main">今月の記録</div></a></div>

    <div class="sh">一覧</div>
    <div class="group">
      <a class="r nav" href="#/memo"><div class="main">未対応の伝言</div><span class="v">${openMemos}件</span></a>
      <a class="r nav" href="#/todo"><div class="main">3日以内の締め切り</div><span class="v ${urgent.some(x => dueInfo(x).warn) ? 'warn' : ''}">${urgent.length}件</span></a>
      <a class="r nav" href="#/exp"><div class="main">今月の経費</div><span class="v num">¥${J.yen(monthTotal)}</span></a>
    </div>

    ${urgent.length ? `<div class="sh">近い締め切り</div>
    <div class="group">${urgent.slice(0, 5).map(x => { const i = dueInfo(x); return `
      <a class="r" href="#/todo/${x.id}"><div class="main t">${esc(x.title)}</div><span class="v ${i.warn ? 'warn' : ''}">${i.label}</span></a>`; }).join('')}
    </div>` : ''}`;

  // 勤怠：時刻を入れてから「記録する」で保存（ワンタップでは記録しない）
  const af = $('#att');
  const st = $('#att-st'), sv = $('#att-save');
  const dirty = () => { sv.disabled = false; st.textContent = '未保存の変更があります'; st.classList.add('warn-t'); };
  bindAttEditor(af, { now: true, onChange: dirty });
  af.day.addEventListener('change', () => { if (af.day.value) { homeDay = af.day.value; render(); } });
  af.onsubmit = async e => {
    e.preventDefault();
    const key = af.day.value;
    if (!key) return;
    const segs = await readAtt(af);
    if (!segs) return;
    const old = d.attend[key] || {};
    if (!segs.length && !old.note) delete d.attend[key];
    else d.attend[key] = { segs, brk: Number(num(af.brk.value)) || 0, note: old.note || '' };
    S.save();
    toast(`${md(key)}の勤怠を記録しました`);
    homeDay = null;
    render();
  };
});
let homeDay = null; // ホームで記録する日（ふだんは今日）
let deferredInstall = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; });

// =========================================================
// 計算
// =========================================================
const TOOLS = [
  ['tax', '消費税', '税込・税抜の計算'],
  ['gensen', '源泉徴収', '報酬・料金の源泉税と振込額'],
  ['days', '日数・営業日', '期間の日数、N営業日後'],
  ['wareki', '和暦・年齢', '西暦と和暦、満年齢'],
  ['daiji', '金額の大字', '領収書の「金壱萬円也」'],
  ['percent', '割合', '割引、前年比、構成比'],
];
route(/^\/tools$/, () => {
  setHeader('計算'); setTab('tools');
  view.innerHTML = `<div class="sh"></div><div class="group">${TOOLS.map(([k, n, s]) => `
    <a class="r nav" href="#/tools/${k}"><div class="main"><div class="t">${n}</div><div class="s">${s}</div></div></a>`).join('')}</div>`;
});
function toolHeader(title) { setHeader(title, { back: '/tools', backLabel: '計算' }); setTab('tools'); }
function bindLive(fn) {
  $$('input,select', view).forEach(e => { e.addEventListener('input', fn); e.addEventListener('change', fn); });
  fn();
}
const radio = name => $(`input[name="${name}"]:checked`, view)?.value;
function resultRows(rows) {
  return rows.map(([k, v, strong]) => `<div class="r ${strong ? 'strong' : ''}"><span class="main">${k}</span><span class="v num" data-copy="${esc(String(v).replace(/[¥,−]/g, ''))}">${v}</span></div>`).join('');
}
const blank = msg => `<div class="r"><span class="main" style="color:var(--muted)">${msg}</span></div>`;
view.addEventListener('click', e => {
  const c = e.target.closest('[data-copy]');
  if (c) copy(c.dataset.copy);
});
const field = (label, input, unit = '') => `<label class="f"><span>${label}</span>${input}${unit ? `<span class="unit">${unit}</span>` : ''}</label>`;
const timeRow = (label, name, v, now = true) => `<div class="f tp" data-tp="${name}"><span>${label}</span><input type="hidden" name="${name}" value="${esc(v || '')}"><button type="button" class="tp-btn ${v ? '' : 'empty'}" aria-label="${label}の時刻">${v ? hm(v) : '--:--'}</button>${now ? `<button type="button" class="btn sub sm" data-now="${name}">現在時刻を入力</button>` : ''}</div>`;
const segRow = (label, html) => `<div class="segrow">${label ? `<small>${label}</small>` : ''}${html}</div>`;

route(/^\/tools\/tax$/, () => {
  toolHeader('消費税');
  const st = S.get().settings;
  view.innerHTML = `
    <div class="sh"></div>
    <div class="group">
      ${field('金額', '<input id="amt" inputmode="decimal" placeholder="0" autocomplete="off">', '円')}
      ${segRow('入力した金額', seg('dir', [['excl', '税抜'], ['incl', '税込']], 'excl'))}
      ${segRow('税率', seg('rate', [[10, '10%'], [8, '8%（軽減）']], 10))}
      ${segRow('端数', seg('mode', [['floor', '切り捨て'], ['round', '四捨五入'], ['ceil', '切り上げ']], st.taxMode))}
    </div>
    <div class="sh"></div>
    <div class="group res" id="res"></div>
    <p class="foot">数字をタップするとコピーできます。</p>`;
  $('#amt').focus();
  bindLive(() => {
    const a = num($('#amt').value);
    const rate = Number(radio('rate'));
    const mode = radio('mode');
    if (mode !== st.taxMode) { st.taxMode = mode; S.save(); }
    if ($('#amt').value === '' || Number.isNaN(a)) { $('#res').innerHTML = blank('金額を入力してください'); return; }
    const r = radio('dir') === 'excl' ? J.taxFromExcl(a, rate, mode) : J.taxFromIncl(a, rate, mode);
    $('#res').innerHTML = resultRows([
      ['税抜', `¥${J.yen(r.excl)}`, radio('dir') === 'incl'],
      [`消費税 ${rate}%`, `¥${J.yen(r.tax)}`],
      ['税込', `¥${J.yen(r.incl)}`, radio('dir') === 'excl'],
    ]);
  });
});

route(/^\/tools\/gensen$/, () => {
  toolHeader('源泉徴収');
  view.innerHTML = `
    <div class="sh"></div>
    <div class="group">
      ${segRow('', seg('gm', [['gross', '報酬額から'], ['net', '手取り額から']], 'gross'))}
      ${field('<span id="amt-l">報酬額</span>', '<input id="amt" inputmode="decimal" placeholder="0" autocomplete="off">', '円')}
      <label class="toggle"><span>消費税10%も請求する</span><input type="checkbox" id="ctax" checked></label>
    </div>
    <div class="sh"></div>
    <div class="group res" id="res"></div>
    <div class="sh">計算方法</div>
    <div class="group note">
      <p>個人への原稿料・デザイン料・講演料などの報酬・料金（復興特別所得税を含む）。</p>
      <ul><li>100万円以下の部分：10.21%</li><li>100万円を超える部分：20.42%</li><li>消費税を区分して請求する場合は税抜額にかける</li><li>1円未満切り捨て</li></ul>
    </div>`;
  bindLive(() => {
    const netMode = radio('gm') === 'net';
    $('#amt-l').textContent = netMode ? '手取り額' : '報酬額';
    const a = num($('#amt').value);
    if (!a || Number.isNaN(a)) { $('#res').innerHTML = blank('金額を入力してください（税抜）'); return; }
    const gross = netMode ? J.grossFromNet(a) : a;
    const w = J.withholding(gross);
    const tax = $('#ctax').checked ? Math.floor(gross * 0.1) : 0;
    $('#res').innerHTML = resultRows([
      ['報酬額（税抜）', `¥${J.yen(gross)}`, netMode],
      ...(tax ? [['消費税', `¥${J.yen(tax)}`]] : []),
      ['源泉徴収税額', `−¥${J.yen(w)}`],
      ['振込額', `¥${J.yen(gross + tax - w)}`, !netMode],
    ]);
  });
});

route(/^\/tools\/days$/, () => {
  toolHeader('日数・営業日');
  const t = todayStr();
  const y = new Date().getFullYear();
  view.innerHTML = `
    <div class="sh">期間</div>
    <div class="group">
      ${field('開始日', `<input type="date" id="d1" value="${t}">`)}
      ${field('終了日', `<input type="date" id="d2" value="${J.ymd(J.endOfMonth(y, new Date().getMonth() + 1))}">`)}
    </div>
    <div class="sh"></div>
    <div class="group res" id="r1"></div>
    <div class="sh">日付を数える</div>
    <div class="group">
      ${field('基準日', `<input type="date" id="b" value="${t}">`)}
      ${field('日数', '<input id="n" inputmode="numeric" value="10">', '日後')}
    </div>
    <p class="foot">前の日付を出すときはマイナスで入力します。</p>
    <div class="sh"></div>
    <div class="group res" id="r2"></div>
    <div class="sh"></div>
    <div class="group"><label class="toggle"><span>年末年始（12/29〜1/3）を休日にする</span><input type="checkbox" id="ye"></label></div>
    <div class="sh"></div>
    <details class="group"><summary class="r"><span class="main">${y}年の祝日</span></summary>
      <table class="tbl">${[...J.holidaysOf(y)].sort().map(([k, n]) => `<tr><td>${md(k)}</td><td>${esc(n)}</td></tr>`).join('')}</table></details>`;
  bindLive(() => {
    const opt = { yearEnd: $('#ye').checked };
    const v1 = $('#d1').value, v2 = $('#d2').value;
    if (v1 && v2) {
      const a = J.parseYmd(v1), b = J.parseYmd(v2);
      const diff = Math.abs(J.diffDays(a, b));
      const biz = J.countBusinessDays(a, b, opt);
      const total = diff + 1;
      $('#r1').innerHTML = resultRows([
        ['両端を含む日数', `${J.yen(total)}日`, true],
        ['営業日（土日祝を除く）', `${biz}日`, true],
        ['休日', `${total - biz}日`],
        ['開始日を含まない日数', `${J.yen(diff)}日`],
      ]);
    }
    const bv = $('#b').value, n = parseInt(num($('#n').value), 10);
    if (bv && Number.isFinite(n)) {
      const base = J.parseYmd(bv);
      const d1 = J.addDays(base, n), d2 = J.addBusinessDays(base, n, opt);
      const lbl = d => `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}（${J.WEEK[d.getDay()]}）`;
      $('#r2').innerHTML = resultRows([
        [`${Math.abs(n)}日${n < 0 ? '前' : '後'}`, lbl(d1)],
        [`${Math.abs(n)}営業日${n < 0 ? '前' : '後'}`, lbl(d2), true],
      ]);
    }
  });
});

route(/^\/tools\/wareki$/, () => {
  toolHeader('和暦・年齢');
  const y = new Date().getFullYear();
  const ETO = '子丑寅卯辰巳午未申酉戌亥';
  view.innerHTML = `
    <div class="sh">西暦から和暦</div>
    <div class="group">${field('西暦', `<input id="sy" inputmode="numeric" value="${y}">`, '年')}</div>
    <div class="group res" id="r1" style="margin-top:8px"></div>
    <div class="sh">和暦から西暦</div>
    <div class="group">
      ${field('元号', `<select id="era">${opts(J.ERAS.map(e => e.name), '令和')}</select>`)}
      ${field('年', '<input id="wy" inputmode="numeric" value="1">', '年')}
    </div>
    <div class="group res" id="r2" style="margin-top:8px"></div>
    <div class="sh">満年齢</div>
    <div class="group">
      ${field('生年月日', '<input type="date" id="bd" value="1990-04-01">')}
      ${field('基準日', `<input type="date" id="on" value="${todayStr()}">`)}
    </div>
    <div class="group res" id="r3" style="margin-top:8px"></div>
    <div class="sh"></div>
    <details class="group"><summary class="r"><span class="main">早見表</span></summary>
      <table class="tbl"><tr><th>西暦</th><th>和暦</th><th>干支</th><th>${y}年の年齢</th></tr>
      ${Array.from({ length: 90 }, (_, i) => y - i).map(yy => `<tr><td>${yy}</td><td>${J.warekiOfYear(yy).join('<br>')}</td><td>${ETO[((yy - 4) % 12 + 12) % 12]}</td><td>${y - yy}</td></tr>`).join('')}
      </table></details>`;
  bindLive(() => {
    const sy = parseInt(num($('#sy').value), 10);
    $('#r1').innerHTML = sy > 1868 && sy < 3000 ? resultRows([['和暦', J.warekiOfYear(sy).join('／'), true]]) : blank('1869年以降を入力してください');
    const wy = parseInt(num($('#wy').value), 10);
    $('#r2').innerHTML = wy > 0 ? resultRows([['西暦', `${J.seirekiOf($('#era').value, wy)}年`, true]]) : blank('年を入力してください');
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

route(/^\/tools\/daiji$/, () => {
  toolHeader('金額の大字');
  view.innerHTML = `
    <div class="sh"></div>
    <div class="group">${field('金額', '<input id="amt" inputmode="numeric" placeholder="0" autocomplete="off">', '円')}</div>
    <div class="sh"></div>
    <div class="group res" id="res"></div>
    <p class="foot">領収書や小切手の金額欄では、書き換えを防ぐために大字を使います。</p>`;
  $('#amt').focus();
  bindLive(() => {
    const a = Math.floor(num($('#amt').value));
    if (!(a > 0) || a >= 1e16) { $('#res').innerHTML = blank('金額を入力してください'); return; }
    $('#res').innerHTML = resultRows([
      ['大字', `金${J.toDaiji(a)}円也`, true],
      ['漢数字', `金${J.toKansuji(a)}円`],
      ['算用数字', `¥${J.yen(a)}-`],
    ]);
  });
});

route(/^\/tools\/percent$/, () => {
  toolHeader('割合');
  view.innerHTML = `
    <div class="sh">割引・割増</div>
    <div class="group">
      ${field('金額', '<input id="p1" inputmode="decimal" value="10000">', '円')}
      ${field('割合', '<input id="p2" inputmode="decimal" value="20">', '%')}
    </div>
    <div class="group res" id="r1" style="margin-top:8px"></div>
    <div class="sh">AはBの何%か</div>
    <div class="group">
      ${field('A', '<input id="a" inputmode="decimal" value="120">')}
      ${field('B', '<input id="b" inputmode="decimal" value="100">')}
    </div>
    <div class="group res" id="r2" style="margin-top:8px"></div>`;
  bindLive(() => {
    const v = num($('#p1').value), p = num($('#p2').value);
    $('#r1').innerHTML = Number.isFinite(v) && Number.isFinite(p) ? resultRows([
      [`${p}%引き`, `¥${J.yen(v * (1 - p / 100))}`, true],
      ['差額', `¥${J.yen(v * p / 100)}`],
      [`${p}%増し`, `¥${J.yen(v * (1 + p / 100))}`],
    ]) : '';
    const a = num($('#a').value), b = num($('#b').value);
    $('#r2').innerHTML = b ? resultRows([
      ['A ÷ B', `${(a / b * 100).toFixed(1)}%`, true],
      ['増減', `${a - b >= 0 ? '+' : ''}${J.yen(a - b)}（${a - b >= 0 ? '+' : ''}${((a - b) / b * 100).toFixed(1)}%）`],
    ]) : '';
  });
});

// =========================================================
// 一覧＋シートの共通部分
// =========================================================
/** シートを閉じたら一覧へ戻す */
function backToList(listPath) {
  if (location.hash === '#' + listPath) { render(); return; }
  if (prevHash === '#' + listPath) history.back(); else location.replace('#' + listPath);
}
async function deleteWithUndo(list, id, rowEl, onExpire) {
  const item = S.get()[list].find(x => x.id === id);
  if (!item) return;
  await U.collapse(rowEl);
  S.remove(list, id);
  if (!U.sheetOpen()) render();
  toast('削除しました', {
    label: '取り消す',
    fn: () => { S.get()[list].push(item); S.save(); render(); },
    expire: onExpire ? () => onExpire(item) : null,
  });
}
const actGroup = items => `<div class="group">${items.filter(Boolean).join('')}</div>`;
const actBtn = (id, label, danger) => `<button type="button" class="r act ${danger ? 'danger' : ''}" id="${id}">${label}</button>`;

// =========================================================
// 伝言
// =========================================================
const KINDS = ['折り返し電話がほしい', 'また電話します', '伝言のみ', '来客がありました', 'メールを見てほしい'];
let memoFilter = 'open';
function memoText(m) {
  const d = new Date(m.at);
  return [
    `【伝言】${m.to ? m.to + ' さんへ' : ''}`,
    `${d.getMonth() + 1}/${d.getDate()}(${J.WEEK[d.getDay()]}) ${d.getHours()}:${J.pad2(d.getMinutes())}`,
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
  toast(m.done ? '対応済みにしました' : '未対応に戻しました', { label: '取り消す', fn: () => { m.done = !m.done; S.save(); render(); } });
}
function whenText(iso) {
  const d = new Date(iso);
  return J.ymd(d) === todayStr() ? `${d.getHours()}:${J.pad2(d.getMinutes())}` : `${d.getMonth() + 1}/${d.getDate()}`;
}
function renderMemoList() {
  setHeader('伝言', { action: { label: '追加', href: '#/memo/new' } }); setTab('memo');
  const all = S.get().memos.slice().sort((a, b) => b.at.localeCompare(a.at));
  const openN = all.filter(m => !m.done).length;
  const list = memoFilter === 'open' ? all.filter(m => !m.done) : all;
  view.innerHTML = `
    <div class="top-seg">${seg('mf', [['open', `未対応 ${openN}`], ['all', 'すべて']], memoFilter)}</div>
    <div class="sh"></div>
    ${list.length ? `<div class="group clip">${list.map(m => U.swipeRow(`
      <a class="r ${m.done ? 'done' : ''}" href="#/memo/${m.id}">
        <div class="main"><div class="t">${esc(m.to || '宛先なし')}さんへ</div>
        <div class="s">${esc([m.fromCompany, m.fromName && m.fromName + '様'].filter(Boolean).join(' '))}・${esc(m.kind)}</div></div>
        <span class="v num">${whenText(m.at)}</span>
      </a>`, {
      id: m.id,
      right: { label: m.done ? '未対応' : '対応済み', cls: 'ok' },
      left: { label: '削除', cls: 'del' },
    })).join('')}</div>` : `<p class="empty">${memoFilter === 'open' ? '未対応の伝言はありません' : '伝言はありません'}</p>`}`;
  $$('input[name="mf"]', view).forEach(r => r.onchange = () => { memoFilter = r.value; render(); });
  U.enableSwipe(view, {
    onRight: async (id, row) => {
      const m = S.get().memos.find(x => x.id === id);
      if (memoFilter === 'open' && !m.done) await U.collapse(row);
      toggleMemo(id); render();
    },
    onLeft: (id, row) => deleteWithUndo('memos', id, row),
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
  const kinds = KINDS.includes(m.kind) ? KINDS : [m.kind, ...KINDS];
  const body = U.openSheet({
    title: isNew ? '新しい伝言' : '伝言',
    save: { label: isNew ? '追加' : '保存', form: 'f' },
    onClose: () => backToList('/memo'),
    html: `
    <form id="f">
      <div class="group">
        ${field('宛先', `<input name="to" value="${esc(m.to)}" placeholder="田中">`)}
        ${field('会社', `<input name="fromCompany" value="${esc(m.fromCompany)}" placeholder="山田商事">`)}
        ${field('名前', `<input name="fromName" value="${esc(m.fromName)}" placeholder="佐藤" required>`)}
        ${field('電話番号', `<input name="phone" type="tel" value="${esc(m.phone)}" placeholder="03-1234-5678" autocomplete="off">`)}
      </div>
      <div class="sh"></div>
      <div class="group">${field('用件', `<select name="kind">${opts(kinds, m.kind)}</select>`)}</div>
      <div class="sh"></div>
      <div class="group"><label class="f col"><textarea name="body" rows="3" placeholder="内容">${esc(m.body)}</textarea></label></div>
      <div class="sh"></div>
      <div class="group">
        ${field('日時', `<input name="at" type="datetime-local" value="${J.ymd(at)}T${J.pad2(at.getHours())}:${J.pad2(at.getMinutes())}">`)}
        ${field('受けた人', `<input name="taker" value="${esc(m.taker)}" placeholder="自分の名前" autocomplete="off">`)}
      </div>
    </form>
    ${isNew ? '' : `<div class="sh"></div>${actGroup([
      m.phone ? `<a class="r act" href="tel:${esc(m.phone)}">電話をかける</a>` : '',
      actBtn('sh', '共有'),
      actBtn('tg', m.done ? '未対応に戻す' : '対応済みにする'),
    ])}<div class="sh"></div>${actGroup([actBtn('del', '削除', true)])}`}`,
  });
  const f = $('#f', body);
  const past = d.memos.filter(x => x.id !== m.id);
  U.autocomplete(f.to, U.rank(past, x => x.to, x => x.at));
  const companies = U.rank(past, x => x.fromCompany, x => x.at);
  U.autocomplete(f.fromCompany, q => companies(q).map(e => ({ ...e, sub: [e.last.fromName && e.last.fromName + '様', e.last.phone].filter(Boolean).join('・') })), e => {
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
    U.closeSheet();
    toast('保存しました');
  };
  if (!isNew) {
    $('#del', body).onclick = () => { U.closeSheet(); deleteWithUndo('memos', m.id); };
    $('#sh', body).onclick = () => shareText(memoText(m));
    $('#tg', body).onclick = () => { toggleMemo(m.id); U.closeSheet(); };
  }
});

// =========================================================
// 締め切り
// =========================================================
const TODO_CATS = ['請求書', '支払い', '申請・届出', '提出物', '連絡', 'その他'];
const REPEATS = [['', 'なし'], ['week', '毎週'], ['month', '毎月（同じ日）'], ['monthEnd', '毎月末'], ['year', '毎年']];
const repeatLabel = v => (REPEATS.find(r => r[0] === v) || ['', ''])[1];
let showDone = false;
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
  toast(spawnedId ? `完了。次回は${md(nextDue(t.due, t.repeat))}` : (t.done ? '完了しました' : '未完了に戻しました'), { label: '取り消す', fn: undo });
}
function renderTodoList() {
  setHeader('締め切り', { action: { label: '追加', href: '#/todo/new' } }); setTab('todo');
  const all = S.get().todos;
  const open = all.filter(x => !x.done).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  const done = all.filter(x => x.done).sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || ''));
  const row = x => {
    const i = dueInfo(x);
    const sub = [x.due && md(x.due), x.cat, x.repeat && repeatLabel(x.repeat).replace(/（.*）/, '')].filter(Boolean).join('・');
    return U.swipeRow(`
      <div class="r ${x.done ? 'done' : ''}">
        <button type="button" class="chk" data-tg="${x.id}" aria-label="${x.done ? '未完了に戻す' : '完了'}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></button>
        <a href="#/todo/${x.id}" class="main"><div class="t">${esc(x.title)}</div><div class="s">${esc(sub)}</div></a>
        ${x.done ? '' : `<span class="v ${i.warn ? 'warn' : ''}">${i.label}</span>`}
      </div>`, {
      id: x.id,
      right: { label: x.done ? '戻す' : '完了', cls: 'ok' },
      left: { label: '削除', cls: 'del' },
    });
  };
  view.innerHTML = `
    <div class="sh"></div>
    ${open.length ? `<div class="group clip">${open.map(row).join('')}</div>` : '<p class="empty">締め切りはありません</p>'}
    ${done.length ? `<div class="sh"><span>完了 ${done.length}件</span><span>${showDone ? '<button type="button" id="clear-done">すべて削除</button>　' : ''}<button type="button" id="show-done">${showDone ? '隠す' : '表示'}</button></span></div>
      ${showDone ? `<div class="group clip">${done.slice(0, 100).map(row).join('')}</div>` : ''}` : ''}`;
  $$('[data-tg]', view).forEach(b => b.onclick = async () => {
    const sw = b.closest('.sw');
    sw.classList.add('completing');
    await new Promise(r => setTimeout(r, 250));
    if (!sw.querySelector('.done')) await U.collapse(sw);
    toggleTodo(b.dataset.tg); render();
  });
  U.enableSwipe(view, {
    onRight: async (id, row) => { await U.collapse(row); toggleTodo(id); render(); },
    onLeft: (id, row) => deleteWithUndo('todos', id, row),
  });
  const sd = $('#show-done');
  if (sd) sd.onclick = () => { showDone = !showDone; render(); };
  const cd = $('#clear-done');
  if (cd) cd.onclick = async () => {
    if (await confirmBox(`完了した${done.length}件を削除しますか？`)) { S.get().todos = S.get().todos.filter(x => !x.done); S.save(); render(); }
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
    title: isNew ? '新しい締め切り' : '締め切り',
    save: { label: isNew ? '追加' : '保存', form: 'f' },
    onClose: () => backToList('/todo'),
    html: `
    <form id="f">
      <div class="group">${field('件名', `<input name="title" value="${esc(t.title)}" placeholder="請求書を送る" required>`)}</div>
      <div class="sh"></div>
      <div class="group">
        ${field('期限', `<input name="due" type="date" value="${esc(t.due)}">`)}
        <div class="qd"><button type="button" data-q="0">今日</button><button type="button" data-q="1">明日</button><button type="button" data-q="b5">5営業日後</button><button type="button" data-q="eom">月末</button><button type="button" data-q="nm10">翌月10日</button></div>
        ${field('繰り返し', `<select name="repeat">${opts(REPEATS, t.repeat)}</select>`)}
        ${field('種類', `<select name="cat">${opts(TODO_CATS.includes(t.cat) ? TODO_CATS : [t.cat, ...TODO_CATS], t.cat)}</select>`)}
      </div>
      <div class="sh"></div>
      <div class="group"><label class="f col"><textarea name="memo" rows="3" placeholder="メモ">${esc(t.memo)}</textarea></label></div>
    </form>
    ${isNew ? '' : `<div class="sh"></div>${actGroup([actBtn('tg', t.done ? '未完了に戻す' : '完了にする')])}<div class="sh"></div>${actGroup([actBtn('del', '削除', true)])}`}`,
  });
  const f = $('#f', body);
  const titles = U.rank(d.todos.filter(x => x.id !== t.id), x => x.title, x => x.due || '');
  U.autocomplete(f.title, q => titles(q).map(e => ({ ...e, sub: [e.last.cat, e.last.repeat && repeatLabel(e.last.repeat)].filter(Boolean).join('・') })), e => {
    f.cat.value = e.last.cat;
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
  });
  f.onsubmit = e => {
    e.preventDefault();
    S.upsert('todos', { ...t, ...Object.fromEntries(new FormData(f)) });
    U.closeSheet();
    toast('保存しました');
  };
  if (!isNew) {
    $('#del', body).onclick = () => { U.closeSheet(); deleteWithUndo('todos', t.id); };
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
    if (b) img.src = URL.createObjectURL(b);
  }
}
function renderExpList() {
  setHeader('経費', { action: { label: '追加', href: '#/exp/new' } }); setTab('exp');
  const items = S.get().expenses.filter(e => e.date.startsWith(expMonth)).sort((a, b) => b.date.localeCompare(a.date));
  const total = items.reduce((s, e) => s + e.amount, 0);
  const byCat = {};
  items.forEach(e => { byCat[e.cat] = (byCat[e.cat] || 0) + e.amount; });
  const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  const tatekae = items.filter(e => e.pay === '立替（自分のお金）').reduce((s, e) => s + e.amount, 0);
  view.innerHTML = `
    ${monthNav(expMonth)}
    <div class="sh"></div>
    <div class="group">
      <div class="r total-r"><span class="main">合計（${items.length}件）</span><span class="v num">¥${J.yen(total)}</span></div>
      ${cats.map(([c, v]) => `<div class="r"><span class="main">${esc(c)}</span><span class="v num">¥${J.yen(v)}</span></div>`).join('')}
      ${tatekae ? `<div class="r"><span class="main">うち立替</span><span class="v num">¥${J.yen(tatekae)}</span></div>` : ''}
    </div>
    ${items.length ? `<div class="sh"><span>明細</span><button type="button" id="csv">CSVで書き出す</button></div>
    <div class="group clip">${items.map(e => U.swipeRow(`
      <a class="r" href="#/exp/${e.id}">
        ${e.photo ? `<img class="thumb" data-photo="${e.photo}" alt="">` : ''}
        <div class="main"><div class="t">${esc(e.payee || e.memo || e.cat)}</div>
        <div class="s">${esc([md(e.date), e.cat, e.payee && e.memo].filter(Boolean).join('・'))}</div></div>
        <span class="v strong num">¥${J.yen(e.amount)}</span>
      </a>`, {
      id: e.id,
      right: { label: '今日の日付でコピー', cls: 'info' },
      left: { label: '削除', cls: 'del' },
    })).join('')}</div>` : '<p class="empty">この月の経費はありません</p>'}`;
  $$('[data-month]', view).forEach(b => b.onclick = () => { expMonth = b.dataset.month; render(); });
  const csv = $('#csv');
  if (csv) csv.onclick = () => {
    const rows = [['日付', '勘定科目', '支払先', '内容', '支払方法', '金額', '写真']];
    items.slice().reverse().forEach(e => rows.push([e.date.replace(/-/g, '/'), e.cat, e.payee, e.memo, e.pay, e.amount, e.photo ? 'あり' : '']));
    rows.push(['', '', '', '', '合計', total, '']);
    downloadFile(`経費_${expMonth}.csv`, csvBlob(rows));
  };
  U.enableSwipe(view, {
    onRight: id => {
      const src = S.get().expenses.find(x => x.id === id);
      const c = { ...src, id: S.uid(), date: todayStr(), photo: '' };
      S.upsert('expenses', c);
      expMonth = ymKey(new Date());
      render();
      toast('今日の日付でコピーしました', { label: '取り消す', fn: () => { S.remove('expenses', c.id); render(); } });
    },
    onLeft: (id, row) => deleteWithUndo('expenses', id, row, item => { if (item.photo) S.delPhoto(item.photo); }),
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
    title: isNew ? '新しい経費' : '経費',
    save: { label: isNew ? '追加' : '保存', form: 'f' },
    onClose: () => backToList('/exp'),
    html: `
    <div class="photo-box" id="pbox" hidden><img id="pv" alt="レシートの写真"></div>
    <form id="f">
      <div class="group">
        ${field('日付', `<input name="date" type="date" value="${esc(e0.date)}" required>`)}
        ${field('金額', `<input name="amount" inputmode="numeric" value="${esc(e0.amount)}" placeholder="0" required autocomplete="off">`, '円')}
        ${field('支払先', `<input name="payee" value="${esc(e0.payee)}" placeholder="JR東日本">`)}
        ${field('勘定科目', `<select name="cat">${opts(EXP_CATS.includes(e0.cat) ? EXP_CATS : [e0.cat, ...EXP_CATS], e0.cat)}</select>`)}
        ${field('内容', `<input name="memo" value="${esc(e0.memo)}" placeholder="新宿⇔品川">`)}
        ${field('支払方法', `<select name="pay">${opts(PAYS, e0.pay)}</select>`)}
      </div>
    </form>
    <div class="sh"></div>
    <div class="group">
      <label class="r act" style="cursor:pointer"><span id="ph-l">${e0.photo ? '写真を変更' : 'レシートを撮影・選択'}</span><input type="file" accept="image/*" id="file" hidden></label>
      <button type="button" class="r act danger" id="rmph" ${e0.photo ? '' : 'hidden'}>写真を削除</button>
    </div>
    ${isNew ? '' : `<div class="sh"></div>${actGroup([actBtn('del', 'この経費を削除', true)])}`}`,
  });
  const f = $('#f', body);
  const payees = U.rank(d.expenses.filter(x => x.id !== e0.id), x => x.payee, x => x.date);
  U.autocomplete(f.payee, q => payees(q).map(e => ({ ...e, sub: [e.last.cat, `¥${J.yen(e.last.amount)}`, e.last.memo].filter(Boolean).join('・') })), e => {
    f.cat.value = e.last.cat;
    f.pay.value = e.last.pay;
    if (!f.memo.value) f.memo.value = e.last.memo || '';
    if (!f.amount.value) f.amount.value = e.last.amount;
  });
  const pv = $('#pv', body), pbox = $('#pbox', body);
  const showPhoto = blob => { pv.src = URL.createObjectURL(blob); pbox.hidden = false; $('#ph-l', body).textContent = '写真を変更'; $('#rmph', body).hidden = false; };
  if (e0.photo) S.getPhoto(e0.photo).then(b => { if (b) showPhoto(b); });
  $('#file', body).onchange = async ev => {
    const file = ev.target.files[0];
    if (!file) return;
    newPhoto = await resizeImage(file);
    removePhoto = false;
    showPhoto(newPhoto);
  };
  $('#rmph', body).onclick = () => {
    newPhoto = null; removePhoto = true;
    pbox.hidden = true; $('#rmph', body).hidden = true; $('#ph-l', body).textContent = 'レシートを撮影・選択';
  };
  f.onsubmit = async ev => {
    ev.preventDefault();
    const fd = Object.fromEntries(new FormData(f));
    const amount = Math.round(num(fd.amount));
    if (!Number.isFinite(amount)) { toast('金額を数字で入力してください'); return; }
    const item = { ...e0, ...fd, amount };
    if (newPhoto) {
      if (e0.photo) await S.delPhoto(e0.photo);
      item.photo = 'p_' + item.id + '_' + Date.now().toString(36);
      await S.putPhoto(item.photo, newPhoto);
    } else if (removePhoto && e0.photo) { await S.delPhoto(e0.photo); item.photo = ''; }
    S.upsert('expenses', item);
    expMonth = item.date.slice(0, 7);
    U.closeSheet();
    toast('保存しました');
  };
  if (!isNew) $('#del', body).onclick = () => {
    U.closeSheet();
    deleteWithUndo('expenses', e0.id, null, item => { if (item.photo) S.delPhoto(item.photo); });
  };
});

// =========================================================
// 勤怠
// =========================================================
let attMonth = ymKey(new Date());
/** 1日の勤務（何回でも）。昔の {in, out} 形式も読む */
function segsOf(r) {
  if (!r) return [];
  if (Array.isArray(r.segs)) return r.segs;
  return r.in || r.out ? [{ in: r.in || '', out: r.out || '' }] : [];
}
// 時間軸の位置（分）。4時より前に始まる勤務は「翌日の深夜」とみなす
const LATE = 4 * 60;
function spanOf(sg) {
  if (!sg.in) return null;
  let a = toMin(sg.in);
  if (a < LATE) a += 1440;
  if (!sg.out) return { a, b: null };
  let dur = toMin(sg.out) - toMin(sg.in);
  if (dur < 0) dur += 1440; // 日をまたいだ場合
  return { a, b: a + dur };
}
const spansOf = segs => segs.map(spanOf).filter(Boolean).sort((p, q) => p.a - q.a);
/** 実働・休憩（あいだの時間＋ほかの休憩） */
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

// ---- 帯グラフ（シフト表のような横棒） ----
function axisOf(spans) {
  let lo = 9 * 60, hi = 18 * 60;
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

// ---- 入力（出勤・退勤を何回でも） ----
function segsHTML(segs, now) {
  const many = segs.length > 1;
  return segs.map((x, i) => `${many ? `<div class="r seghd"><span class="main">${i + 1}回目</span><button type="button" class="lnk" data-del="${i}">削除</button></div>` : ''}
    ${timeRow('出勤', 'in' + i, x.in, now)}
    ${timeRow('退勤', 'out' + i, x.out, now)}`).join('');
}
function attEditor(r, brkDefault) {
  const segs = segsOf(r).map(x => ({ ...x }));
  if (!segs.length) segs.push({ in: '', out: '' });
  return `<div class="segs">${segsHTML(segs, false)}</div>
    <button type="button" class="r act addseg" data-add>勤務を追加（休憩をはさむとき）</button>
    <label class="f"><span data-brk-label>${segs.length > 1 ? 'ほかの休憩' : '休憩'}</span><input name="brk" inputmode="numeric" value="${esc(r && r.brk != null ? r.brk : (segs.length > 1 ? 0 : brkDefault))}"><span class="unit">分</span></label>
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
  const draw = segs => {
    box.innerHTML = segsHTML(segs, now);
    $('[data-brk-label]', f).textContent = segs.length > 1 ? 'ほかの休憩' : '休憩';
    U.enableTimePickers(f);
    $$('[data-del]', box).forEach(b => b.onclick = () => {
      const cur = readSegs(f);
      cur.splice(Number(b.dataset.del), 1);
      draw(cur); preview(); onChange && onChange();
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
  if (!now) $$('[data-now]', f).forEach(b => b.remove());
  $('[data-add]', f).onclick = () => {
    const cur = readSegs(f);
    cur.push({ in: '', out: '' });
    if (!brkTouched && cur.length === 2) f.brk.value = 0; // あいだの時間が休憩になる
    draw(cur); preview(); onChange && onChange();
    const last = $$('[data-tp]', box).at(-2);
    last && last.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  f.addEventListener('input', e => {
    if (e.target.name === 'brk') brkTouched = true;
    if (e.target.name === 'day' || e.target.name === 'note') return onChange && onChange();
    preview(); onChange && onChange();
  });
  preview();
}
/** フォームから勤務を読み、確認してから返す（やめたら null） */
async function readAtt(f) {
  const segs = readSegs(f).filter(x => x.in || x.out);
  const night = segs.find(x => x.in && x.out && toMin(x.out) < toMin(x.in));
  if (night && !await confirmBox(`退勤（${hm(night.out)}）が出勤（${hm(night.in)}）より前です。日をまたいだ勤務として記録しますか？`, '記録する')) return null;
  const sp = spansOf(segs).filter(x => x.b != null);
  if (sp.some((x, i) => i && x.a < sp[i - 1].b)) { toast('勤務の時間が重なっています'); return null; }
  return segs.sort((p, q) => (spanOf(p)?.a ?? 9e9) - (spanOf(q)?.a ?? 9e9));
}
route(/^\/attend$/, () => {
  setHeader('勤怠', { back: '/home', backLabel: 'ホーム' }); setTab('home');
  const d = S.get();
  const std = (Number(d.settings.stdHours) || 8) * 60;
  const [y, m] = attMonth.split('-').map(Number);
  const days = J.endOfMonth(y, m).getDate();
  let sumW = 0, sumO = 0, cnt = 0;
  const list = [];
  for (let i = 1; i <= days; i++) {
    const dt = new Date(y, m - 1, i), key = J.ymd(dt), r = d.attend[key];
    const segs = segsOf(r), w = workOf(r), ot = w != null ? Math.max(0, w - std) : 0;
    if (w != null) { sumW += w; sumO += ot; cnt++; }
    list.push({ i, dt, key, r, segs, w, ot });
  }
  const ax = axisOf(list.flatMap(x => spansOf(x.segs)));
  const rows = list.map(({ i, dt, key, r, segs, w, ot }) => `
    <button type="button" class="al-r ${J.isBusinessDay(dt) ? '' : 'off'} ${key === todayStr() ? 'now' : ''}" data-day="${key}">
      <span class="al-d">${i}<small>${J.WEEK[dt.getDay()]}</small></span>
      <span class="al-t">${segs.length ? rangeText(segs).join('<br>') : r?.note ? `<span class="al-n">${esc(r.note)}</span>` : ''}</span>
      ${barHTML(segs, ax)}
      <span class="al-w">${fmtMin(w)}${ot ? `<small>+${fmtMin(ot)}</small>` : ''}</span>
    </button>`);
  view.innerHTML = `
    ${monthNav(attMonth)}
    <div class="sh"></div>
    <div class="group stats">
      <div><small>出勤</small><b>${cnt}日</b></div>
      <div><small>実働</small><b>${fmtMin(sumW) || '0:00'}</b></div>
      <div><small>残業</small><b>${fmtMin(sumO) || '0:00'}</b></div>
    </div>
    <div class="sh"><span>日別</span><button type="button" id="csv">CSVで書き出す</button></div>
    <div class="group clip attl">
      <div class="al-h"><span>日</span><span>時刻</span>${axisHTML(ax)}<span>実働</span></div>
      ${rows.join('')}
    </div>
    <p class="foot">行をタップすると修正できます。休憩をはさんで何回でも記録できます。実働の下の＋は残業（1日${d.settings.stdHours}時間を超えた分）です。</p>`;
  $$('[data-month]', view).forEach(b => b.onclick = () => { attMonth = b.dataset.month; render(); });
  $$('.al-r', view).forEach(row => row.onclick = () => {
    const key = row.dataset.day;
    const r = d.attend[key] || {};
    const dt = J.parseYmd(key);
    const body = U.openSheet({
      title: dateLong(dt),
      save: { label: '保存', form: 'af' },
      html: `<form id="af">
        <div class="group">
          <div class="qd"><button type="button" data-t="09:00-18:00">9:00–18:00</button><button type="button" data-t="08:30-17:30">8:30–17:30</button><button type="button" data-t="10:00-19:00">10:00–19:00</button></div>
          ${attEditor(r, d.settings.brkDefault)}
          ${field('メモ', `<input name="note" value="${esc(r.note || '')}" placeholder="有給、直行など">`)}
        </div>
      </form>
      ${d.attend[key] ? `<div class="sh"></div>${actGroup([actBtn('aclear', 'この日の記録を削除', true)])}` : ''}`,
    });
    const f = $('#af', body);
    bindAttEditor(f, { now: key === todayStr() });
    $$('[data-t]', body).forEach(b => b.onclick = () => { const [a, z] = b.dataset.t.split('-'); U.setTime(f, 'in0', a); U.setTime(f, 'out0', z); });
    const ac = $('#aclear', body);
    if (ac) ac.onclick = () => {
      const old = d.attend[key];
      delete d.attend[key]; S.save(); U.closeSheet(); render();
      toast('削除しました', { label: '取り消す', fn: () => { d.attend[key] = old; S.save(); render(); } });
    };
    f.onsubmit = async e => {
      e.preventDefault();
      const segs = await readAtt(f);
      if (!segs) return;
      if (!segs.length && !f.note.value) delete d.attend[key];
      else d.attend[key] = { segs, brk: Number(num(f.brk.value)) || 0, note: f.note.value };
      S.save(); U.closeSheet(); render();
    };
  });
  $('#csv').onclick = () => {
    const n = Math.max(1, ...list.map(x => x.segs.length));
    const head = ['日付', '曜日'];
    for (let k = 1; k <= n; k++) head.push(n > 1 ? `出勤${k}` : '出勤', n > 1 ? `退勤${k}` : '退勤');
    const out = [[...head, '休憩', '実働', '残業', 'メモ']];
    for (const { dt, key, r, segs, w, ot } of list) {
      const times = [];
      for (let k = 0; k < n; k++) times.push(segs[k]?.in || '', segs[k]?.out || '');
      const c = calcDay(segs, r?.brk);
      out.push([key.replace(/-/g, '/'), J.WEEK[dt.getDay()] + (J.holidayName(dt) ? '・祝' : ''), ...times, c ? fmtMin(c.brk) : '', fmtMin(w), ot ? fmtMin(ot) : '', r?.note || '']);
    }
    out.push(['合計', '', ...Array(n * 2 + 1).fill(''), fmtMin(sumW), fmtMin(sumO), `出勤${cnt}日`]);
    downloadFile(`勤怠_${attMonth}.csv`, csvBlob(out));
  };
});

// =========================================================
// 設定
// =========================================================
route(/^\/settings$/, () => {
  setHeader('設定', { back: '/home', backLabel: 'ホーム' }); setTab('home');
  const st = S.get().settings;
  view.innerHTML = `
    <div class="sh">基本</div>
    <form class="group" id="sf">
      ${field('名前', `<input name="name" value="${esc(st.name)}" placeholder="伝言の受付者に入ります" autocomplete="off">`)}
      ${field('所定労働時間', `<input name="stdHours" inputmode="decimal" value="${esc(st.stdHours)}">`, '時間')}
      ${field('休憩', `<input name="brkDefault" inputmode="numeric" value="${esc(st.brkDefault)}">`, '分')}
    </form>
    <div class="sh">データ</div>
    <div class="group">
      ${actBtn('exp', 'バックアップを書き出す')}
      <label class="r act" style="cursor:pointer">バックアップから読み込む<input type="file" accept=".json,application/json" id="imp" hidden></label>
    </div>
    <p class="foot">データはこの端末の中だけに保存されています。機種変更の前に書き出してください。</p>
    ${isStandalone ? '' : `<div class="sh">ホーム画面に追加</div>
    <div class="group note"><p>${isIOS
      ? 'Safari の共有ボタンから「ホーム画面に追加」を選ぶと、アプリとして使えます。'
      : 'ブラウザのメニューから「ホーム画面に追加」または「アプリをインストール」を選ぶと、アプリとして使えます。'}</p>
      ${deferredInstall ? '<button type="button" class="btn" id="install">インストール</button>' : ''}</div>`}
    <div class="sh"></div>
    <div class="group">${actBtn('wipe', 'すべてのデータを削除', true)}</div>
    <p class="foot">バージョン ${VERSION}</p>`;
  const sf = $('#sf');
  sf.addEventListener('change', () => {
    const fd = Object.fromEntries(new FormData(sf));
    Object.assign(st, { name: fd.name, stdHours: Number(num(fd.stdHours)) || 8, brkDefault: Number(num(fd.brkDefault)) || 0 });
    S.save();
  });
  sf.onsubmit = e => { e.preventDefault(); document.activeElement.blur(); };
  $('#exp').onclick = async () => {
    const obj = await S.exportAll();
    downloadFile(`事務の道具箱_${todayStr()}.json`, new Blob([JSON.stringify(obj)], { type: 'application/json' }));
  };
  $('#imp').onchange = async e => {
    const f = e.target.files[0];
    if (!f) return;
    if (!await confirmBox('今のデータをバックアップの内容で置き換えますか？', '置き換える')) return;
    try { await S.importAll(JSON.parse(await f.text())); toast('読み込みました'); go('/home'); }
    catch (err) { toast(err.message || '読み込めませんでした'); }
  };
  const ib = $('#install');
  if (ib) ib.onclick = async () => { deferredInstall.prompt(); await deferredInstall.userChoice; deferredInstall = null; render(); };
  $('#wipe').onclick = async () => {
    if (await confirmBox('すべてのデータを削除します。元に戻せません。')) { await S.wipe(); toast('削除しました'); go('/home'); }
  };
});

// ---------- 起動 ----------
render();
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js');
}
// 永続化をお願いする（ブラウザが勝手にデータを消さないように）
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
