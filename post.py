"""Instagram リールを1本投稿する（GitHub Actions から実行）。
queue.txt の順に、posted.txt にまだない回を1本選び、videos/<ID>.mp4 と captions.json の説明文で投稿する。
トークンは環境変数 IG_TOKEN、アカウントIDは IG_USER_ID から読む。"""
import json, os, sys, time, urllib.parse, urllib.request, urllib.error
from datetime import datetime, timezone, timedelta
from pathlib import Path

API = "https://graph.facebook.com/v21.0"
here = Path(__file__).parent
TOKEN, IG = os.environ["IG_TOKEN"], os.environ["IG_USER_ID"]

def call(method, url, params=None, data=None, headers=None):
    if params: url += ("&" if "?" in url else "?") + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, data=data, method=method, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=300) as r: return json.loads(r.read())
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"API error {e.code}: {e.read().decode(errors='replace')}")

queue = [l.strip() for l in (here / "queue.txt").read_text().splitlines() if l.strip()]
posted_file = here / "posted.txt"
posted = {l.split()[0] for l in posted_file.read_text().splitlines() if l.strip()} if posted_file.exists() else set()
# トライアルリールで出して、フォロワーにも公開された回（trial_graduated.txt に書く）は、毎日の投稿では出さない。
# 公開されなかった回は、順番が来たら毎日の投稿で普通に出す（フォロワーにも届くように）
_tp = here / "trial_graduated.txt"
if _tp.exists(): posted |= {l.split()[0] for l in _tp.read_text().splitlines() if l.strip()}
todo = [v for v in queue if v not in posted]
if not todo:
    print("すべて投稿済みです"); sys.exit(0)
# 枠ごとに1本だけ投稿する（二重投稿・遅れて来た実行の対策）。
# 昼の枠＝11:00〜18:59、夜の枠＝19:00〜翌10:59（日本時間）。手動実行で force を付けたときだけ枠を無視する。
JST = timezone(timedelta(hours=9))
def slot(dt):
    if 11 <= dt.hour < 19: return (dt.date(), "昼")
    return ((dt if dt.hour >= 19 else dt - timedelta(days=1)).date(), "夜")
if os.environ.get("FORCE") != "true" and posted_file.exists():
    lines = [l.split() for l in posted_file.read_text().splitlines() if l.strip()]
    if lines:
        last = datetime.strptime(lines[-1][1] + " " + lines[-1][2], "%Y-%m-%d %H:%M").replace(tzinfo=JST)
        if slot(last) == slot(datetime.now(JST)):
            d, n = slot(last)
            print(f"{d} の{n}の枠はもう投稿済みです（{lines[-1][0]} {lines[-1][1]} {lines[-1][2]}）"); sys.exit(0)
vid = todo[0]
caption = json.loads((here / "captions.json").read_text())[vid]
# コメントを誘う一言を、選択肢（A：…　B：…）のすぐ下に足す
_ls = caption.split("\n")
for _i, _l in enumerate(_ls):
    if _l.startswith("A：") and "B：" in _l:
        _ls.insert(_i + 1, "あなたはA？B？コメントで教えてね👇")
        # プロフィールへの入口（ほかのクイズ・フォローにつなげる）
        _ls.insert(_i + 2, "毎日12時・19時に出題！ほかのクイズはプロフィールから👉 @30byo_lab"); break
caption = "\n".join(_ls)
video = here / "videos" / f"{vid}.mp4"
size = video.stat().st_size
print(f"投稿する回：{vid}（{size} bytes）")

# 1〜3. 入れ物を作る → 動画を送る → 処理を待つ。Instagram 側の一時的なエラーなら、1分おいて最大3回までやり直す
# 表紙は、問題と選択肢が出ている 2.5 秒目の画面にする（thumb_offset）
def prepare():
    c = call("POST", f"{API}/{IG}/media", data=urllib.parse.urlencode(dict(
        media_type="REELS", upload_type="resumable", share_to_feed="true", caption=caption,
        thumb_offset="2500", access_token=TOKEN)).encode())
    cid, uri = c["id"], c["uri"]
    up = call("POST", uri, data=video.read_bytes(),
              headers={"Authorization": f"OAuth {TOKEN}", "offset": "0", "file_size": str(size)})
    if not up.get("success"): raise RuntimeError(f"アップロード失敗：{up}")
    for _ in range(60):
        st = call("GET", f"{API}/{cid}", params=dict(fields="status_code,status", access_token=TOKEN))
        if st.get("status_code") == "FINISHED": return cid
        if st.get("status_code") in ("ERROR", "EXPIRED"): raise RuntimeError(f"処理エラー：{st}")
        time.sleep(10)
    raise RuntimeError("処理が10分で終わりませんでした")
for attempt in range(1, 4):
    try:
        cid = prepare(); break
    except RuntimeError as e:
        print(f"{attempt}回目の準備に失敗：{e}")
        if attempt == 3: sys.exit("3回やり直しても準備できませんでした")
        time.sleep(60)
# 4. 公開する
try: pub = call("POST", f"{API}/{IG}/media_publish", data=urllib.parse.urlencode(dict(creation_id=cid, access_token=TOKEN)).encode())
except RuntimeError as e: sys.exit(f"公開に失敗：{e}")
try: info = call("GET", f"{API}/{pub['id']}", params=dict(fields="permalink", access_token=TOKEN))
except RuntimeError: info = {}  # 公開はできているので、リンクが取れなくても記録する
jst = datetime.now(timezone(timedelta(hours=9))).strftime("%Y-%m-%d %H:%M")
with posted_file.open("a") as f: f.write(f"{vid} {jst} {info.get('permalink', '')}\n")
print(f"投稿しました：{vid} {info.get('permalink', '')}（残り {len(todo) - 1} 本）")
