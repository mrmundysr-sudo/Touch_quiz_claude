#!/usr/bin/env python3
"""Draws two printed-looking test pages (questions, answer key) and the text-recognition result a reader would return for each
(line and word boxes, normalised, y down). Used by the browser end-to-end check, which stands in for the on-device reader."""
import json
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parent.parent / "tests" / "fixtures"
FONT = next((p for p in ["/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "/usr/share/fonts/dejavu/DejaVuSans.ttf"] if Path(p).exists()), None)
font = ImageFont.truetype(FONT, 34) if FONT else ImageFont.load_default()

def page(name, lines, W=1000, H=1000):
    im = Image.new("RGB", (W, H), "white"); d = ImageDraw.Draw(im); y = 70; out = []
    for text in lines:
        if text == "":
            y += 40; continue
        x = 80; words = []
        for w in text.split(" "):
            bb = d.textbbox((x, y), w, font=font); d.text((x, y), w, font=font, fill="black")
            words.append({"text": w, "box": {"x": bb[0] / W, "y": bb[1] / H, "w": (bb[2] - bb[0]) / W, "h": (bb[3] - bb[1]) / H}})
            x = bb[2] + d.textlength(" ", font=font)
        x0 = words[0]["box"]["x"]; x1 = words[-1]["box"]["x"] + words[-1]["box"]["w"]; ys = [w["box"]["y"] for w in words]; hs = [w["box"]["h"] for w in words]
        out.append({"text": text, "box": {"x": x0, "y": min(ys), "w": x1 - x0, "h": max(hs)}, "words": words}); y += 58
    im.save(OUT / f"{name}.png"); (OUT / f"{name}.json").write_text(json.dumps({"width": W, "height": H, "lines": out}))

page("quiz-page", ["Biology Chapter 4 Review", "", "1. Which organelle produces ATP?", "A. Nucleus", "B. Mitochondrion", "C. Ribosome", "D. Golgi body", "",
                   "2. Select all prime numbers.", "A. 4", "B. 5", "C. 6", "D. 7", "", "3. What is photosynthesis?"])
page("key-page", ["Answer Key", "", "1. B", "2. B, D", "3. Plants make food from light"])
print("fixtures written to", OUT)
