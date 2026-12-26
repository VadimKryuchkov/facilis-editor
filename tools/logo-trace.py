#!/usr/bin/env python3
"""Трассировка финального логотипа Facilis Editor (PNG с прозрачным фоном) в SVG.

Запуск:
    python3 tools/logo-trace.py <logo.png> [out_dir]   # out_dir = facilis/

Нужны numpy, Pillow и potracer (pip install potracer).

Пиксели: альфа > 128 -> «чернила», цвет -> ближайший из палитры.
Знак: три наложенных слоя, рисуем снизу вверх (maroon -> red -> orange),
нижние маски = объединение с верхними — между цветами нет швов.
Текст: строка 1 («Facilis») maroon, строка 2 («Editor») pink.
Пишет: logo.svg (знак + текст), logo-mark.svg (только знак),
logo-mark-mono.svg (знак одним цветом, fill="currentColor").
Цвета сняты с финального логотипа (PNG 1448x1086): знак — три слоя,
«Facilis» — maroon, «Editor» — pink. MARK_X1 и TEXT_SPLIT_Y — границы
знак/текст и строка/строка в координатах этого PNG.
"""
import sys
from collections import deque

import numpy as np
import potrace
from PIL import Image

# цвета, снятые с финального логотипа
ORANGE = (231, 117, 55)   # #E77537 — верх знака
RED = (216, 66, 86)       # #D84256 — середина знака
MAROON = (95, 22, 59)     # #5F163B — низ знака и слово «Facilis»
PINK = (223, 68, 89)      # #DF4459 — слово «Editor»

MARK_X1 = 640       # знак левее, текст правее
TEXT_SPLIT_Y = 557  # граница строк «Facilis» / «Editor»

# знак трассируем в 2x — острия, разрез и стыки слоёв сохраняются точнее
UP = 1
TURDSIZE = 20
ALPHAMAX = 1.0
OPT = 0.15


def clean(mask, min_area=600):
    """Убрать мелкие компоненты — антиалиасную пыль на краях."""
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
    """potrace читает маску как чёрное на белом, поэтому отдаём ~mask."""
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

    # наложение: нижние слои = объединение с верхними
    layers["red"] |= layers["orange"]
    layers["maroon"] |= layers["red"]

    # текст: две строки, каждая своим цветом
    text_ink = np.zeros_like(ink)
    text_ink[:, MARK_X1:] = ink[:, MARK_X1:]
    text_ink = clean(text_ink, min_area=60)
    row1 = np.zeros_like(ink)
    row2 = np.zeros_like(ink)
    row1[:TEXT_SPLIT_Y] = text_ink[:TEXT_SPLIT_Y]
    row2[TEXT_SPLIT_Y:] = text_ink[TEXT_SPLIT_Y:]

    # (имя, маска, цвет, текстовая ли)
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
            # текст мельче и тоньше — трассируем по пикселям, без сглаживания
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

    # монохром: один силуэт знака, цвет берётся из CSS (currentColor)
    mono_mask = layers["maroon"] | layers["red"] | layers["orange"]
    mono_path, curves = paths_for(mono_mask)
    print(f"  mono: curves={curves} area={int(mono_mask.sum())}", file=sys.stderr)
    write("logo-mark-mono.svg",
          [f'  <path fill="currentColor" fill-rule="evenodd" d="{mono_path}"/>'],
          bbox([mono_mask]))


if __name__ == "__main__":
    build(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else ".")
