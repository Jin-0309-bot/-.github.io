// 画面の部品：トースト（元に戻す付き）、ボトムシート、スワイプ操作、入力候補、アニメーション
const $ = (sel, root = document) => root.querySelector(sel);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const vibrate = ms => { try { navigator.vibrate && navigator.vibrate(ms); } catch { /* 対応していない端末 */ } };

// =========================================================
// トースト：action を渡すと「元に戻す」などのボタンがつく
// =========================================================
let toastTimer, toastDone;
export function toast(msg, action) {
  const t = $('#toast');
  if (toastDone) { const f = toastDone; toastDone = null; f(); } // 前のトーストの後片付け
  t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button">${esc(action.label)}</button>` : ''}`;
  if (t.showPopover) { try { t.hidePopover(); } catch { /* まだ出ていない */ } t.showPopover(); } // ダイアログより手前に出す
  t.classList.remove('show'); void t.offsetWidth; t.classList.add('show');
  let used = false;
  if (action) t.querySelector('button').onclick = () => { used = true; action.fn(); hide(); };
  toastDone = action && action.expire ? () => { if (!used) action.expire(); } : null;
  function hide() {
    t.classList.remove('show');
    if (toastDone) { const f = toastDone; toastDone = null; f(); }
  }
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hide, action ? 4500 : 2200);
}

// =========================================================
// ボトムシート
// =========================================================
let sheetState = null; // { onClose }
/** save: { label, form } を渡すと右上に保存ボタンを出す */
export function openSheet({ title, html, onClose, save }) {
  const dlg = $('#sheet');
  if (dlg.open) { dlg.classList.remove('closing'); dlg.close(); }
  $('#sheet-title').textContent = title;
  const sv = $('#sheet-save');
  sv.hidden = !save;
  if (save) { sv.textContent = save.label; sv.setAttribute('form', save.form); }
  const body = $('#sheet-body');
  body.innerHTML = html;
  body.scrollTop = 0;
  sheetState = { onClose };
  dlg.style.transform = '';
  dlg.showModal();
  body.focus({ preventScroll: true }); // 最初のボタンに枠が出ないように
  return body;
}
/** silent=true は画面の切り替えで閉じるとき（onClose を呼ばない・すぐ消す） */
export function closeSheet(silent = false) {
  const dlg = $('#sheet');
  if (!dlg.open) return;
  const st = sheetState;
  sheetState = null;
  if (silent || reduceMotion()) { dlg.close(); }
  else {
    dlg.classList.add('closing');
    setTimeout(() => { dlg.classList.remove('closing'); dlg.style.transform = ''; if (!sheetState) dlg.close(); }, 200);
  }
  if (!silent && st && st.onClose) st.onClose();
}
export const sheetOpen = () => $('#sheet').open;
function setupSheet() {
  const dlg = $('#sheet');
  dlg.addEventListener('cancel', e => { e.preventDefault(); closeSheet(); }); // Esc キー
  dlg.addEventListener('click', e => { if (e.target === dlg) closeSheet(); }); // 外側をタップ
  $('#sheet-cancel').onclick = () => closeSheet();
  // つまみを下へ引っぱって閉じる
  const handle = $('#sheet-head');
  let y0 = 0, t0 = 0, dy = 0, drag = false;
  handle.addEventListener('pointerdown', e => {
    if (e.target.closest('button')) return;
    drag = true; y0 = e.clientY; t0 = performance.now(); dy = 0;
    handle.setPointerCapture(e.pointerId);
    dlg.style.transition = 'none';
  });
  handle.addEventListener('pointermove', e => {
    if (!drag) return;
    dy = Math.max(0, e.clientY - y0);
    dlg.style.transform = `translateY(${dy}px)`;
  });
  const end = () => {
    if (!drag) return;
    drag = false;
    dlg.style.transition = '';
    const v = dy / (performance.now() - t0);
    if (dy > 120 || (dy > 30 && v > 0.6)) closeSheet();
    else dlg.style.transform = '';
  };
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
}

// =========================================================
// スワイプ操作
// 右へスワイプ → right の動作、左へスワイプ → left の動作
// =========================================================
export function swipeRow(fgHtml, { id, right, left, cls = '' }) {
  return `<div class="sw ${cls}" data-sw="${esc(id)}">
    ${right ? `<div class="sw-act to-right ${right.cls}"><span>${right.label}</span></div>` : ''}
    ${left ? `<div class="sw-act to-left ${left.cls}"><span>${left.label}</span></div>` : ''}
    <div class="sw-fg">${fgHtml}</div>
  </div>`;
}
export function enableSwipe(root, handlers) {
  for (const row of root.querySelectorAll('[data-sw]')) attachSwipe(row, handlers);
}
function attachSwipe(row, { onRight, onLeft }) {
  const fg = row.querySelector('.sw-fg');
  let x0, y0, dx = 0, mode = null, pid = null, armed = false;
  const W = () => row.offsetWidth;
  row.addEventListener('dragstart', e => e.preventDefault()); // リンクのドラッグを止める
  row.addEventListener('pointerdown', e => {
    if (e.button > 0 || e.target.closest('button, input, select, textarea')) return;
    x0 = e.clientX; y0 = e.clientY; dx = 0; mode = 'wait'; pid = e.pointerId; armed = false;
  });
  row.addEventListener('pointermove', e => {
    if (!mode || e.pointerId !== pid) return;
    const mx = e.clientX - x0, my = e.clientY - y0;
    if (mode === 'wait') {
      if (Math.abs(my) > 10 && Math.abs(my) > Math.abs(mx)) { mode = null; return; } // 縦スクロール
      if (Math.abs(mx) > 10) {
        if ((mx > 0 && !onRight) || (mx < 0 && !onLeft)) { mode = null; return; }
        mode = 'drag'; row.setPointerCapture(pid); row.classList.add('dragging');
      } else return;
    }
    dx = mx;
    if ((dx > 0 && !onRight) || (dx < 0 && !onLeft)) dx = 0;
    const lim = W() * 0.35;
    const shown = Math.abs(dx) > lim ? Math.sign(dx) * (lim + (Math.abs(dx) - lim) * 0.6) : dx;
    fg.style.transform = `translateX(${shown}px)`;
    row.classList.toggle('dir-right', dx > 0);
    row.classList.toggle('dir-left', dx < 0);
    const now = Math.abs(dx) > lim;
    if (now !== armed) { armed = now; row.classList.toggle('armed', armed); if (armed) vibrate(8); }
    e.preventDefault();
  });
  const end = () => {
    if (mode !== 'drag') { mode = null; return; }
    mode = null;
    row.classList.remove('dragging');
    // 指を離した直後のタップ（リンクを開く）を止める
    row.addEventListener('click', ev => { ev.preventDefault(); ev.stopPropagation(); }, { capture: true, once: true });
    setTimeout(() => row.classList.remove('armed'), 300);
    if (armed) {
      const dir = dx > 0 ? 1 : -1;
      fg.style.transform = `translateX(${dir * W() * 1.1}px)`;
      setTimeout(() => (dir > 0 ? onRight : onLeft)(row.dataset.sw, row), reduceMotion() ? 0 : 180);
    } else {
      fg.style.transform = '';
    }
  };
  row.addEventListener('pointerup', end);
  row.addEventListener('pointercancel', () => { mode = null; row.classList.remove('dragging', 'armed'); fg.style.transform = ''; });
}

/** 一覧から行をたたんで消すアニメーション */
export function collapse(el) {
  if (!el || reduceMotion()) return Promise.resolve();
  const h = el.offsetHeight;
  el.style.height = h + 'px';
  el.style.overflow = 'hidden';
  void el.offsetHeight;
  el.classList.add('collapsing');
  el.style.height = '0px';
  return new Promise(r => setTimeout(r, 230));
}

// =========================================================
// 入力候補（Autocomplete）
// items(q) は [{ value, label?, sub?, data? }] を返す
// =========================================================
export const norm = s => String(s ?? '').normalize('NFKC').toLowerCase()
  .replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60)) // カタカナ → ひらがな
  .replace(/\s+/g, '');
function highlight(text, q) {
  const i = q ? String(text).toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (i < 0) return esc(text);
  return `${esc(text.slice(0, i))}<mark>${esc(text.slice(i, i + q.length))}</mark>${esc(text.slice(i + q.length))}`;
}
export function autocomplete(input, items, onPick) {
  const host = input.closest('.f') || input.parentElement;
  host.classList.add('ac-host');
  const list = document.createElement('ul');
  list.className = 'ac-list';
  list.setAttribute('role', 'listbox');
  list.hidden = true;
  host.append(list);
  input.setAttribute('autocomplete', 'off');
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  let cur = [], sel = -1;
  function show() {
    const q = input.value.trim();
    if (!q) { hide(); return; } // 何か入力するまでは出さない
    cur = items(q).filter(x => norm(x.value) !== norm(q) || x.sub).slice(0, 6);
    if (!cur.length || (cur.length === 1 && norm(cur[0].value) === norm(q))) { hide(); return; }
    sel = -1;
    list.innerHTML = cur.map((x, i) => `<li role="option" data-i="${i}"><b>${highlight(x.label ?? x.value, q)}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</li>`).join('');
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
  }
  function hide() { list.hidden = true; input.setAttribute('aria-expanded', 'false'); }
  function pick(i) {
    const x = cur[i];
    if (!x) return;
    input.value = x.value;
    hide();
    onPick && onPick(x);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    hide();
  }
  input.addEventListener('input', e => { if (e.isTrusted) show(); });
  input.addEventListener('focus', show);
  input.addEventListener('blur', () => setTimeout(hide, 120));
  input.addEventListener('keydown', e => {
    if (list.hidden) return;
    const lis = list.children;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + cur.length) % cur.length;
      [...lis].forEach((li, i) => li.classList.toggle('sel', i === sel));
    } else if (e.key === 'Enter' && sel >= 0) { e.preventDefault(); pick(sel); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); hide(); }
  });
  list.addEventListener('pointerdown', e => e.preventDefault()); // 入力欄のフォーカスを保つ
  list.addEventListener('click', e => { const li = e.target.closest('li'); if (li) pick(Number(li.dataset.i)); });
}
/** 過去の記録から候補を作る：よく使う順・最近の順 */
export function rank(records, keyFn, timeFn) {
  const m = new Map();
  for (const r of records) {
    const k = keyFn(r);
    if (!k) continue;
    const e = m.get(k) || { value: k, count: 0, last: null, t: '' };
    e.count++;
    const t = timeFn(r) || '';
    if (t >= e.t) { e.t = t; e.last = r; }
    m.set(k, e);
  }
  const all = [...m.values()].sort((a, b) => b.count - a.count || b.t.localeCompare(a.t));
  return q => {
    const n = norm(q);
    if (!n) return all.slice(0, 6);
    const starts = all.filter(e => norm(e.value).startsWith(n));
    const has = all.filter(e => !norm(e.value).startsWith(n) && norm(e.value).includes(n));
    return [...starts, ...has];
  };
}

// =========================================================
// 時刻のドラム（スクロールで選ぶ）
// 行：<div class="f tp" data-tp="in"><input type="hidden" name="in"><button class="tp-btn"></button></div>
// =========================================================
const ITEM = 36;
const p2 = n => String(n).padStart(2, '0');
const nowHM = () => { const d = new Date(); return `${p2(d.getHours())}:${p2(d.getMinutes())}`; };
function setTimeValue(row, v) {
  const inp = row.querySelector('input');
  const btn = row.querySelector('.tp-btn');
  inp.value = v;
  btn.textContent = v ? v.replace(/^0(\d)/, '$1') : '--:--';
  btn.classList.toggle('empty', !v);
  inp.dispatchEvent(new Event('input', { bubbles: true }));
}
function syncWheel(w, v) {
  const [h, m] = (v || '00:00').split(':').map(Number);
  w.querySelector('.h').scrollTop = h * ITEM;
  w.querySelector('.m').scrollTop = m * ITEM;
  markSel(w);
}
function markSel(w) {
  for (const c of w.querySelectorAll('.wcol')) {
    const i = Math.round(c.scrollTop / ITEM);
    [...c.children].forEach((el, k) => el.classList.toggle('sel', k === i));
  }
}
function closeWheels(root) {
  root.querySelectorAll('.wheel').forEach(x => { x.previousElementSibling?.classList.remove('tp-open'); x.remove(); });
}
/** 時刻を入れる（ドラムが開いていればドラムも合わせる） */
export function setTime(root, name, v) {
  const row = root.querySelector(`[data-tp="${name}"]`);
  if (!row) return;
  setTimeValue(row, v);
  const w = row.nextElementSibling;
  if (w && w.classList.contains('wheel')) syncWheel(w, v);
}
function openWheel(root, row) {
  const w = document.createElement('div');
  w.className = 'wheel';
  const col = (n, cls, label) => `<div class="wcol ${cls}" role="listbox" aria-label="${label}">${Array.from({ length: n }, (_, i) => `<div class="wi" data-i="${i}">${cls === 'h' ? i : p2(i)}</div>`).join('')}</div>`;
  w.innerHTML = `<div class="wcols">${col(24, 'h', '時')}<span class="wsep">:</span>${col(60, 'm', '分')}</div>
    <div class="wfoot"><button type="button" class="wclear">時刻を消す</button><button type="button" class="wdone">完了</button></div>`;
  row.after(w);
  row.classList.add('tp-open');
  if (!row.querySelector('input').value) setTimeValue(row, nowHM()); // 空なら今の時刻から始める
  syncWheel(w, row.querySelector('input').value);
  let timer;
  w.querySelectorAll('.wcol').forEach(c => {
    c.addEventListener('scroll', () => {
      markSel(w);
      clearTimeout(timer);
      timer = setTimeout(() => {
        const h = Math.min(23, Math.round(w.querySelector('.h').scrollTop / ITEM));
        const m = Math.min(59, Math.round(w.querySelector('.m').scrollTop / ITEM));
        const v = `${p2(h)}:${p2(m)}`;
        if (v !== row.querySelector('input').value) setTimeValue(row, v);
      }, 120);
    }, { passive: true });
    // 数字をタップしてもそこへ回る
    c.addEventListener('click', e => {
      const it = e.target.closest('.wi');
      if (it) c.scrollTo({ top: Number(it.dataset.i) * ITEM, behavior: 'smooth' });
    });
  });
  w.querySelector('.wdone').onclick = () => closeWheels(root);
  w.querySelector('.wclear').onclick = () => { setTimeValue(row, ''); closeWheels(root); };
}
export function enableTimePickers(root) {
  root.querySelectorAll('[data-tp]').forEach(row => {
    row.querySelector('.tp-btn').onclick = () => {
      const isOpen = row.classList.contains('tp-open');
      closeWheels(root);
      if (!isOpen) openWheel(root, row);
    };
  });
  root.querySelectorAll('[data-now]').forEach(b => b.onclick = () => setTime(root, b.dataset.now, nowHM()));
}

setupSheet();
