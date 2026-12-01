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


def extract_all(src, prefix):
    """One decode: frame k*step lands in prefix{k}.png (k = 0, 1, 2, ...)."""
    dest = os.path.join(opt["sheets"], "frames", f"{prefix}%04d.png")
    if os.path.exists(os.path.join(opt["sheets"], "frames", f"{prefix}0001.png")):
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
            f"select='not(mod(n,{step}))',scale=400:225",
            "-vsync",
            "vfr",
            dest,
        ]
    )


def grab(prefix, frame):
    k = frame // step + 1  # ffmpeg image2 sequence starts at 1
    return os.path.join(opt["sheets"], "frames", f"{prefix}{k:04d}.png")


extract_all(opt["ref"], "r")
extract_all(opt["rec"], "m")

sheet = 0
for i in range(0, len(frames), rows):
    chunk = frames[i : i + rows]
    canvas = Image.new("RGB", (820, 225 * len(chunk) + 8), (20, 20, 20))
    draw = ImageDraw.Draw(canvas)
    for row, f in enumerate(chunk):
        rp = grab("r", f)
        mp = grab("m", f)
        canvas.paste(Image.open(rp), (8, 8 + row * 225))
        canvas.paste(Image.open(mp), (412, 8 + row * 225))
        draw.text((8, 8 + row * 225), f"f={f} REF", fill=(255, 220, 0))
        draw.text((412, 8 + row * 225), f"f={f} REC", fill=(255, 220, 0))
    path = os.path.join(opt["sheets"], f"sheet-{sheet:02d}.png")
    canvas.save(path)
    print("wrote", path)
    sheet += 1
