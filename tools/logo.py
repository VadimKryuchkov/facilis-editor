#!/usr/bin/env python3
# Итоговый знак Facilis Editor: вариант B из ревизии 18 — копия референса
# fast-dark-fine (центролинии и ширины лент сняты с картинки по пикселям).
# Печатает SVG-знак в координатах 0..100 x 0..100 (пропорции 477x320 сохранены).
import math

ARC = [(0.4, 66.7, 1.7), (6.2, 64.2, 3.3), (12.1, 60.9, 4.4), (17.9, 56.7, 6.7),
       (23.8, 51.8, 8.3), (28.7, 46.0, 10.6), (32.1, 40.2, 10.6), (35.4, 34.4, 12.2),
       (41.2, 28.6, 8.9), (47.1, 22.8, 8.9), (52.9, 20.3, 9.4), (58.8, 16.2, 12.8),
       (64.6, 14.5, 13.3), (70.4, 14.5, 12.2), (76.2, 13.7, 11.7), (82.1, 12.0, 8.3),
       (87.9, 9.5, 6.1), (93.8, 6.2, 3.9), (99.6, 1.2, 1.7)]

MID = [(38.8, 50.1, 1.7), (42.1, 46.8, 2.2), (45.4, 43.5, 6.1), (48.8, 41.0, 8.3),
       (52.1, 40.2, 11.1), (55.4, 39.3, 13.3), (58.8, 38.5, 15.0), (62.1, 37.7, 15.0),
       (65.4, 37.7, 15.0), (68.8, 36.9, 15.0), (72.1, 36.0, 13.3), (75.4, 35.2, 11.1),
       (78.8, 33.5, 8.9), (82.1, 31.1, 7.2), (85.4, 28.6, 5.6), (88.8, 25.3, 3.3),
       (91.2, 22.0, 1.7)]


def catmull(vals, n=12):
    seq = [vals[0]] + list(vals) + [vals[-1]]
    out = []
    for i in range(1, len(seq) - 2):
        p0, p1, p2, p3 = seq[i-1], seq[i], seq[i+1], seq[i+2]
        for j in range(n):
            t = j / n
            t2, t3 = t*t, t*t*t
            out.append(tuple(
                0.5*((2*p1[k]) + (-p0[k]+p2[k])*t +
                     (2*p0[k]-5*p1[k]+4*p2[k]-p3[k])*t2 +
                     (-p0[k]+3*p1[k]-3*p2[k]+p3[k])*t3)
                for k in range(3)))
    out.append(tuple(vals[-1]))
    return out


def ribbon(pts, c):
    line = catmull(pts)
    m = len(line)
    left, right = [], []
    for idx, (x, y, w) in enumerate(line):
        if idx == 0:
            dx, dy = line[1][0]-x, line[1][1]-y
        elif idx == m - 1:
            dx, dy = x-line[idx-1][0], y-line[idx-1][1]
        else:
            dx, dy = line[idx+1][0]-line[idx-1][0], line[idx+1][1]-line[idx-1][1]
        ln = math.hypot(dx, dy) or 1
        nx, ny = -dy/ln, dx/ln
        hw = max(0.35, w)/2
        left.append((x + nx*hw, y + ny*hw))
        right.append((x - nx*hw, y - ny*hw))
    poly = left + right[::-1]
    return ('<path d="M' + " L".join(f"{x:.2f} {y:.2f}" for x, y in poly)
            + f' Z" fill="{c}"/>')


def mark(color="#e6e6f2", pad=0.0):
    """Знак: занимает 0..100 по x и 16.45..83.55 по y (высота 67.1)."""
    s = 1.0 - 2*pad/100.0
    off = (100 - 100*s)/2
    inner = ribbon(ARC, color) + ribbon(MID, color)
    return (f'<g transform="translate({off:.2f} {16.45 + (67.1*(1-s))/2:.2f}) '
            f'scale({s:.4f})">{inner}</g>')


if __name__ == '__main__':
    svg = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">'
           + mark() + '</svg>')
    print(svg)
