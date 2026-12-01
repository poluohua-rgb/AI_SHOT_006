"""Contact sheets of aligned reference | recreation pairs, one row every N frames."""
import json
import os
import subprocess
import sys

from PIL import Image, ImageDraw

opt = json.loads(sys.argv[1])
os.makedirs(os.path.join(opt["sheets"], "frames"), exist_ok=True)
step = opt["step"]
rows = opt["rows"]
n = opt["frames"]
frames = list(range(0, n, step))


def grab(src, frame, dest):
    if os.path.exists(dest):
        return
    subprocess.check_call(
        [
            "ffmpeg",
            "-y",
            "-loglevel",
            "error",
            "-i",
            src,
            "-vf",
            f"select=eq(n\\,{frame}),scale=400:225",
            "-frames:v",
            "1",
            dest,
        ]
    )


sheet = 0
for i in range(0, len(frames), rows):
    chunk = frames[i : i + rows]
    canvas = Image.new("RGB", (820, 225 * len(chunk) + 8), (20, 20, 20))
    draw = ImageDraw.Draw(canvas)
    for row, f in enumerate(chunk):
        rp = os.path.join(opt["sheets"], "frames", f"r{f}.png")
        mp = os.path.join(opt["sheets"], "frames", f"m{f}.png")
        grab(opt["ref"], f, rp)
        grab(opt["rec"], f, mp)
        canvas.paste(Image.open(rp), (8, 8 + row * 225))
        canvas.paste(Image.open(mp), (412, 8 + row * 225))
        draw.text((8, 8 + row * 225), f"f={f} REF", fill=(255, 220, 0))
        draw.text((412, 8 + row * 225), f"f={f} REC", fill=(255, 220, 0))
    path = os.path.join(opt["sheets"], f"sheet-{sheet:02d}.png")
    canvas.save(path)
    print("wrote", path)
    sheet += 1
