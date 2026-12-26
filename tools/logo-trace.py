#!/usr/bin/env python3
"""Trace the final Facilis Editor logo (PNG with transparent background) into SVG.

Usage:
    python3 tools/logo-trace.py <logo.png> [out_dir]   # out_dir = facilis/

Requires numpy, Pillow and potracer (pip install potracer).

Pixels: alpha > 128 -> "ink", colour -> nearest in the palette.
Mark: three overlapping layers, drawn bottom-up (maroon -> red -> orange),
lower masks = union with the upper ones — no seams between the colours.
Text: line 1 ("Facilis") maroon, line 2 ("Editor") pink.
Writes: logo.svg (mark + text), logo-mark.svg (mark only),
logo-mark-mono.svg (mark in one colour, fill="currentColor").
Colours sampled from the final logo (PNG 1448x1086): mark — three layers,
"Facilis" — maroon, "Editor" — pink. MARK_X1 and TEXT_SPLIT_Y are the
mark/text and line/line boundaries in this PNG's coordinates.
"""
import sys
from collections import deque

import numpy as np
import potrace
from PIL import Image

# colours sampled from the final logo
ORANGE = (231, 117, 55)   # #E77537 — top of the mark
RED = (216, 66, 86)       # #D84256 — middle of the mark
MAROON = (95, 22, 59)     # #5F163B — bottom of the mark and the word "Facilis"
PINK = (223, 68, 89)      # #DF4459 — the word "Editor"

MARK_X1 = 640       # mark to the left, text to the right
TEXT_SPLIT_Y = 557  # "Facilis" / "Editor" line boundary

# trace the mark at 2x — tips, the slit and layer joints are kept more accurately
UP = 1
TURDSIZE = 20
ALPHAMAX = 1.0
OPT = 0.15


def clean(mask, min_area=600):
    """Drop small components — antialiasing dust at the edges."""
    h, w = mask.shape
    lab = np.zeros((h, w), np.int32)
    keep = np.zeros_like(mask)
    for y in range(h):
        for x in range(w):
            if mask[y, x] and not lab[y, x]:
                q = deque([(y, x)])
                lab[y, x] = 1
                pts = []
                while q:
                    cy, cx = q.popleft()
                    pts.append((cy, cx))
                    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not lab[ny, nx]:
                            lab[ny, nx] = 1
                            q.append((ny, nx))
                if len(pts) >= min_area:
                    for py, px in pts:
                        keep[py, px] = True
    return keep


def paths_for(mask, up=UP, turdsize=TURDSIZE, opt=OPT):
    """potrace reads the mask as black on white, so we pass ~mask."""
    big = np.repeat(np.repeat(mask, up, axis=0), up, axis=1) if up > 1 else mask
    plist = potrace.Bitmap(~big).trace(
        turdsize=max(2, turdsize * up), alphamax=ALPHAMAX, opttolerance=opt)
    k = 1.0 / up
    out = []
    for curve in plist:
        sp = curve.start_point
        parts = [f"M{sp.x * k:.1f} {sp.y * k:.1f}"]
        for seg in curve.segments:
            if seg.is_corner:
                parts.append(f"L{seg.c.x * k:.1f} {seg.c.y * k:.1f}"
                             f"L{seg.end_point.x * k:.1f} {seg.end_point.y * k:.1f}")
            else:
                parts.append(f"C{seg.c1.x * k:.1f} {seg.c1.y * k:.1f} "
                             f"{seg.c2.x * k:.1f} {seg.c2.y * k:.1f} "
                             f"{seg.end_point.x * k:.1f} {seg.end_point.y * k:.1f}")
        parts.append("Z")
        out.append("".join(parts))
    return " ".join(out), len(plist)


def hexc(c):
    return "#%02X%02X%02X" % c


def build(img_path, out_dir="."):
    im = Image.open(img_path).convert("RGBA")
    arr = np.array(im).astype(np.int32)
    rgb, al = arr[:, :, :3], arr[:, :, 3]
    ink = al > 128

    pal = np.array([ORANGE, RED, MAROON], dtype=np.int32)
    idx = ((rgb[:, :, None, :] - pal[None, None, :, :]) ** 2).sum(axis=3).argmin(axis=2)

    mark_ink = np.zeros_like(ink)
    mark_ink[:, :MARK_X1] = ink[:, :MARK_X1]
    layers = {}
    for name, i in (("orange", 0), ("red", 1), ("maroon", 2)):
        layers[name] = clean(mark_ink & (idx == i))
        print(f"mark {name}: area {int(layers[name].sum())}", file=sys.stderr)

    # overlap: lower layers = union with the upper ones
    layers["red"] |= layers["orange"]
    layers["maroon"] |= layers["red"]

    # text: two lines, each in its own colour
    text_ink = np.zeros_like(ink)
    text_ink[:, MARK_X1:] = ink[:, MARK_X1:]
    text_ink = clean(text_ink, min_area=60)
    row1 = np.zeros_like(ink)
    row2 = np.zeros_like(ink)
    row1[:TEXT_SPLIT_Y] = text_ink[:TEXT_SPLIT_Y]
    row2[TEXT_SPLIT_Y:] = text_ink[TEXT_SPLIT_Y:]

    # (name, mask, colour, is_text)
    full = [
        ("maroon", layers["maroon"], MAROON, False),
        ("facilis", row1, MAROON, True),
        ("red", layers["red"], RED, False),
        ("orange", layers["orange"], ORANGE, False),
        ("editor", row2, PINK, True),
    ]

    def emit(items):
        body = []
        for name, mask, color, is_text in items:
            # text is smaller and thinner — trace pixel by pixel, without smoothing
            path, curves = paths_for(mask, up=1, turdsize=4, opt=0.1) if is_text \
                else paths_for(mask)
            print(f"  {name}: curves={curves} area={int(mask.sum())}", file=sys.stderr)
            body.append(f'  <path fill="{hexc(color)}" fill-rule="evenodd" d="{path}"/>')
        return body

    body_full = emit(full)
    mark_only = [("maroon", layers["maroon"], MAROON, False),
                 ("red", layers["red"], RED, False),
                 ("orange", layers["orange"], ORANGE, False)]
    body_mark = emit(mark_only)

    def bbox(masks):
        u = np.zeros_like(ink)
        for m in masks:
            u |= m
        ys, xs = np.where(u)
        return (int(xs.min()) - 8, int(ys.min()) - 8,
                int(xs.max() - xs.min()) + 17, int(ys.max() - ys.min()) + 17)

    def write(name, body, box):
        svg = (f'<svg xmlns="http://www.w3.org/2000/svg" '
               f'viewBox="{box[0]} {box[1]} {box[2]} {box[3]}" '
               f'width="{box[2]}" height="{box[3]}">\n' + "\n".join(body) + "\n</svg>\n")
        open(f"{out_dir}/{name}", "w").write(svg)
        print(name, len(svg), "bytes, viewBox", box, file=sys.stderr)

    write("logo.svg", body_full,
          bbox([layers["maroon"], layers["red"], layers["orange"], row1, row2]))
    write("logo-mark.svg", body_mark,
          bbox([layers["maroon"], layers["red"], layers["orange"]]))

    # monochrome: one silhouette of the mark, colour comes from CSS (currentColor)
    mono_mask = layers["maroon"] | layers["red"] | layers["orange"]
    mono_path, curves = paths_for(mono_mask)
    print(f"  mono: curves={curves} area={int(mono_mask.sum())}", file=sys.stderr)
    write("logo-mark-mono.svg",
          [f'  <path fill="currentColor" fill-rule="evenodd" d="{mono_path}"/>'],
          bbox([mono_mask]))


if __name__ == "__main__":
    build(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else ".")
