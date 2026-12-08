"""トライアルリールを1本投稿する（GitHub Actions から実行）。
トライアルリールは、まずフォロワー以外の人にだけ表示され、反応がよければ Instagram が自動でフォロワーにも公開する
（graduation_strategy=SS_PERFORMANCE）。
trial_queue.txt に順番が書いてあればその順に、なければまだ出していない動画からランダムに1本選び、videos/<ID>.mp4 と trial_captions.json の説明文で投稿する。
毎日の投稿（post.py・posted.txt）とは記録を分けている。フォロワーにも公開された回を trial_graduated.txt に書くと、post.py が毎日の投稿で飛ばす。"""
import json, os, sys, time, urllib.parse, urllib.request, urllib.error
from datetime import datetime, timezone, timedelta
from pathlib import Path

API = "https://graph.facebook.com/v24.0"
here = Path(__file__).parent
TOKEN, IG = os.environ["IG_TOKEN"], os.environ["IG_USER_ID"]
JST = timezone(timedelta(hours=9))

def call(method, url, params=None, data=None, headers=None):
    if params: url += ("&" if "?" in url else "?") + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, data=data, method=method, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=300) as r: return json.loads(r.read())
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"API error {e.code}: {e.read().decode(errors='replace')}")

# トライアルリールは、プロアカウントならフォロワー200人以上で使える。足りないうちは何もしないで終わる
MIN_FOLLOWERS = 200
try:
    fc = call("GET", f"{API}/{IG}", params=dict(fields="followers_count", access_token=TOKEN)).get("followers_count", 0)
except RuntimeError as e:
    print(f"フォロワー数を確かめられませんでした（今回は休み）：{e}"); sys.exit(0)
if fc < MIN_FOLLOWERS:
    print(f"フォロワー {fc} 人。{MIN_FOLLOWERS} 人になったらトライアルを始めます（今回は休み）"); sys.exit(0)

queue = [l.strip() for l in (here / "trial_queue.txt").read_text().splitlines() if l.strip() and not l.startswith("#")]
posted_file = here / "trial_posted.txt"
lines = [l.split() for l in posted_file.read_text().splitlines() if l.strip()] if posted_file.exists() else []
posted = {l[0] for l in lines}
todo = [v for v in queue if v not in posted]
if not todo:
    # 決めた順番がないとき（ふだん）は、まだ出していない動画からランダムに1本選ぶ。
    # 候補＝毎日の投稿でまだ出ていない回（姉妹アカウント紹介 P は除く）＋ trial_captions.json の回（料理クイズなど）
    import random
    done = {l.split()[0] for l in (here / "posted.txt").read_text().splitlines() if l.strip()}
    main = [l.strip() for l in (here / "queue.txt").read_text().splitlines() if l.strip()]
    extra = list(json.loads((here / "trial_captions.json").read_text()))
    # 毎日の投稿で近いうち（約1か月＝60本以内）に出る回は、トライアルと時期が重ならないように選ばない
    soon = set([v for v in main if v not in done][:60])
    pool = [v for v in dict.fromkeys(main + extra)
            if v not in done and v not in posted and v not in soon and not v.startswith("P") and (here / "videos" / f"{v}.mp4").exists()]
    if not pool:
        print("トライアルで出せる動画がもうありません"); sys.exit(0)
    todo = [random.choice(pool)]
# 朝の枠（0〜14時台）と夜の枠（15〜23時台）に1本ずつ。同じ枠で2本出さない（遅れて来た実行や手動実行と重なったとき用）。
# force を付けたときだけ無視する
def slot(d, hm): return (d, "朝" if int(hm.split(":")[0]) < 15 else "夜")
now = datetime.now(JST)
if os.environ.get("FORCE") != "true" and lines and slot(lines[-1][1], lines[-1][2]) == slot(now.date().isoformat(), f"{now:%H:%M}"):
    print(f"この枠はもうトライアルを投稿済みです（{' '.join(lines[-1][:3])}）"); sys.exit(0)

vid = todo[0]
tc = json.loads((here / "trial_captions.json").read_text())
if vid in tc:
    caption = tc[vid]
else:  # 毎日の投稿用に作ってある回（IT・お金など）は、post.py と同じくコメントのお願いを足して使う
    _ls = json.loads((here / "captions.json").read_text())[vid].split("\n")
    for _i, _l in enumerate(_ls):
        if _l.startswith("A：") and "B：" in _l:
            _ls.insert(_i + 1, "あなたはA？B？コメントで教えてね👇"); break
    caption = "\n".join(_ls)
video = here / "videos" / f"{vid}.mp4"
size = video.stat().st_size
print(f"トライアルで投稿する回：{vid}（{size} bytes）")

def prepare():
    c = call("POST", f"{API}/{IG}/media", data=urllib.parse.urlencode(dict(
        media_type="REELS", upload_type="resumable", caption=caption, thumb_offset="2500",
        trial_params=json.dumps({"graduation_strategy": "SS_PERFORMANCE"}),
        access_token=TOKEN)).encode())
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
        if "2207081" in str(e):  # トライアルリールの条件（フォロワー数など）をまだ満たしていない
            print("トライアルリールの条件をまだ満たしていないので、今回は休みます"); sys.exit(0)
        if attempt == 3: sys.exit("3回やり直しても準備できませんでした")
        time.sleep(60)
try: pub = call("POST", f"{API}/{IG}/media_publish", data=urllib.parse.urlencode(dict(creation_id=cid, access_token=TOKEN)).encode())
except RuntimeError as e: sys.exit(f"公開に失敗：{e}")
try: info = call("GET", f"{API}/{pub['id']}", params=dict(fields="permalink", access_token=TOKEN))
except RuntimeError: info = {}
now = datetime.now(JST)
with posted_file.open("a") as f: f.write(f"{vid} {now:%Y-%m-%d} {now:%H:%M} {info.get('permalink', '')}\n")
print(f"トライアルで投稿しました：{vid} {info.get('permalink', '')}（残り {len(todo) - 1} 本）")
