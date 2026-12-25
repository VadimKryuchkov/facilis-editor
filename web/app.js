// Facilis Editor — фронт без фреймворков. Все URL относительные: ingress-префикс
// подставляет Supervisor, ведущий '/' увёл бы запрос в корень HA.
"use strict";

const S = {
  tabs: [],        // {path, text, saved, errors:[], scroll}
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
    err.code = code; err.detail = data && data.message;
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

function paintHighlight() {
  const ta = $("#editor"), pre = $("#highlight");
  if (!ta) return;
  const tab = S.tabs[S.active];
  if (!tab) { pre.innerHTML = ""; return; }
  const lang = langOf(tab.path);
  const lines = ta.value.split("\n");
  pre.innerHTML = lines.map(l => hlLine(l, lang)).join("\n") + "\n";
  pre.scrollTop = ta.scrollTop; pre.scrollLeft = ta.scrollLeft;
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
      S.tabs.push({ path, text: data.text, saved: data.text, errors: [], scroll: 0 });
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
    pre.innerHTML = "";
    $("#findBar").classList.remove("on");
    return;
  }
  ta.disabled = false;
  ta.value = tab.text;
  ta.scrollTop = tab.scroll || 0;
  paintHighlight();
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
  if (tab.errors && tab.errors.length) {
    const e0 = tab.errors[0];
    status.append(el("span", { class: "err" }, t("line_col", { line: e0.line, col: e0.column })));
    errBox.style.display = "block";
    errBox.innerHTML = "";
    const tr = el("div", {}, t("syn_" + e0.code) !== "syn_" + e0.code ? t("syn_" + e0.code) : t("syn_other"));
    if (e0.code === "other") tr.textContent = t("syn_other");
    errBox.append(tr);
    if (e0.message) errBox.append(el("small", {}, e0.message));
  } else if (langOf(tab.path) !== "plain" && tab.syntaxChecked) {
    status.append(el("span", { class: "ok" }, t("syntax_ok")));
  }
  status.append(el("span", { class: "spacer", style: "flex:1" }));
}

function scheduleSyntax() {
  clearTimeout(S.syntaxTimer);
  const seq = ++S.syntaxSeq;
  S.syntaxTimer = setTimeout(async () => {
    const tab = S.tabs[S.active];
    if (!tab) return;
    if (langOf(tab.path) === "plain") { tab.errors = []; tab.syntaxChecked = false; renderStatus(); return; }
    try {
      const r = await api("syntax", { method: "POST", body: JSON.stringify({ path: tab.path, text: tab.text }) });
      if (seq !== S.syntaxSeq) return;
      tab.errors = r.errors || [];
      tab.syntaxChecked = true;
      renderStatus();
    } catch (_) {}
  }, 300);
}

async function saveActive() {
  const tab = S.tabs[S.active];
  if (!tab) return;
  try {
    const r = await api("file", { method: "POST", body: JSON.stringify({ path: tab.path, text: tab.text }) });
    tab.saved = tab.text;
    renderTabs(); renderStatus();
    flash(r.committed ? t("saved") : t("saved"));
  } catch (e) { alert(e.message); }
}

let flashTimer = null;
function flash(msg) {
  const s = $("#status");
  const n = el("span", { class: "ok" }, msg);
  s.append(n);
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => n.remove(), 2500);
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
  try { await api("mkdir", { method: "POST", body: JSON.stringify({ path: name.replace(/^\/+/, "") }) }); await loadDir(""); S.dirCache.clear(); await loadDir(""); renderTree(); }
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
        tab.text = r.text; tab.saved = r.text; tab.errors = [];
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
  fontSel.addEventListener("change", () => { document.documentElement.style.setProperty("--font-size", fontSel.value + "px"); localStorage.setItem("facilis.font", fontSel.value); paintHighlight(); });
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
    el("pre", { id: "highlight", "aria-hidden": "true" }),
    el("textarea", { id: "editor", spellcheck: "false", oninput: onEdit, onscroll: () => { $("#highlight").scrollTop = $("#editor").scrollTop; $("#highlight").scrollLeft = $("#editor").scrollLeft; } }));

  const main = el("main", {}, aside, el("div", { id: "workspace" }, el("div", { id: "tabs" }), findBar, editorWrap, el("div", { id: "errbox", class: "errbox", style: "display:none" }), el("div", { id: "status", class: "statusbar" })));

  app.append(header, main);

  document.addEventListener("keydown", e => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === "s") { e.preventDefault(); saveActive(); }
    else if (mod && e.key.toLowerCase() === "f") { e.preventDefault(); toggleFind(true); }
    else if (mod && e.key.toLowerCase() === "w") { e.preventDefault(); if (S.active >= 0) closeTab(S.active); }
    else if (e.key === "Escape") toggleFind(false);
  });
}

function onEdit() {
  const tab = S.tabs[S.active];
  if (!tab) return;
  tab.text = $("#editor").value;
  renderTabs();
  paintHighlight();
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
