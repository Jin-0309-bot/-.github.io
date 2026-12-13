"""教科別アカウント（もと1分キッチン）に、クイズのリールを1日1本ずつ投稿する（GitHub Actions から実行）。

- 設定は subjects.json。enabled が true のアカウントだけ投稿する（プロフィールを作り変え終わってから true にする）。
- 各アカウントは subjects/<アカウント>_queue.txt の順に、subjects/posted.txt にまだない回を1本投稿する。
- 動画は videos/<ID>.mp4 を公開URL（raw.githubusercontent.com）で渡す。説明文は captions.json。
- トークンは KITCHEN_TOKEN_<token>（1分キッチンのときと同じもの）。開けなければ、ほかの登録トークンも試す。
- 同じアカウントは同じ日に2回投稿しない（FORCE=true のときだけ例外）。投稿してよいのは 17:00〜23:59（日本時間）。

環境変数：KITCHEN_TOKEN_<NAME>、FORCE（true / false）、ONLY（アカウント名を1つだけ指定するとき）"""
import json, os, sys, time, urllib.parse, urllib.request, urllib.error
from datetime import datetime, timezone, timedelta
from pathlib import Path

here = Path(__file__).parent
JST = timezone(timedelta(hours=9))
RAW = "https://raw.githubusercontent.com/Jin-0309-bot/-.github.io/reels-videos/videos"
def api_for(token): return "https://graph.facebook.com/v21.0" if token.startswith("EA") else "https://graph.instagram.com/v21.0"

def call(token, method, url, params=None, data=None):
    if method == "GET":
        url += "?" + urllib.parse.urlencode(dict(params or {}, access_token=token)); body = None
    else:
        body = urllib.parse.urlencode(dict(data or {}, access_token=token)).encode()
    req = urllib.request.Request(url, data=body, method=method)
    try:
        with urllib.request.urlopen(req, timeout=300) as r: return json.loads(r.read())
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"API error {e.code}: {e.read().decode(errors='replace')}")

def tok(name): return "".join(os.environ.get(f"KITCHEN_TOKEN_{name}", "").split())

def pick_token(a, all_tokens):
    """このアカウントの ig_user_id を開けるトークンを選ぶ（自分のトークンを先に試す）"""
    own = tok(a["token"])
    for t in ([own] if own else []) + [x for x in all_tokens if x != own]:
        try:
            call(t, "GET", f"{api_for(t)}/{a['ig_user_id']}", params=dict(fields="id")); return t
        except Exception: continue
    return None

def make_caption(vid, a, main_handle):
    ls = json.loads((here / "captions.json").read_text())[vid].split("\n")
    extra = ["あなたはA？B？コメントで教えてね👇"]
    if a.get("handle"):
        extra.append(f"毎日出題！ほかのクイズはプロフィールから👉 @{a['handle']}")
    extra.append(f"英語クイズは👉 @{main_handle}")
    for i, l in enumerate(ls):
        if l.startswith("A：") and "B：" in l:
            ls[i + 1:i + 1] = extra; break
    return "\n".join(ls)

def post_reel(token, ig_id, vid, caption):
    api = api_for(token)
    c = call(token, "POST", f"{api}/{ig_id}/media", data=dict(
        media_type="REELS", video_url=f"{RAW}/{vid}.mp4", caption=caption, share_to_feed="true", thumb_offset="2500"))
    for _ in range(60):
        st = call(token, "GET", f"{api}/{c['id']}", params=dict(fields="status_code,status"))
        if st.get("status_code") == "FINISHED": break
        if st.get("status_code") in ("ERROR", "EXPIRED"): raise RuntimeError(f"処理エラー：{st}")
        time.sleep(10)
    else:
        raise RuntimeError("処理が10分で終わりませんでした")
    pub = call(token, "POST", f"{api}/{ig_id}/media_publish", data=dict(creation_id=c["id"]))
    try: return call(token, "GET", f"{api}/{pub['id']}", params=dict(fields="permalink")).get("permalink", "")
    except RuntimeError: return ""

def main():
    cfg = json.loads((here / "subjects.json").read_text())
    force = os.environ.get("FORCE") == "true"
    only = os.environ.get("ONLY", "").strip()
    now = datetime.now(JST); today = str(now.date())
    if not force and not (17 <= now.hour <= 23):
        print(f"いまは {now:%H:%M}。投稿の時間（17:00〜23:59）ではないので何もしません"); return
    posted_file = here / "subjects" / "posted.txt"
    posted = [l.split() for l in posted_file.read_text().splitlines() if l.strip()] if posted_file.exists() else []
    all_tokens = []
    for a in cfg["accounts"].values():
        t = tok(a["token"])
        if t and t not in all_tokens: all_tokens.append(t)
    failed = False
    for name, a in cfg["accounts"].items():
        if only and name != only: continue
        if not a.get("enabled") and not only:
            print(f"[{name}] まだ始めていません（enabled=false）"); continue
        if not force and any(p[0] == name and p[2] == today for p in posted):
            print(f"[{name}] 今日はもう投稿済みです"); continue
        done = {p[1] for p in posted if p[0] == name}
        q = [l.strip() for l in (here / "subjects" / f"{name}_queue.txt").read_text().splitlines() if l.strip()]
        todo = [v for v in q if v not in done]
        if not todo: print(f"[{name}] 投稿する回がもうありません"); continue
        vid = todo[0]
        token = pick_token(a, all_tokens)
        if not token: print(f"[{name}] ID {a['ig_user_id']} を開けるトークンがありません"); failed = True; continue
        try:
            url = post_reel(token, a["ig_user_id"], vid, make_caption(vid, a, cfg["main_handle"]))
        except Exception as e:
            print(f"[{name}] {vid} の投稿に失敗：{e}"); failed = True; continue
        line = f"{name} {vid} {today} {datetime.now(JST):%H:%M} {url}"
        with posted_file.open("a") as f: f.write(line + "\n")
        posted.append(line.split())
        print(f"[{name}] 投稿しました：{line}（残り {len(todo) - 1} 本）")
    if failed: sys.exit(1)

if __name__ == "__main__":
    main()
