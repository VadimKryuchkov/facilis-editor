// Facilis Editor — фронт без фреймворков. Все URL относительные: ingress-префикс
// подставляет Supervisor, ведущий '/' увёл бы запрос в корень HA.
"use strict";

const S = {
  tabs: [],        // {path, text, saved, errors:[], scroll, folded:Set, show:[{mi,text}], ranges:Map}
  active: -1,
  expanded: new Set(),
  dirCache: new Map(),
  syntaxSeq: 0,
  syntaxTimer: null,
  find: { on: false, q: "", idx: 0 }
};

const $ = (sel, el) => (el || document).querySelector(sel);
const el = (tag, attrs, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === "class") n.className = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v);
  }
  for (const k of kids) if (k != null) n.append(k.nodeType ? k : document.createTextNode(String(k)));
  return n;
};

async function api(path, opts) {
  const r = await fetch("api/" + path, Object.assign({ headers: { "content-type": "application/json" } }, opts || {}));
  let data = null;
  try { data = await r.json(); } catch (_) {}
  if (!r.ok) {
    const code = (data && data.code) || "other";
    const err = new Error(t("err_" + code) || t("err_other"));
    err.code = code; err.detail = data && data.message; err.errors = data && data.errors;
    throw err;
  }
  return data;
}

function esc(s) { return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }

// --- Подсветка (YAML/JSON построчно, regex) ---
function hlLine(line, lang) {
  const e = esc(line);
  if (lang === "json") {
    return e
      .replace(/("(?:\\.|[^"\\])*")(\s*:)/g, '<span class="tok-k">$1</span>$2')
      .replace(/(:\s*)("(?:\\.|[^"\\])*")/g, '$1<span class="tok-s">$2</span>')
      .replace(/\b(true|false|null)\b/g, '<span class="tok-n">$1</span>')
      .replace(/(?<![\w"])(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)(?![\w"])/g, '<span class="tok-n">$1</span>');
  }
  if (lang === "yaml") {
    let m = e.match(/^(\s*)(#.*)$/);
    if (m) return m[1] + '<span class="tok-c">' + m[2] + "</span>";
    let out = e;
    out = out.replace(/^(\s*)(-\s)/, '$1<span class="tok-p">$2</span>');
    out = out.replace(/^(\s*(?:-\s+)?)([\w.$@/-]+)(\s*:)(?=\s|$)/, '$1<span class="tok-k">$2</span>$3');
    out = out.replace(/(:\s+)(.+?)(\s+#.*)?$/, function (_, a, v, c) {
      let t2 = v;
      if (/^-?\d+(\.\d+)?$/.test(t2) || /^(true|false|null|yes|no|on|off)$/i.test(t2)) t2 = '<span class="tok-n">' + t2 + "</span>";
      else t2 = '<span class="tok-s">' + t2 + "</span>";
      return a + t2 + (c ? '<span class="tok-c">' + c + "</span>" : "");
    });
    return out;
  }
  return e;
}

function langOf(path) {
  const ext = (path.split(".").pop() || "").toLowerCase();
  if (ext === "yaml" || ext === "yml") return "yaml";
  if (ext === "json") return "json";
  return "plain";
}

// --- Сворачивание блоков и отображение строк ---
// tab.show — видимые строки [{mi, text}], mi — индекс строки в tab.text.
function foldRanges(lines, lang) {
  const r = new Map();
  if (lang === "yaml") {
    const ind = lines.map(l => l.match(/^ */)[0].length);
    for (let i = 0; i < lines.length; i++) {
      const stripped = lines[i].replace(/#.*$/, "").trimEnd();
      if (!stripped) continue;
      const opener = /:$/.test(stripped) || stripped === "-" || /^-\s/.test(stripped);
      if (!opener) continue;
      const isKey = /:$/.test(stripped);
      let last = -1;
      for (let j = i + 1; j < lines.length; j++) {
        if (!lines[j].trim()) continue;
        // список может стоять на одном уровне с ключом: list:\n- x
        if (ind[j] > ind[i] || (isKey && ind[j] === ind[i] && /^-\s/.test(lines[j].trim()))) last = j; else break;
      }
      if (last > i) r.set(i, last);
    }
  } else if (lang === "json") {
    const ds = [], de = [];
    let depth = 0;
    for (let i = 0; i < lines.length; i++) {
      ds[i] = depth;
      let inStr = false, esc2 = false;
      for (const ch of lines[i]) {
        if (esc2) { esc2 = false; continue; }
        if (ch === "\\") { esc2 = true; continue; }
        if (ch === '"') { inStr = !inStr; continue; }
        if (inStr) continue;
        if (ch === "{" || ch === "[") depth++;
        else if (ch === "}" || ch === "]") depth = Math.max(0, depth - 1);
      }
      de[i] = depth;
    }
    for (let i = 0; i < lines.length; i++) {
      if (de[i] > ds[i]) {
        for (let j = i + 1; j < lines.length; j++) {
          if (de[j] <= ds[i]) { if (j - 1 > i) r.set(i, j - 1); break; }
        }
      }
    }
  }
  return r;
}

function rebuildShow(tab) {
  const lines = tab.text.split("\n");
  const lang = langOf(tab.path);
  tab.ranges = foldRanges(lines, lang);
  for (const f of [...tab.folded]) if (!tab.ranges.has(f)) tab.folded.delete(f);
  const show = [];
  let skipTo = -1;
  for (let i = 0; i < lines.length; i++) {
    if (i <= skipTo) continue;
    show.push({ mi: i, text: lines[i] });
    if (tab.folded.has(i)) skipTo = tab.ranges.get(i);
  }
  tab.show = show;
  return show.map(x => x.text).join("\n");
}

// Новые видимые строки (массив строк) → модель: заменяем изменившийся кусок,
// скрытые строки остаются на своих местах. Индексы свёрток сдвигаются на delta;
// правка самой строки-открывашки снимает её свёртку.
function applyEditToModel(tab, newShow) {
  const prev = tab.show.map(x => x.text);
  let p = 0;
  while (p < prev.length && p < newShow.length && prev[p] === newShow[p]) p++;
  let s = 0;
  while (s < prev.length - p && s < newShow.length - p && prev[prev.length - 1 - s] === newShow[newShow.length - 1 - s]) s++;
  const oldRange = tab.show.slice(p, prev.length - s);
  const ins = newShow.slice(p, newShow.length - s);
  const model = tab.text.split("\n");
  const at = oldRange.length ? oldRange[0].mi : (p < tab.show.length ? tab.show[p].mi : model.length);
  const del = new Set(oldRange.map(x => x.mi));
  const out = [];
  for (let i = 0; i < model.length; i++) {
    if (i === at) out.push(...ins);
    if (del.has(i)) continue;
    out.push(model[i]);
  }
  if (at >= model.length) out.push(...ins);
  tab.text = out.join("\n");
  const delta = ins.length - oldRange.length;
  if (tab.folded.size) {
    const nf = new Set();
    for (const f of tab.folded) {
      if (del.has(f)) continue;
      nf.add(f >= at ? f + delta : f);
    }
    tab.folded = nf;
  }
}

function paintHighlight() {
  const ta = $("#editor");
  if (!ta) return;
  const tab = S.tabs[S.active];
  const pre = $("#highlight");
  if (!tab) { pre.innerHTML = ""; return; }
  const lang = langOf(tab.path);
  const errLine = tab.errors && tab.errors.length ? tab.errors[0].line : 0;
  const lines = ta.value.split("\n");
  pre.innerHTML = lines.map((l, i) => {
    const mi = tab.show && tab.show[i] ? tab.show[i].mi : i;
    const cls = errLine && mi === errLine - 1 ? "errline" : "";
    return cls ? '<span class="' + cls + '">' + hlLine(l, lang) + "</span>" : hlLine(l, lang);
  }).join("\n") + "\n";
  pre.scrollTop = ta.scrollTop; pre.scrollLeft = ta.scrollLeft;
}

function renderGutter() {
  const g = $("#gutter");
  if (!g) return;
  const tab = S.tabs[S.active];
  g.innerHTML = "";
  if (!tab) return;
  const frag = document.createDocumentFragment();
  tab.show.forEach((ln, i) => {
    const has = tab.ranges.has(ln.mi);
    const folded = tab.folded.has(ln.mi);
    const hidden = has && !folded ? tab.ranges.get(ln.mi) - ln.mi : 0;
    const row = el("div", { class: "ln" },
      el("span", {
        class: "fold" + (has ? "" : " none") + (folded ? " folded" : ""),
        title: has ? (folded ? t("unfold") : t("fold")) : "",
        onclick: has ? () => toggleFold(ln.mi) : null
      }, has ? (folded ? "▸" : "▾") : ""),
      el("span", { class: "num" }, String(i + 1)));
    if (folded) row.title = t("unfold");
    frag.append(row);
  });
  g.append(frag);
  g.scrollTop = ($("#editor") || {}).scrollTop || 0;
}

function toggleFold(mi) {
  const tab = S.tabs[S.active];
  if (!tab) return;
  if (tab.folded.has(mi)) tab.folded.delete(mi); else tab.folded.add(mi);
  const ta = $("#editor");
  const caret = ta.selectionStart;
  const oldV = ta.value;
  const newV = rebuildShow(tab);
  if (newV !== oldV) {
    let pre = 0;
    while (pre < oldV.length && pre < newV.length && oldV[pre] === newV[pre]) pre++;
    const nc = caret <= pre ? caret : Math.max(pre, caret + (newV.length - oldV.length));
    ta.value = newV;
    ta.setSelectionRange(nc, nc);
  }
  paintHighlight();
  renderGutter();
  tab.scroll = ta.scrollTop;
}

// --- Дерево ---
async function loadDir(dir) {
  const data = await api("tree?path=" + encodeURIComponent(dir));
  S.dirCache.set(dir, data);
  return data;
}

function renderTree() {
  const box = $("#tree");
  if (!box) return;
  box.innerHTML = "";
  box.append(dirChildren(""));
}

function dirChildren(dir) {
  const frag = document.createDocumentFragment();
  const items = S.dirCache.get(dir) || [];
  if (dir && items.length === 0) frag.append(el("div", { class: "node", style: "cursor:default;color:var(--muted)" }, t("empty_dir")));
  for (const it of items) {
    const rel = dir ? dir + "/" + it.name : it.name;
    if (it.is_dir) {
      const open = S.expanded.has(rel);
      const n = el("div", { class: "node dir" + (open ? " open" : "") }, el("span", { class: "name" }, it.name),
        el("span", { class: "acts" }, el("button", { title: t("new_file"), onclick: e => { e.stopPropagation(); newFile(rel); } }, "+"),
          el("button", { title: t("rename"), onclick: e => { e.stopPropagation(); renamePath(rel); } }, "✎"),
          el("button", { title: t("delete"), onclick: e => { e.stopPropagation(); delPath(rel); } }, "✕")));
      n.addEventListener("click", async () => {
        if (S.expanded.has(rel)) S.expanded.delete(rel); else { S.expanded.add(rel); if (!S.dirCache.has(rel)) await loadDir(rel); }
        renderTree();
      });
      frag.append(n);
      if (open) {
        const c = el("div", { class: "children" });
        c.append(dirChildren(rel));
        frag.append(c);
      }
    } else {
      const act = S.tabs[S.active] && S.tabs[S.active].path === rel;
      const n = el("div", { class: "node file" + (act ? " active" : "") }, el("span", { class: "name" }, it.name),
        el("span", { class: "acts" }, el("button", { title: t("rename"), onclick: e => { e.stopPropagation(); renamePath(rel); } }, "✎"),
          el("button", { title: t("delete"), onclick: e => { e.stopPropagation(); delPath(rel); } }, "✕")));
      n.addEventListener("click", () => openFile(rel));
      frag.append(n);
    }
  }
  return frag;
}

// --- Вкладки и редактор ---
async function openFile(path) {
  let i = S.tabs.findIndex(t2 => t2.path === path);
  if (i < 0) {
    try {
      const data = await api("file?path=" + encodeURIComponent(path));
      S.tabs.push({ path, text: data.text, saved: data.text, errors: [], scroll: 0, folded: new Set(), show: [], ranges: new Map() });
      i = S.tabs.length - 1;
    } catch (e) { alert(e.message); return; }
  }
  S.active = i;
  renderTabs();
  showEditor();
  location.hash = "#/" + path;
  renderTree();
}

function renderTabs() {
  const bar = $("#tabs");
  bar.innerHTML = "";
  S.tabs.forEach((tab, i) => {
    const dirty = tab.text !== tab.saved;
    const n = el("div", { class: "tab" + (i === S.active ? " active" : "") + (dirty ? " dirty" : "") },
      el("span", { class: "name" }, tab.path.split("/").pop()),
      el("span", { class: "x", title: t("close"), onclick: e => { e.stopPropagation(); closeTab(i); } }, "×"));
    n.addEventListener("click", () => { S.active = i; renderTabs(); showEditor(); renderTree(); });
    bar.append(n);
  });
}

function closeTab(i) {
  const tab = S.tabs[i];
  if (tab.text !== tab.saved && !confirm(t("confirm_close"))) return;
  S.tabs.splice(i, 1);
  if (S.active >= S.tabs.length) S.active = S.tabs.length - 1;
  if (S.active === i && i < S.tabs.length) S.active = i;
  renderTabs();
  showEditor();
}

function showEditor() {
  const tab = S.tabs[S.active];
  const ta = $("#editor"), pre = $("#highlight"), status = $("#status");
  const errBox = $("#errbox");
  errBox.innerHTML = ""; errBox.style.display = "none";
  if (!tab) {
    ta.value = ""; ta.disabled = true;
    status.innerHTML = "<span>" + esc(t("no_open_files")) + "</span>";
    pre.innerHTML = ""; $("#gutter").innerHTML = "";
    $("#findBar").classList.remove("on");
    return;
  }
  ta.disabled = false;
  ta.value = rebuildShow(tab);
  ta.scrollTop = tab.scroll || 0;
  paintHighlight();
  renderGutter();
  renderStatus();
}

function renderStatus() {
  const tab = S.tabs[S.active];
  const status = $("#status"), errBox = $("#errbox");
  if (!tab) return;
  status.innerHTML = "";
  status.append(el("span", {}, tab.path));
  const dirty = tab.text !== tab.saved;
  status.append(el("span", { class: dirty ? "" : "ok" }, dirty ? t("not_saved") : t("saved")));
  errBox.innerHTML = "";
  if (tab.errors && tab.errors.length) {
    const e0 = tab.errors[0];
    status.append(el("span", { class: "err" }, t("line_col", { line: e0.line, col: e0.column })));
    errBox.style.display = "block";
    const code = "syn_" + e0.code;
    errBox.append(el("div", {}, t(code) !== code ? t(code) : t("syn_other")));
    if (e0.code !== "other" && e0.message) errBox.append(el("small", {}, e0.message));
  } else {
    errBox.style.display = "none";
    if (langOf(tab.path) !== "plain" && tab.syntaxChecked) {
      status.append(el("span", { class: "ok" }, t("syntax_ok")));
    }
  }
  status.append(el("span", { class: "spacer", style: "flex:1" }));
}

async function checkSyntaxNow(tab) {
  if (langOf(tab.path) === "plain") { tab.errors = []; tab.syntaxChecked = false; return []; }
  try {
    const r = await api("syntax", { method: "POST", body: JSON.stringify({ path: tab.path, text: tab.text }) });
    tab.errors = r.errors || [];
    tab.syntaxChecked = true;
  } catch (_) { /* сеть упала — оставляем прежние ошибки, сохранение всё равно проверит сервер */ }
  return tab.errors;
}

function scheduleSyntax() {
  clearTimeout(S.syntaxTimer);
  const seq = ++S.syntaxSeq;
  S.syntaxTimer = setTimeout(async () => {
    const tab = S.tabs[S.active];
    if (!tab) return;
    const errs = await checkSyntaxNow(tab);
    if (seq !== S.syntaxSeq) return;
    if (tab !== S.tabs[S.active]) { renderTabs(); return; }
    renderStatus();
    paintHighlight();
  }, 300);
}

async function saveActive() {
  const tab = S.tabs[S.active];
  if (!tab) return;
  const errs = await checkSyntaxNow(tab);
  if (errs.length) {
    renderStatus();
    paintHighlight();
    flash(t("save_blocked"), true);
    return;
  }
  try {
    const r = await api("file", { method: "POST", body: JSON.stringify({ path: tab.path, text: tab.text }) });
    tab.saved = tab.text;
    renderTabs(); renderStatus();
    flash(t("saved"));
  } catch (e) {
    if (e.code === "syntax_error" && e.errors) { tab.errors = e.errors; renderStatus(); paintHighlight(); }
    flash(e.message, true);
  }
}

let flashTimer = null;
function flash(msg, isErr) {
  const s = $("#status");
  const n = el("span", { class: isErr ? "err" : "ok" }, msg);
  s.append(n);
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => n.remove(), 3000);
}

// --- Файловые операции ---
async function newFile(dir) {
  const name = prompt(t("prompt_new_file"), dir ? dir + "/" : "");
  if (!name) return;
  const path = name.replace(/^\/+/, "");
  try {
    await api("file", { method: "POST", body: JSON.stringify({ path, text: "" }) });
    if (dir && !S.expanded.has(dir)) { S.expanded.add(dir); await loadDir(dir); }
    renderTree();
    await openFile(path);
  } catch (e) { alert(e.message); }
}

async function newDir(path) {
  const name = prompt(t("prompt_new_dir"), path ? path + "/" : "");
  if (!name) return;
  try { await api("mkdir", { method: "POST", body: JSON.stringify({ path: name.replace(/^\/+/, "") }) }); S.dirCache.clear(); await loadDir(""); renderTree(); }
  catch (e) { alert(e.message); }
}

async function renamePath(path) {
  const to = prompt(t("prompt_rename"), path);
  if (!to || to === path) return;
  try {
    await api("rename", { method: "POST", body: JSON.stringify({ from: path, to: to.replace(/^\/+/, "") }) });
    const tab = S.tabs.find(t2 => t2.path === path);
    if (tab) tab.path = to.replace(/^\/+/, "");
    S.dirCache.clear(); await loadDir("");
    renderTree(); renderTabs();
  } catch (e) { alert(e.message); }
}

async function delPath(path) {
  if (!confirm(t("confirm_delete", { path }))) return;
  try {
    await api("delete", { method: "POST", body: JSON.stringify({ path }) });
    const i = S.tabs.findIndex(t2 => t2.path === path);
    if (i >= 0) { S.tabs.splice(i, 1); if (S.active >= S.tabs.length) S.active = S.tabs.length - 1; renderTabs(); showEditor(); }
    S.dirCache.clear(); await loadDir("");
    renderTree();
  } catch (e) { alert(e.message); }
}

// --- Проверка конфига HA ---
async function checkHA() {
  const status = $("#status");
  try {
    const r = await api("check", { method: "POST" });
    const ok = r.result === "valid";
    status.append(el("span", { class: ok ? "ok" : "err" }, ok ? t("check_valid") : t("check_invalid") + (r.errors ? ": " + r.errors : "")));
    if (r.warnings) status.append(el("span", {}, t("warnings") + ": " + r.warnings));
  } catch (e) { status.append(el("span", { class: "err" }, e.message)); }
}

// --- История ---
async function showHistory() {
  const tab = S.tabs[S.active];
  if (!tab) return;
  let hist = [];
  try { hist = await api("history?path=" + encodeURIComponent(tab.path)); } catch (e) { alert(e.message); return; }
  const body = el("div", {});
  if (!hist.length) body.append(el("p", {}, t("no_history")));
  for (const c of hist) {
    const diffBox = el("pre", { class: "diff" });
    const restoreBtn = el("button", { class: "primary", onclick: async () => {
      if (!confirm(t("restore_confirm", { path: tab.path, hash: c.hash.slice(0, 7) }))) return;
      try {
        const r = await api("restore", { method: "POST", body: JSON.stringify({ path: tab.path, hash: c.hash }) });
        tab.text = r.text; tab.saved = r.text; tab.errors = []; tab.folded = new Set();
        renderTabs(); showEditor(); flash(t("restore_done"));
        overlay.remove();
      } catch (e) { alert(e.message); }
    } }, t("restore"));
    const item = el("div", { class: "hist-item" }, el("span", { class: "msg" }, c.message), el("span", { class: "time" }, c.time.slice(0, 16).replace("T", " ")));
    const viewBtn = el("button", { onclick: async () => {
      try {
        const d = await api("diff?path=" + encodeURIComponent(tab.path) + "&hash=" + c.hash);
        diffBox.innerHTML = "";
        for (const line of (d.diff || "").split("\n")) {
          const cls = line.startsWith("+") && !line.startsWith("+++") ? "add" : line.startsWith("-") && !line.startsWith("---") ? "del" : line.startsWith("@@") ? "hunk" : "";
          diffBox.append(el("span", { class: cls }, line + "\n"));
        }
        diffBox.scrollIntoView({ block: "nearest" });
      } catch (e) { alert(e.message); }
    } }, "diff");
    item.append(viewBtn, restoreBtn);
    body.append(item, diffBox);
  }
  const overlay = el("div", { class: "overlay", onclick: e => { if (e.target === overlay) overlay.remove(); } },
    el("div", { class: "panel" }, el("h3", {}, t("history") + ": " + tab.path), body,
      el("p", {}, el("button", { onclick: () => overlay.remove() }, t("close")))));
  document.body.append(overlay);
}

// --- Настройки ---
function showSettings() {
  const themeSel = el("select", {}, el("option", { value: "dark" }, t("theme_dark")), el("option", { value: "light" }, t("theme_light")));
  themeSel.value = document.documentElement.dataset.theme || "dark";
  themeSel.addEventListener("change", () => { document.documentElement.dataset.theme = themeSel.value; localStorage.setItem("facilis.theme", themeSel.value); });
  const fontSel = el("select", {}, ...["12", "14", "16", "18", "20"].map(v => el("option", { value: v }, v + " px")));
  fontSel.value = localStorage.getItem("facilis.font") || "14";
  fontSel.addEventListener("change", () => { document.documentElement.style.setProperty("--font-size", fontSel.value + "px"); localStorage.setItem("facilis.font", fontSel.value); paintHighlight(); syncGutter(); });
  const langSel = el("select", {}, el("option", { value: "ru" }, t("lang_ru")), el("option", { value: "en" }, t("lang_en")));
  langSel.value = lang;
  langSel.addEventListener("change", () => { setLang(langSel.value); location.reload(); });
  const overlay = el("div", { class: "overlay", onclick: e => { if (e.target === overlay) overlay.remove(); } },
    el("div", { class: "panel" },
      el("h3", {}, t("settings")),
      el("label", {}, t("theme")), themeSel,
      el("label", {}, t("font_size")), fontSel,
      el("label", {}, t("language")), langSel,
      el("p", {}, el("button", { onclick: () => overlay.remove() }, t("close")))));
  document.body.append(overlay);
}

// --- Поиск по файлу (Ctrl+F) ---
function toggleFind(force) {
  const bar = $("#findBar");
  const on = force != null ? force : !bar.classList.contains("on");
  bar.classList.toggle("on", on);
  if (on) { $("#findInput").focus(); $("#findInput").select(); }
  else { $("#findInput").value = ""; S.find.q = ""; }
}

function findJump(dir) {
  const ta = $("#editor");
  const q = $("#findInput").value;
  if (!q) return;
  const hay = ta.value.toLowerCase(), needle = q.toLowerCase();
  let from = ta.selectionStart + (dir < 0 ? -1 : (ta.selectionEnd - ta.selectionStart || 1));
  let idx;
  if (dir > 0) { idx = hay.indexOf(needle, Math.max(0, from)); if (idx < 0) idx = hay.indexOf(needle); }
  else { idx = hay.lastIndexOf(needle, Math.max(0, from - 1)); if (idx < 0) idx = hay.lastIndexOf(needle); }
  if (idx < 0) return;
  ta.focus();
  ta.setSelectionRange(idx, idx + q.length);
  const before = ta.value.slice(0, idx).split("\n").length - 1;
  const lh = parseFloat(getComputedStyle(ta).lineHeight) || 21;
  ta.scrollTop = Math.max(0, before * lh - ta.clientHeight / 3);
  paintHighlight();
  syncGutter();
}

// --- Tab / Shift+Tab / автоотступ в YAML ---
function replaceRange(ta, start, end, text, selA, selB) {
  ta.value = ta.value.slice(0, start) + text + ta.value.slice(end);
  ta.setSelectionRange(selA, selB == null ? selA : selB);
  onEdit();
}

function handleKey(ta, e) {
  const tab = S.tabs[S.active];
  if (!tab) return false;
  const v = ta.value, a = ta.selectionStart, b = ta.selectionEnd;
  const lang = langOf(tab.path);
  if (e.key === "Tab") {
    e.preventDefault();
    if (e.shiftKey) {
      const ls = v.lastIndexOf("\n", a - 1) + 1;
      const le = v.indexOf("\n", b === a ? b : b - 1) === -1 ? v.length : v.indexOf("\n", b);
      const block = v.slice(ls, le).split("\n");
      let firstCut = 0, lastCut = 0, total = 0;
      const out = block.map((l, i) => {
        const cut = Math.min(2, (l.match(/^ */)[0] || "").length);
        if (i === 0) firstCut = cut;
        lastCut = cut;
        total += cut;
        return l.slice(cut);
      });
      replaceRange(ta, ls, le, out.join("\n"), Math.max(ls, a - firstCut), Math.max(ls, b - total));
    } else if (a !== b && v.slice(a, b).includes("\n")) {
      const ls = v.lastIndexOf("\n", a - 1) + 1;
      const le = v.indexOf("\n", b) === -1 ? v.length : v.indexOf("\n", b);
      const block = v.slice(ls, le).split("\n").map(l => "  " + l);
      replaceRange(ta, ls, le, block.join("\n"), a + 2, b + 2 * block.length);
    } else {
      replaceRange(ta, a, b, "  ", a + 2);
    }
    return true;
  }
  if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey && (lang === "yaml" || lang === "json")) {
    const ls = v.lastIndexOf("\n", a - 1) + 1;
    const line = v.slice(ls, a);
    const indent = (line.match(/^ */)[0] || "");
    const trimmed = line.trim();
    const extra = /:$/.test(trimmed) || trimmed === "-" || /^-\s/.test(trimmed) ? "  " : "";
    if (!indent && !extra) return false;
    e.preventDefault();
    const ins = "\n" + indent + extra;
    replaceRange(ta, a, b, ins, a + ins.length);
    return true;
  }
  return false;
}

function syncGutter() {
  const g = $("#gutter"), ta = $("#editor");
  if (g && ta) g.scrollTop = ta.scrollTop;
}

// --- Сборка UI ---
function build() {
  const savedTheme = localStorage.getItem("facilis.theme") || "dark";
  document.documentElement.dataset.theme = savedTheme;
  document.documentElement.style.setProperty("--font-size", (localStorage.getItem("facilis.font") || "14") + "px");
  document.title = t("title");

  const app = $("#app");
  app.innerHTML = "";
  const header = el("header", {},
    el("button", { class: "primary", onclick: saveActive, title: "Ctrl+S" }, t("save")),
    el("button", { onclick: checkHA }, t("check_config")),
    el("button", { onclick: showHistory }, t("history")),
    el("button", { onclick: () => newFile("") }, t("new_file")),
    el("button", { onclick: () => newDir("") }, t("new_dir")),
    el("button", { onclick: async () => { S.dirCache.clear(); await loadDir(""); renderTree(); } }, t("refresh")),
    el("span", { class: "spacer" }),
    el("button", { onclick: showSettings }, t("settings")));

  const findBar = el("div", { id: "findBar" },
    el("input", { id: "findInput", type: "search", placeholder: t("find"), onkeydown: e => { if (e.key === "Enter") findJump(e.shiftKey ? -1 : 1); if (e.key === "Escape") toggleFind(false); } }),
    el("button", { onclick: () => findJump(-1) }, "↑"),
    el("button", { onclick: () => findJump(1) }, "↓"),
    el("button", { onclick: () => toggleFind(false) }, "×"));

  const aside = el("aside", {}, el("div", { id: "tree" }));
  const editorWrap = el("div", { id: "editorWrap" },
    el("div", { id: "gutter" }),
    el("div", { id: "codeArea" },
      el("pre", { id: "highlight", "aria-hidden": "true" }),
      el("textarea", { id: "editor", spellcheck: "false", wrap: "off",
        oninput: onEdit,
        onkeydown: e => handleKey($("#editor"), e),
        onscroll: () => { $("#highlight").scrollTop = $("#editor").scrollTop; $("#highlight").scrollLeft = $("#editor").scrollLeft; syncGutter(); } })));

  const main = el("main", {}, aside, el("div", { id: "workspace" }, el("div", { id: "tabs" }), findBar, editorWrap, el("div", { id: "errbox", class: "errbox", style: "display:none" }), el("div", { id: "status", class: "statusbar" })));

  app.append(header, main);

  document.addEventListener("keydown", e => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === "s") { e.preventDefault(); saveActive(); }
    else if (mod && e.key.toLowerCase() === "f") { e.preventDefault(); toggleFind(true); }
    else if (mod && e.key.toLowerCase() === "w") { e.preventDefault(); if (S.active >= 0) closeTab(S.active); }
    else if (e.key === "Escape" && document.activeElement !== $("#findInput")) toggleFind(false);
  });
}

function onEdit() {
  const tab = S.tabs[S.active];
  if (!tab) return;
  const ta = $("#editor");
  applyEditToModel(tab, ta.value.split("\n"));
  // устаревшая ошибка исчезает сразу, свежую принесёт проверка через 300 мс
  tab.errors = [];
  const rebuilt = rebuildShow(tab);
  if (rebuilt !== ta.value) {
    const caret = ta.selectionStart;
    let pre = 0;
    while (pre < ta.value.length && pre < rebuilt.length && ta.value[pre] === rebuilt[pre]) pre++;
    const nc = caret <= pre ? caret : Math.max(pre, caret + (rebuilt.length - ta.value.length));
    ta.value = rebuilt;
    ta.setSelectionRange(nc, nc);
  }
  renderTabs();
  paintHighlight();
  renderGutter();
  renderStatus();
  scheduleSyntax();
}

async function boot() {
  build();
  try {
    await loadDir("");
  } catch (e) { alert(e.message); }
  renderTree();
  showEditor();
  const hash = location.hash.replace(/^#\//, "");
  if (hash) openFile(decodeURIComponent(hash));
}

boot();
