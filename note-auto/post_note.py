"""note に記事を1本投稿する（GitHub Actions から1日2回呼ばれる）

- articles/NN.md を番号の小さい順に投稿する。posted.txt に載っている番号と hold: true の記事は飛ばす
- 1日（日本時間）2本まで。前の投稿から4時間たっていなければ何もしない（二重投稿よけ）
- NOTE_MODE=draft のときは公開ボタンの手前で止める（下書きとして残る）。記録はしない
- 途中の画面を shots/ に保存する（うまくいかないときの確認用）

note には公式の投稿APIがないので、ブラウザ（Playwright）で画面を操作している。
note の画面が変わると動かなくなることがあるので、そのときは shots/ の画像を見て直す。
"""
import datetime as dt
import html
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright, TimeoutError as PWTimeout

HERE = Path(__file__).parent
ARTICLES = HERE / "articles"
POSTED = HERE / "posted.txt"
SHOTS = HERE / "shots"
JST = dt.timezone(dt.timedelta(hours=9))
PAID_MARK = "<!-- ここから有料 -->"

MODE = os.environ.get("NOTE_MODE", "draft")  # draft / publish
FORCE = os.environ.get("FORCE") == "true"
ONLY = os.environ.get("ONLY", "").strip()  # 番号を指定して投稿したいとき（例: 05）
PER_DAY = 2
MIN_GAP = dt.timedelta(hours=4)


# ---------- 記事の読み込み ----------
def load(path: Path) -> dict:
    text = path.read_text(encoding="utf8")
    m = re.match(r"---\n(.*?)\n---\n", text, re.S)
    meta = {}
    for line in m.group(1).splitlines():
        k, _, v = line.partition(":")
        meta[k.strip()] = re.sub(r"\s+#.*$", "", v).strip()
    tags = [t.strip() for t in meta.get("tags", "").strip("[]").split(",") if t.strip()]
    return {
        "no": path.stem,
        "title": meta["title"],
        "price": int(meta.get("price", "0") or 0),
        "tags": tags,
        "hold": meta.get("hold") == "true",
        "body": text[m.end():].strip(),
    }


def to_html(body: str):
    """本文をnoteのエディタに貼れるHTMLにする。有料の境目の直後にあるブロックの文も返す"""
    blocks, first_paid = [], None
    after_mark = False
    for line in body.splitlines():
        s = line.strip()
        if s == PAID_MARK:
            after_mark = True
            continue
        if not s:
            continue
        if s.startswith("## "):
            text = s[3:]
            blocks.append(f"<h2>{html.escape(text)}</h2>")
        else:
            text = s
            t = html.escape(text)
            # URLだけの行は、押せるリンクにする
            if re.fullmatch(r"https?://\S+", text):
                t = f'<a href="{t}">{t}</a>'
            blocks.append(f"<p>{t}</p>")
        if after_mark and first_paid is None:
            first_paid = text
    return "".join(blocks), first_paid


def read_posted():
    rows = []
    if POSTED.exists():
        for line in POSTED.read_text(encoding="utf8").splitlines():
            if line.strip() and not line.startswith("#"):
                no, when, *rest = line.split("\t")
                rows.append((no, dt.datetime.fromisoformat(when)))
    return rows


def pick():
    rows = read_posted()
    done = {no for no, _ in rows}
    now = dt.datetime.now(JST)
    if ONLY:
        return load(ARTICLES / f"{ONLY}.md")
    if not FORCE and MODE == "publish":
        today = [w for _, w in rows if w.astimezone(JST).date() == now.date()]
        if len(today) >= PER_DAY:
            print(f"今日はもう{PER_DAY}本投稿したので終わり")
            return None
        if rows and now - max(w for _, w in rows) < MIN_GAP:
            print("前の投稿から4時間たっていないので終わり")
            return None
    for p in sorted(ARTICLES.glob("*.md"), key=lambda p: int(p.stem)):
        if p.stem in done:
            continue
        a = load(p)
        if a["hold"]:
            print(f"{a['no']} は hold: true なので飛ばす")
            continue
        return a
    print("投稿できる記事が残っていません。articles/ に記事を足してください")
    return None


# ---------- 画面操作 ----------
step = 0


def shot(page, name):
    global step
    step += 1
    SHOTS.mkdir(exist_ok=True)
    page.screenshot(path=str(SHOTS / f"{step:02d}_{name}.png"), full_page=True)


def click_text(page, *texts, timeout=15000):
    """いずれかの文字のボタンを押す（noteの文言が少し変わっても動くように候補を並べる）"""
    for t in texts:
        loc = page.get_by_role("button", name=t)
        if loc.count():
            loc.first.click(timeout=timeout)
            return t
    for t in texts:
        loc = page.get_by_text(t, exact=True)
        if loc.count():
            loc.first.click(timeout=timeout)
            return t
    raise RuntimeError(f"ボタンが見つからない: {texts}")


def login(page):
    page.goto("https://note.com/login", wait_until="domcontentloaded")
    page.locator("input#email, input[name=login], input[type=email]").first.fill(os.environ["NOTE_EMAIL"])
    page.locator("input#password, input[type=password]").first.fill(os.environ["NOTE_PASSWORD"])
    click_text(page, "ログイン")
    page.wait_for_url(lambda u: "/login" not in u, timeout=30000)
    print("ログインできた")


def write(page, a):
    page.goto("https://note.com/notes/new", wait_until="domcontentloaded")
    title = page.locator('textarea[placeholder*="タイトル"]').first
    title.wait_for(timeout=30000)
    title.fill(a["title"])
    body_html, first_paid = to_html(a["body"])
    editor = page.locator('.ProseMirror[contenteditable="true"]').first
    editor.click()
    # HTML を貼り付けたことにして、見出し・段落をそのまま入れる
    editor.evaluate(
        """(el, [h, t]) => {
            const dt = new DataTransfer();
            dt.setData('text/html', h);
            dt.setData('text/plain', t);
            el.dispatchEvent(new ClipboardEvent('paste', {clipboardData: dt, bubbles: true, cancelable: true}));
        }""",
        [body_html, a["body"].replace(PAID_MARK, "")],
    )
    page.wait_for_timeout(3000)
    n = editor.locator("p, h2").count()
    print(f"本文のブロック数: {n}")
    if n < 5:
        raise RuntimeError("本文が貼り付けられていない")
    shot(page, "editor")
    return first_paid


def settings(page, a, first_paid):
    click_text(page, "公開に進む", "公開設定")
    page.wait_for_timeout(3000)
    # ハッシュタグ
    tag_box = page.locator('input[placeholder*="ハッシュタグ"]').first
    if tag_box.count():
        for t in a["tags"]:
            tag_box.fill(t)
            tag_box.press("Enter")
            page.wait_for_timeout(300)
    else:
        print("ハッシュタグの入力欄が見つからないので飛ばす")
    shot(page, "settings")
    if a["price"] > 0:
        page.get_by_text("有料", exact=True).first.click()
        price = page.locator('input[type="number"], input[name*="price"], input[placeholder*="価格"]').first
        price.fill(str(a["price"]))
        shot(page, "price")
        # 有料エリアの境目を合わせる
        click_text(page, "有料エリア設定", "有料エリアを設定")
        page.wait_for_timeout(3000)
        shot(page, "paid_area_before")
        # 無料部分の予告文にも同じ言葉が出るので、文全体が一致するものだけを探す
        target = page.get_by_text(first_paid, exact=True).last
        target.wait_for(timeout=15000)
        ok = target.evaluate(
            """(el) => {
                // 境目に置くボタンのうち、有料にしたい最初のブロックより上にある一番近いものを押す
                const btns = [...document.querySelectorAll('button')].filter(b => /ライン|この場所/.test(b.textContent));
                const top = el.getBoundingClientRect().top;
                const above = btns.filter(b => b.getBoundingClientRect().top < top);
                const b = above[above.length - 1];
                if (!b) return false;
                b.scrollIntoView({block: 'center'}); b.click(); return true;
            }"""
        )
        if not ok:
            raise RuntimeError("有料ラインのボタンが見つからない")
        page.wait_for_timeout(1500)
        shot(page, "paid_area_after")


def publish(page):
    click_text(page, "投稿する", "公開する", "更新する")
    page.wait_for_timeout(5000)
    shot(page, "published")
    return page.url


def main():
    a = pick()
    if not a:
        return
    print(f"{a['no']}: {a['title']}（{a['price']}円 / {MODE}）")
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(locale="ja-JP", viewport={"width": 1280, "height": 900})
        try:
            login(page)
            first_paid = write(page, a)
            settings(page, a, first_paid)
            if MODE != "publish":
                print("下書きモードなので、公開の手前で止めました（noteの下書きに残っています）")
                return
            url = publish(page)
        except (PWTimeout, RuntimeError, KeyError) as e:
            try:
                shot(page, "error")
            except Exception:
                pass
            print(f"失敗: {e}", file=sys.stderr)
            sys.exit(1)
        finally:
            browser.close()
    now = dt.datetime.now(JST).isoformat(timespec="seconds")
    with POSTED.open("a", encoding="utf8") as f:
        f.write(f"{a['no']}\t{now}\t{url}\n")
    print(f"投稿しました: {url}")


if __name__ == "__main__":
    main()
