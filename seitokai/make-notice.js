#!/usr/bin/env node
// 生徒会からのお知らせ（意見箱への回答）を A4縦の PDF と PNG 画像で作るスクリプト
//
// 使い方:
//   node make-notice.js data/no3.json            → out/ に PDF と PNG を出力
//   node make-notice.js data/no3.json 出力先フォルダ
//
// データ(JSON)の書き方は README.md を参照。

const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

// ---------- 入力 ----------
const [, , inputPath, outDirArg] = process.argv;
if (!inputPath) {
  console.error('使い方: node make-notice.js <データ.json> [出力先フォルダ]');
  process.exit(1);
}
const data = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
for (const key of ['no', 'date', 'opinion', 'answer']) {
  if (data[key] === undefined || data[key] === '') {
    console.error(`データに「${key}」がありません: ${inputPath}`);
    process.exit(1);
  }
}
const outDir = path.resolve(outDirArg || path.join(__dirname, 'out'));
fs.mkdirSync(outDir, { recursive: true });
const baseName = `seitokai-oshirase-no${data.no}`;

// ---------- 文字の整形 ----------
const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// 改行（\n）は <br> にする
const toHtml = (s) => escapeHtml(s).replace(/\r?\n/g, '<br>\n');
// "12/15" や "2026-12-15" を "12月15日" にする。すでに「月」「日」入りならそのまま
function formatDate(d) {
  const s = String(d).trim();
  const m = s.match(/^(?:\d{4}[\/\-.])?(\d{1,2})[\/\-.](\d{1,2})$/);
  return m ? `${Number(m[1])}月${Number(m[2])}日` : s;
}
const answers = Array.isArray(data.answer) ? data.answer : [data.answer];
const opinions = Array.isArray(data.opinion) ? data.opinion : [data.opinion];
const signer = data.signer || '生徒会';

// ---------- HTML（A4縦の型） ----------
const html = `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<title>生徒会からのお知らせ（意見箱への回答No.${escapeHtml(data.no)}）</title>
<style>
  @page { size: A4 portrait; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; background: #fff; }
  body {
    font-family: "Hiragino Kaku Gothic ProN", "Hiragino Sans", "Yu Gothic", "YuGothic", "Meiryo",
                 "Noto Sans JP", "Noto Sans CJK JP", "IPAPGothic", "IPAGothic", sans-serif;
    color: #111;
  }
  .page {
    width: 210mm;
    height: 297mm;
    overflow: hidden;
    padding: 28mm 20mm 24mm;
    display: flex;
    flex-direction: column;
    font-size: var(--fs, 20pt);
  }
  h1 { margin: 0; text-align: center; font-size: 30pt; font-weight: 500; letter-spacing: .08em; }
  .no { text-align: right; font-size: 13pt; margin-top: 6mm; }
  hr { border: none; border-top: 2px dashed #222; margin: 1.85em 0; }
  h2 { font-size: 0.95em; font-weight: 500; margin: 0 0 1.2em; }
  p { font-size: 1em; line-height: 1.8; margin: 0; text-wrap: pretty; }
  p + p { margin-top: 1.13em; }
  .answer { flex: 1; }
  .answer p:first-of-type { text-indent: 1em; }
  .footer { text-align: right; font-size: 13pt; }
  .footer span { margin-left: 1.5em; }
</style>
</head>
<body>
  <div class="page">
    <h1>生徒会からのお知らせ</h1>
    <div class="no">意見箱への回答No.${escapeHtml(data.no)}</div>
    <hr>
    <div class="opinion">
      <h2>〈今回寄せられた意見〉</h2>
      ${opinions.map((t) => `<p>${toHtml(t)}</p>`).join('\n      ')}
    </div>
    <hr>
    <div class="answer">
      <h2>〈生徒会からの回答〉</h2>
      ${answers.map((t) => `<p>${toHtml(t)}</p>`).join('\n      ')}
    </div>
    <hr>
    <div class="footer">${escapeHtml(formatDate(data.date))}<span>${escapeHtml(signer)}</span></div>
  </div>
</body>
</html>`;

// ---------- PDF と PNG を出力 ----------
(async () => {
  const browser = await chromium.launch();
  try {
    // A4 = 794 x 1123 px（96dpi）。画像は3倍（約288dpi）で書き出す
    const page = await browser.newPage({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 3 });
    await page.setContent(html, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);

    // 文章が長くて1枚に収まらないときは、本文の文字を少しずつ小さくする
    const fontPt = await page.evaluate(() => {
      const pg = document.querySelector('.page');
      const footer = document.querySelector('.footer');
      const padBottom = parseFloat(getComputedStyle(pg).paddingBottom);
      const fits = () => footer.getBoundingClientRect().bottom <= pg.getBoundingClientRect().bottom - padBottom + 1;
      let fs = 20;
      while (!fits() && fs > 11) {
        fs -= 0.5;
        pg.style.setProperty('--fs', fs + 'pt');
      }
      return { fs, ok: fits() };
    });
    if (!fontPt.ok) {
      console.error('文章が長すぎて、A4縦1枚に収まりません。回答を短くしてください。');
      process.exitCode = 1;
    } else if (fontPt.fs < 20) {
      console.log(`文章が長いため、本文の文字を ${fontPt.fs}pt に小さくしました。`);
    }

    const pdfPath = path.join(outDir, `${baseName}.pdf`);
    const pngPath = path.join(outDir, `${baseName}.png`);
    await page.pdf({ path: pdfPath, preferCSSPageSize: true, printBackground: true });
    await page.locator('.page').screenshot({ path: pngPath });
    if (data.saveHtml) fs.writeFileSync(path.join(outDir, `${baseName}.html`), html);

    console.log('できました:');
    console.log('  ' + pdfPath);
    console.log('  ' + pngPath);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
