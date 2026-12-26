#!/usr/bin/env python3
"""Иконки и модуль для сайдбара Home Assistant из логотипа Facilis.

Что делает:
  python3 tools/icons.py            # пишет facilis/rootfs/usr/share/facilis/facilis-icons.js
  python3 tools/icons.py --html out.html  # HTML, где SVG-логотип рисуется в canvas 128x128 / 250x100
                                          # (icon.png, logo.png сохраняются из браузера: PIL/cairosvg не нужны)

Знак для сайдбара (panel_icon: facilis:mark) — монохромный силуэт из
facilis/logo-mark-mono.svg: один path, viewBox "84 248 549 611", fill=currentColor,
ha-icon красит его в цвет текста сайдбара. Цветные PNG (иконка магазина и логотип
страницы приложения) собираются из facilis/logo-mark.svg и facilis/logo.svg на
светлой подложке #f6f6fb: тёмно-бордовый слой на тёмной теме HA даёт контраст 1.4:1
и пропадает, поэтому подложка обязательна.
"""
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
ADDON = ROOT / "facilis"

JS_OUT = ADDON / "rootfs/usr/share/facilis/facilis-icons.js"
JS_TEMPLATE = """// Facilis Editor: знак для иконки панели в сайдбаре Home Assistant.
// Сгенерировано tools/icons.py из facilis/logo-mark-mono.svg — руками не править.
// Подключается через `frontend: extra_module_url: [/local/facilis-icons.js]`;
// panel_icon: facilis:mark — ha-icon берёт SVG-путь из window.customIcons['facilis'].
// Один цвет: fill в ha-svg-icon = currentcolor (цвет текста сайдбара).
window.customIcons = window.customIcons || {};
window.customIcons["facilis"] = {
  getIcon: async () => ({
    path: %s,
    viewBox: %s,
  }),
};
"""

HTML_TEMPLATE = """<!doctype html>
<meta charset="utf-8">
<title>Facilis: icon.png / logo.png из SVG</title>
<body style="background:#222;color:#eee;font:13px system-ui">
<p>Скачать <b>icon.png</b> (128×128) и <b>logo.png</b> (250×100) — кнопки ниже; положить в facilis/.</p>
<div id="out"></div>
<script>
const SVGS = {
  mark: %s,
  logo: %s,
};
async function render(svg, w, h, bg, radius, pad) {
  const img = new Image();
  img.src = "data:image/svg+xml;base64," + btoa(unescape(encodeURIComponent(svg)));
  await img.decode();
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d");
  if (bg) {
    ctx.beginPath();
    const r = radius;
    ctx.moveTo(r, 0); ctx.arcTo(w, 0, w, h, r); ctx.arcTo(w, h, 0, h, r);
    ctx.arcTo(0, h, 0, 0, r); ctx.arcTo(0, 0, w, 0, r); ctx.closePath();
    ctx.fillStyle = bg; ctx.fill();
  }
  const ratio = img.naturalWidth / img.naturalHeight;
  let dw = w, dh = h;
  if (ratio > w / h) dh = w / ratio; else dw = h * ratio;
  dw *= (1 - 2 * pad); dh *= (1 - 2 * pad);
  ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
  return c;
}
(async () => {
  const items = [
    ["icon.png", await render(SVGS.mark, 128, 128, "#f6f6fb", 24, 0.10)],
    ["logo.png", await render(SVGS.logo, 250, 100, "#f6f6fb", 16, 0.05)],
  ];
  for (const [name, c] of items) {
    const a = document.createElement("a");
    a.textContent = "Скачать " + name;
    a.download = name;
    a.href = c.toDataURL("image/png");
    a.style = "display:block;margin:8px 0;color:#9cf";
    document.getElementById("out").append(a, c);
  }
})();
</script>
"""


def build_js():
    svg = (ADDON / "logo-mark-mono.svg").read_text()
    d = re.search(r' d="([^"]*)"', svg).group(1)
    vb = re.search(r'viewBox="([^"]*)"', svg).group(1)
    assert 'fill="currentColor"' in svg, "logo-mark-mono.svg должен быть монохромным"
    JS_OUT.parent.mkdir(parents=True, exist_ok=True)
    JS_OUT.write_text(JS_TEMPLATE % (json.dumps(d), json.dumps(vb)))
    print("written", JS_OUT.relative_to(ROOT), JS_OUT.stat().st_size, "bytes")


def build_html(out):
    mark = (ADDON / "logo-mark.svg").read_text()
    logo = (ADDON / "logo.svg").read_text()
    pathlib.Path(out).write_text(HTML_TEMPLATE % (json.dumps(mark), json.dumps(logo)))
    print("written", out)


if __name__ == "__main__":
    if "--html" in sys.argv:
        build_html(sys.argv[sys.argv.index("--html") + 1])
    else:
        build_js()
