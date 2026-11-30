"""30秒解説ラボ：YouTube ショートに1日1本投稿する（GitHub Actions から実行）。
- queue.txt の順に、posted_youtube.txt にまだない回を1本選び、videos/<ID>.mp4 を投稿する。
- タイトル・説明は captions.json（Instagram 用）から作る。
- 環境変数：YT_CLIENT_ID、YT_CLIENT_SECRET、YT_REFRESH_TOKEN（Google の OAuth）、MODE、FORCE
  MODE=post（ふつう）：youtube_config.json の enabled が true のときだけ、公開で投稿して記録する。
  MODE=test：1本目を「非公開」で投稿する。記録はしない（審査用の画面録画のため）。
- 投稿してよい時間は 18:00〜23:59（日本時間）。同じ日に2本は投稿しない（FORCE=true のときだけ例外）。
注意：Google の審査（監査）に通るまで、API で投稿した動画は YouTube 側で非公開に制限される。"""
import json, os, re, sys, time, urllib.parse, urllib.request, urllib.error
from datetime import datetime, timezone, timedelta
from pathlib import Path

here = Path(__file__).parent
JST = timezone(timedelta(hours=9))

def http(method, url, data=None, headers=None):
    req = urllib.request.Request(url, data=data, method=method, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=600) as r:
            body = r.read(); return r.status, dict(r.headers), (json.loads(body) if body else {})
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"HTTP {e.code}: {e.read().decode(errors='replace')[:800]}")

def access_token():
    data = urllib.parse.urlencode(dict(client_id=os.environ["YT_CLIENT_ID"], client_secret=os.environ["YT_CLIENT_SECRET"],
                                       refresh_token=os.environ["YT_REFRESH_TOKEN"], grant_type="refresh_token")).encode()
    _, _, r = http("POST", "https://oauth2.googleapis.com/token", data, {"Content-Type": "application/x-www-form-urlencoded"})
    return r["access_token"]

def make_meta(caption):
    lines = caption.split("\n")
    q = re.sub(r"^【30秒解説】", "", lines[0]).strip()
    q = q.split("：", 1)[1] if "：" in q else q
    ab = next((l for l in lines if l.startswith("A：") and "B：" in l), "")
    opts = " / ".join(x.split("：", 1)[1].strip() for x in re.split(r"\s+|　", ab) if "：" in x)
    title = f"【3秒クイズ】{q}"
    if opts and len(title) + len(opts) + 10 <= 100: title += f" {opts}"
    title = (title[:90] + " #Shorts") if len(title) > 90 else title + " #Shorts"
    body = []
    for l in lines[1:]:
        if l.startswith("#"): continue
        body.append(l)
        if ab and l == ab: body.append("あなたはA？B？コメントで教えてね👇")
    tags = [t.lstrip("#") for l in lines if l.startswith("#") for t in l.split()]
    desc = "\n".join(body).strip() + "\n\n毎日、30秒でひとつ賢くなる。\n#30秒解説ラボ " + " ".join("#" + t for t in tags)
    return title, desc[:4900], tags[:15]

def upload(token, path, title, desc, tags, privacy):
    meta = {"snippet": {"title": title, "description": desc, "tags": tags, "categoryId": "27"},  # 27＝教育
            "status": {"privacyStatus": privacy, "selfDeclaredMadeForKids": False}}
    size = path.stat().st_size
    _, h, _ = http("POST", "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
                   json.dumps(meta).encode(), {"Authorization": f"Bearer {token}", "Content-Type": "application/json; charset=UTF-8",
                                               "X-Upload-Content-Type": "video/mp4", "X-Upload-Content-Length": str(size)})
    loc = h.get("Location") or h.get("location")
    _, _, r = http("PUT", loc, path.read_bytes(), {"Authorization": f"Bearer {token}", "Content-Type": "video/mp4"})
    return r["id"]

def main():
    mode = os.environ.get("MODE", "post"); force = os.environ.get("FORCE") == "true"
    cfg = json.loads((here / "youtube_config.json").read_text())
    queue = [l.strip() for l in (here / "queue.txt").read_text().splitlines() if l.strip()]
    pf = here / "posted_youtube.txt"
    posted = [l.split() for l in pf.read_text().splitlines() if l.strip()] if pf.exists() else []
    done = {p[0] for p in posted}
    todo = [v for v in queue if v not in done]
    if not todo: print("すべて投稿済みです"); return
    caps = json.loads((here / "captions.json").read_text())
    now = datetime.now(JST)
    if mode == "test":
        vid = todo[0]; title, desc, tags = make_meta(caps[vid])
        vid_id = upload(access_token(), here / "videos" / f"{vid}.mp4", "【テスト】" + title, desc, tags, "private")
        print(f"テスト投稿（非公開）しました：{vid} https://youtu.be/{vid_id}（記録はしていません）"); return
    if not cfg.get("enabled"): print("youtube_config.json の enabled が false なので投稿しません（審査待ち）"); return
    if not force and not (18 <= now.hour <= 23): print(f"いまは {now:%H:%M}。投稿の時間（18:00〜23:59）ではないので何もしません"); return
    if not force and posted and posted[-1][1] == str(now.date()): print(f"今日はもう投稿済みです（{posted[-1][0]}）"); return
    vid = todo[0]; title, desc, tags = make_meta(caps[vid])
    token = access_token()
    for attempt in range(1, 4):
        try: vid_id = upload(token, here / "videos" / f"{vid}.mp4", title, desc, tags, "public"); break
        except RuntimeError as e:
            print(f"{attempt}回目の投稿に失敗：{e}")
            if attempt == 3: sys.exit("3回やり直しても投稿できませんでした")
            time.sleep(60)
    with pf.open("a") as f: f.write(f"{vid} {now.date()} {datetime.now(JST):%H:%M} https://youtube.com/shorts/{vid_id}\n")
    print(f"投稿しました：{vid} https://youtube.com/shorts/{vid_id}（残り {len(todo) - 1} 本）")

if __name__ == "__main__":
    main()
