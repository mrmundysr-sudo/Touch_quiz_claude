#!/usr/bin/env python3
"""Draws the Touch Quiz app icon (a study card with a lit LED) and writes everything the two platforms need into resources/."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter

OUT = Path(__file__).resolve().parent.parent / "resources"; OUT.mkdir(exist_ok=True)
FONT = next((p for p in ["/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf"] if Path(p).exists()), None)
GREEN, DEEP, CREAM, LED = (31, 77, 58), (20, 52, 38), (246, 240, 226), (53, 224, 107)

def card_layer(size, scale=1.0):
    """The artwork on a transparent canvas; `scale` shrinks it (for the adaptive icon's safe zone)."""
    S = size * 4; im = Image.new("RGBA", (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    w = int(S * 0.56 * scale); h = int(S * 0.44 * scale); cx = cy = S // 2
    # back card
    d.rounded_rectangle((cx - w // 2 + int(S * .05 * scale), cy - h // 2 - int(S * .07 * scale), cx + w // 2 + int(S * .05 * scale), cy + h // 2 - int(S * .07 * scale)), radius=int(S * .06 * scale), fill=(255, 255, 255, 120))
    # front card
    box = (cx - w // 2, cy - h // 2 + int(S * .03 * scale), cx + w // 2, cy + h // 2 + int(S * .03 * scale))
    sh = Image.new("RGBA", (S, S), (0, 0, 0, 0)); ImageDraw.Draw(sh).rounded_rectangle((box[0], box[1] + int(S * .02), box[2], box[3] + int(S * .02)), radius=int(S * .06 * scale), fill=(0, 0, 0, 90)); im = Image.alpha_composite(im, sh.filter(ImageFilter.GaussianBlur(S * .012))); d = ImageDraw.Draw(im)
    d.rounded_rectangle(box, radius=int(S * .06 * scale), fill=CREAM)
    f = ImageFont.truetype(FONT, int(S * 0.30 * scale)) if FONT else ImageFont.load_default()
    tw = d.textlength("Q", font=f); d.text((cx - tw / 2 - int(S * .02 * scale), box[1] + (box[3] - box[1]) * 0.5), "Q", font=f, fill=GREEN, anchor="lm")
    # the lit LED
    lx, ly, lr = box[2] - int(S * .075 * scale), box[1] + int(S * .075 * scale), int(S * .036 * scale)
    glow = Image.new("RGBA", (S, S), (0, 0, 0, 0)); ImageDraw.Draw(glow).ellipse((lx - lr * 2.2, ly - lr * 2.2, lx + lr * 2.2, ly + lr * 2.2), fill=LED + (170,)); im = Image.alpha_composite(im, glow.filter(ImageFilter.GaussianBlur(lr * 1.1))); d = ImageDraw.Draw(im)
    d.ellipse((lx - lr, ly - lr, lx + lr, ly + lr), fill=LED, outline=(27, 154, 71), width=max(2, lr // 5))
    return im.resize((size, size), Image.LANCZOS)

def background(size):
    im = Image.new("RGB", (size, size), GREEN); px = im.load()
    for y in range(size):
        t = y / size
        c = tuple(int(GREEN[i] * (1 - t) + DEEP[i] * t) for i in range(3))
        for x in range(size): px[x, y] = c
    return im

full = Image.alpha_composite(background(1024).convert("RGBA"), card_layer(1024, 1.0)).convert("RGB")
full.save(OUT / "icon-1024.png")
fg = card_layer(432, 0.62); fg.save(OUT / "android-foreground-432.png")      # adaptive icon: art kept inside the central 66%
Image.new("RGB", (512, 512), GREEN).save(OUT / "android-background.png")
full.resize((512, 512), Image.LANCZOS).save(OUT / "play-store-512.png")
print("icons written to", OUT)
