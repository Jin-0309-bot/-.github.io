"""1分キッチン：30秒解説ラボで流す「元気な宣伝動画」（1本で1アカウント、8本）。
あるある → そんな時は！ → 料理の表紙3枚 → 保存＆フォローの呼びかけ。声は春日部つむぎ。
使い方：python3 make_promo2.py <kitchen-posts のフォルダ> <出力フォルダ> [アカウント名...]
VOICEVOX（127.0.0.1:50021）が必要。"""
import io, json, subprocess, sys, urllib.request, urllib.parse, wave
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

here = Path(__file__).parent
ICONS = here.parent / "icons"
W, H, FPS = 1080, 1920, 30
CREAM, INK, SUB, RED, WHITE, YEL, NAVY = (243, 237, 228), (43, 33, 28), (107, 90, 80), (232, 85, 61), (255, 255, 255), (255, 204, 41), (27, 42, 74)
FONT = "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc"
_f = {}
def F(s):
    if s not in _f: _f[s] = ImageFont.truetype(FONT, s, index=0)
    return _f[s]
SPK, CREDIT = 8, "VOICEVOX:春日部つむぎ"

# (キー, 名前, 読み, あるある(画面の2行), あるある(読み), 表紙の番号と読み, 呼びかけの「見返せる」)
G = [
 ("pasta", "パスタ", "パスタ", ["パスタ、いつも", "同じ味になっちゃう…！"], "パスタ、いつも同じ味になっちゃう！",
  [(0, "カルボナーラ"), (12, "ナポリタン"), (2, "ミートソース")], "作るときに"),
 ("side", "前菜・副菜", "前菜と副菜", ["あと1品", "ほしいのに…！"], "あと1品、ほしいのに！",
  [(0, "おひたし"), (1, "きんぴら"), (7, "ポテトサラダ")], "作るときに"),
 ("main", "主菜", "主菜", ["今日のおかず", "決まらない…！"], "今日のおかず、決まらない！",
  [(0, "しょうが焼き"), (13, "ハンバーグ"), (1, "照り焼き")], "作るときに"),
 ("soup", "汁物", "汁物", ["あったかい汁物が", "飲みたい…！"], "あったかい汁物が、飲みたい！",
  [(1, "豚汁"), (2, "ミネストローネ"), (6, "ポタージュ")], "作るときに"),
 ("don", "一品もの・丼", "一品もの、どんぶり", ["1品で", "お腹いっぱいになりたい…！"], "1品で、お腹いっぱいになりたい！",
  [(0, "親子丼"), (3, "オムライス"), (4, "天津飯")], "作るときに"),
 ("dessert", "デザート", "デザート", ["おうちで", "おやつを作りたい…！"], "おうちで、おやつを作りたい！",
  [(0, "プリン"), (3, "大学いも"), (12, "ティラミス")], "作るときに"),
 ("setsuyaku", "節約・リメイク", "節約、リメイク", ["冷蔵庫に", "もやししかない…！"], "冷蔵庫に、もやししかない！",
  [(1, "もやしだけでナムル"), (4, "キャベツだけでお好み焼き"), (0, "豆腐でカサ増しハンバーグ")], "作るときに"),
 ("zakki", "キッチン雑学", "キッチン雑学", ["みりん", "切らしちゃった…！"], "みりん、切らしちゃった！",
  [(0, "みりんの代わり"), (1, "鍋の焦げの落とし方"), (2, "白菜の選び方")], "困ったときに"),
]

def post(path, params, body=None):
    r = urllib.request.Request(f"http://127.0.0.1:50021{path}?{urllib.parse.urlencode(params)}",
        data=json.dumps(body).encode() if body is not None else b"", method="POST", headers={"Content-Type": "application/json"})
    return urllib.request.urlopen(r).read()
def tts(text, out, speed=1.2, pitch=0.03, inton=1.25):
    q = json.loads(post("/audio_query", {"text": text, "speaker": SPK}))
    q.update(speedScale=speed, pitchScale=pitch, intonationScale=inton, outputSamplingRate=48000, outputStereo=True,
             prePhonemeLength=0.05, postPhonemeLength=0.1)
    b = post("/synthesis", {"speaker": SPK}, q); out.write_bytes(b)
    with wave.open(io.BytesIO(b)) as w: return w.getnframes() / w.getframerate()

def ease(x): x = max(0.0, min(1.0, x)); return 1 - (1 - x) ** 3
def pop(x):  # 0→1.12→1 のはずむ動き
    x = max(0.0, min(1.0, x))
    return 1.12 * ease(x / 0.6) if x < 0.6 else 1.12 - 0.12 * ease((x - 0.6) / 0.4)

def text_img(t, size, color, stroke=0, sc=None):
    f = F(size); d0 = ImageDraw.Draw(Image.new("RGB", (1, 1)))
    bb = d0.textbbox((0, 0), t, font=f, stroke_width=stroke)
    im = Image.new("RGBA", (bb[2] - bb[0] + 8, bb[3] - bb[1] + 8), (0, 0, 0, 0))
    ImageDraw.Draw(im).text((4 - bb[0], 4 - bb[1]), t, font=f, fill=color, stroke_width=stroke, stroke_fill=sc)
    return im
def paste_c(base, im, cy, scale=1.0, dx=0):
    if scale <= 0.01: return
    if scale != 1.0: im = im.resize((max(1, int(im.width * scale)), max(1, int(im.height * scale))))
    base.alpha_composite(im, (int((W - im.width) / 2 + dx), int(cy - im.height / 2)))
def fit_size(t, size, maxw=980):
    while size > 40 and ImageDraw.Draw(Image.new("RGB", (1, 1))).textlength(t, font=F(size)) > maxw: size -= 4
    return size
def pill_img(t, size, bg, fg):
    f = F(size); w = int(ImageDraw.Draw(Image.new("RGB", (1, 1))).textlength(t, font=f)); px, py = 46, 20
    im = Image.new("RGBA", (w + px * 2, size + py * 2 + 10), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    d.rounded_rectangle([0, 0, im.width - 1, im.height - 1], radius=im.height // 2, fill=bg)
    d.text((px, py - 4), t, font=f, fill=fg); return im
def icon_img(key, size):
    ic = Image.open(ICONS / f"icon_{key}.png").convert("RGBA").resize((size, size))
    m = Image.new("L", (size, size), 0); ImageDraw.Draw(m).ellipse([0, 0, size - 1, size - 1], fill=255)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0)); out.paste(ic, (0, 0), m); return out
def credit(base, dark=False):
    paste_c(base, text_img(CREDIT, 30, (255, 220, 210) if dark else SUB), H - 90)

def build(kp, outdir, g):
    key, name, yomi, hook, hook_say, picks, when = g
    caps = json.loads((kp / "captions.json").read_text()); q = json.loads((kp / "config.json").read_text())["accounts"][key]["queue"]
    w = outdir / "work2" / key; w.mkdir(parents=True, exist_ok=True)
    lines = [hook_say, f"そんな時は！1分キッチン、{yomi}！", "も！".join(p[1] for p in picks) + "も！",
             f"保存して、{when}見返せる！フォローして、料理の知識を身につけよう！"]
    durs = [tts(t, w / f"n{i}.wav") for i, t in enumerate(lines)]
    seg = [max(2.2, durs[0] + 0.35), max(2.6, durs[1] + 0.35), max(3.6, durs[2] + 0.35), durs[3] + 1.2]
    starts = [0.0]; [starts.append(starts[-1] + s) for s in seg[:-1]]; T = sum(seg)
    covers = [Image.open(kp / "images" / q[i] / "1.jpg").convert("RGB") for i, _ in picks]
    hook_imgs = [text_img(hook[0], fit_size(hook[0], 104), WHITE), text_img(hook[1], fit_size(hook[1], 118), YEL)]
    sonna = text_img("そんな時は！", 96, RED); ic = icon_img(key, 520)
    pill_main = pill_img(f"1分キッチン｜{name}", fit_size(f"1分キッチン｜{name}", 72, 900), RED, WHITE)
    labels = [pill_img(p[1], fit_size(p[1], 64, 900), WHITE, RED) for p in picks]
    cta = [text_img("保存して", 90, INK), text_img(f"{when}見返せる！", fit_size(f"{when}見返せる！", 90), INK),
           text_img("フォローして", 96, RED), text_img("料理の知識を", 100, RED), text_img("身につけよう！", 100, RED)]
    handle = pill_img(f"@ippun_kitchen.{key}", 56, NAVY, WHITE); ic_small = icon_img(key, 240)
    fr = w / "frames"; fr.mkdir(exist_ok=True)
    for old in fr.glob("*.png"): old.unlink()
    n = int(T * FPS)
    for k in range(n):
        t = k / FPS
        s = max(i for i in range(4) if starts[i] <= t); lt = t - starts[s]
        if s == 0:
            im = Image.new("RGBA", (W, H), RED + (255,))
            shake = 10 * (1 - ease(lt / 0.5)) * (1 if int(lt * 30) % 2 else -1)
            paste_c(im, hook_imgs[0], 820, pop(lt / 0.35), shake)
            paste_c(im, hook_imgs[1], 1000, pop((lt - 0.25) / 0.35), -shake)
            credit(im, dark=True)
        elif s == 1:
            im = Image.new("RGBA", (W, H), CREAM + (255,))
            paste_c(im, sonna, 420, pop(lt / 0.3))
            paste_c(im, ic, 900, pop((lt - 0.3) / 0.45))
            paste_c(im, pill_main, 1300, pop((lt - 0.6) / 0.35))
            credit(im)
        elif s == 2:
            im = Image.new("RGBA", (W, H), CREAM + (255,))
            per = seg[2] / 3; ci = min(2, int(lt / per)); ct = lt - ci * per
            z = 1.0 + 0.06 * (ct / per); c = covers[ci]
            cw, ch = int(W * z), int(1350 * z); cc = c.resize((cw, ch)).crop(((cw - W) // 2, (ch - 1350) // 2, (cw - W) // 2 + W, (ch - 1350) // 2 + 1350))
            sl = int(W * (1 - ease(ct / 0.18)))  # 右からすべり込む
            im.paste(cc, (sl, (H - 1350) // 2 - 60))
            paste_c(im, labels[ci], H - 250, pop((ct - 0.1) / 0.3))
            credit(im)
        else:
            im = Image.new("RGBA", (W, H), CREAM + (255,))
            paste_c(im, ic_small, 330, pop(lt / 0.35))
            ys = [560, 680, 900, 1030, 1160]
            for i, (ti, y) in enumerate(zip(cta, ys)): paste_c(im, ti, y, pop((lt - 0.15 - 0.22 * i) / 0.3))
            paste_c(im, handle, 1420, pop((lt - 1.4) / 0.35))
            credit(im)
        im.convert("RGB").save(fr / f"{k:05d}.png")
    # 音：ナレーションを各場面の頭に置き、場面の切り替わりに「ポン」
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=880:duration=0.12,afade=t=out:st=0.03:d=0.09,volume=0.35",
                    "-ar", "48000", "-ac", "2", str(w / "pop.wav")], check=True)
    ins, flt, k = [], [], 0; idx = 1  # 0 番目の入力は画像
    for i, st in enumerate(starts):
        ins += ["-i", str(w / f"n{i}.wav")]; flt.append(f"[{idx}:a]adelay={int(st * 1000 + 120)}|{int(st * 1000 + 120)}[a{k}]"); k += 1; idx += 1
        ins += ["-i", str(w / "pop.wav")]; flt.append(f"[{idx}:a]adelay={int(st * 1000)}|{int(st * 1000)}[a{k}]"); k += 1; idx += 1
    flt.append("".join(f"[a{i}]" for i in range(k)) + f"amix=inputs={k}:normalize=0,apad,atrim=0:{T:.2f},volume=2.2,alimiter=limit=0.95[a]")
    out = outdir / f"promo2_{key}.mp4"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-framerate", str(FPS), "-i", str(fr / "%05d.png"), *ins,
                    "-filter_complex", ";".join(flt), "-map", "0:v", "-map", "[a]", "-c:v", "libx264", "-pix_fmt", "yuv420p",
                    "-c:a", "aac", "-ar", "48000", "-movflags", "+faststart", "-shortest", str(out)], check=True)
    print(key, name, round(T, 2), "秒")

if __name__ == "__main__":
    kp, outdir = Path(sys.argv[1]), Path(sys.argv[2]); outdir.mkdir(parents=True, exist_ok=True)
    only = sys.argv[3:] or [g[0] for g in G]
    for g in G:
        if g[0] in only: build(kp, outdir, g)
