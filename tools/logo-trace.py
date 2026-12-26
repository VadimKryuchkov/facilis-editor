#!/usr/bin/env python3
# Трассировка логотипа Facilis Editor (bank-bird-gift.jpg) в SVG.
# Запуск: python3 tools/logo-trace.py logo.rgb facilis/logo.svg
# Нужны numpy и potracer (pip install potracer).
# Пиксели -> ближайший из 4 цветов. Знак: три наложенных слоя, рисуем снизу
# вверх (maroon -> red -> orange), нижние маски = объединение с верхними,
# чтобы между цветами не было швов. Текст: маска «не белый», слово «Facilis»
# maroon, «Editor» red. Дырки a/d/o остаются дырками (fill-rule evenodd).
import sys
from collections import deque

import numpy as np
import potrace

SRC = sys.argv[1]  # сырой rgb24 1280x960, снят с исходного JPEG
OUT = sys.argv[2] if len(sys.argv) > 2 else "logo.svg"
W, H = 1280, 960
MARK_X1 = 548
UP = 1

PALETTE = [
    ("white", (255, 255, 255)),
    ("orange", (227, 116, 57)),
    ("red", (206, 64, 74)),
    ("maroon", (95, 22, 56)),
]


def clean(mask, min_area=600):
    """Выкинуть мелкие компоненты — антиалиасные каймы на краях букв."""
    h, w = mask.shape
    lab = np.zeros((h, w), np.int32)
    keep = np.zeros_like(mask)
    for y in range(h):
        row = mask[y]
        for x in range(w):
            if row[x] and not lab[y, x]:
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
                    for py, pxx in pts:
                        keep[py, pxx] = True
    return keep


def paths_for(mask, scale=UP, turdsize=20, alphamax=1.0, opttolerance=0.25):
    """potrace читает маску как чёрное на белом, поэтому ~mask. маску внутри (Bitmap.invert), поэтому отдаём ~mask."""
    big = np.repeat(np.repeat(mask, scale, axis=0), scale, axis=1)
    plist = potrace.Bitmap(~big).trace(
        turdsize=max(2, turdsize * scale), alphamax=alphamax, opttolerance=opttolerance)
    k = 1.0 / scale
    out = []
    for curve in plist:
        sp = curve.start_point
        parts = [f"M{sp.x * k:.1f} {sp.y * k:.1f}"]
        for seg in curve.segments:
            if seg.is_corner:
                parts.append(
                    f"L{seg.c.x * k:.1f} {seg.c.y * k:.1f}"
                    f"L{seg.end_point.x * k:.1f} {seg.end_point.y * k:.1f}")
            else:
                parts.append(
                    f"C{seg.c1.x * k:.1f} {seg.c1.y * k:.1f} "
                    f"{seg.c2.x * k:.1f} {seg.c2.y * k:.1f} "
                    f"{seg.end_point.x * k:.1f} {seg.end_point.y * k:.1f}")
        parts.append("Z")
        out.append("".join(parts))
    return " ".join(out), len(plist)


def main():
    d = np.frombuffer(open(SRC, "rb").read(), dtype=np.uint8).reshape(H, W, 3).astype(np.int32)
    pal = np.array([c for _, c in PALETTE], dtype=np.int32)
    idx = ((d[:, :, None, :] - pal[None, None, :, :]) ** 2).sum(axis=3).argmin(axis=2)
    lum = d.mean(axis=2)

    masks = {}
    for i, (name, _) in enumerate(PALETTE):
        if name == "white":
            continue
        full = clean((idx == i) & (lum < 246))
        mark = np.zeros_like(full)
        mark[:, :MARK_X1 + 1] = full[:, :MARK_X1 + 1]
        # текст: маска «не белый» (антиалиасная кайма тоже буква), а цвет —
        # по тому, к какому из двух цветов текста пиксель ближе
        masks[name] = {"mark": mark, "text": None}

    text_ink = np.zeros((H, W), bool)
    text_ink[:, MARK_X1 + 1:] = (lum < 230)[:, MARK_X1 + 1:]
    text_ink = clean(text_ink, min_area=120)
    # «Facilis» (x < 820) — maroon, «Editor» — red; делим по пробелу между словами
    W_SPLIT = 820
    for name in ("maroon", "red"):
        m = np.zeros_like(text_ink)
        if name == "maroon":
            m[:, :W_SPLIT] = text_ink[:, :W_SPLIT]
        else:
            m[:, W_SPLIT:] = text_ink[:, W_SPLIT:]
        masks[name]["text"] = m

    # Знак: наложение слоёв (снизу вверх) — убирает швы между цветами.
    masks["red"]["mark"] |= masks["orange"]["mark"]
    masks["maroon"]["mark"] |= masks["red"]["mark"]

    colors = {n: c for n, c in PALETTE}
    order = [("maroon", "mark"), ("maroon", "text"),
             ("red", "mark"), ("red", "text"),
             ("orange", "mark")]

    body = []
    for name, kind in order:
        mask = masks[name][kind]
        path, ncurves = paths_for(mask)
        ys, xs = np.where(mask)
        print(f"{name}/{kind}: curves={ncurves} area={int(mask.sum())} "
              f"x={xs.min()}..{xs.max()} y={ys.min()}..{ys.max()} len={len(path)}",
              file=sys.stderr)
        hexc = "#%02X%02X%02X" % colors[name]
        body.append(f'  <path fill="{hexc}" fill-rule="evenodd" d="{path}"/>')

    # рамка по всему, что нарисовано
    union = np.zeros((H, W), bool)
    union |= text_ink
    for m in masks.values():
        union |= m["mark"]
    ys_all, xs_all = np.where(union)
    x0, x1 = xs_all.min() - 8, xs_all.max() + 9
    y0, y1 = ys_all.min() - 8, ys_all.max() + 9
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" '
           f'viewBox="{x0} {y0} {x1 - x0} {y1 - y0}" '
           f'width="{x1 - x0}" height="{y1 - y0}">\n'
           + "\n".join(body) + "\n</svg>\n")
    out = OUT
    open(out, "w").write(svg)
    # копия в системе координат исходника — для сверки IoU (не нужна в репо)
    if len(sys.argv) > 3:
        open(sys.argv[3], "w").write(
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" '
            f'width="{W}" height="{H}">\n' + "\n".join(body) + "\n</svg>\n")
    print("svg bytes", len(svg), "viewBox", x0, y0, x1 - x0, y1 - y0, out, file=sys.stderr)


if __name__ == "__main__":
    main()
