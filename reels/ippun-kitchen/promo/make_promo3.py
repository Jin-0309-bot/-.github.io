"""30秒解説ラボ → 1分キッチン への誘導動画（1本で1アカウント、8本）。動きのある3Dクイズで、答えは言わずに誘導する。
問いかけ（30秒ラボの声）→ 1分キッチン登場（1分キッチンの声）→ 斜めの3Dクイズ＋カウントダウン → 「答えは1分キッチンで！」
料理の画像は使わず、アイコンと文字だけ。クイズの答えは、各アカウントの1〜2本目の投稿の「ポイント」に書いてある。
使い方：python3 make_promo3.py <出力フォルダ> [アカウント名...]　（VOICEVOX 127.0.0.1:50021 が必要）"""
import io, json, math, subprocess, sys, urllib.request, urllib.parse, wave
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

here = Path(__file__).parent
ICONS = here.parent / "icons"
W, H, FPS = 1080, 1920, 30
NAVY, NAVY2, YEL, RED, WHITE, INK, CREAM, GRAY = (14, 24, 44), (24, 40, 70), (255, 204, 41), (232, 85, 61), (255, 255, 255), (35, 30, 28), (250, 246, 238), (150, 165, 190)
FONT = "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc"
_f = {}
def F(s):
    if s not in _f: _f[s] = ImageFont.truetype(FONT, s, index=0)
    return _f[s]
LAB, KIT = 53, 8  # 麒ヶ島宗麟（30秒ラボ）、春日部つむぎ（1分キッチン）
CREDIT = "VOICEVOX:麒ヶ島宗麟、春日部つむぎ"

# (キー, 名前, 読み, 場面(2行), 場面の読み, 選択肢A, 選択肢B)
G = [
 ("pasta", "パスタ", "パスタ", ["カルボナーラの卵が", "ボソボソに…！"], "カルボナーラの卵が、ボソボソに！", "火にかけたまま混ぜる", "火を止めてから混ぜる"),
 ("side", "前菜・副菜", "前菜、副菜", ["きんぴらの食感が", "バラバラに…！"], "きんぴらの食感が、バラバラに！", "ごぼうの太さをそろえる", "長く煮込む"),
 ("main", "主菜", "主菜", ["照り焼きを", "香ばしくしたい！"], "照り焼きを、香ばしくしたい！", "皮目をしっかり焼く", "身の側をしっかり焼く"),
 ("soup", "汁物", "汁物", ["豚汁の豚肉は", "どうする？"], "豚汁の豚肉は、どうする？", "炒めてから煮る", "そのまま煮る"),
 ("don", "一品もの・丼", "一品もの、どんぶり", ["牛丼を", "つゆだくにしたい！"], "牛丼を、つゆだくにしたい！", "煮汁を多めにかける", "ごはんを少なめにする"),
 ("dessert", "デザート", "デザート", ["焼きりんごに", "向いているのは？"], "焼きりんごに、向いているのは？", "酸味のあるりんご", "甘みだけのりんご"),
 ("setsuyaku", "節約・リメイク", "節約、リメイク", ["もやしナムルが", "水っぽい…！"], "もやしナムルが、水っぽい！", "味をつけてからしぼる", "しぼってから味をつける"),
 ("zakki", "キッチン雑学", "キッチン雑学", ["みりんを", "切らした！"], "みりんを、切らした！", "酒＋砂糖", "酢＋砂糖"),
]

# 投稿する順＝パート番号（答えの投稿が出る順）
PART = {"pasta": 1, "zakki": 2, "soup": 3, "setsuyaku": 4, "side": 5, "don": 6, "main": 7, "dessert": 8}

def post(path, params, body=None):
    r = urllib.request.Request(f"http://127.0.0.1:50021{path}?{urllib.parse.urlencode(params)}",
        data=json.dumps(body).encode() if body is not None else b"", method="POST", headers={"Content-Type": "application/json"})
    return urllib.request.urlopen(r).read()
def tts(text, spk, out, speed=1.2, inton=1.3):
    q = json.loads(post("/audio_query", {"text": text, "speaker": spk}))
    q.update(speedScale=speed, intonationScale=inton, outputSamplingRate=48000, outputStereo=True, prePhonemeLength=0.05, postPhonemeLength=0.1)
    b = post("/synthesis", {"speaker": spk}, q); out.write_bytes(b)
    with wave.open(io.BytesIO(b)) as w: return w.getnframes() / w.getframerate()

def clamp(x): return max(0.0, min(1.0, x))
def ease(x): x = clamp(x); return 1 - (1 - x) ** 3
def back(x):  # 少し行き過ぎて戻る
    x = clamp(x); c = 1.7; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2

# ---- 部品 ----
def text_img(t, size, color, stroke=0, sc=(0, 0, 0)):
    f = F(size); bb = ImageDraw.Draw(Image.new("RGB", (1, 1))).textbbox((0, 0), t, font=f, stroke_width=stroke)
    im = Image.new("RGBA", (bb[2] - bb[0] + 10, bb[3] - bb[1] + 10), (0, 0, 0, 0))
    ImageDraw.Draw(im).text((5 - bb[0], 5 - bb[1]), t, font=f, fill=color, stroke_width=stroke, stroke_fill=sc); return im
def fit(t, size, maxw):
    d = ImageDraw.Draw(Image.new("RGB", (1, 1)))
    while size > 34 and d.textlength(t, font=F(size)) > maxw: size -= 2
    return size
def pill(t, size, bg, fg):
    f = F(size); w = int(ImageDraw.Draw(Image.new("RGB", (1, 1))).textlength(t, font=f)); px, py = 44, 20
    im = Image.new("RGBA", (w + px * 2, size + py * 2 + 10), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    d.rounded_rectangle([0, 0, im.width - 1, im.height - 1], radius=im.height // 2, fill=bg); d.text((px, py - 4), t, font=f, fill=fg); return im
def circle_icon(im, size):
    im = im.convert("RGBA").resize((size, size)); m = Image.new("L", (size, size), 0)
    ImageDraw.Draw(m).ellipse([0, 0, size - 1, size - 1], fill=255); out = Image.new("RGBA", (size, size), (0, 0, 0, 0)); out.paste(im, (0, 0), m)
    ring = ImageDraw.Draw(out); ring.ellipse([2, 2, size - 3, size - 3], outline=WHITE, width=max(4, size // 60)); return out
def lab_icon(size):  # 30秒解説ラボの本物のアイコン
    return circle_icon(Image.open(here.parent.parent / "30byo-kaisetsu" / "icon_30byo.png"), size)
def card(lines, w, h, bg, fg, sizes, accent=None):
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    d.rounded_rectangle([0, 0, w - 1, h - 1], radius=48, fill=bg, outline=accent or bg, width=8 if accent else 0)
    tot = sum(s * 1.35 for s in sizes); y = (h - tot) / 2
    for t, s in zip(lines, sizes):
        s = fit(t, s, w - 90); tw = d.textlength(t, font=F(s)); d.text(((w - tw) / 2, y), t, font=F(s), fill=fg); y += s * 1.35
    return im
def opt_card(letter, t, w, h):
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    d.rounded_rectangle([0, 0, w - 1, h - 1], radius=40, fill=NAVY2, outline=YEL, width=8)
    d.ellipse([34, (h - 110) / 2, 144, (h + 110) / 2], fill=YEL); lb = d.textbbox((0, 0), letter, font=F(70))
    d.text((89 - (lb[2] - lb[0]) / 2 - lb[0], h / 2 - (lb[3] - lb[1]) / 2 - lb[1]), letter, font=F(70), fill=NAVY)
    s = fit(t, 64, w - 220); d.text((180, h / 2 - s * 0.62), t, font=F(s), fill=WHITE); return im

# ---- 3D（斜めから見た板）----
def coeffs(dst, src):  # 出力の四隅 dst → 入力の四隅 src
    A, B = [], []
    for (x, y), (u, v) in zip(dst, src):
        A += [[x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]]; B += [u, v]
    return np.linalg.solve(np.array(A, float), np.array(B, float)).tolist()
def plane(base, im, cx, cy, ry=0.0, rx=0.0, rz=0.0, scale=1.0, alpha=1.0):
    """im を (cx,cy) を中心に、Y軸 ry・X軸 rx・Z軸 rz（度）回して、遠近をつけて貼る"""
    if scale <= 0.01 or alpha <= 0.01: return
    w, h = im.size; pts = []
    a, b, c = math.radians(ry), math.radians(rx), math.radians(rz); dist = 1800
    for px, py in [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)]:
        x, y = px * scale, py * scale
        x, y = x * math.cos(c) - y * math.sin(c), x * math.sin(c) + y * math.cos(c)
        x, z = x * math.cos(a), x * math.sin(a)
        y, z = y * math.cos(b) - z * math.sin(b), y * math.sin(b) + z * math.cos(b)
        k = dist / (dist + z); pts.append((cx + x * k, cy + y * k))
    if abs(math.cos(a)) < 0.04: return
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    x0, y0, x1, y1 = int(min(xs)) - 2, int(min(ys)) - 2, int(max(xs)) + 2, int(max(ys)) + 2
    if x1 - x0 < 2 or y1 - y0 < 2: return
    loc = [(x - x0, y - y0) for x, y in pts]
    src = [(0, 0), (w, 0), (w, h), (0, h)]
    if math.cos(a) < 0: src = [(w, 0), (0, 0), (0, h), (w, h)]  # 裏返ったときは左右反転しない
    t = im.transform((x1 - x0, y1 - y0), Image.PERSPECTIVE, coeffs(loc, src), Image.BICUBIC)
    if alpha < 1: t.putalpha(t.getchannel("A").point(lambda v: int(v * alpha)))
    base.alpha_composite(t, (x0, y0)) if x0 >= 0 and y0 >= 0 and x1 <= W and y1 <= H else paste_clip(base, t, x0, y0)
def paste_clip(base, t, x0, y0):
    l, tp = max(0, -x0), max(0, -y0); r, b = min(t.width, W - x0), min(t.height, H - y0)
    if r > l and b > tp: base.alpha_composite(t.crop((l, tp, r, b)), (x0 + l, y0 + tp))

def background(t, accent):
    im = Image.new("RGB", (W, H), NAVY); d = ImageDraw.Draw(im, "RGBA")
    off = (t * 80) % 240  # 斜めのしま模様が流れる（うすく）
    for i in range(-6, 16):
        x = i * 240 + off; d.polygon([(x, 0), (x + 90, 0), (x + 90 - 700, H), (x - 700, H)], fill=accent + (22,))
    return im.convert("RGBA")

def rise(base, im, cx, cy, x, dy=70, s0=0.9, spin=0):
    """下からスッと入って、少しはずんで止まる（傾けない）。x は 0→1 の進み具合。spin は回転（度、アイコン用）"""
    if x <= 0: return
    a = ease(x / 0.6); sc = s0 + (1 - s0) * back(x)
    plane(base, im, cx, cy + dy * (1 - ease(x)), ry=spin * (1 - ease(x)), scale=sc, alpha=a)

def build(outdir, g, part):
    key, name, yomi, scene, scene_say, oa, ob = g
    w = outdir / "work3" / key; w.mkdir(parents=True, exist_ok=True)
    final = part == max(PART.values())
    first = (LAB, "実はこの30秒解説ラボ、姉妹アカウントがあるって、知ってましたか！？") if part == 1 else \
            (LAB, f"30秒解説ラボの、姉妹アカウント紹介、最終回！パート{part}！") if final else (LAB, f"30秒解説ラボの、姉妹アカウント紹介、パート{part}！")
    lines = [first,
             (KIT, f"料理の知識なら、1分キッチンの、{yomi}！"),
             (KIT, f"こんな時、あなたなら、どうする？{scene_say}"),
             (KIT, f"答えが気になるかたは、1分キッチンの、{yomi}で！説明文の、アットマークから、チェックしてね！")]
    durs = [tts(t, s, w / f"n{i}.wav") for i, (s, t) in enumerate(lines)]
    COUNT = 3.0
    seg = [max(3.0, durs[0] + 0.4), max(2.8, durs[1] + 0.3), durs[2] + 0.3 + 0.6 + COUNT + 0.5, max(4.5, durs[3] + 1.0)]
    starts = [0.0]; [starts.append(starts[-1] + s) for s in seg[:-1]]; T = sum(seg)
    lab = lab_icon(300); kit_raw = Image.open(ICONS / f"icon_{key}.png"); kit = circle_icon(kit_raw, 420); kit_s = circle_icon(kit_raw, 300)
    if part == 1:
        h1 = [text_img("実はこの", 92, WHITE), text_img("30秒解説ラボ", 120, YEL, 6, NAVY), text_img("姉妹アカウントが", 92, WHITE), text_img("あるって知ってた！？", fit("あるって知ってた！？", 108, 1000), RED, 6, WHITE)]
    elif final:
        h1 = [text_img("30秒解説ラボの", 88, WHITE), text_img("姉妹アカウント紹介", fit("姉妹アカウント紹介", 112, 1000), YEL, 6, NAVY), text_img("最終回", 170, RED, 8, WHITE), text_img(f"Part.{part}", 110, WHITE)]
    else:
        h1 = [text_img("30秒解説ラボの", 88, WHITE), text_img("姉妹アカウント紹介", fit("姉妹アカウント紹介", 112, 1000), YEL, 6, NAVY), None, text_img(f"Part.{part}", 190, RED, 8, WHITE)]
    badge = pill("姉妹アカウント紹介 最終回" if final else f"姉妹アカウント紹介 Part.{part}", 36, (255, 255, 255, 40), WHITE)
    p_name = pill(f"1分キッチン｜{name}", fit(f"1分キッチン｜{name}", 72, 860), RED, WHITE)
    t_food = text_img("料理の知識なら", 84, WHITE)
    q_head = text_img("こんな時、", 84, WHITE); q_head2 = text_img("あなたならどうする？", 92, YEL, 5, NAVY)
    sc_card = card(scene, 900, 360, CREAM, INK, [72, 80], RED)
    a_card, b_card = opt_card("A", oa, 900, 170), opt_card("B", ob, 900, 170)
    qm = text_img("？", 360, YEL, 10, NAVY); qm_s = text_img("？", 150, YEL, 6, NAVY)
    e1 = text_img("答えが気になるかたは", 80, WHITE); e3 = text_img("説明文の @ から", 70, WHITE); e4 = text_img("チェックしてね！", 96, YEL, 5, NAVY)
    handle = pill(f"@ippun_kitchen.{key}", 58, YEL, NAVY); arr = text_img("▼", 90, YEL)
    fr = w / "frames"; fr.mkdir(exist_ok=True)
    for old in fr.glob("*.png"): old.unlink()
    for k in range(int(T * FPS)):
        t = k / FPS; s = max(i for i in range(4) if starts[i] <= t); lt = t - starts[s]
        im = background(t, YEL if s in (0, 2) else RED)
        if s > 0: plane(im, badge, 60 + badge.width / 2, 90)
        if s == 0:
            rise(im, lab, 540, 380, lt / 0.7, dy=40, spin=360)
            ys = [660, 800, 960, 1110] if part == 1 else [640, 780, 990, 1170] if final else [680, 820, None, 1060]
            for i, (ti, y) in enumerate(zip(h1, ys)):
                if ti is not None: rise(im, ti, 540, y, (lt - 0.3 - 0.22 * i) / 0.45)
        elif s == 1:
            m = ease(lt / 0.5)  # 30秒ラボのアイコンが左上へ小さく下がり、1分キッチンが入ってくる
            plane(im, lab, 540 - 330 * m, 420 - 20 * m, scale=1 - 0.45 * m, alpha=1 - 0.3 * m)
            rise(im, kit, 540, 640, (lt - 0.15) / 0.7, dy=90, s0=0.7, spin=540)
            rise(im, t_food, 540, 1010, (lt - 0.45) / 0.45)
            rise(im, p_name, 540, 1170, (lt - 0.65) / 0.45)
        elif s == 2:
            rise(im, q_head, 540, 260, lt / 0.45); rise(im, q_head2, 540, 370, (lt - 0.15) / 0.45)
            rise(im, sc_card, 540, 660, (lt - 0.35) / 0.5, dy=90)
            ta = durs[2] * 0.55
            rise(im, a_card, 540, 1010, (lt - ta) / 0.45); rise(im, b_card, 540, 1210, (lt - ta - 0.25) / 0.45)
            cs = durs[2] + 0.3 + 0.6
            if cs <= lt < cs + COUNT:
                rem = cs + COUNT - lt; n = math.ceil(rem)
                ring = Image.new("RGBA", (300, 300), (0, 0, 0, 0)); dr = ImageDraw.Draw(ring)
                dr.ellipse([10, 10, 290, 290], fill=NAVY + (230,), outline=GRAY, width=16)
                dr.arc([10, 10, 290, 290], -90, -90 + 360 * (rem / COUNT), fill=YEL, width=16)
                nb = dr.textbbox((0, 0), str(n), font=F(150)); dr.text((150 - (nb[2] - nb[0]) / 2 - nb[0], 150 - (nb[3] - nb[1]) / 2 - nb[1]), str(n), font=F(150), fill=WHITE)
                frac = n - rem; plane(im, ring, 540, 1530, scale=1 + 0.12 * max(0, 1 - frac / 0.2))
            if lt >= cs + COUNT:
                rise(im, qm, 540, 1520, (lt - cs - COUNT) / 0.45, dy=40, s0=0.6)
        else:
            rise(im, e1, 540, 470, lt / 0.45)
            rise(im, kit_s, 540, 740, (lt - 0.15) / 0.7, s0=0.7, spin=360); rise(im, qm_s, 760, 640, (lt - 0.3) / 0.45, dy=30, s0=0.6)
            rise(im, p_name, 540, 990, (lt - 0.4) / 0.45)
            rise(im, e3, 540, 1200, (lt - 1.1) / 0.45); rise(im, e4, 540, 1330, (lt - 1.3) / 0.45)
            bob = 12 * math.sin(lt * 6) if lt > 2.2 else 0
            rise(im, handle, 540, 1540, (lt - 1.7) / 0.45); rise(im, arr, 540, 1670 + bob, (lt - 1.9) / 0.45, dy=30)
        d = ImageDraw.Draw(im); ct = F(30); d.text(((W - d.textlength(CREDIT, font=ct)) / 2, H - 70), CREDIT, font=ct, fill=GRAY)
        im.convert("RGB").save(fr / f"{k:05d}.png")
    # 音：ナレーション、場面のはじめに「シュッ」、カウントダウンに「ピッ」、？で「ポン」
    def gen(name, expr): subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", expr, "-ar", "48000", "-ac", "2", str(w / name)], check=True)
    gen("whoosh.wav", "anoisesrc=d=0.25:c=pink:a=0.5,highpass=f=800,afade=t=in:d=0.08,afade=t=out:st=0.1:d=0.15")
    gen("tick.wav", "sine=frequency=1200:duration=0.08,afade=t=out:st=0.02:d=0.06,volume=0.5")
    gen("pon.wav", "sine=frequency=880:duration=0.25,afade=t=out:st=0.05:d=0.2,volume=0.5")
    ev = [(w / f"n{i}.wav", st + (0.15 if i else 0.25)) for i, st in enumerate(starts)] + [(w / "whoosh.wav", st) for st in starts]
    cs_abs = starts[2] + durs[2] + 0.3 + 0.6
    ev += [(w / "tick.wav", cs_abs + i) for i in range(3)] + [(w / "pon.wav", cs_abs + COUNT)]
    ins, flt = [], []
    for i, (f, st) in enumerate(ev):
        ins += ["-i", str(f)]; ms = int(st * 1000); flt.append(f"[{i + 1}:a]adelay={ms}|{ms}[a{i}]")
    flt.append("".join(f"[a{i}]" for i in range(len(ev))) + f"amix=inputs={len(ev)}:normalize=0,apad,atrim=0:{T:.2f},volume=2.2,alimiter=limit=0.95[a]")
    out = outdir / f"promo3_{key}.mp4"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-framerate", str(FPS), "-i", str(fr / "%05d.png"), *ins, "-filter_complex", ";".join(flt),
                    "-map", "0:v", "-map", "[a]", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-ar", "48000",
                    "-movflags", "+faststart", "-shortest", str(out)], check=True)
    print(key, name, round(T, 2), "秒")

if __name__ == "__main__":
    outdir = Path(sys.argv[1]); outdir.mkdir(parents=True, exist_ok=True)
    only = sys.argv[2:] or [g[0] for g in G]
    for g in G:
        if g[0] in only: build(outdir, g, PART[g[0]])
