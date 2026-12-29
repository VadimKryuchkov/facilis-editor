// Facilis Editor — the front end, no frameworks. All URLs are relative: the ingress prefix
// is added by the Supervisor, a leading '/' would point at the Home Assistant root.
"use strict";

const S = {
  tabs: [],        // {path, text, saved, errors:[], scroll, folded:Set, show:[{mi,text}], ranges:Map, hist:[], redo:[]}
  active: -1,
  expanded: new Set(),
  dirCache: new Map(),
  syntaxSeq: 0,
  errOpen: false,
  syntaxTimer: null,
  undoTimer: null,
  entities: [],    // entity_id values from Home Assistant for autocompletion
  states: {},      // entity_id -> {state, name, unit, changed}: the hover tip
  services: [],    // service names (light.turn_on) from the live WebSocket API
  serviceDesc: {}, // service name -> one-line description from get_services
  statPaths: {},   // path -> {exists, is_dir, size, mtime, children} for the hover tip
  secretKeys: {},  // secrets file -> its key names (never the values)
  hover: "ctrl",   // hover tips: "ctrl" (with Ctrl held) or "on" (plain hover)
  liveTriggers: [], // trigger platforms of the installed version (light.turned_on)
  liveConditions: [],
  ac: { on: false, items: [], idx: 0, start: 0, end: 0, justAccepted: false },
  haCheck: null,   // {result, errors, warnings} of the last config check
  indent: "lines",  // lines | rainbow | off
  hints: false,     // experimental YAML suggestions (off by default)
  wsPlaces: {},     // server-side caret places: path -> {line, col, scroll}
  wsTimer: null,    // debounce for saving the open tab set
  placeTimer: null, // debounce for saving the caret place
  scrollTimer: null, // debounce for saving the scroll offset
  wsRestoring: false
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

// --- Highlighting (line by line, regex/scanner based) ---
// Small languages share one scanner: strings, a line comment, keywords, numbers.
function scanLite(line, quotes, comment, kw) {
  let out = "", i = 0;
  const KW = kw ? new RegExp("^(" + kw + ")(?![\\w$])") : null;
  while (i < line.length) {
    const ch = line[i], rest = line.slice(i);
    if (comment && rest.startsWith(comment)) { out += '<span class="tok-c">' + esc(rest) + "</span>"; break; }
    if (quotes.includes(ch)) {
      let j = i + 1;
      while (j < line.length && line[j] !== ch) { if (line[j] === "\\") j++; j++; }
      if (j < line.length) j++;
      out += '<span class="tok-s">' + esc(line.slice(i, j)) + "</span>";
      i = j; continue;
    }
    const m = KW && rest.match(KW);
    if (m && (i === 0 || !/[\w$.-]/.test(line[i - 1]))) { out += '<span class="tok-k">' + m[1] + "</span>"; i += m[1].length; continue; }
    const mn = rest.match(/^\d+(?:\.\d+)?/);
    if (mn && (i === 0 || !/[\w.]/.test(line[i - 1]))) { out += '<span class="tok-n">' + mn[0] + "</span>"; i += mn[0].length; continue; }
    out += esc(ch); i++;
  }
  return out;
}

function hlLine(line, lang) {
  const e = esc(line);
  if (lang === "json") {
    return e
      .replace(/("(?:\\.|[^"\\])*")(\s*:)/g, '<span class="tok-k">$1</span>$2')
      .replace(/(:\s*)("(?:\\.|[^"\\])*")/g, '$1<span class="tok-s">$2</span>')
      .replace(/\b(true|false|null)\b/g, '<span class="tok-n">$1</span>')
      .replace(/(?<![\w"])(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)(?![\w"])/g, '<span class="tok-n">$1</span>');
  }
  if (lang === "py") {
    // character scan: strings, comments, keywords, numbers, decorators
    const KW = /^(def|class|return|if|elif|else|for|while|in|not|and|or|is|None|True|False|import|from|as|try|except|finally|with|pass|break|continue|lambda|yield|global|nonlocal|assert|raise|del|async|await)\b/;
    let out = "", i = 0;
    while (i < line.length) {
      const ch = line[i];
      if (ch === "#") { out += '<span class="tok-c">' + esc(line.slice(i)) + "</span>"; break; }
      if (ch === '"' || ch === "'") {
        const tri = line.slice(i, i + 3) === ch + ch + ch;
        const q = tri ? ch + ch + ch : ch;
        let j = i + q.length;
        while (j < line.length) {
          if (line[j] === "\\") { j += 2; continue; }
          if (line.slice(j, j + q.length) === q) { j += q.length; break; }
          j++;
        }
        out += '<span class="tok-s">' + esc(line.slice(i, j)) + "</span>";
        i = j;
        continue;
      }
      const rest = line.slice(i);
      const m = rest.match(KW);
      if (m && (i === 0 || /[\s(\[:,=]/.test(line[i - 1]))) {
        out += '<span class="tok-k">' + m[1] + "</span>";
        i += m[1].length;
        continue;
      }
      if (ch === "@" && /^@[\w.]+/.test(rest) && !line.slice(0, i).trim()) {
        const m2 = rest.match(/^@[\w.]+/)[0];
        out += '<span class="tok-p">' + m2 + "</span>";
        i += m2.length;
        continue;
      }
      const m3 = rest.match(/^\d+(?:\.\d+)?/);
      if (m3 && (i === 0 || !/[\w.]/.test(line[i - 1]))) {
        out += '<span class="tok-n">' + m3[0] + "</span>";
        i += m3[0].length;
        continue;
      }
      out += esc(ch);
      i++;
    }
    return out;
  }
  if (lang === "yaml") {
    let m = e.match(/^(\s*)(#.*)$/);
    if (m) return m[1] + '<span class="tok-c">' + m[2] + "</span>";
    let out = e;
    // key first: a line like "- trigger: time" must keep its dash outside the key match,
    // and after the dash is wrapped in a span the key regex no longer sees it at line start
    out = out.replace(/^(\s*)(-\s)?([\w.$@/-]+)(\s*:)(?=\s|$)/, (_, ind, dash, key, colon) =>
      ind + (dash ? '<span class="tok-p">' + dash + "</span>" : "") + '<span class="tok-k">' + key + "</span>" + colon);
    out = out.replace(/^(\s*)(-\s)/, '$1<span class="tok-p">$2</span>');
    out = out.replace(/(:\s+)(.+?)(\s+#.*)?$/, function (_, a, v, c) {
      let t2 = v;
      if (/^-?\d+(\.\d+)?$/.test(t2) || /^(true|false|null|yes|no|on|off)$/i.test(t2)) t2 = '<span class="tok-n">' + t2 + "</span>";
      else t2 = '<span class="tok-s">' + t2 + "</span>";
      return a + t2 + (c ? '<span class="tok-c">' + c + "</span>" : "");
    });
    return out;
  }
  if (lang === "md") {
    return e.replace(/^(\s*)(#{1,6}\s.*)$/, '$1<span class="tok-k">$2</span>')
      .replace(/(`[^`]*`)/g, '<span class="tok-s">$1</span>')
      .replace(/^(\s*)([-*+]\s)/, '$1<span class="tok-p">$2</span>')
      .replace(/^(\s*)(&gt;\s)/, '$1<span class="tok-c">$2</span>');
  }
  if (lang === "sh") {
    return scanLite(line, "\"'", "#", "if|then|else|elif|fi|for|in|do|done|while|case|esac|function|return|export|local|echo|read|set|exit|source");
  }
  if (lang === "js") {
    return scanLite(line, "\"'`", "//", "function|const|let|var|return|if|else|for|while|class|new|this|async|await|try|catch|throw|import|export|from|null|undefined|true|false");
  }
  if (lang === "css") {
    if (/^\s*\/?\*/.test(line)) return '<span class="tok-c">' + e + "</span>";
    const pr = line.match(/^(\s*)([-a-z]+)(\s*:)(.*)$/);
    if (pr) return esc(pr[1]) + '<span class="tok-k">' + esc(pr[2]) + "</span>" + esc(pr[3]) + scanLite(pr[4], "\"'", null, "");
    const sel = line.match(/^(\s*)([^{}]+)(\{.*)$/);
    if (sel) return esc(sel[1]) + '<span class="tok-p">' + esc(sel[2]) + "</span>" + esc(sel[3]);
    return e;
  }
  if (lang === "conf") {
    if (/^\s*[#;]/.test(line)) return '<span class="tok-c">' + e + "</span>";
    const sec = line.match(/^(\s*)(\[[^\]]*\])/);
    if (sec) return esc(sec[1]) + '<span class="tok-p">' + esc(sec[2]) + "</span>" + scanLite(line.slice(sec[0].length), "\"'", ";", "");
    const kv = line.match(/^(\s*)([^=:\s][^=:]*?)(\s*[=:])(.*)$/);
    if (!kv) return scanLite(line, "\"'", ";", "");
    const cm = kv[4].match(/^(.*?)(\s+[#;].*)?$/);
    return esc(kv[1]) + '<span class="tok-k">' + esc(kv[2]) + "</span>" + esc(kv[3])
      + scanLite(cm[1], "\"'", null, "") + (cm[2] ? '<span class="tok-c">' + esc(cm[2]) + "</span>" : "");
  }
  if (lang === "csv") {
    return scanLite(line, '"', null, "");
  }
  if (lang === "html" || lang === "xml") {
    // order matters: attributes first, then comments, then the tag name — each step adds
    // class="..." text that a later attribute regex would otherwise match again
    return e
      .replace(/([\w:.-]+)(=)("[^"]*"|'[^']*')/g, '<span class="tok-k">$1</span>$2<span class="tok-s">$3</span>')
      .replace(/&lt;!--.*?--&gt;/g, '<span class="tok-c">$&</span>')
      .replace(/(&lt;\/?)([\w:.-]+)/g, '$1<span class="tok-k">$2</span>');
  }
  return e;
}

// Another app's config file (window.APP_SCHEMAS) gets its own dictionary: the hints module
// switches to it by path; anything else falls back to the Home Assistant schema.
function syncSchema(path) {
  if (!window.AC_USE_TABLE) return;
  let table = null;
  for (const t of window.APP_SCHEMAS || []) {
    if (!t.match) continue;
    try { if (new RegExp(t.match).test(path || "")) { table = t; break; } } catch (_) {}
  }
  // a package of a custom integration: packages/<file>.yaml, top-level block is the domain
  if (!table) {
    const tab = S.tabs[S.active];
    const text = tab && tab.path === path ? tab.text : "";
    const top = (text.match(/^([a-z0-9_]+):/m) || [])[1];
    if (top) {
      for (const t of window.CUSTOM_COMPONENTS || []) {
        if (t.rootKey === top) { table = t; break; }
      }
    }
  }
  window.AC_USE_TABLE(table);
}

// Extensions the editor opens (the same list as TEXT_EXT in src/fs.rs). One table picks the
// highlighting language and the tree icon; "txt" opens as plain text with its own icon.
const EXT_LANG = {
  yaml: "yaml", yml: "yaml", json: "json", py: "py", md: "md", sh: "sh",
  conf: "conf", cfg: "conf", ini: "conf", env: "conf", toml: "conf",
  csv: "csv", html: "html", css: "css", js: "js", xml: "xml", txt: "txt",
};
// Languages the server checks for syntax errors (src/syntax.rs): only these get errors and
// dictionary warnings while typing; the rest are highlighted but never rejected.
const CHECKED = ["yaml", "json"];
function langOf(path) {
  const ext = (path.split(".").pop() || "").toLowerCase();
  return EXT_LANG[ext] || "plain";
}

// --- Indent guides (lines or rainbow blocks) ---
function guideHtml(line, unit) {
  const u = unit || 2;
  const m = line.match(/^ */);
  const n = m ? m[0].length : 0;
  if (!n) return { pre: "", rest: line };
  let out = "";
  if (S.indent === "off") out = " ".repeat(n);
  else {
    let i = 0, lvl = 0;
    for (; i + u <= n; i += u, lvl++) {
      out += S.indent === "rainbow"
        ? '<span class="igr r' + (lvl % 6) + '">' + " ".repeat(u) + "</span>"
        : '<span class="igl">' + " ".repeat(u) + "</span>";
    }
    if (i < n) out += " ".repeat(n - i);
  }
  return { pre: out, rest: line.slice(n) };
}

// --- Folding and visible lines ---
// tab.show — visible lines [{mi, text}], mi is the index of the line in tab.text.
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
        // a list can sit at the same level as its key: list:\n- x
        if (ind[j] > ind[i] || (isKey && ind[j] === ind[i] && /^-\s/.test(lines[j].trim()))) last = j; else break;
      }
      if (last > i) r.set(i, last);
    }
  } else if (lang === "py") {
    const ind = lines.map(l => l.match(/^ */)[0].length);
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].trim()) continue;
      let last = -1;
      for (let j = i + 1; j < lines.length; j++) {
        if (!lines[j].trim()) continue;
        if (ind[j] > ind[i]) last = j; else break;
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

// New visible lines (array of strings) → model: replace the changed part,
// hidden lines stay where they are. Fold indexes shift by delta;
// editing the opening line itself drops its fold.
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
  const errLines = new Set((tab.errors || []).map(e => e.line));
  const lines = ta.value.split("\n");
  let inTriple = null;  // python: inside a string opened with a triple quote
  let yamlBlock = -1;   // yaml: indent of the key with a block scalar (| or >)
  let yamlPlain = -1;   // yaml: indent of the key with a plain scalar continued on the next lines
  const yamlKey = /^\s*(?:-\s+)?[\w.$@/-]+\s*:/;
  const yamlHdr = /(?:^\s*(?:-\s+)?[^\s:][^:]*:\s+|^\s*-\s+)[|>][+-]?\d*\s*(?:#.*)?$/;
  pre.innerHTML = lines.map((l, i) => {
    const mi = tab.show && tab.show[i] ? tab.show[i].mi : i;
    const g = guideHtml(l, lang === "py" ? 4 : 2);
    const ind = l.match(/^ */)[0].length;
    let html;
    if (lang === "py" && inTriple) {
      html = g.pre + '<span class="tok-s">' + esc(g.rest) + "</span>";
      if (g.rest.includes(inTriple)) inTriple = null;
    } else if (lang === "yaml" && (yamlBlock >= 0 || yamlPlain >= 0)) {
      // scalar continuation: for a block scalar any indent right of the key, for a plain one
      // an indent right of the key but not a new "key:" pair or a new list item
      const cont = !l.trim() ? true
        : yamlBlock >= 0 ? ind > yamlBlock
        : ind > yamlPlain && !yamlKey.test(l) && !/^\s*-\s/.test(l);
      if (cont) {
        html = g.rest ? g.pre + '<span class="tok-s">' + esc(g.rest) + "</span>" : g.pre;
      } else {
        yamlBlock = yamlPlain = -1;
        if (lang === "yaml") openYaml(l, ind);
        html = g.pre + hlLine(g.rest, lang);
      }
    } else {
      if (lang === "py") {
        const t3 = g.rest.match(/"""|\'\'\'/g) || [];
        if (t3.length % 2 === 1) inTriple = t3[t3.length - 1];
      }
      if (lang === "yaml") openYaml(l, ind);
      html = g.pre + hlLine(g.rest, lang);
    }
    return errLines.has(mi + 1) ? '<span class="errline">' + html + "</span>" : html;
  }).join("\n") + "\n";
  function openYaml(l, ind) {
    if (yamlHdr.test(l)) yamlBlock = ind;
    else if (yamlKey.test(l) ? /:\s+[^\s#[]/.test(l) : /^\s*-\s+\S/.test(l) && !yamlKey.test(l)) yamlPlain = ind;
  }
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

// --- Tree ---
const ICONS = {
  dir: '<svg viewBox="0 0 16 16"><path d="M1.5 3.5h4.2l1.5 1.8h7.3v7.2H1.5z" fill="currentColor"/></svg>',
  yaml: '<svg viewBox="0 0 16 16"><path d="M3.5 1.5h6l3 3v10h-9z" fill="none" stroke="currentColor"/><path d="M5.5 6.5h5M5.5 9h5M5.5 11.5h3" stroke="currentColor"/></svg>',
  json: '<svg viewBox="0 0 16 16"><path d="M3.5 1.5h6l3 3v10h-9z" fill="none" stroke="currentColor"/><path d="M7 5.5c-1 0-1 .8-1 1.3 0 .5-.4.8-1 .8.6 0 1 .3 1 .8 0 .5 0 1.3 1 1.3M9 5.5c1 0 1 .8 1 1.3 0 .5.4.8 1 .8-.6 0-1 .3-1 .8 0 .5 0 1.3-1 1.3" fill="none" stroke="currentColor"/></svg>',
  py: '<svg viewBox="0 0 16 16"><path d="M8 1.8c-2.2 0-3.6.9-3.6 2.6v1.4h3.6v.6H3.3C2 6.4 1.2 7.6 1.2 9.4c0 1.9 1 2.9 2.6 2.9h1.2v-1.6c0-1.4 1-2.4 2.4-2.4h2.4c1.3 0 2.2-.9 2.2-2.2V4.4c0-1.7-1.4-2.6-4-2.6zM6.2 3a.6.6 0 1 1 0 1.2.6.6 0 0 1 0-1.2z" fill="currentColor"/><path d="M8 14.2c2.2 0 3.6-.9 3.6-2.6v-1.4H8v-.6h4.7c1.3 0 2.1-1.2 2.1-3 0-1.9-1-2.9-2.6-2.9h-1.2v1.6c0 1.4-1 2.4-2.4 2.4H6.2c-1.3 0-2.2.9-2.2 2.2v1.7c0 1.7 1.4 2.6 4 2.6zm1.8-1.2a.6.6 0 1 1 0-1.2.6.6 0 0 1 0 1.2z" fill="currentColor" opacity=".55"/></svg>',
  file: '<svg viewBox="0 0 16 16"><path d="M3.5 1.5h6l3 3v10h-9z" fill="none" stroke="currentColor"/></svg>',
  md: '<svg viewBox="0 0 16 16"><path d="M3.5 1.5h6l3 3v10h-9z" fill="none" stroke="currentColor"/><path d="M5 11V7l1.5 2L8 7v4M10 7v4M9 10l1 1.4L11 10" fill="none" stroke="currentColor" stroke-width="1.1"/></svg>',
  sh: '<svg viewBox="0 0 16 16"><path d="M3.5 1.5h6l3 3v10h-9z" fill="none" stroke="currentColor"/><path d="M5 6.5l2 2-2 2M8.5 10.5h3" fill="none" stroke="currentColor"/></svg>',
  conf: '<svg viewBox="0 0 16 16"><path d="M3.5 1.5h6l3 3v10h-9z" fill="none" stroke="currentColor"/><path d="M5 7h6M5 9.5h6M5 12h3" stroke="currentColor"/></svg>',
  csv: '<svg viewBox="0 0 16 16"><path d="M3.5 1.5h6l3 3v10h-9z" fill="none" stroke="currentColor"/><path d="M5 6v6M5 8h6M5 11h6M8 6v6M11 6v6" fill="none" stroke="currentColor" stroke-width="1"/></svg>',
  html: '<svg viewBox="0 0 16 16"><path d="M3.5 1.5h6l3 3v10h-9z" fill="none" stroke="currentColor"/><path d="M6.5 6.5L4.5 8l2 1.5M9.5 6.5L11.5 8l-2 1.5" fill="none" stroke="currentColor"/></svg>',
  css: '<svg viewBox="0 0 16 16"><path d="M3.5 1.5h6l3 3v10h-9z" fill="none" stroke="currentColor"/><path d="M6 6.5l-1.5 3h1.2l.3-1.2h1.6l.3 1.2H9L7.5 6.5z" fill="currentColor" opacity=".8"/></svg>',
  js: '<svg viewBox="0 0 16 16"><path d="M3.5 1.5h6l3 3v10h-9z" fill="none" stroke="currentColor"/><path d="M6 6.5v3.2c0 .5-.4.8-.9.8M8.5 9.6c.3.4.7.6 1.2.6.6 0 1-.3 1-.7 0-1-2.1-.6-2.1-1.7 0-.4.4-.7 1-.7.4 0 .8.2 1 .5" fill="none" stroke="currentColor" stroke-width="1.1"/></svg>',
  xml: '<svg viewBox="0 0 16 16"><path d="M3.5 1.5h6l3 3v10h-9z" fill="none" stroke="currentColor"/><path d="M6.2 6.5L4.6 8l1.6 1.5M9.8 6.5L11.4 8l-1.6 1.5" fill="none" stroke="currentColor"/></svg>',
  txt: '<svg viewBox="0 0 16 16"><path d="M3.5 1.5h6l3 3v10h-9z" fill="none" stroke="currentColor"/><path d="M5.5 7h5M5.5 9.5h5M5.5 12h2.5" stroke="currentColor"/></svg>'
};
function fileKind(name) {
  const ext = (name.split(".").pop() || "").toLowerCase();
  return EXT_LANG[ext] || "file";
}
function ico(kind) {
  const s = el("span", { class: "ico ico-" + kind });
  s.innerHTML = ICONS[kind];
  return s;
}

// Node name: a long one is cut with an ellipsis, its own tooltip shows the full name on hover.
function treeName(name, rel) {
  const n = el("span", { class: "name" }, name);
  n.addEventListener("mouseenter", e => {
    if (n.scrollWidth <= n.clientWidth) return;
    tipShow(n, rel);
  });
  n.addEventListener("mouseleave", tipHide);
  return n;
}

function tipShow(anchor, text) {
  let tip = $("#elTip");
  if (!tip) { tip = el("div", { id: "elTip" }); document.body.append(tip); }
  tip.textContent = text;
  tip.style.display = "block";
  const r = anchor.getBoundingClientRect();
  const w = tip.offsetWidth, h = tip.offsetHeight;
  let x = r.left, y = r.bottom + 4;
  if (x + w > window.innerWidth - 4) x = Math.max(4, window.innerWidth - w - 4);
  if (y + h > window.innerHeight - 4) y = Math.max(4, r.top - h - 4);
  tip.style.left = x + "px";
  tip.style.top = y + "px";
}

function tipHide() {
  const tip = $("#elTip");
  if (tip) tip.style.display = "none";
}

// Refresh: reload the root and every expanded folder from disk (files may have appeared
// outside), drop folders that are gone from the expanded set, and update the entity list.
async function refreshTree() {
  S.dirCache.clear();
  S.entities = []; S.states = {};
  for (const d of [...S.expanded]) {
    try { await loadDir(d); } catch (_) { S.expanded.delete(d); }
  }
  try { await loadDir(""); } catch (e) { uiAlert(e.message); return; }
  renderTree();
  loadEntities();
  // Open tabs: reload the files from disk. Clean tabs get the new text,
  // tabs with unsaved edits are left alone (we ask before reloading and losing the edits).
  const refreshed = [], keptDirty = [], closedMissing = [], dirtyChanged = [];
  for (const tab of S.tabs) {
    if (tab.text !== tab.saved) {
      // a dirty tab is never overwritten silently, but if the file on disk has changed we
      // say so and ask (reload = lose the unsaved edits)
      try {
        const data = await api("file?path=" + encodeURIComponent(tab.path));
        if (data.text !== tab.saved) dirtyChanged.push({ tab, disk: data.text });
        else keptDirty.push(tab.path);
      } catch (e) { keptDirty.push(tab.path); }
      continue;
    }
    try {
      const data = await api("file?path=" + encodeURIComponent(tab.path));
      if (data.text !== tab.saved) {
        tab.text = data.text; tab.saved = data.text; tab.folded = new Set();
        tab.hist = [{ text: data.text, a: 0, b: 0 }]; tab.redo = [];
        refreshed.push(tab.path);
      }
    } catch (e) {
      if (e.code === "not_found") { closedMissing.push(tab.path); }
    }
  }
  if (dirtyChanged.length) {
    const names = dirtyChanged.map(x => x.tab.path).join(", ");
    const ok = await uiConfirm(t("confirm_reload_changed", { files: names }));
    for (const x of dirtyChanged) {
      if (!ok) { keptDirty.push(x.tab.path); continue; }
      x.tab.text = x.disk; x.tab.saved = x.disk; x.tab.folded = new Set();
      x.tab.hist = [{ text: x.disk, a: 0, b: 0 }]; x.tab.redo = [];
      refreshed.push(x.tab.path);
    }
  }
  if (closedMissing.length) {
    const msg = t("refreshed_missing", { files: closedMissing.join(", ") });
    for (const p of closedMissing) removeTabAt(S.tabs.findIndex(t2 => t2.path === p));
    persistOpen();
    uiAlert(msg);
  }
  renderTabs(); showEditor(); renderTree();
  // a device added while the panel was open: the live lists are re-read as well
  S.services = []; S.serviceDesc = {}; S.liveTriggers = []; S.liveConditions = [];
  loadLists();
  if (refreshed.length) flash(t("refreshed_files", { n: refreshed.length }));
  else if (keptDirty.length) flash(t("refreshed_dirty", { n: keptDirty.length }), true);
  else flash(t("refreshed"));
}

async function loadDir(dir) {
  const data = await api("tree?path=" + encodeURIComponent(dir));
  // a broken or unexpected answer must not poison the tree cache (dirChildren iterates it)
  if (Array.isArray(data)) S.dirCache.set(dir, data);
  return data;
}

function renderTree() {
  const box = $("#tree");
  if (!box) return;
  box.innerHTML = "";
  box.append(dirChildren(""));
  drawTreeScroll();
}

// Universal folder picker: one folder level — its subfolders and the files that match the
// extensions (null = folders only), rows shaped {text, path, isDir}. A caller that wants to
// walk down keeps its own current folder and shows a ".." row to step back up.
function pickupRows(dir, exts) {
  const rows = [];
  for (const it of S.dirCache.get(dir) || []) {
    const rel = dir ? dir + "/" + it.name : it.name;
    if (it.is_dir) rows.push({ text: it.name, path: rel, isDir: true });
    else if (exts && exts.includes((it.name.split(".").pop() || "").toLowerCase())) {
      rows.push({ text: it.name, path: rel, isDir: false });
    }
  }
  return rows;
}

// The tag-argument picker (5b): the base folder is the folder of the open file; going into a
// subfolder replaces the list with that folder's content and a ".." row steps back up.
let pickState = { base: null, dir: "" };
const PICK_EXT = ["yaml", "yml"];

// "config" + "packages/sub" -> "config/packages/sub"; an empty base never adds a slash
function joinDir(base, sub) {
  return [base, sub].filter(Boolean).join("/");
}

function tabDir() {
  const tab = S.tabs[S.active];
  return tab && tab.path.includes("/") ? tab.path.slice(0, tab.path.lastIndexOf("/")) : "";
}

function pickRows(tag, typed) {
  const file = tag.startsWith("secret") && tag.length > 6 ? tag : "secrets.yaml";
  if (tag.startsWith("secret")) {
    if (!S.secretKeys[file]) {
      api("stat", { method: "POST", body: JSON.stringify({ secrets: [file] }) })
        .then(r => { Object.assign(S.secretKeys, r.secretKeys || {}); acUpdate(true); })
        .catch(() => {});
      return [];
    }
    const keys = S.secretKeys[file] || [];
    const hit = typed ? keys.filter(k => k.startsWith(typed)) : keys;
    // the same row shape as the folder tree: that is what makes Enter/Tab accept the row
    if (!hit.length) return [{ text: t("no_subfolders"), placeholder: true }];
    return hit.slice(0, 200).map(k => ({ text: k, path: k, isDir: false, depth: 0 }));
  }
  const base = tabDir();
  // a new open (the list was closed) starts from the file's folder again; walking inside an
  // already open list keeps where the user is
  if (pickState.base !== base) pickState = { base, dir: "" };
  else if (!S.ac.on) pickState.dir = "";
  // the folder being shown: base + the walked subpath (no leading slash when base is empty)
  const dir = joinDir(base, pickState.dir);
  if (!S.dirCache.has(dir) && dir) {
    // the retry must reopen the list: "auto" would refuse because it is closed by then
    loadDir(dir).then(() => acUpdate(true)).catch(() => {});
    return [];
  }
  const ext = /^include_dir_/.test(tag) ? null : PICK_EXT;
  let rows = pickupRows(dir, ext);
  // !include_dir_* takes a folder as its value: Enter inserts it, right-arrow opens it
  if (ext === null) rows = rows.map(r => Object.assign(r, { pickAsValue: true }));
  // ".." walks back up, shown only while inside a subfolder and only when nothing is typed
  if (pickState.dir && !typed) rows.unshift({ text: "..", path: "..", isDir: true, up: true });
  if (typed) rows = rows.filter(r => r.text.toLowerCase().startsWith(typed.toLowerCase()));
  // nothing to pick here (a folder with no subfolders, or a prefix that matches nothing): say
  // so instead of closing the list, which looks like the picker stopped working
  if (!rows.length) rows.push({ text: t("no_subfolders"), placeholder: true });
  return rows;
}

// Step into a subfolder (the list is replaced by its content) or back up with "..".
function pickEnter(path) {
  const base = pickState.base || "";
  if (path === "..") {
    const cut = pickState.dir.lastIndexOf("/");
    pickState.dir = cut < 0 ? "" : pickState.dir.slice(0, cut);
  } else {
    pickState.dir = path === base || path === "" ? "" : (base && path.startsWith(base + "/") ? path.slice(base.length + 1) : path);
  }
  pickState.dir = pickState.dir.replace(/^\/+/, "");
  const run = () => acUpdate(true);
  const dir = joinDir(base, pickState.dir);
  if (!S.dirCache.has(dir)) loadDir(dir).then(run).catch(run);
  else run();
}

window.AC_PICK = pickRows;

// The /local/... values (extra_module_url, extra_html_url): the files directly under www,
// cached. The key takes a URL, not a deep tree, so one level is enough.
let localCache = null;
function localFiles(exts) {
  if (!localCache) {
    localCache = (S.dirCache.get("www") || []).filter(it => !it.is_dir)
      .map(it => ({ rel: it.name, ext: (it.name.split(".").pop() || "").toLowerCase() }));
    if (!S.dirCache.has("www")) {
      // the folder is fetched on first use; the list must reopen once it arrives
      loadDir("www").then(() => { localCache = null; acUpdate(true); }).catch(() => {});
    }
  }
  return localCache.filter(f => exts.includes(f.ext)).map(f => "/local/" + f.rel);
}
window.AC_LOCAL = localFiles;

// MDI icon names and paths for the icon: hint (phase 5d). The names list (web/mdi-icons.js)
// is loaded lazily on the first icon:; paths for the preview come from web/mdi-popular.js,
// and for the rest from Home Assistant's own /static/mdi/<hash>.json (index: iconMetadata.json).
let mdiNames = null, mdiLoading = false;
function ensurePopular() {
  if (window.MDI_POPULAR || window.__popLoading) return;
  window.__popLoading = true;
  const head = document.head || (document.querySelector && null);
  if (!head) return;
  const s = document.createElement("script");
  s.src = "mdi-popular.js";
  s.onload = () => { if (S.ac.on) acRender(); };
  head.append(s);
}
window.AC_MDI = function () {
  if (mdiNames) return mdiNames;
  if (!mdiLoading) {
    mdiLoading = true;
    const head = document.head || null;
    if (!head) { mdiLoading = false; return null; }
    const s = document.createElement("script");
    s.src = "mdi-icons.js";
    // the retry must reopen the list: by then it is closed ("auto" would refuse)
    s.onload = () => { mdiNames = window.MDI_ICONS || []; acUpdate(true); };
    s.onerror = () => { mdiLoading = false; };
    head.append(s);
  }
  return null;
};

// SVG path for mdi:<name>: the popular set first (no network), then Home Assistant.
// Home Assistant's own static files (icon paths): the panel lives under an ingress prefix, so
// a relative URL would hit the editor's server — the static must come from the origin root.
function haStatic(p) {
  return location.origin + "/static/" + p;
}
const iconPaths = {};         // name -> path (or null when HA does not know it)
const iconWaiting = new Set();  // names asked for before the index arrived
const iconChunks = {};        // file -> {name: path} already fetched
let iconMeta = null, iconMetaLoading = false;
function iconChunkOf(name) {
  const parts = (iconMeta && iconMeta.parts) || [];
  let best = parts[0] || null;
  for (const p of parts) { if ((p.start || "") <= name) best = p; else break; }
  return best && best.file ? best.file : null;
}
function iconResolve(names) {
  let dirty = false;
  for (const name of names) {
    const file = iconChunkOf(name);
    if (!file) { iconPaths[name] = null; dirty = true; continue; }
    if (iconChunks[file]) { iconPaths[name] = iconChunks[file][name] || null; dirty = true; continue; }
    iconChunks[file] = {};  // claim it so a second name does not start the same request
    fetch(haStatic("mdi/" + file + ".json"))
      .then(r => r.ok ? r.json() : {})
      .then(d => {
        iconChunks[file] = d || {};
        // everything that waited for this chunk is answered at once
        for (const n of Object.keys(iconPaths)) if (iconChunkOf(n) === file) iconPaths[n] = iconChunks[file][n] || null;
        for (const n of [...iconWaiting]) if (iconChunkOf(n) === file) { iconPaths[n] = iconChunks[file][n] || null; iconWaiting.delete(n); }
        if (S.ac.on) acRender();
        // the hover tip may be waiting for this path too
        const tipEl = $("#tip");
        if (tipEl && tipEl.style.display === "block" && lastHover) refHoverAt(lastHover);
      })
      .catch(() => { iconChunks[file] = {}; for (const n of names) { iconPaths[n] = null; iconWaiting.delete(n); } });
  }
  return dirty;
}
function iconPath(name) {
  if (!window.MDI_POPULAR && !window.__popLoading) ensurePopular();
  if (window.MDI_POPULAR && window.MDI_POPULAR[name]) return window.MDI_POPULAR[name];
  if (name in iconPaths) return iconPaths[name];
  if (!iconMeta) {
    // no index yet: remember the name and fetch the index once, then answer all waiters
    iconWaiting.add(name);
    if (!iconMetaLoading) {
      iconMetaLoading = true;
      fetch(haStatic("mdi/iconMetadata.json")).then(r => r.ok ? r.json() : null)
        .then(d => {
          iconMeta = d || { parts: [] };
          iconMetaLoading = false;
          const all = [...iconWaiting];
          iconWaiting.clear();
          iconResolve(all);
          if (S.ac.on) acRender();
        })
        .catch(() => { iconMeta = { parts: [] }; iconMetaLoading = false; for (const n of [...iconWaiting]) { iconPaths[n] = null; iconWaiting.delete(n); } });
    }
    return null;
  }
  iconResolve([name]);
  return name in iconPaths ? iconPaths[name] : null;
}
window.ICON_PATH = iconPath;
// The only strings that ever go into innerHTML are the MDI svg paths. They come from our own
// data files and from Home Assistant's static folder, but the value lands inside an attribute
// (d="..."), so anything that is not plain path data is refused rather than escaped.
function svgPathOk(p) {
  return typeof p === "string" && p.length > 0 && /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,+\-\s]+$/.test(p);
}

function dirChildren(dir) {
  const frag = document.createDocumentFragment();
  const items = S.dirCache.get(dir) || [];
  if (dir && items.length === 0) frag.append(el("div", { class: "node", style: "cursor:default;color:var(--muted)" }, t("empty_dir")));
  for (const it of items) {
    const rel = dir ? dir + "/" + it.name : it.name;
    if (it.is_dir) {
      const open = S.expanded.has(rel);
      const n = el("div", { class: "node dir" + (open ? " open" : "") },
        ico("dir"),
        treeName(it.name, rel),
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
      const n = el("div", { class: "node file" + (act ? " active" : "") }, ico(fileKind(it.name)),
        treeName(it.name, rel),
        el("span", { class: "acts" }, el("button", { title: t("rename"), onclick: e => { e.stopPropagation(); renamePath(rel); } }, "✎"),
          el("button", { title: t("delete"), onclick: e => { e.stopPropagation(); delPath(rel); } }, "✕")));
      n.addEventListener("click", () => openFile(rel));
      frag.append(n);
    }
  }
  return frag;
}

// --- Tabs and editor ---
function newTab(path, text) {
  const p = (S.wsPlaces || {})[path];
  return { path, text, saved: text, errors: [], warn: [], scroll: p ? p.scroll || 0 : 0,
    line: p ? p.line || 1 : 1, col: p ? p.col || 0 : 0, fresh: true,
    folded: new Set(), show: [], ranges: new Map(),
    hist: [{ text, a: 0, b: 0 }], redo: [] };
}

// Where the caret is right now, as {line, col} (1-based line, 0-based column).
function noteCaret() {
  const tab = S.tabs[S.active], ta = $("#editor");
  if (!tab || !ta) return;
  const pos = ta.selectionStart;
  const up = ta.value.slice(0, pos);
  tab.line = up.split("\n").length;
  tab.col = pos - up.lastIndexOf("\n") - 1;
}

// Put the caret back at tab.line/tab.col in the text the textarea holds right now.
function restoreCaret(tab) {
  const ta = $("#editor");
  if (!ta || !tab) return;
  const lines = ta.value.split("\n");
  const line = Math.max(1, Math.min(tab.line || 1, lines.length));
  let off = 0;
  for (let i = 0; i < line - 1; i++) off += lines[i].length + 1;
  off += Math.min(tab.col || 0, (lines[line - 1] || "").length);
  ta.setSelectionRange(off, off);
}

// The view scrolled: remember the offset (the caret may be far away, the scroll is what the
// user was looking at) and save the place a bit later.
function noteScroll() {
  const tab = S.tabs[S.active], ta = $("#editor");
  if (!tab || !ta) return;
  tab.scroll = ta.scrollTop;
  clearTimeout(S.scrollTimer);
  S.scrollTimer = setTimeout(() => savePlace(tab), 1200);
}

// The caret moved: remember where, and save the place a few seconds later (not per keystroke).
function noteCaretSoon() {
  const tab = S.tabs[S.active];
  if (!tab) return;
  noteCaret();
  clearTimeout(S.placeTimer);
  S.placeTimer = setTimeout(() => savePlace(tab), 4000);
}

// One file's place goes to the server as a delta: other files are untouched.
async function savePlace(tab) {
  if (!tab) return;
  const rec = { path: tab.path, line: tab.line || 1, col: tab.col || 0, scroll: Math.round(tab.scroll || 0) };
  (S.wsPlaces = S.wsPlaces || {})[tab.path] = rec;
  try { await api("workspace/place", { method: "POST", body: JSON.stringify(rec) }); } catch (_) {}
}

async function openFile(path) {
  let i = S.tabs.findIndex(t2 => t2.path === path);
  if (i < 0) {
    try {
      const data = await api("file?path=" + encodeURIComponent(path));
      S.tabs.push(newTab(path, data.text));
      i = S.tabs.length - 1;
    } catch (e) { uiAlert(e.message); return; }
  }
  S.active = i;
  renderTabs();
  showEditor();
  location.hash = "#/" + path;
  renderTree();
  persistOpen();
}

// Tabs: when they fit, show them all; when they do not, the active one plus as many
// from the start as fit, the rest under a ▾ button (no horizontal scrolling).
function renderTabs() {
  const bar = $("#tabs");
  bar.innerHTML = "";
  const tabs = S.tabs;
  if (!tabs.length) return;
  const mk = (tab, i) => {
    const dirty = tab.text !== tab.saved;
    const n = el("div", { class: "tab" + (i === S.active ? " active" : "") + (dirty ? " dirty" : ""), title: tab.path },
      el("span", { class: "name" }, tab.path.split("/").pop()),
      el("span", { class: "x", title: t("close"), onclick: e => { e.stopPropagation(); closeTab(i); } }, "×"));
    n.addEventListener("click", () => { noteCaret(); S.active = i; renderTabs(); showEditor(); renderTree(); persistOpen(); });
    return n;
  };
  // render all tabs at once, then measure the real widths (a character estimate is off)
  tabs.forEach((t2, i) => bar.append(mk(t2, i)));
  const nodes = [...bar.children];
  const barW = bar.clientWidth;
  const widths = nodes.map(n => n.offsetWidth);
  const total = widths.reduce((a, b) => a + b, 0);
  if (!barW || total <= barW) return;
  // the ▾ button is needed — reserve its width
  const moreProbe = el("button", { class: "tabs-more" }, "▾ " + tabs.length);
  bar.append(moreProbe);
  const moreW = moreProbe.offsetWidth + 4;
  moreProbe.remove();
  // how many fit left to right; the active tab is always visible and its place is reserved
  const fit = new Set();
  let used = 0;
  for (let i = 0; i < tabs.length; i++) {
    if (used + widths[i] + moreW > barW) break;
    fit.add(i); used += widths[i];
  }
  if (!fit.has(S.active)) {
    // the active tab did not fit — make room for it by dropping tabs from the end
    while (fit.size && used + widths[S.active] + moreW > barW) {
      const last = [...fit].sort((a, b) => b - a)[0];
      fit.delete(last);
      used -= widths[last];
    }
    fit.add(S.active);
  }
  const hidden = [];
  tabs.forEach((_, i) => { if (!fit.has(i)) { hidden.push(i); nodes[i].remove(); } });
  const more = el("button", { class: "tabs-more", title: t("all_tabs"), onclick: e => { e.stopPropagation(); toggleTabMenu(more, hidden); } }, "▾ " + hidden.length);
  bar.append(more);
}

// Dropdown list of hidden tabs
function toggleTabMenu(btn, hidden) {
  const old = $("#tabMenu");
  if (old) { old.remove(); return; }
  const menu = el("div", { id: "tabMenu" });
  for (const i of hidden) {
    const t2 = S.tabs[i];
    const row = el("div", { class: "tabmenu-item" + (t2.text !== t2.saved ? " dirty" : "") },
      el("span", { class: "name" }, t2.path.split("/").pop()),
      el("span", { class: "x", title: t("close"), onclick: e => { e.stopPropagation(); menu.remove(); closeTab(i); } }, "×"));
    row.title = t2.path;
    row.addEventListener("click", () => { noteCaret(); menu.remove(); S.active = i; renderTabs(); showEditor(); renderTree(); persistOpen(); });
    menu.append(row);
  }
  const r = btn.getBoundingClientRect();
  menu.style.left = Math.max(0, Math.min(r.left, window.innerWidth - 260)) + "px";
  menu.style.top = (r.bottom + 2) + "px";
  document.body.append(menu);
  setTimeout(() => document.addEventListener("mousedown", closeTabMenuOnOutside, { once: true }), 0);
}
function closeTabMenuOnOutside(e) {
  const m = $("#tabMenu");
  if (m && !m.contains(e.target) && !(e.target.closest && e.target.closest(".tabs-more"))) m.remove();
  else if (m) setTimeout(() => document.addEventListener("mousedown", closeTabMenuOnOutside, { once: true }), 0);
}

// The single place where a tab is removed from S.tabs: the active index shifts
// when a tab left of it goes away (otherwise Ctrl+S would save the wrong file). This used
// to be copied into closeTab and delPath, and neither shifted the index.
function removeTabAt(i) {
  if (i < 0 || i >= S.tabs.length) return;
  S.tabs.splice(i, 1);
  if (i < S.active) S.active--;
  if (S.active >= S.tabs.length) S.active = S.tabs.length - 1;
  if (S.active < 0 && S.tabs.length) S.active = 0;
  if (S.active < 0) history.replaceState(null, "", location.pathname);
}

async function closeTab(i) {
  const tab = S.tabs[i];
  if (!tab) return;
  if (tab.text !== tab.saved && !(await uiConfirm(t("confirm_close")))) return;
  if (i === S.active) noteCaret();
  await savePlace(tab);   // a closed file keeps its place for the next open
  removeTabAt(i);
  renderTabs();
  showEditor();
  renderTree();
  persistOpen();
}

// Last open tabs are kept so the panel opens where it was. The server keeps them per Home
// Assistant user (it follows the account between devices); localStorage is the offline copy.
function persistOpen() {
  const tabs = S.tabs.map(t2 => ({
    path: t2.path, line: t2.line || 1, col: t2.col || 0, scroll: Math.round(t2.scroll || 0)
  }));
  const active = S.tabs[S.active] ? S.tabs[S.active].path : "";
  try {
    localStorage.setItem("facilis.open", JSON.stringify({
      tabs: S.tabs.map(t2 => t2.path), active,
      places: Object.fromEntries(S.tabs.map(t2 => [t2.path, { line: t2.line || 1, col: t2.col || 0, scroll: Math.round(t2.scroll || 0) }]))
    }));
  } catch (_) {}
  if (S.wsRestoring) return;
  clearTimeout(S.wsTimer);
  S.wsTimer = setTimeout(() => {
    api("workspace/tabs", { method: "POST", body: JSON.stringify({ tabs, active }) }).catch(() => {});
  }, 1000);
}

// Load this user's workspace from the server; on failure the localStorage copy is used.
async function loadWorkspace() {
  try {
    const r = await api("workspace");
    if (!r) return null;
    S.wsPlaces = r.places || {};
    return r;
  } catch (_) { return null; }
}

function showEditor() {
  const tab = S.tabs[S.active];
  syncSchema(tab ? tab.path : "");
  const ta = $("#editor"), pre = $("#highlight"), status = $("#status");
  const errBox = $("#errbox");
  errBox.innerHTML = ""; errBox.style.display = "none";
  acClose();
  if (!tab) {
    ta.value = ""; ta.disabled = true;
    status.innerHTML = "";
    status.append(el("span", {}, t("no_open_files")));
    status.append(el("span", { class: "spacer", style: "flex:1" }));
    renderHaBadge(status);
    pre.innerHTML = ""; $("#gutter").innerHTML = "";
    $("#findBar").classList.remove("on");
    drawDocScroll();
    return;
  }
  ta.disabled = false;
  ta.value = rebuildShow(tab);
  // the caret goes back to the line/column the tab remembers (tab.line/tab.col are kept up to
  // date on every caret move; a config-check jump updates them through the select event)
  restoreCaret(tab);
  paintHighlight();
  renderGutter();
  // the scroll offset after the caret: setting the selection can scroll the textarea to the
  // caret, and a user who scrolled away from it must land where they were looking
  ta.scrollTop = tab.scroll || 0;
  drawDocScroll();
  renderStatus();
  // a freshly opened file has no check yet: run it, so errors and dictionary warnings show up
  // before the first keystroke
  if (!tab.syntaxChecked) scheduleSyntax();
  // and the reference facts for the hover tip (files, folders, secret key names)
  scheduleStat(200);
}

// Config check badge in the status bar: a click forces a re-check
// (there is no separate "Check HA config" button in the toolbar any more).
// Bottom toolbar icons
const ST_ICONS = {
  ok: '<svg viewBox="0 0 16 16" width="14" height="14"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M2.5 8.5l3.4 3.4L13.5 4"/></svg>',
  err: '<svg viewBox="0 0 16 16" width="14" height="14"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M3.5 3.5l9 9M12.5 3.5l-9 9"/></svg>',
  restart: '<svg viewBox="0 0 16 16" width="14" height="14"><path fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" d="M13 8a5 5 0 1 1-1.5-3.6"/><path fill="currentColor" d="M13.2 2.2v3.4h-3.4z"/></svg>'
};

function stIcon(kind, cls) {
  const s = el("span", { class: "st-ico " + (cls || "") });
  s.innerHTML = ST_ICONS[kind] || "";
  return s;
}

function renderHaBadge(status) {
  if (haRunning) {
    status.append(el("span", { class: "dim ha-block" }, t("check_running")));
    return;
  }
  if (!S.haCheck) return;
  const hc = S.haCheck;
  const stale = haCheckedRev !== haRev || S.tabs.some(t2 => t2.text !== t2.saved);
  const recheck = () => checkHA({ force: true });
  const wrap = el("span", { class: "ha-block" });
  const warns = parseCheckText(hc.warnings);
  if (hc.result === "valid") {
    // warnings do not invalidate the config, but they are not nothing either: show the count
    // and open the same list on click
    const wn = warns.length ? " · " + t("warnings_n", { n: warns.length }) : "";
    wrap.append(el("span", { class: "ha-badge " + (stale ? "dim" : "ok") + " link",
      title: stale ? t("check_stale_hint") : t("click_details"),
      onclick: warns.length ? showCheckPopup : recheck },
      stIcon("ok", stale ? "dim" : "ok"), t("check_valid") + wn + (stale ? " · " + t("check_stale") : "")));
  } else if (hc.result === "invalid") {
    wrap.append(el("span", { class: "ha-badge err link", title: t("click_details"), onclick: showCheckPopup },
      stIcon("err", "err"), t("check_invalid") + " ⓘ" + (stale ? " · " + t("check_stale") : "")));
  } else {
    wrap.append(el("span", { class: "ha-badge dim link", onclick: recheck },
      stIcon("err", "dim"), (hc.errors || t("err_check_unavailable")) + (stale ? " · " + t("check_stale") : "")));
  }
  status.append(wrap);
  status.append(renderRestartBlock());
}

// The Reload/Restart block: available only when the config check passed (valid) and is not stale.
function renderRestartBlock() {
  const hc = S.haCheck || {};
  const ok = hc.result === "valid" && !haRunning && haCheckedRev === haRev && !S.tabs.some(t2 => t2.text !== t2.saved);
  // set disabled only when it cannot be used: setAttribute("disabled", null) still sets the attribute
  const btn = el("button", { class: "restart-btn",
    title: ok ? t("restart_title") : t("restart_disabled"), onclick: () => { if (ok) toggleRestartMenu(btn); } },
    stIcon("restart"), t("restart"));
  if (!ok) btn.setAttribute("disabled", "");
  return el("span", { class: "restart-block" }, btn);
}

function toggleRestartMenu(btn) {
  const old = $("#restartMenu");
  if (old) { old.remove(); return; }
  const menu = el("div", { id: "restartMenu" });
  const item = (label, hint, action) => el("div", { class: "restart-item", onclick: async () => {
    menu.remove();
    if (!(await uiConfirm(t(action === "restart" ? "confirm_restart" : "confirm_reload")))) return;
    try {
      const r = await api("apply", { method: "POST", body: JSON.stringify({ mode: action }) });
      flash(r && r.mode === "restart" ? t("restart_sent") : t("reload_sent"));
      haRev++; // applying changes the configuration state
      scheduleHaCheck(1200);
    } catch (e) { uiAlert(e.message); }
  } }, el("div", {}, label), el("small", {}, hint));
  menu.append(item(t("restart_reload"), t("restart_reload_hint"), "reload"));
  menu.append(item(t("restart_full"), t("restart_full_hint"), "restart"));
  const r = btn.getBoundingClientRect();
  menu.style.right = Math.max(4, window.innerWidth - r.right) + "px";
  menu.style.bottom = (window.innerHeight - r.top + 4) + "px";
  document.body.append(menu);
  setTimeout(() => document.addEventListener("mousedown", function close(e) {
    if (!menu.contains(e.target) && e.target !== btn) menu.remove(); else setTimeout(() => document.addEventListener("mousedown", close), 0);
  }), 0);
}

// Save is primary only while the active tab has unsaved changes
function syncSaveBtn(dirty) {
  const b = $("#saveBtn");
  if (!b) return;
  b.classList.toggle("primary", !!dirty);
}

function renderStatus() {
  const tab = S.tabs[S.active];
  const status = $("#status"), errBox = $("#errbox");
  status.innerHTML = "";
  if (!tab) {
    // with no open tab still show the config check result (a click re-checks)
    syncSaveBtn(false);
    status.append(el("span", { class: "spacer", style: "flex:1" }));
    renderHaBadge(status);
    return;
  }
  status.append(el("span", {}, tab.path));
  const dirty = tab.text !== tab.saved;
  status.append(el("span", { class: (dirty ? "" : "ok ") + "link", title: t("history_hint"), onclick: showHistory }, dirty ? t("not_saved") : t("saved")));
  syncSaveBtn(dirty);
  errBox.innerHTML = "";
  const errs = tab.errors || [];
  const warns = tab.warn || [];
  if (errs.length) {
    status.append(el("span", { class: "err link", title: t("errors_hint"), onclick: toggleErrBox }, t("errors") + " " + errs.length));
  }
  if (warns.length) {
    status.append(el("span", { class: "warn link", title: t("warnings_hint"), onclick: toggleErrBox }, t("warnings") + " " + warns.length));
  }
  if (errs.length || warns.length) {
    errBox.style.display = S.errOpen ? "block" : "none";
    errs.forEach(e => {
      const code = "syn_" + e.code;
      const pos = t("line_col", { line: e.line, col: e.column });
      const item = el("div", { class: "err-item", title: pos, onclick: () => gotoErrLine(e.line) },
        el("div", {}, t(code) !== code ? t(code) : t("syn_other"), el("span", { class: "err-pos" }, pos)),
        e.code !== "other" && e.message ? el("small", {}, e.message) : null);
      item._line = e.line;
      errBox.append(item);
    });
    warns.forEach(w => {
      const pos = t("line_col", { line: w.line, col: w.column });
      const item = el("div", { class: "err-item warn", title: pos, onclick: () => gotoErrLine(w.line) },
        el("div", {}, t("warn_unknown_key"), el("span", { class: "err-pos" }, pos)),
        el("small", {}, w.key));
      item._line = w.line;
      errBox.append(item);
    });
    markActiveError();
  } else {
    errBox.style.display = "none";
    S.errOpen = false;
    if (CHECKED.includes(langOf(tab.path)) && tab.syntaxChecked) {
      status.append(el("span", { class: "ok" }, t("syntax_ok")));
    }
  }
  status.append(el("span", { class: "spacer", style: "flex:1" }));
  renderHaBadge(status);
}

// Show or hide the error block; the status-bar "errors N" label calls it.
function toggleErrBox() {
  S.errOpen = !S.errOpen;
  const errBox = $("#errbox");
  if (errBox) errBox.style.display = S.errOpen && errBox.children && errBox.children.length ? "block" : "none";
  if (S.errOpen) markActiveError();
}

// Jump to a line with a syntax error and mark its item in the error block.
function gotoErrLine(line) {
  const ta = $("#editor");
  if (!ta) return;
  const lines = ta.value.split("\n");
  const start = lines.slice(0, Math.max(0, line - 1)).reduce((n, l) => n + l.length + 1, 0);
  ta.focus();
  ta.setSelectionRange(start, start + (lines[line - 1] || "").length);
  const lh = parseFloat(getComputedStyle(ta).lineHeight) || 21;
  ta.scrollTop = Math.max(0, (line - 1) * lh - ta.clientHeight / 3);
  paintHighlight();
  syncGutter();
  drawDocScroll();
  markActiveError();
}

// Highlight the error item whose line holds the caret.
function markActiveError() {
  const errBox = $("#errbox");
  const ta = $("#editor");
  if (!errBox || !ta || !errBox.children) return;
  const line = ta.value.slice(0, ta.selectionStart).split("\n").length;
  for (const item of errBox.children) {
    if (item && item.classList) item.classList.toggle("active", item._line === line);
  }
}

// The text of the config check, split into entries with the place Home Assistant names:
//   Invalid config for 'sensor' at packages/x.yaml, line 12: ...
//   while parsing a block mapping
//     in "/config/packages/x.yaml", line 5, column 25
// (the YAML parser puts the message first and the place on the next line, so the place closes
// the entry). A file is relative to /config; a message with no place stays a plain line.
function parseCheckText(text) {
  text = (text || "").replace(/\r/g, "");
  const out = [];
  let buf = [];
  const loc = /(?:in "([^"]+)", line (\d+)(?:, column (\d+))?|at ([^,\s:]+), line (\d+))/;
  for (const raw of text.split("\n")) {
    const m = raw.match(loc);
    if (!m) { if (raw.trim()) buf.push(raw.trim()); continue; }
    const prefix = raw.slice(0, m.index).trim();
    const suffix = raw.slice(m.index + m[0].length).trim();
    out.push({
      file: (m[1] || m[4] || "").replace(/^\/config\//, ""),
      line: parseInt(m[2] || m[5], 10),
      col: m[3] ? parseInt(m[3], 10) : null,
      message: [...buf, prefix].filter(Boolean).join(" ") + suffix,
    });
    buf = [];
  }
  if (buf.length) out.push({ file: "", line: 0, col: null, message: buf.join(" ") });
  return out;
}

function checkErrors() {
  return parseCheckText((S.haCheck || {}).errors);
}

// Open the file of a config check error and put the caret on its line.
async function gotoCheckError(e) {
  if (e.file) {
    if (!S.tabs.some(t2 => t2.path === e.file)) await openFile(e.file);
    else { S.active = S.tabs.findIndex(t2 => t2.path === e.file); renderTabs(); showEditor(); renderTree(); persistOpen(); }
  }
  if (e.line > 0) gotoErrLine(e.line);
}

// The same shape as checkErrors(), for the warnings text.
function checkWarnings() {
  return parseCheckText((S.haCheck || {}).warnings);
}

function checkEntry(e, overlay) {
  const pos = e.file ? e.file + ":" + e.line + (e.col ? ":" + e.col : "") : "";
  return el("div", { class: "err-item" + (e.file ? " link" : ""), title: e.file ? t("click_details") : "",
      onclick: e.file ? () => { overlay.remove(); gotoCheckError(e); } : null },
    pos ? el("div", {}, el("b", {}, pos)) : null,
    el("small", {}, e.message));
}

function showCheckPopup() {
  const hc = S.haCheck || {};
  const entries = checkErrors();
  const warns = checkWarnings();
  // the overlay must exist before the entries are built: their handlers close it
  const overlay = el("div", { class: "overlay" });
  overlay.addEventListener("click", e => { if (e.target === overlay) overlay.remove(); });
  const panel = el("div", { class: "panel" },
    el("h3", {}, hc.result === "invalid" ? t("check_invalid") : t("check_valid")));
  if (entries.length) panel.append(el("div", { class: "check-list" }, ...entries.map(e => checkEntry(e, overlay))));
  if (warns.length) {
    panel.append(el("h4", { class: "check-head" }, t("warnings") + " (" + warns.length + ")"));
    panel.append(el("div", { class: "check-list" }, ...warns.map(e => checkEntry(e, overlay))));
  }
  panel.append(el("p", {}, el("button", { onclick: () => overlay.remove() }, t("close"))));
  overlay.append(panel);
  document.body.append(overlay);
}

// Keys the active dictionary does not know (warnings, not errors): only dictionaries whose
// schema is closed warn — zigbee2mqtt, custom integrations; Home Assistant never does.
function dictWarnings(tab) {
  const mod = acModule("yaml");
  if (!mod || !mod.issues) return [];
  syncSchema(tab.path);
  return mod.issues(tab.text).map(w => ({ ...w, code: "unknown_key", message: w.key }));
}

async function checkSyntaxNow(tab) {
  if (!CHECKED.includes(langOf(tab.path))) { tab.errors = []; tab.warn = []; tab.syntaxChecked = false; return []; }
  try {
    const r = await api("syntax", { method: "POST", body: JSON.stringify({ path: tab.path, text: tab.text }) });
    tab.errors = r.errors || [];
    tab.syntaxChecked = true;
    tab.warn = dictWarnings(tab);
  } catch (_) { /* the network is down: keep the previous errors, the server checks on save anyway */ }
  return tab.errors;
}

function scheduleSyntax() {
  clearTimeout(S.syntaxTimer);
  const seq = ++S.syntaxSeq;
  S.syntaxTimer = setTimeout(async () => {
    const tab = S.tabs[S.active];
    if (!tab) return;
    await checkSyntaxNow(tab);
    if (seq !== S.syntaxSeq) return;
    if (tab !== S.tabs[S.active]) { renderTabs(); return; }
    renderStatus();
    paintHighlight();
  }, 300);
}

async function saveActive() {
  const tab = S.tabs[S.active];
  if (!tab) return;
  // All edits undone (text as it was on open): writing makes sense only if the
  // file changed on disk behind our back — otherwise neither write nor commit.
  if (tab.text === tab.saved) {
    let disk = null;
    try { disk = (await api("file?path=" + encodeURIComponent(tab.path))).text; } catch (_) {}
    if (disk === tab.text) return;
  }
  const errs = await checkSyntaxNow(tab);
  if (errs.length) {
    renderStatus();
    paintHighlight();
    flash(t("save_blocked"), true);
    return;
  }
  const sent = tab.text; // the user can keep typing while the POST is in flight — save what was sent
  const send = async expect => api("file", { method: "POST", body: JSON.stringify({ path: tab.path, text: sent, expect }) });
  try {
    try {
      await send(tab.saved);
    } catch (e) {
      if (e.code !== "conflict") throw e;
      // the file on disk changed while the tab was open (edited by Home Assistant or another session)
      if (!(await uiConfirm(t("confirm_overwrite", { path: tab.path })))) return;
      await send(null);
    }
    tab.saved = sent;
    renderTabs(); renderStatus();
    flash(t("saved"));
    haTouched(tab.path); // config check after a save (one per series of edits)
    scheduleStat();      // the reference facts may have changed with the edit
  } catch (e) {
    if (e.code === "syntax_error" && e.errors) { tab.errors = e.errors; renderStatus(); paintHighlight(); }
    flash(e.message, true);
  }
}

let flashTimer = null;
// --- Smart Home Assistant config check ---
// haRev grows on every config change (save, delete, rename, create, restore),
// haCheckedRev is the revision the last check ran on. While they differ or there are
// unsaved tabs the result is considered stale. A series of edits gives one check
// (debounce); a check during a running one sets a flag and repeats after it.
let haRev = 0, haCheckedRev = -1, haRunning = false, haAgain = false, haTimer = null;

// Asset files (www/, themes/) are not read by the config check — edits there do not trigger it.
function haRelevant(path) {
  return !/^(www|themes)\//.test(path);
}

function scheduleHaCheck(delay) {
  clearTimeout(haTimer);
  haTimer = setTimeout(() => checkHA(), delay == null ? 800 : delay);
}

// The config changed (save, delete, rename, folder creation, restore).
function haTouched(path) {
  if (path && !haRelevant(path)) return;
  haRev++;
  scheduleHaCheck();
}

function flash(msg, isErr) {
  const s = $("#status");
  const n = el("span", { class: isErr ? "err" : "ok" }, msg);
  s.append(n);
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => n.remove(), 3000);
}

// --- In-app dialogs (instead of the browser alert/confirm/prompt) ---
function modal(panel, opts) {
  const o = opts || {};
  return new Promise(resolve => {
    const prev = document.activeElement;
    let done = false;
    const finish = v => { if (done) return; done = true; overlay.remove(); document.removeEventListener("keydown", onKey); resolve(v); };
    const overlay = el("div", { class: "overlay", onclick: e => { if (e.target === overlay && o.dismiss !== false) finish(o.dismissValue === undefined ? null : o.dismissValue); } }, panel);
    const onKey = e => {
      if (e.key === "Escape") { e.preventDefault(); finish(o.dismissValue === undefined ? null : o.dismissValue); }
      else if (e.key === "Enter" && o.enter !== false) { e.preventDefault(); const b = panel.querySelector("[data-primary]"); if (b) b.click(); }
    };
    document.addEventListener("keydown", onKey);
    document.body.append(overlay);
    const f = panel.querySelector("input, select, button");
    if (f) setTimeout(() => f.focus(), 0);
    panel._finish = finish;
    panel._prevFocus = prev;
  });
}

function uiAlert(msg, title) {
  const btn = el("button", { class: "primary", "data-primary": "1", onclick: () => panel._finish(null) }, t("ok"));
  const panel = el("div", { class: "panel dialog" },
    el("h3", {}, title || t("title")),
    el("div", { class: "dialog-body" }, msg),
    el("div", { class: "dialog-actions" }, btn));
  return modal(panel, { dismissValue: null });
}

function uiConfirm(msg, title) {
  const panel = el("div", { class: "panel dialog" },
    el("h3", {}, title || t("confirm")),
    el("div", { class: "dialog-body" }, msg),
    el("div", { class: "dialog-actions" },
      el("button", { onclick: () => panel._finish(false) }, t("cancel")),
      el("button", { class: "primary", "data-primary": "1", onclick: () => panel._finish(true) }, t("ok"))));
  return modal(panel, { dismissValue: false }).then(v => v === true);
}

function uiPrompt(msg, value, title) {
  const input = el("input", { type: "text", class: "dialog-input", value: value || "" });
  const panel = el("div", { class: "panel dialog" },
    el("h3", {}, title || t("title")),
    el("div", { class: "dialog-body" }, msg),
    input,
    el("div", { class: "dialog-actions" },
      el("button", { onclick: () => panel._finish(null) }, t("cancel")),
      el("button", { class: "primary", "data-primary": "1", onclick: () => panel._finish(input.value) }, t("ok"))));
  return modal(panel, { dismissValue: null }).then(v => v === null ? null : v);
}

// --- Undo (Ctrl+Z) and redo (Ctrl+Y / Ctrl+Shift+Z) ---
function pushUndo(tab) {
  const ta = $("#editor");
  const snap = { text: tab.text, a: ta.selectionStart, b: ta.selectionEnd };
  const top = tab.hist[tab.hist.length - 1];
  if (top && top.text === snap.text) { top.a = snap.a; top.b = snap.b; return; }
  tab.hist.push(snap);
  if (tab.hist.length > 200) tab.hist.shift();
  tab.redo = [];
}

function applySnap(tab, snap) {
  const ta = $("#editor");
  tab.text = snap.text;
  tab.errors = [];
  tab.syntaxChecked = false;
  tab.folded = new Set();
  ta.value = rebuildShow(tab);
  const a = Math.min(snap.a, ta.value.length), b = Math.min(snap.b, ta.value.length);
  ta.setSelectionRange(a, b);
  renderTabs();
  paintHighlight();
  renderGutter();
  renderStatus();
  scheduleSyntax();
}

function undo() {
  const tab = S.tabs[S.active];
  if (!tab) return;
  clearTimeout(S.undoTimer);
  pushUndo(tab);
  if (tab.hist.length < 2) return;
  const cur = tab.hist.pop();
  tab.redo.push(cur);
  applySnap(tab, tab.hist[tab.hist.length - 1]);
}

function redo() {
  const tab = S.tabs[S.active];
  if (!tab || !tab.redo.length) return;
  const next = tab.redo.pop();
  tab.hist.push(next);
  applySnap(tab, next);
}

// --- Entity autocompletion (substring match on entity_id from Home Assistant) ---
// Config keys of the custom integrations installed in this instance (from the server, which
// reads custom_components/*/config/schema.py). Merged into the dictionary list by top-level key.
async function loadCustomSchemas() {
  if (window.CUSTOM_COMPONENTS && window.CUSTOM_COMPONENTS.length) return;
  try {
    const r = await api("custom-schemas");
    window.CUSTOM_COMPONENTS = Array.isArray(r) ? r : [];
  } catch (_) { /* no custom components or no server: hints fall back to the built-in tables */ }
}

async function loadEntities() {
  if (S.entities.length) return;
  try {
    const r = await api("states");
    S.entities = (r.entities || []).map(x => x.toLowerCase());
    S.states = r.states || {};
    S.liveAt = Date.now();
  } catch (_) { /* Home Assistant unreachable: autocompletion simply does not show up */ }
}

// Services and trigger/condition platforms of the installed Home Assistant (WS API, one round trip).
async function loadLists() {
  if (S.services.length) return;
  try {
    const r = await api("lists");
    S.services = r.services || [];
    S.serviceDesc = r.service_desc || {};
    S.liveTriggers = r.triggers || [];
    S.liveConditions = r.conditions || [];
    S.liveAt = Date.now();
  } catch (_) { /* HA unreachable: the static dictionaries stay in charge */ }
}

// Facts about the paths the open file refers to (!include, !include_dir_*, filename:) and the
// key names of its secrets file. Asked on file open and after a save — never on hover.
let statTimer = null;
function scheduleStat(delay) {
  clearTimeout(statTimer);
  statTimer = setTimeout(refreshStat, delay == null ? 400 : delay);
}

// Every reference in a YAML text (the same shapes refToken recognises, all of them per line).
function statRefs(text) {
  const out = [];
  for (const line of (text || "").split("\n")) {
    let m;
    const reSecret = /!(\S*secret\S*)[ \t]+([\w.-]+)/g;
    while ((m = reSecret.exec(line))) {
      const ref = { kind: "secret", value: m[2] };
      if (m[1] !== "secret") ref.file = m[1];
      out.push(ref);
    }
    const reInc = /!(include(?:_dir_(?:list|named|merge_list|merge_named))?)[ \t]+(\S+)/g;
    while ((m = reInc.exec(line))) out.push({ kind: m[1] === "include" ? "include" : "dir", value: m[2].replace(/^['"]|['"]$/g, "") });
    const reFile = /\bfilename:[ \t]+(\S+)/g;
    while ((m = reFile.exec(line))) out.push({ kind: "file", value: m[1].replace(/^['"]|['"]$/g, "") });
  }
  return out;
}

async function refreshStat() {
  const tab = S.tabs[S.active];
  if (!tab || langOf(tab.path) !== "yaml") return;
  const paths = new Set();
  const secrets = new Set();
  for (const ref of statRefs(tab.text)) {
    if (ref.kind === "secret") for (const p of secretCandidates(ref)) secrets.add(p);
    else for (const p of refCandidates(ref)) paths.add(p);
  }
  if (!paths.size && !secrets.size) return;
  const body = { paths: [...paths].slice(0, 64), secrets: [...secrets].slice(0, 8) };
  try {
    const r = await api("stat", { method: "POST", body: JSON.stringify(body) });
    Object.assign(S.statPaths, r.paths || {});
    Object.assign(S.secretKeys, r.secretKeys || {});
  } catch (_) { /* no stat data: the tip simply has no facts to add */ }
}

function entityWord(ta) {
  const v = ta.value, pos = ta.selectionStart;
  let s = pos;
  // "/" and ":" are part of the word: /local/a.js, !include paths and mdi: names are replaced whole
  while (s > 0 && /[A-Za-z0-9_.!/:]/.test(v[s - 1])) s--;
  return { word: v.slice(s, pos), start: s, end: pos };
}

function charWidth() {
  const ta = $("#editor");
  if (!ta) return 8;
  const cs = getComputedStyle(ta);
  const c = document.createElement("canvas").getContext("2d");
  c.font = cs.fontSize + " " + cs.fontFamily;
  return c.measureText("0").width || 8;
}

function acRender() {
  const box = $("#ac"), list = $("#acList"), thumb = $("#acThumb"), hthumb = $("#acHThumb");
  if (!box) return;
  const descEl = box.querySelector ? box.querySelector("#acDesc") : null;
  const ac = S.ac;
  if (!ac.on || !ac.items.length) { box.style.display = "none"; return; }
  box.style.display = "block";
  list.innerHTML = "";
  ac.items.forEach((it, i) => {
    const isRow = typeof it === "object";
    const label = isRow ? (it.isDir && !it.up ? (it.pickAsValue ? "" : "▸ ") + it.text : it.text) : it;
    // mdi: rows get a preview of the icon: the path from the popular set (local) or from HA
    const mdiName = !isRow && typeof label === "string" && label.startsWith("mdi:") ? label.slice(4) : null;
    const svgPath = mdiName && typeof window.ICON_PATH === "function" ? window.ICON_PATH(mdiName) : null;
    const okPath = svgPath && svgPathOk(svgPath) ? svgPath : null;
    // the click must not bubble to the document: a folder row rebuilds the list, and
    // acCloseOnOutside would then see a detached target, decide the click was outside and
    // close the picker right after ".." or a folder was opened
    const row = el("div", { class: "ac-item" + (i === ac.idx ? " sel" : "") + (isRow && it.placeholder ? " placeholder" : "") + (mdiName ? " mdi" : ""), onmousedown: e => { e.preventDefault(); e.stopPropagation(); ac.idx = i; acAccept(); } });
    if (mdiName) {
      const ic = el("span", { class: "ac-ico" });
      if (okPath) ic.innerHTML = '<svg viewBox="0 0 24 24"><path d="' + okPath + '"/></svg>';
      row.append(ic);
    }
    row.append(label);
    list.append(row);
  });
  // one line under the list: what the selected key does (schema description, if any); the
  // picker tree instead says which keys work on it
  if (descEl) {
    const text = ac.tree ? t("ac_tree_keys") : (ac.desc ? (ac.desc(ac.items[ac.idx]) || "") : "");
    descEl.textContent = text;
    descEl.style.display = text ? "block" : "none";
  }
  // width follows the longest entry (names are not cut), but not wider than the editor field
  const area = $("#codeArea").getBoundingClientRect();
  const maxW = Math.max(160, area.width - 16);
  box.style.width = "auto";
  box.style.maxWidth = maxW + "px";
  // reset to measure the natural width
  list.style.paddingRight = "";
  box.classList.remove("vscroll", "hscroll");
  // vertical scrolling: own thumb, whose width is added to the item padding
  const needV = list.scrollHeight > list.clientHeight + 1;
  const needH = list.scrollWidth > list.clientWidth + 1;
  box.classList.toggle("vscroll", needV);
  box.classList.toggle("hscroll", needH);
  if (needV) list.style.paddingRight = AC_SCROLL + "px" ;
  if (needH) list.style.paddingBottom = AC_HSCROLL + "px";
  // thumbs
  const drawThumbs = () => {
    if (needV) {
      thumb.style.display = "block";
      const track = list.clientHeight;
      const th = Math.max(24, Math.round(track * track / list.scrollHeight));
      thumb.style.height = th + "px";
      const max = list.scrollHeight - list.clientHeight;
      thumb.style.top = (max > 0 ? Math.round((track - th) * list.scrollTop / max) : 0) + "px";
    } else thumb.style.display = "none";
    if (needH) {
      hthumb.style.display = "block";
      const track = list.clientWidth;
      const tw = Math.max(24, Math.round(track * track / list.scrollWidth));
      hthumb.style.width = tw + "px";
      const max = list.scrollWidth - list.clientWidth;
      hthumb.style.left = (max > 0 ? Math.round((track - tw) * list.scrollLeft / max) : 0) + "px";
    } else hthumb.style.display = "none";
  };
  list.onscroll = drawThumbs;
  drawThumbs();
  // position at the caret
  const ta = $("#editor");
  const before = ta.value.slice(0, ac.end);
  const line = before.split("\n").length - 1;
  const col = before.length - (before.lastIndexOf("\n") + 1);
  const lh = parseFloat(getComputedStyle(ta).lineHeight) || 21;
  const cw = charWidth();
  let x = 10 + col * cw - ta.scrollLeft;
  let y = 10 + (line + 1) * lh - ta.scrollTop;
  const h = Math.min(box.offsetHeight, 200);
  if (y + h > ta.clientHeight) y = Math.max(0, 10 + line * lh - ta.scrollTop - h - 2);
  box.style.left = Math.max(0, Math.min(x, area.width - box.offsetWidth - 4)) + "px";
  box.style.top = Math.max(0, y) + "px";
}

// --- Custom scrolling for the history dialog (same geometry as the editor) ---
function drawHistScroll() {
  const body = $(".hist-body"), v = $("#histV"), thumb = $("#histVThumb");
  if (!body || !v || !thumb) return;
  const needV = body.scrollHeight > body.clientHeight + 1;
  v.style.display = needV ? "block" : "none";
  if (!needV) return;
  const track = body.clientHeight;
  const th = Math.max(DOC_MIN, Math.round(track * track / body.scrollHeight));
  thumb.style.height = th + "px";
  thumb.style.top = (body.scrollTop / Math.max(1, body.scrollHeight - track)) * (track - th) + "px";
  v.style.height = track + "px";
  body.style.paddingRight = (14 + DOC_SB) + "px";
}

function histThumbDrag(e) {
  const body = $(".hist-body"), thumb = $("#histVThumb");
  if (!body || !thumb) return;
  e.preventDefault();
  const track = body.clientHeight, total = body.scrollHeight, th = thumb.offsetHeight;
  const start = e.clientY, sl0 = body.scrollTop;
  const move = ev => {
    const d = ev.clientY - start;
    body.scrollTop = Math.max(0, Math.min(total - track, sl0 + d * (total - track) / Math.max(1, track - th)));
    drawHistScroll();
  };
  const up = () => { document.removeEventListener("mousemove", move); document.removeEventListener("mouseup", up); };
  document.addEventListener("mousemove", move);
  document.addEventListener("mouseup", up);
}

// --- Custom tree scrolling: same thumb model as the document, only vertical ---
const TREE_SB = 10;     // room for the thumb so labels do not run under it

function drawTreeScroll() {
  const tree = $("#tree"), v = $("#treeV"), thumb = $("#treeVThumb");
  if (!tree || !v || !thumb) return;
  const need = tree.scrollHeight > tree.clientHeight + 1;
  v.style.display = need ? "block" : "none";
  if (!need) { tree.style.paddingRight = ""; return; }
  const track = tree.clientHeight;
  const th = Math.max(DOC_MIN, Math.round(track * track / tree.scrollHeight));
  thumb.style.height = th + "px";
  thumb.style.top = (tree.scrollTop / Math.max(1, tree.scrollHeight - track)) * (track - th) + "px";
  v.style.height = track + "px";
  tree.style.paddingRight = (6 + TREE_SB) + "px";
}

// lane click: jump a page, thumb drag: follow the pointer (same arithmetic as the document)
function treeThumbDrag(e) {
  const tree = $("#tree"), thumb = $("#treeVThumb");
  if (!tree || !thumb) return;
  e.preventDefault();
  const track = tree.clientHeight, total = tree.scrollHeight, th = thumb.offsetHeight;
  const startY = e.clientY, sl0 = tree.scrollTop;
  const onThumb = e.target === thumb;
  const move = ev => {
    const d = ev.clientY - startY;
    tree.scrollTop = Math.max(0, Math.min(total - track, sl0 + d * (total - track) / Math.max(1, track - th)));
    drawTreeScroll();
  };
  const up = () => {
    thumb.classList.remove("drag");
    document.removeEventListener("mousemove", move);
    document.removeEventListener("mouseup", up);
  };
  if (onThumb) {
    thumb.classList.add("drag");
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", up);
  } else {
    // click on empty lane: page towards the pointer
    const r = thumb.getBoundingClientRect();
    tree.scrollTop = Math.max(0, Math.min(total - track, tree.scrollTop + (e.clientY < r.top ? -track : track)));
    drawTreeScroll();
  }
}

// --- Custom document scrolling: thumbs are computed from the real scrollHeight/Width ---
const DOC_SB = 10;      // scrollbar width
const DOC_MIN = 24;     // minimum thumb length

function drawDocScroll() {
  const ta = $("#editor"), v = $("#docV"), h = $("#docH");
  if (!ta || !v || !h) return;
  const needV = ta.scrollHeight > ta.clientHeight + 1;
  const needH = ta.scrollWidth > ta.clientWidth + 1;
  v.style.display = needV ? "block" : "none";
  h.style.display = needH ? "block" : "none";
  if (needV) {
    const track = ta.clientHeight;
    const th = Math.max(DOC_MIN, Math.round(track * track / ta.scrollHeight));
    const thumb = $("#docVThumb");
    thumb.style.height = th + "px";
    thumb.style.top = (ta.scrollTop / Math.max(1, ta.scrollHeight - track)) * (track - th) + "px";
    v.style.height = track + "px";
  }
  if (needH) {
    const track = ta.clientWidth;
    const tw = Math.max(DOC_MIN, Math.round(track * track / ta.scrollWidth));
    const thumb = $("#docHThumb");
    thumb.style.width = tw + "px";
    thumb.style.left = (ta.scrollLeft / Math.max(1, ta.scrollWidth - track)) * (track - tw) + "px";
    h.style.width = track + "px";
  }
  // text must not run under the bars: add their width to the textarea padding
  const ta0 = getComputedStyle(ta);
  const padR = needV ? DOC_SB : 0, padB = needH ? DOC_SB : 0;
  if (ta.dataset.sb !== (needV ? "v" : "") + (needH ? "h" : "")) {
    ta.dataset.sb = (needV ? "v" : "") + (needH ? "h" : "");
    ta.style.paddingRight = (10 + padR) + "px";
    ta.style.paddingBottom = (10 + padB) + "px";
    $("#highlight").style.paddingRight = (10 + padR) + "px";
    $("#highlight").style.paddingBottom = (10 + padB) + "px";
  }
}

// Drag the thumb: converted to scrollTop/scrollLeft; wheel and keyboard work natively.
function docThumbDrag(e, vertical) {
  const ta = $("#editor");
  e.preventDefault();
  const thumb = vertical ? $("#docVThumb") : $("#docHThumb");
  const track = vertical ? ta.clientHeight : ta.clientWidth;
  const total = vertical ? ta.scrollHeight : ta.scrollWidth;
  const th = vertical ? thumb.offsetHeight : thumb.offsetWidth;
  const start = vertical ? e.clientY : e.clientX;
  const sl0 = vertical ? ta.scrollTop : ta.scrollLeft;
  const move = ev => {
    const d = (vertical ? ev.clientY : ev.clientX) - start;
    const val = sl0 + d * (total - track) / Math.max(1, track - th);
    if (vertical) ta.scrollTop = Math.max(0, Math.min(total - track, val));
    else ta.scrollLeft = Math.max(0, Math.min(total - track, val));
    drawDocScroll();
  };
  const up = () => { document.removeEventListener("mousemove", move); document.removeEventListener("mouseup", up); };
  document.addEventListener("mousemove", move);
  document.addEventListener("mouseup", up);
}

// own thumb: drag it, the wheel uses the native overflow
function acThumbDrag(e, vertical) {
  const list = $("#acList");
  e.preventDefault();
  const start = vertical ? e.clientY : e.clientX;
  const sl0 = vertical ? list.scrollTop : list.scrollLeft;
  const track = vertical ? list.clientHeight : list.clientWidth;
  const total = vertical ? list.scrollHeight : list.scrollWidth;
  const th = vertical ? $("#acThumb").offsetHeight : $("#acHThumb").offsetWidth;
  const move = ev => {
    const d = (vertical ? ev.clientY : ev.clientX) - start;
    const v = sl0 + d * (total - track) / Math.max(1, track - th);
    if (vertical) list.scrollTop = Math.max(0, Math.min(total - track, v));
    else list.scrollLeft = Math.max(0, Math.min(total - track, v));
    if (list.onscroll) list.onscroll();
  };
  const up = () => { document.removeEventListener("mousemove", move); document.removeEventListener("mouseup", up); };
  document.addEventListener("mousemove", move);
  document.addEventListener("mouseup", up);
}

function acClose() {
  S.ac.items = [];
  if (!S.ac.on) return;
  S.ac.on = false;
  const box = $("#ac");
  if (box) box.style.display = "none";
}

// A click anywhere outside the list closes it (a click inside is the item pick: mousedown
// accepts the item, so that one must not close first).
function acCloseOnOutside(e) {
  if (!S.ac.on) return;
  const box = $("#ac");
  if (box && box.contains && !box.contains(e.target)) acClose();
}

const AC_SCROLL = 10, AC_HSCROLL = 8;

// Autocompletion modules live in web/ac-<lang>.js (window.AC_MODULES[lang]); a language with
// no module simply gets no suggestions.
function acModule(lang) {
  const mods = window.AC_MODULES || {};
  if (!mods[lang]) return null;
  return mods[lang];
}

function acUpdate(open, force) {
  // open: "explicit" (the user pressed Enter / Ctrl+Space) or "auto" (a keystroke opened it)
  if (open) S.acDismissed = false;
  if (!S.hints) { acClose(); return false; }
  // only an explicit request (Enter => open = true) opens a closed list
  if (!open && !S.ac.on) { acClose(); return false; }
  const ta = $("#editor");
  const tab = S.tabs[S.active];
  if (!ta || !tab || S.ac.justAccepted) { S.ac.justAccepted = false; acClose(); return; }
  const lang = langOf(tab.path);
  const mod = acModule(lang);
  if (!mod) { acClose(); return; }
  // an open picker tree keeps its selected row: opening or closing a folder rebuilds the
  // list, and the selection must not jump back to the first row
  const prevRow = S.ac.on && S.ac.tree ? S.ac.items[S.ac.idx] : null;
  const prevWord = S.ac.on ? S.ac.word : null;
  const ew = entityWord(ta);
  const { word } = ew;
  let { start, end } = ew;
  // with a selection the chosen item replaces the whole selected range, not only the word
  // before the caret (the selection may cover a value, a line or several lines)
  if (ta.selectionEnd > ta.selectionStart) end = ta.selectionEnd;
  // a module can decide the list itself (keys, enum values, entities) and may open on an empty
  // word; otherwise it is a plain substring filter over mod.items() and needs a word
  let items;
  if (mod.suggest) {
    items = mod.suggest(ta, open);
  } else {
    if (!word) { acClose(); return false; }
    items = (mod.items() || []).filter(e => e.includes(word.toLowerCase()));
  }
  // rows (the tag-argument tree) are objects {text, path, isDir, depth} and are not capped
  const tree = !!(items && items.length && typeof items[0] === "object");
  // the argument may be a path (packages/su): the whole argument is replaced, not its tail
  if (tree) {
    let s0 = start;
    while (s0 > 0 && !/\s/.test(ta.value[s0 - 1])) s0--;
    start = s0;
  }
  items = tree ? items.slice(0, 200) : (items || []).slice(0, 12);
  // a tag argument with nothing in the folder yet: keep the list closed, but do not wipe a
  // list that is still loading (pickRows answers [] while the folder is being fetched)
  if (!items.length) { acClose(); return false; }
  const value = !!(mod.valuePosition && mod.valuePosition(ta));
  // nothing to offer when the only candidate is exactly what is already typed (a value
  // position still lists its values: Enter there must reopen a list closed with Esc)
  if (!force && !value && word && items.length === 1 && !tree && items[0].toLowerCase() === word.toLowerCase()) { acClose(); return false; }
  // the same row stays selected after the tree was rebuilt (the word did not change)
  let idx = 0;
  if (tree && prevRow && prevWord === word) {
    const same = items.findIndex(r => r.path === prevRow.path);
    if (same >= 0) idx = same;
  }
  // explicit = the user asked for the list (Enter / Ctrl+Space); "auto" comes from typing
  S.ac = { on: true, items, idx, start, end, justAccepted: false, word, value, tree, explicit: !!force || open !== "auto", desc: mod.desc || null };
  acRender();
  return true;
}

function acEnsureVisible() {
  const list = $("#acList");
  if (!list) return;
  const row = list.children[S.ac.idx];
  if (!row) return;
  if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
  else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight;
  if (list.onscroll) list.onscroll();
}

function acAccept() {
  const { items, idx, start, end } = S.ac;
  const ta = $("#editor");
  if (!items[idx]) return;
  // a folder in the tag-argument tree opens or closes in place; only a file or a secret key
  // is inserted
  if (typeof items[idx] === "object") {
    if (items[idx].placeholder) return;
    if (items[idx].isDir && !items[idx].pickAsValue) { pickEnter(items[idx].path); return; }
    // HA resolves !include against the folder of the file being read, so the argument is the
    // path without the base folder
    const b = pickState.base || "";
    const ins = b && items[idx].path.startsWith(b + "/") ? items[idx].path.slice(b.length + 1) : items[idx].path;
    ta.value = ta.value.slice(0, start) + ins + ta.value.slice(end);
    ta.setSelectionRange(start + ins.length, start + ins.length);
    S.ac.on = false;
    S.acNoAuto = true;
    const box = $("#ac");
    if (box) box.style.display = "none";
    onEdit();
    return;
  }
  const tab = S.tabs[S.active];
  const mod = tab && acModule(langOf(tab.path));
  const isKey = !!(mod && mod.isKey && mod.isKey(items[idx]));
  // a key is inserted as "key: " and its value list opens at once (if the key has one)
  // a YAML tag is followed by its argument: "!include " with a space
  const ins = isKey ? items[idx] + ": " : items[idx].startsWith("!") ? items[idx] + " " : items[idx];
  ta.value = ta.value.slice(0, start) + ins + ta.value.slice(end);
  ta.setSelectionRange(start + ins.length, start + ins.length);
  S.ac.on = false;
  S.ac.justAccepted = false;
  S.acNoAuto = true;   // the onEdit below must not reopen the list for the inserted word
  const box = $("#ac");
  if (box) box.style.display = "none";
  onEdit();
  if (isKey || ins.trim().startsWith("!")) acUpdate(true);
}

// --- File operations ---
async function newFile(dir) {
  const name = await uiPrompt(t("prompt_new_file"), dir ? dir + "/" : "");
  if (!name) return;
  const path = name.replace(/^\/+/, "");
  try {
    await api("file", { method: "POST", body: JSON.stringify({ path, text: "" }) });
    if (dir && !S.expanded.has(dir)) S.expanded.add(dir);
    const parent = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
    S.dirCache.delete(parent);
    await loadDir(parent);
    renderTree();
    await openFile(path);
  } catch (e) { uiAlert(e.message); }
}

async function newDir(path) {
  const name = await uiPrompt(t("prompt_new_dir"), path ? path + "/" : "");
  if (!name) return;
  try { await api("mkdir", { method: "POST", body: JSON.stringify({ path: name.replace(/^\/+/, "") }) }); S.dirCache.clear(); await loadDir(""); renderTree(); }
  catch (e) { uiAlert(e.message); }
}

async function renamePath(path) {
  const to = await uiPrompt(t("prompt_rename"), path);
  if (!to || to === path) return;
  try {
    await api("rename", { method: "POST", body: JSON.stringify({ from: path, to: to.replace(/^\/+/, "") }) });
    const tab = S.tabs.find(t2 => t2.path === path);
    if (tab) tab.path = to.replace(/^\/+/, "");
    haTouched(to);
    S.dirCache.clear(); await loadDir("");
    renderTree(); renderTabs(); persistOpen();
  } catch (e) { uiAlert(e.message); }
}

async function delPath(path) {
  if (!(await uiConfirm(t("confirm_delete", { path })))) return;
  try {
    await api("delete", { method: "POST", body: JSON.stringify({ path }) });
    haTouched(path);
    const i = S.tabs.findIndex(t2 => t2.path === path);
    if (i >= 0) { removeTabAt(i); renderTabs(); showEditor(); persistOpen(); }
    S.dirCache.clear(); await loadDir("");
    renderTree();
  } catch (e) { uiAlert(e.message); }
}

// --- Config check (manual and after a save) ---
async function checkHA(opts) {
  const force = !!(opts && opts.force);
  if (haRunning) { haAgain = true; return; }
  if (!force && haCheckedRev === haRev) return; // already checked at this revision
  haRunning = true; haAgain = false;
  const rev = haRev;
  renderStatus();
  try {
    S.haCheck = await api("check", { method: "POST" });
  } catch (e) {
    S.haCheck = { result: "unavailable", errors: e.message, warnings: null };
  }
  haCheckedRev = rev;
  haRunning = false;
  renderStatus();
  if (haAgain || haRev !== haCheckedRev) { haAgain = false; checkHA(); }
}

// --- History ---
// Commit messages are written by the backend (edit path / mkdir / rename / delete / restore / baseline) — translated for display.
function histMsg(m) {
  if (m === "baseline") return t("hist_baseline");
  let x;
  if ((x = /^edit (.+)$/.exec(m))) return t("hist_edit", { path: x[1] });
  if ((x = /^mkdir (.+)$/.exec(m))) return t("hist_mkdir", { path: x[1] });
  if ((x = /^rename (.+) -> (.+)$/.exec(m))) return t("hist_rename", { from: x[1], to: x[2] });
  if ((x = /^delete (.+)$/.exec(m))) return t("hist_delete", { path: x[1] });
  if ((x = /^restore (.+) to (\S+)$/.exec(m))) return t("hist_restore", { path: x[1], hash: x[2] });
  return m;
}

async function showHistory() {
  const tab = S.tabs[S.active];
  if (!tab) return;
  let hist = [];
  try { hist = await api("history?path=" + encodeURIComponent(tab.path)); } catch (e) { uiAlert(e.message); return; }
  const body = el("div", { class: "dialog-body hist-body" });
  if (!hist.length) body.append(el("p", {}, t("no_history")));
  for (const c of hist) {
    const diffBox = el("pre", { class: "diff", style: "display:none" });
    const restoreBtn = el("button", { onclick: async () => {
      if (!(await uiConfirm(t("restore_confirm", { path: tab.path, hash: c.hash.slice(0, 7) })))) return;
      try {
        const send = async expect => api("restore", { method: "POST", body: JSON.stringify({ path: tab.path, hash: c.hash, expect }) });
        let r;
        try {
          r = await send(tab.saved);
        } catch (e) {
          if (e.code !== "conflict") throw e;
          // the file changed on disk after the tab was opened (Home Assistant or another session)
          if (!(await uiConfirm(t("confirm_restore_overwrite", { path: tab.path, hash: c.hash.slice(0, 7) })))) return;
          r = await send(null);
        }
        tab.text = r.text; tab.saved = r.text; tab.errors = []; tab.folded = new Set();
        tab.hist = [{ text: r.text, a: 0, b: 0 }]; tab.redo = [];
        haTouched(tab.path);
        renderTabs(); showEditor(); flash(t("restore_done"));
        overlay.remove();
      } catch (e) { uiAlert(e.message); }
    } }, t("restore"));
    const item = el("div", { class: "hist-item" }, el("span", { class: "msg" }, histMsg(c.message)), el("span", { class: "time" }, c.time.slice(0, 16).replace("T", " ")));
    // a click on diff expands, a second click collapses
    let diffOpen = false;
    const viewBtn = el("button", { onclick: async () => {
      if (diffOpen) { diffBox.style.display = "none"; diffBox.innerHTML = ""; diffOpen = false; viewBtn.classList.remove("open"); drawHistScroll(); return; }
      try {
        const d = await api("diff?path=" + encodeURIComponent(tab.path) + "&hash=" + c.hash);
        diffBox.innerHTML = "";
        for (const line of (d.diff || "").split("\n")) {
          const cls = line.startsWith("+") && !line.startsWith("+++") ? "add" : line.startsWith("-") && !line.startsWith("---") ? "del" : line.startsWith("@@") ? "hunk" : "";
          diffBox.append(el("span", { class: cls }, line + "\n"));
        }
        diffBox.style.display = "";
        diffOpen = true; viewBtn.classList.add("open");
        diffBox.scrollIntoView({ block: "nearest" });
        drawHistScroll();
      } catch (e) { uiAlert(e.message); }
    } }, t("diff"));
    item.append(viewBtn, restoreBtn);
    body.append(item, diffBox);
  }
  body.addEventListener("scroll", drawHistScroll);
  const histWrap = el("div", { class: "hist-wrap" }, body,
    el("div", { id: "histV", onmousedown: e => histThumbDrag(e) }, el("div", { id: "histVThumb" })));
  const overlay = el("div", { class: "overlay", onclick: e => { if (e.target === overlay) overlay.remove(); } },
    el("div", { class: "panel dialog-window" },
      el("div", { class: "dialog-head" }, el("h3", {}, t("history") + ": " + tab.path)),
      histWrap,
      el("div", { class: "dialog-foot" }, el("button", { onclick: () => overlay.remove() }, t("close")))));
  document.body.append(overlay);
  // custom scrolling for the body (as in the editor): after insertion into the DOM (layout may
  // not be computed right away, hence rAF + a short timer) and after every diff
  setTimeout(drawHistScroll, 0); setTimeout(drawHistScroll, 60);
  // the window height changes (resize/rotation): recompute the thumb
  const ro = window.ResizeObserver ? new ResizeObserver(() => drawHistScroll()) : null;
  if (ro) ro.observe(body);
}

// --- Theme (dark / light / follow the app) ---
function applyTheme() {
  const pref = localStorage.getItem("facilis.theme") || "auto";
  let dark = pref === "dark";
  if (pref === "auto") {
    const mq = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)");
    dark = mq ? mq.matches : true;
  }
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}

// --- Settings ---
function showSettings() {
  const themeSel = el("select", {},
    el("option", { value: "auto" }, t("theme_auto")),
    el("option", { value: "dark" }, t("theme_dark")),
    el("option", { value: "light" }, t("theme_light")));
  themeSel.value = localStorage.getItem("facilis.theme") || "auto";
  themeSel.addEventListener("change", () => { localStorage.setItem("facilis.theme", themeSel.value); applyTheme(); });
  const indentSel = el("select", {},
    el("option", { value: "lines" }, t("indent_lines")),
    el("option", { value: "rainbow" }, t("indent_rainbow")),
    el("option", { value: "off" }, t("indent_off")));
  indentSel.value = S.indent;
  indentSel.addEventListener("change", () => { S.indent = indentSel.value; localStorage.setItem("facilis.indent", S.indent); paintHighlight(); });
  const fontSel = el("select", {}, ...["12", "14", "16", "18", "20"].map(v => el("option", { value: v }, v + " px")));
  fontSel.value = localStorage.getItem("facilis.font") || "14";
  fontSel.addEventListener("change", () => { document.documentElement.style.setProperty("--font-size", fontSel.value + "px"); localStorage.setItem("facilis.font", fontSel.value); paintHighlight(); syncGutter(); });
  const langSel = el("select", {}, ...LANGS.map(l => el("option", { value: l }, LANG_NAMES[l])));
  langSel.value = lang;
  langSel.addEventListener("change", () => { setLang(langSel.value); location.reload(); });
  const hintsCb = el("input", { type: "checkbox" });
  hintsCb.checked = S.hints;
  hintsCb.addEventListener("change", () => { S.hints = hintsCb.checked; localStorage.setItem("facilis.hints", S.hints ? "1" : "0"); if (!S.hints) acClose(); });
  const hoverSel = el("select", {},
    el("option", { value: "ctrl" }, t("hover_ctrl")),
    el("option", { value: "on" }, t("hover_on")));
  hoverSel.value = S.hover;
  hoverSel.addEventListener("change", () => { S.hover = hoverSel.value; localStorage.setItem("facilis.hover", S.hover); hideRefHover(); });

  const kmSel = el("select", {},
    el("option", { value: "vscode" }, t("keymap_vscode")),
    el("option", { value: "idea" }, t("keymap_idea")),
    el("option", { value: "custom" }, t("keymap_custom")));
  kmSel.value = localStorage.getItem("facilis.keymap") || "vscode";
  const keysBox = el("div", { class: "keys-editor" });
  // the list of the set in effect: a preset is read-only, the custom one is editable
  // (press a combination to bind it, ✕ to clear it)
  const drawKeys = () => {
    keysBox.innerHTML = "";
    const map = keymap();
    const editable = kmSel.value === "custom";
    for (const a of KEY_ACTIONS) {
      const k = map[a] && map[a] !== "none" ? prettyKey(map[a]) : "—";
      let cell;
      if (!editable) cell = el("span", { class: "shortcut-key" }, k);
      else {
        cell = el("button", { class: "key-cell", title: t("press_keys") }, k);
        cell.addEventListener("click", () => {
          cell.textContent = "…";
          cell.classList.add("listening");
          const onKey = ev => {
            if (ev.key === "Escape") { document.removeEventListener("keydown", onKey, true); cell.classList.remove("listening"); drawKeys(); return; }
            ev.preventDefault(); ev.stopPropagation();
            document.removeEventListener("keydown", onKey, true);
            const cur = keymap();
            cur[a] = keyId(ev);
            localStorage.setItem("facilis.keys", JSON.stringify(cur));
            cell.classList.remove("listening");
            drawKeys();
          };
          document.addEventListener("keydown", onKey, true);
        });
      }
      keysBox.append(el("div", { class: "shortcut-row" },
        el("span", { class: "shortcut-name" }, t("key_" + a)), cell));
    }
    keysBox.append(...gestureRows());
  };
  kmSel.addEventListener("change", () => { setKeymap(kmSel.value); drawKeys(); });

  const general = el("div", { class: "tab-body" },
    el("label", {}, t("theme")), themeSel,
    el("label", {}, t("indent_guides")), indentSel,
    el("label", {}, t("font_size")), fontSel,
    el("label", {}, t("language")), langSel,
    el("label", {}, t("hints")), hintsCb,
    el("label", {}, t("hover_tips")), hoverSel);
  const shortcutTab = el("div", { class: "tab-body" },
    el("label", {}, t("keymap")), kmSel,
    keysBox);

  const overlay = el("div", { class: "overlay", onclick: e => { if (e.target === overlay) overlay.remove(); } });
  const bodies = [general, shortcutTab];
  const tabs = [
    el("button", { class: "tab-btn" }, t("tab_general")),
    el("button", { class: "tab-btn" }, t("tab_shortcuts")),
  ];
  const showTab = i => {
    tabs.forEach((b, j) => b.classList.toggle("on", j === i));
    bodies.forEach((b, j) => { b.classList.toggle("on", j === i); });
  };
  tabs.forEach((b, i) => b.addEventListener("click", () => showTab(i)));

  overlay.append(el("div", { class: "panel settings" },
    el("h3", {}, t("settings")),
    el("div", { class: "tabs" }, ...tabs),
    ...bodies,
    el("p", {}, el("button", { onclick: () => overlay.remove() }, t("close")))));
  showTab(0);
  drawKeys();
  document.body.append(overlay);
}

// --- Find in file (Ctrl+F) ---
function toggleFind(force) {
  const bar = $("#findBar");
  const on = force != null ? force : !bar.classList.contains("on");
  bar.classList.toggle("on", on);
  if (on) { $("#findInput").focus(); $("#findInput").select(); }
  else { $("#findInput").value = ""; }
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

// --- Ctrl+click to the source of an include/secret/filename reference ---
// The reference on a YAML line under the caret column: !secret key, !include file,
// !include_dir_* folder, filename: path. Returns {kind, value} or null.
function refToken(line, col) {
  const hit = (m, lead) => {
    const a = m.index + m[0].length - lead.length;
    return col >= a && col <= m.index + m[0].length;
  };
  const mk = (kind, m, lead) => ({
    kind, value: lead.replace(/^['"]|['"]$/g, ""),
    start: m.index + m[0].length - lead.length, end: m.index + m[0].length,
  });
  // !secret key, and the forms that name their own file: '!secret.yaml key',
  // '!/config/secrets.yaml key' (Zigbee2MQTT writes the tag as a path)
  let m = /!(\S*secret\S*)[ \t]+([\w.-]+)/.exec(line);
  if (m && hit(m, m[2])) {
    const ref = mk("secret", m, m[2]);
    if (m[1] !== "secret") ref.file = m[1];   // the tag is a path to its own secrets file
    return ref;
  }
  m = /!(include(?:_dir_(?:list|named|merge_list|merge_named))?)[ \t]+(\S+)/.exec(line);
  if (m && hit(m, m[2])) return mk(m[1] === "include" ? "include" : "dir", m, m[2]);
  m = /\bfilename:[ \t]+(\S+)/.exec(line);
  if (m && hit(m, m[1])) return mk("file", m, m[1]);
  return null;
}

// --- Hover tips (phase 6c): what is under the pointer, from data already loaded ---
// The word under the pointer (entity ids, services, schema keys): letters, digits, _ . -
function wordAt(line, col) {
  let a = col, b = col;
  while (a > 0 && /[A-Za-z0-9_.-]/.test(line[a - 1])) a--;
  while (b < line.length && /[A-Za-z0-9_.-]/.test(line[b])) b++;
  return { word: line.slice(a, b), start: a, end: b };
}

function sizeText(n) {
  if (n == null) return "";
  if (n < 1024) return n + " B";
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " KB";
  return (n / 1024 / 1024).toFixed(1) + " MB";
}

// What the tip says about a position: {main, detail, span:{start,end}, ref}. null = nothing to say.
// Everything comes from S.states, S.serviceDesc, S.statPaths, S.secretKeys and the schema
// descriptions — no request is made here.
function hoverInfo(tab, lineNo, col) {
  const line = (tab.text || "").split("\n")[lineNo];
  if (line === undefined) return null;
  // 1. a reference (!secret, !include*, filename:)
  const ref = refToken(line, col);
  if (ref) {
    const span = { start: ref.start, end: ref.end };
    const hint = t(ref.kind === "dir" ? "ref_tip_dir" : "ref_tip");
    if (ref.kind === "secret") {
      for (const p of secretCandidates(ref)) {
        const keys = S.secretKeys[p];
        if (keys && keys.includes(ref.value)) return { span, ref, main: t("tip_secret_ok", { key: ref.value, file: p }), detail: hint };
      }
      const tried = secretCandidates(ref);
      if (tried.length && S.secretKeys[tried[0]]) return { span, ref, main: t("tip_secret_missing", { key: ref.value, file: tried[0] }), detail: hint };
      return { span, ref, main: t("tip_secret_missing", { key: ref.value, file: tried[tried.length - 1] }), detail: hint };
    }
    for (const p of refCandidates(ref)) {
      const st = S.statPaths[p];
      if (st && st.exists) {
        const main = st.is_dir
          ? t("tip_dir", { path: p, n: st.children == null ? 0 : st.children })
          : t("tip_file", { path: p, size: sizeText(st.size) });
        return { span, ref, main, detail: st.mtime ? new Date(st.mtime * 1000).toLocaleString() + " · " + hint : hint };
      }
    }
    const known = refCandidates(ref).find(p => S.statPaths[p]);
    if (known) return { span, ref, main: t("tip_not_found", { path: known }), detail: hint };
  }
  // 1b. an mdi: icon name — its preview, from the same resolver the hint uses
  {
    const re = /mdi:([a-z0-9-]+)/gi;
    let m;
    while ((m = re.exec(line))) {
      const a = m.index, b = a + m[0].length;
      if (col < a || col > b) continue;
      const path = typeof window.ICON_PATH === "function" ? window.ICON_PATH(m[1]) : null;
      if (!path) return null;
      return { span: { start: a, end: b }, main: m[0], icon: path };
    }
  }
  // 2. a problem on this line (syntax error or a dictionary warning)
  const err = (tab.errors || []).find(e => e.line === lineNo + 1);
  if (err) {
    const code = "syn_" + err.code;
    return { main: t(code) !== code ? t(code) : t("syn_other"), detail: err.message || "" };
  }
  const warn = (tab.warn || []).find(w => w.line === lineNo + 1);
  if (warn) return { main: t("warn_unknown_key"), detail: warn.key || "" };
  // 3. an entity_id (its live state), a service (its description) or a schema key
  const w = wordAt(line, col);
  if (w.word) {
    const low = w.word.toLowerCase();
    const st = S.states[low];
    if (st) {
      const head = (st.state === "" ? "—" : st.state) + (st.unit ? " " + st.unit : "");
      const parts = [t("tip_card")];
      if (st.changed) parts.push(t("tip_changed", { when: new Date(st.changed).toLocaleString() }));
      const changed = st.changed ? t("tip_changed", { when: new Date(st.changed).toLocaleString() }) : "";
      const body = [head, ...(st.name ? [st.name] : []), low, ...(changed ? [changed] : [])];
      return { main: head, detail: parts.join(" · "), span: { start: w.start, end: w.end },
        card: { title: st.name || low, body: body.join("\n") } };
    }
    if (S.serviceDesc[low]) return { main: S.serviceDesc[low], detail: t("tip_card"), span: { start: w.start, end: w.end },
      card: { title: low, body: S.serviceDesc[low] } };
  }
  const mod = acModule("yaml");
  const km = /(?:^|\s)(?:-\s+)?([A-Za-z0-9_]+)\s*:/.exec(line);
  if (mod && km) {
    const kA = km.index + km[0].indexOf(km[1]), kB = kA + km[1].length;
    if (col >= kA && col <= kB) {
      const d = mod.desc(km[1]);
      if (d) return { main: d, detail: t("tip_card"), span: { start: kA, end: kB },
        card: { title: km[1], body: mod.descFull ? mod.descFull(km[1]) : d } };
    }
  }
  return null;
}

// The last hover position, so a path that arrives from Home Assistant can redraw the tip
// without waiting for the pointer to move.
let lastHover = null;

// Hover with Ctrl held (or a plain hover, when Settings says so): underline the object under
// the pointer and show the tip. A reference keeps the Ctrl+click hint on its second line.
function refHoverAt(e) {
  lastHover = { clientX: e.clientX, clientY: e.clientY, ctrlKey: e.ctrlKey, metaKey: e.metaKey };
  const ta = $("#editor"), box = $("#refHover");
  if (!ta || !box) return;
  const tab = S.tabs[S.active];
  const held = e.ctrlKey || e.metaKey;
  if (!(held || S.hover === "on") || !tab || langOf(tab.path) !== "yaml") { hideRefHover(); return; }
  const r = ta.getBoundingClientRect();
  const lh = parseFloat(getComputedStyle(ta).lineHeight) || 21;
  const cw = charWidth();
  const lineNo = Math.floor((e.clientY - r.top + ta.scrollTop - 10) / lh);
  const col = Math.floor((e.clientX - r.left + ta.scrollLeft - 10) / cw);
  const info = lineNo >= 0 ? hoverInfo(tab, lineNo, col) : null;
  if (!info) { hideRefHover(); return; }
  const tip = $("#tip");
  if (!tip) return;
  if (info.span) {
    box.style.display = "block";
    box.style.left = (10 + info.span.start * cw - ta.scrollLeft) + "px";
    box.style.top = (10 + lineNo * lh - ta.scrollTop) + "px";
    box.style.width = ((info.span.end - info.span.start) * cw) + "px";
    box.style.height = lh + "px";
  } else box.style.display = "none";
  ta.style.cursor = info.ref || info.card ? "pointer" : "";
  const area = $("#codeArea").getBoundingClientRect();
  tip.innerHTML = "";
  if (info.icon && svgPathOk(info.icon)) {
    const ico = el("span", { class: "tip-ico" });
    ico.innerHTML = '<svg viewBox="0 0 24 24"><path d="' + info.icon + '"/></svg>';
    tip.append(el("div", { class: "tip-row" }, ico, el("span", {}, info.main)));
  } else tip.append(el("div", {}, info.main));
  if (info.detail) tip.append(el("div", { class: "tip-detail" }, info.detail));
  tip.style.display = "block";
  // follows the pointer, clamped so it never leaves the code area
  const x = e.clientX - area.left + 14, y = e.clientY - area.top + 18;
  tip.style.left = Math.max(0, Math.min(x, area.width - tip.offsetWidth - 4)) + "px";
  tip.style.top = Math.max(0, Math.min(y, area.height - tip.offsetHeight - 4)) + "px";
}

function hideRefHover() {
  const ta = $("#editor"), box = $("#refHover"), tip = $("#tip");
  if (box) box.style.display = "none";
  if (tip) tip.style.display = "none";
  if (ta) ta.style.cursor = "";
}

// Jump to the line of <key>: in a YAML file (secrets.yaml), caret at the line start.
function jumpToKeyLine(text, key) {
  const lines = text.split("\n");
  const i = lines.findIndex(l => new RegExp("^" + key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*:").test(l));
  return i < 0 ? 0 : i + 1;
}

// The file of a reference: relative to the current file's folder first, then to /config.
// A filename: value is often written with the absolute /config prefix.
function refCandidates(ref) {
  const tab = S.tabs[S.active];
  const dir = tab && tab.path.includes("/") ? tab.path.slice(0, tab.path.lastIndexOf("/")) : "";
  const rel = ref.value.replace(/^\/+/, "").replace(/^config\//, "");
  const out = [];
  if (dir && !ref.value.startsWith("/")) out.push(dir + "/" + rel);
  if (!out.includes(rel)) out.push(rel);
  return out;
}

// The file holding the secret: the one the tag names (next to the current file, then from
// /config), else secrets.yaml next to the current file, then /config/secrets.yaml.
function secretCandidates(ref) {
  const tab = S.tabs[S.active];
  const dir = tab && tab.path.includes("/") ? tab.path.slice(0, tab.path.lastIndexOf("/")) : "";
  const out = [];
  if (ref.file) {
    // the tag may carry a /config path: '!/config/secrets.yaml key'
    const abs = ref.file.replace(/^\/+/, "").replace(/^config\//, "");
    if (dir && !ref.file.startsWith("/")) out.push(dir + "/" + abs);
    if (!out.includes(abs)) out.push(abs);
  } else {
    if (dir) out.push(dir + "/secrets.yaml");
    out.push("secrets.yaml");
  }
  return out;
}

async function openRef(ref) {
  if (ref.kind === "secret") {
    let path = null, text = null;
    for (const p of secretCandidates(ref)) {
      if (S.tabs.some(t2 => t2.path === p)) { path = p; break; }
      try { text = (await api("file?path=" + encodeURIComponent(p))).text; path = p; break; } catch (_) {}
    }
    if (!path) return;
    try {
      if (!S.tabs.some(t2 => t2.path === path)) S.tabs.push(newTab(path, text));
      S.active = S.tabs.findIndex(t2 => t2.path === path);
      renderTabs();
      showEditor();
      renderTree();
      const tab = S.tabs[S.active];
      const line = jumpToKeyLine(tab.text, ref.value);
      if (line) { tab.line = line; tab.col = 0; restoreCaret(tab); paintHighlight(); syncGutter(); drawDocScroll(); }
      persistOpen();
    } catch (e) { uiAlert(e.message); }
    return;
  }
  if (ref.kind === "dir") {
    for (const p of refCandidates(ref)) {
      try { await loadDir(p); S.expanded.add(p); renderTree(); return; } catch (_) {}
    }
    return;
  }
  // include / filename: open the file when it exists
  for (const p of refCandidates(ref)) {
    if (S.tabs.some(t2 => t2.path === p)) { await openFile(p); return; }
    try { await api("file?path=" + encodeURIComponent(p)); await openFile(p); return; } catch (_) {}
  }
}

// The full card for a hint whose tooltip is too short to read: title, body (scrolls), Close.
function showCard(card) {
  const body = el("div", { class: "dialog-body card-body" }, card.body || "");
  const panel = el("div", { class: "panel dialog-window" },
    el("div", { class: "dialog-head" }, el("h3", {}, card.title)),
    el("div", { class: "hist-wrap" }, el("div", { class: "hist-body" }, body)),
    el("div", { class: "dialog-foot" },
      el("button", { "data-primary": "1", onclick: () => panel._finish(null) }, t("close"))));
  return modal(panel, { dismissValue: null });
}

async function ctrlClickRef(e) {
  const ta = $("#editor");
  const tab = S.tabs[S.active];
  if (!ta || !tab || langOf(tab.path) !== "yaml") return;
  const pos = ta.selectionStart;
  const ls = ta.value.lastIndexOf("\n", pos - 1) + 1;
  const le = ta.value.indexOf("\n", pos);
  const line = ta.value.slice(ls, le < 0 ? ta.value.length : le);
  const ref = refToken(line, pos - ls);
  if (ref) { e.preventDefault(); await openRef(ref); return; }
  const lineNo = ta.value.slice(0, pos).split("\n").length - 1;
  const info = hoverInfo(tab, lineNo, pos - ls);
  if (info && info.card) { e.preventDefault(); showCard(info.card); }
}

// --- Editing commands (phase 6b): delete line, duplicate line, toggle comment, format ---
// The lines touched by the selection: start/end are 0-based line indexes.
function lineRange(v, a, b) {
  const lines = v.split("\n");
  const start = v.slice(0, a).split("\n").length - 1;
  const end = v.slice(0, b > a ? b : a).split("\n").length - 1;
  return { start, end: Math.min(end, lines.length - 1), lines };
}
function offsetOfLine(lines, i) {
  return lines.slice(0, i).join("\n").length + (i ? 1 : 0);
}
function delLine(v, a, b) {
  const { start, end, lines } = lineRange(v, a, b);
  const col = a - offsetOfLine(lines, start);
  lines.splice(start, end - start + 1);
  const text = lines.join("\n");
  // the caret keeps its column on the line that moves up into place
  const lineStart = offsetOfLine(lines, start);
  const here = (lines[start] || "").length;
  return { text, a: Math.min(lineStart + Math.min(col, here), text.length) };
}
function dupLine(v, a, b) {
  const { start, end, lines } = lineRange(v, a, b);
  const col = a - offsetOfLine(lines, start);
  const block = lines.slice(start, end + 1);
  lines.splice(end + 1, 0, ...block);
  return { text: lines.join("\n"), a: offsetOfLine(lines, end + 1) + col };
}
// "#" for YAML and Python; JSON has no comments, so nothing is done there.
function toggleComment(v, a, b, lang) {
  if (lang !== "yaml" && lang !== "py") return null;
  const { start, end, lines } = lineRange(v, a, b);
  const seg = lines.slice(start, end + 1);
  const filled = seg.filter(l => l.trim());
  const commented = filled.length > 0 && filled.every(l => /^\s*#/.test(l));
  const out = seg.map(l => {
    if (!l.trim()) return l;
    return commented ? l.replace(/^(\s*)# ?/, "$1") : l.replace(/^(\s*)/, "$1# ");
  });
  lines.splice(start, end - start + 1, ...out);
  return { text: lines.join("\n"), a, b };
}
// JSON is re-indented for real; YAML has no formatter dependency here — trailing blanks only.
function formatDoc(v, lang) {
  if (lang === "json") {
    try { return JSON.stringify(JSON.parse(v), null, 2) + "\n"; } catch (_) { return null; }
  }
  // shortcut: no YAML formatter in the binary; only trailing whitespace and the final newline
  return v.split("\n").map(l => l.replace(/[ \t]+$/, "")).join("\n").replace(/\n*$/, "\n");
}

function editCommand(kind) {
  const ta = $("#editor"), tab = S.tabs[S.active];
  if (!ta || !tab) return;
  const v = ta.value, a = ta.selectionStart, b = ta.selectionEnd;
  const lang = langOf(tab.path);
  let r = null;
  if (kind === "delLine") r = delLine(v, a, b);
  else if (kind === "dupLine") r = dupLine(v, a, b);
  else if (kind === "toggleComment") r = toggleComment(v, a, b, lang);
  else if (kind === "format") { const f = formatDoc(v, lang); r = f === v ? null : { text: f, a: 0, b: 0 }; }
  if (!r) return;
  pushUndo(tab);
  ta.value = r.text;
  ta.setSelectionRange(r.a, r.b == null ? r.a : r.b);
  S.acNoAuto = true;   // a command is not typing: no hints window pops up after it
  onEdit();
}

// --- Tab / Shift+Tab / auto-indent ---
function replaceRange(ta, start, end, text, selA, selB) {
  ta.value = ta.value.slice(0, start) + text + ta.value.slice(end);
  ta.setSelectionRange(selA, selB == null ? selA : selB);
  onEdit();
}

function handleKey(ta, e) {
  const tab = S.tabs[S.active];
  if (!tab) return false;
  if (S.ac.on) {
    if (e.key === "ArrowDown") { e.preventDefault(); S.ac.idx = (S.ac.idx + 1) % S.ac.items.length; acRender(); acEnsureVisible(); return true; }
    if (e.key === "ArrowUp") { e.preventDefault(); S.ac.idx = (S.ac.idx - 1 + S.ac.items.length) % S.ac.items.length; acRender(); acEnsureVisible(); return true; }
    // the tag-argument tree: the list is the only way to pick a path, so Enter and Tab take
    // the highlighted row (Tab is the usual "accept" in editors, Enter the other one)
    if (S.ac.tree && (e.key === "Enter" || (e.key === "Tab" && !e.shiftKey))) { e.preventDefault(); acAccept(); return true; }
    if (S.ac.tree && e.key === "Tab" && e.shiftKey) { acClose(); return false; }
    // Right steps into the highlighted folder, Left steps back up (the way a file tree does)
    if (S.ac.tree && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
      e.preventDefault();
      const row = S.ac.items[S.ac.idx];
      if (e.key === "ArrowRight" && row && row.isDir) pickEnter(row.path);
      else if (e.key === "ArrowLeft" && pickState.dir) pickEnter("..");
      return true;
    }
    // Enter accepts the highlighted item only when the list was opened on purpose (Enter /
    // Ctrl+Space) or a word is being typed; an auto-opened list never steals the newline
    if (e.key === "Enter" && (S.ac.explicit || S.ac.word)) { e.preventDefault(); acAccept(); return true; }
    // otherwise Enter is a newline and Tab indents: just close the list
    if (e.key === "Enter" || e.key === "Tab") { acClose(); }
    if (e.key === "Escape") { e.preventDefault(); acClose(); S.acDismissed = true; return true; }
  }
  const v = ta.value, a = ta.selectionStart, b = ta.selectionEnd;
  const lang = langOf(tab.path);
  const unit = lang === "py" ? 4 : 2;
  const sp = " ".repeat(unit);
  if (e.key === "Tab") {
    e.preventDefault();
    if (e.shiftKey) {
      const ls = v.lastIndexOf("\n", a - 1) + 1;
      const le = v.indexOf("\n", b === a ? b : b - 1) === -1 ? v.length : v.indexOf("\n", b);
      const block = v.slice(ls, le).split("\n");
      let firstCut = 0, total = 0;
      const out = block.map((l, i) => {
        const cut = Math.min(unit, (l.match(/^ */)[0] || "").length);
        if (i === 0) firstCut = cut;
        total += cut;
        return l.slice(cut);
      });
      replaceRange(ta, ls, le, out.join("\n"), Math.max(ls, a - firstCut), Math.max(ls, b - total));
    } else if (a !== b && v.slice(a, b).includes("\n")) {
      const ls = v.lastIndexOf("\n", a - 1) + 1;
      const le = v.indexOf("\n", b) === -1 ? v.length : v.indexOf("\n", b);
      const block = v.slice(ls, le).split("\n").map(l => sp + l);
      replaceRange(ta, ls, le, block.join("\n"), a + unit, b + unit * block.length);
    } else {
      replaceRange(ta, a, b, sp, a + unit);
    }
    return true;
  }
  if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey && lang === "yaml") {
    // caret inside the value of a key that has a fixed value set and the value is not one of
    // them yet: Enter lists the values. On a complete value Enter is a newline as usual.
    const mod = acModule("yaml");
    if (mod && mod.valuePosition && mod.valuePosition(ta) && acUpdate(true)) { e.preventDefault(); return true; }
  }
  // The key bound to "hints" (Ctrl+Space by default) reopens the suggestion list for the
  // current position; going through the keymap lets the user rebind it.
  if (actionForKey(e) === "hints" && acUpdate(true, true)) { e.preventDefault(); return true; }
  if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey && (lang === "yaml" || lang === "json" || lang === "py")) {
    const ls = v.lastIndexOf("\n", a - 1) + 1;
    const line = v.slice(ls, a);
    const indent = (line.match(/^ */)[0] || "");
    const trimmed = line.trim();
    // 5f: a list key (extra_module_url:, trusted_proxies:, ...) with nothing after the colon
    // starts its list: the item indent "  - " goes in, and the value hints appear there
    const yamlMod = lang === "yaml" ? acModule("yaml") : null;
    const listKey = /^([\w.$@/-]+)\s*:\s*$/.exec(trimmed);
    if (yamlMod && yamlMod.isListKey && listKey && yamlMod.isListKey(listKey[1])) {
      e.preventDefault();
      const ins = "\n" + indent + sp + "- ";
      replaceRange(ta, a, b, ins, a + ins.length);
      acUpdate("auto");
      return true;
    }
    // a scalar list item ("- /local/a.js") continues the list: the next line starts another
    // item at the same indent; a mapping item ("- trigger: state") keeps the deeper newline
    // where its keys go
    if (lang === "yaml" && /^-\s+[^:\s][^:]*$/.test(trimmed)) {
      e.preventDefault();
      const ins = "\n" + indent + "- ";
      replaceRange(ta, a, b, ins, a + ins.length);
      acUpdate("auto");
      return true;
    }
    const extra = /:$/.test(trimmed) || trimmed === "-" || /^-\s/.test(trimmed) ? sp : "";
    e.preventDefault();
    const ins = "\n" + indent + extra;
    replaceRange(ta, a, b, ins, a + ins.length);
    // the new line shows the keys of the block as a hint; Enter on that empty line is another
    // newline (explicit = false), not an accept
    acUpdate("auto");
    return true;
  }
  return false;
}

function syncGutter() {
  const g = $("#gutter"), ta = $("#editor");
  if (g && ta) g.scrollTop = ta.scrollTop;
}

function setTreeHidden(hidden) {
  const aside = $("aside");
  if (!aside) return;
  aside.style.display = hidden ? "none" : "";
  const show = $("#treeShow");
  if (show) show.style.display = hidden ? "" : "none";
  localStorage.setItem("facilis.tree", hidden ? "hidden" : "shown");
  if (!hidden) renderTree();
}

// Icon button: SVG inside, text in title/aria-label (own tooltip, not the browser one).
const UI_ICONS = {
  gear: '<svg viewBox="0 0 16 16" width="15" height="15"><path fill="currentColor" d="M8 5.2A2.8 2.8 0 1 0 8 10.8 2.8 2.8 0 0 0 8 5.2zm6.4 3.3-.9-.3a5.6 5.6 0 0 0-.4-1l.5-.8a.4.4 0 0 0-.1-.5l-.9-.9a.4.4 0 0 0-.5-.1l-.8.5c-.3-.2-.7-.3-1-.4l-.3-.9a.4.4 0 0 0-.4-.3H8.8a.4.4 0 0 0-.4.3l-.3.9c-.3.1-.7.2-1 .4l-.8-.5a.4.4 0 0 0-.5.1l-.9.9a.4.4 0 0 0-.1.5l.5.8c-.2.3-.3.7-.4 1l-.9.3a.4.4 0 0 0-.3.4v1.2c0 .2.1.3.3.4l.9.3c.1.3.2.7.4 1l-.5.8a.4.4 0 0 0 .1.5l.9.9c.1.1.3.2.5.1l.8-.5c.3.2.7.3 1 .4l.3.9c.1.2.2.3.4.3h1.2c.2 0 .3-.1.4-.3l.3-.9c.3-.1.7-.2 1-.4l.8.5c.2.1.4 0 .5-.1l.9-.9a.4.4 0 0 0 .1-.5l-.5-.8c.2-.3.3-.7.4-1l.9-.3c.2-.1.3-.2.3-.4V8.9c0-.2-.1-.3-.3-.4z"/></svg>',
  refresh: '<svg viewBox="0 0 16 16" width="14" height="14"><path fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" d="M13 8a5 5 0 1 1-1.5-3.6"/><path fill="currentColor" d="M13.2 2.2v3.4h-3.4z"/></svg>',
  newFile: '<svg viewBox="0 0 16 16" width="14" height="14"><path fill="none" stroke="currentColor" d="M3.5 1.5h6l3 3v10h-9z"/><path fill="none" stroke="currentColor" stroke-width="1.4" d="M8 7v4M6 9h4"/></svg>',
  newDir: '<svg viewBox="0 0 16 16" width="14" height="14"><path fill="none" stroke="currentColor" d="M1.5 3.5h4.2l1.5 1.8h7.3v7.2H1.5z"/><path fill="none" stroke="currentColor" stroke-width="1.4" d="M8 7v4M6 9h4"/></svg>'
};
function iconButton(kind, label, onclick, id) {
  const b = el("button", { class: "icon-btn", title: label, "aria-label": label, onclick });
  if (id) b.id = id;
  b.innerHTML = UI_ICONS[kind] || "";
  return b;
}

// --- Keymaps: actions, profiles (VS Code default, IntelliJ IDEA), a custom set ---
// Each action is one command. Profiles list a key per action; the custom profile starts as a
// copy of the default so the user sees the whole list, not only what was changed.
const KEY_ACTIONS = [
  "save", "find", "closeTab", "undo", "redo", "hints", "gotoLine",
  "nextError", "prevError", "nextTab", "prevTab", "showShortcuts",
  "delLine", "dupLine", "toggleComment", "format",
];
// A key written as "ctrl+shift+p" (lowercase, modifiers first). "none" = not bound.
const KEYMAPS = {
  vscode: {
    // the browser keeps Ctrl+W (closes the whole window), so closing a tab is Alt+W here
    save: "ctrl+s", find: "ctrl+f", closeTab: "alt+w", undo: "ctrl+z", redo: "ctrl+y",
    hints: "ctrl+space", gotoLine: "ctrl+g", nextError: "f8", prevError: "shift+f8",
    nextTab: "ctrl+pagedown", prevTab: "ctrl+pageup", showShortcuts: "ctrl+shift+p",
    // IDEA's Ctrl+D (duplicate) is kept by the browser as a bookmark, so both sets use this one
    delLine: "ctrl+shift+k", dupLine: "alt+shift+arrowdown", toggleComment: "ctrl+slash", format: "alt+shift+f",
  },
  idea: {
    save: "ctrl+s", find: "ctrl+f", closeTab: "alt+w", undo: "ctrl+z", redo: "ctrl+shift+z",
    hints: "ctrl+space", gotoLine: "ctrl+g", nextError: "f2", prevError: "shift+f2",
    nextTab: "alt+arrowright", prevTab: "alt+arrowleft", showShortcuts: "ctrl+shift+p",
    delLine: "ctrl+y", dupLine: "alt+shift+arrowdown", toggleComment: "ctrl+slash", format: "ctrl+alt+l",
  },
};

// Normalize a keydown event into "ctrl+shift+p" (modifiers in a fixed order, then the code).
function keyId(e) {
  const parts = [];
  if (e.ctrlKey || e.metaKey) parts.push("ctrl");
  if (e.altKey) parts.push("alt");
  if (e.shiftKey) parts.push("shift");
  let k = (e.code || "").toLowerCase();
  if (!k) k = String(e.key || "").toLowerCase();
  // "KeyS" -> "s", "Digit1" -> "1": the same names the profiles are written with
  if (k.length === 4 && k.startsWith("key")) k = k.slice(3);
  if (k.startsWith("digit")) k = k.slice(5);
  if (k === "escape") return "escape";
  parts.push(k);
  return parts.join("+");
}

// The binding table in effect: the profile copy, with the user's overrides on top.
function keymap() {
  const profile = localStorage.getItem("facilis.keymap") || "vscode";
  let base;
  if (profile === "custom") {
    try { base = JSON.parse(localStorage.getItem("facilis.keys") || "null") || Object.assign({}, KEYMAPS.vscode); }
    catch (_) { base = Object.assign({}, KEYMAPS.vscode); }
  } else {
    base = Object.assign({}, KEYMAPS[profile] || KEYMAPS.vscode);
  }
  return base;
}

function setKeymap(profile) {
  if (profile === "custom" && !localStorage.getItem("facilis.keys")) {
    // first switch to the custom set: the whole default list is loaded, so nothing is lost
    localStorage.setItem("facilis.keys", JSON.stringify(KEYMAPS.vscode));
  }
  localStorage.setItem("facilis.keymap", profile);
}

// The action bound to this event, or null.
function actionForKey(e) {
  const id = keyId(e);
  const map = keymap();
  for (const a of KEY_ACTIONS) if (map[a] === id) return a;
  return null;
}

// Run one action by name.
function runAction(a) {
  switch (a) {
    case "save": saveActive(); break;
    case "find": toggleFind(true); break;
    case "closeTab": if (S.active >= 0) closeTab(S.active); break;
    case "undo": undo(); break;
    case "redo": redo(); break;
    case "hints": acUpdate(true, true); break;
    case "gotoLine": gotoLinePrompt(); break;
    case "nextError": nextCheckError(1); break;
    case "prevError": nextCheckError(-1); break;
    case "nextTab": switchTab(1); break;
    case "prevTab": switchTab(-1); break;
    case "showShortcuts": showShortcuts(); break;
    case "delLine": editCommand("delLine"); break;
    case "dupLine": editCommand("dupLine"); break;
    case "toggleComment": editCommand("toggleComment"); break;
    case "format": editCommand("format"); break;
  }
}

// Ctrl+G: ask for a line (or line:column) and put the caret there.
function gotoLinePrompt() {
  const tab = S.tabs[S.active];
  if (!tab) return;
  const ta = $("#editor");
  const cur = ta.value.slice(0, ta.selectionStart).split("\n").length;
  uiPrompt(t("prompt_goto_line"), String(cur)).then(v => {
    if (!v) return;
    const m = String(v).trim().match(/^(\d+)(?::(\d+))?$/);
    if (!m) return;
    const total = ta.value.split("\n").length;
    const line = Math.max(1, Math.min(parseInt(m[1], 10), total));
    const col = m[2] ? Math.max(0, parseInt(m[2], 10) - 1) : 0;
    const lines = ta.value.split("\n");
    let off = 0;
    for (let i = 0; i < line - 1; i++) off += lines[i].length + 1;
    off += Math.min(col, (lines[line - 1] || "").length);
    ta.focus();
    ta.setSelectionRange(off, off);
    const lh = parseFloat(getComputedStyle(ta).lineHeight) || 21;
    ta.scrollTop = Math.max(0, (line - 1) * lh - ta.clientHeight / 3);
    paintHighlight();
    syncGutter();
    drawDocScroll();
    noteCaret();
  });
}

// F8 / F2: one walk over every problem the editor knows about. The entries of the open tab
// come first (syntax errors, dictionary warnings, its config check lines), then the config
// check of the whole configuration; the next (dir 1) or previous (dir -1) entry wins.
// The walk wraps around; entries without a line are skipped.
function problemList() {
  const tab = S.tabs[S.active];
  const out = [];
  if (tab) {
    for (const e of tab.errors || []) out.push({ file: tab.path, line: e.line, kind: "syntax" });
    for (const w of tab.warn || []) out.push({ file: tab.path, line: w.line, kind: "warn" });
  }
  for (const e of checkErrors()) if (e.file && e.line > 0) out.push({ file: e.file, line: e.line, col: e.col, kind: "check" });
  for (const e of checkWarnings()) if (e.file && e.line > 0) out.push({ file: e.file, line: e.line, col: e.col, kind: "check" });
  // same place named twice (a syntax error is also a config check line): one entry
  const seen = new Set();
  return out.filter(p => {
    const k = p.file + ":" + p.line;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  }).sort((a, b) => (a.file === b.file ? a.line - b.line : (a.file < b.file ? -1 : 1)));
}

function nextCheckError(dir) {
  const all = problemList();
  if (!all.length) { uiAlert(t("no_check_errors")); return; }
  const ta = $("#editor"), tab = S.tabs[S.active];
  const curLine = ta ? ta.value.slice(0, ta.selectionStart).split("\n").length : 0;
  const curPath = tab ? tab.path : "";
  // the open tab is always the first block of the list: entries of this file come first
  const here = all.filter(p => p.file === curPath);
  const rest = all.filter(p => p.file !== curPath);
  const ordered = here.concat(rest);
  let next;
  if (dir > 0) {
    next = ordered.find(p => p.file === curPath && p.line > curLine) || (ordered.find(p => p.file !== curPath)) || ordered[0];
  } else {
    const before = ordered.filter(p => p.file === curPath && p.line < curLine);
    next = before.length ? before[before.length - 1]
      : (ordered.filter(p => p.file !== curPath).pop() || ordered[ordered.length - 1]);
  }
  if (next.file === curPath && next.line > 0) gotoErrLine(next.line);
  else gotoCheckError(next);
}

// Ctrl+PageDown / Alt+→: switch to the next (dir 1) or previous (dir -1) open tab.
function switchTab(dir) {
  if (S.tabs.length < 2) return;
  noteCaret();
  S.active = (S.active + dir + S.tabs.length) % S.tabs.length;
  renderTabs();
  showEditor();
  renderTree();
  persistOpen();
}

// Ctrl+Shift+P: the list of working shortcuts, from the keymap in effect.
// A mouse gesture has no keydown binding, so it is shown in the lists but cannot be rebound.
const GESTURES = [{ action: "gotoRef", keys: "Ctrl+Click" }];
function gestureRows() {
  return GESTURES.map(g => el("div", { class: "shortcut-row" },
    el("span", { class: "shortcut-name" }, t("key_" + g.action)),
    el("span", { class: "shortcut-key" }, g.keys)));
}

function showShortcuts() {
  const map = keymap();
  const overlay = el("div", { class: "overlay", onclick: e => { if (e.target === overlay) overlay.remove(); } });
  const rows = KEY_ACTIONS.map(a => {
    const k = map[a];
    const label = t("key_" + a);
    return el("div", { class: "shortcut-row" },
      el("span", { class: "shortcut-name" }, label),
      el("span", { class: "shortcut-key" }, k && k !== "none" ? prettyKey(k) : "—"));
  });
  const panel = el("div", { class: "panel shortcuts" },
    el("h3", {}, t("shortcuts")),
    el("div", { class: "shortcut-list" }, ...rows, ...gestureRows()),
    el("p", {}, el("button", { onclick: () => overlay.remove() }, t("close"))));
  overlay.append(panel);
  document.body.append(overlay);
}

// "ctrl+shift+p" -> "Ctrl+Shift+P" for the list
function prettyKey(k) {
  return k.split("+").map(p => {
    if (p === "ctrl") return "Ctrl";
    if (p === "shift") return "Shift";
    if (p === "alt") return "Alt";
    if (p === "arrowright") return "→";
    if (p === "arrowleft") return "←";
    if (p === "arrowup") return "↑";
    if (p === "arrowdown") return "↓";
    if (p === "space") return "Space";
    if (p === "pagedown") return "PageDown";
    if (p === "pageup") return "PageUp";
    if (p.startsWith("key")) return p.slice(3).toUpperCase();
    if (p.startsWith("digit")) return p.slice(5);
    return p.charAt(0).toUpperCase() + p.slice(1);
  }).join("+");
}

// --- UI assembly ---
function build() {
  applyTheme();
  if (window.matchMedia) {
    try {
      window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme);
    } catch (_) {}
  }
  S.indent = localStorage.getItem("facilis.indent") || "lines";
  S.hints = localStorage.getItem("facilis.hints") === "1";
  S.hover = localStorage.getItem("facilis.hover") === "on" ? "on" : "ctrl";
  document.documentElement.style.setProperty("--font-size", (localStorage.getItem("facilis.font") || "14") + "px");
  document.title = t("title");

  const app = $("#app");
  app.innerHTML = "";
  // Action panel above the documents (right of the tree)
  const toolbar = el("div", { id: "toolbar" },
    el("button", { id: "saveBtn", onclick: saveActive, title: "Ctrl+S" }, t("save")),
    el("span", { class: "spacer" }),
    el("button", { id: "shortcutsBtn", title: "Ctrl+Shift+P", onclick: showShortcuts }, "?"),
    iconButton("gear", t("settings"), showSettings, "settings"));

  const findBar = el("div", { id: "findBar" },
    el("input", { id: "findInput", type: "search", placeholder: t("find"), onkeydown: e => { if (e.key === "Enter") findJump(e.shiftKey ? -1 : 1); if (e.key === "Escape") toggleFind(false); } }),
    el("button", { onclick: () => findJump(-1) }, "↑"),
    el("button", { onclick: () => findJump(1) }, "↓"),
    el("button", { onclick: () => toggleFind(false) }, "×"));

  // Tree: only the hide button; the way back is on the toolbar
  const treeToggle = el("button", { id: "treeHide", title: t("hide_tree"), onclick: () => setTreeHidden(true) }, "«");
  const aside = el("aside", {}, el("div", { id: "treeHead" },
    el("span", { class: "tree-title" }, t("files")),
    el("span", { class: "tree-head-actions" },
      iconButton("newFile", t("new_file"), () => newFile(""), "treeNewFile"),
      iconButton("newDir", t("new_dir"), () => newDir(""), "treeNewDir"),
      iconButton("refresh", t("refresh"), refreshTree, "treeRefresh"),
      treeToggle)), el("div", { id: "treeWrap" },
        el("div", { id: "tree", onscroll: drawTreeScroll }),
        el("div", { id: "treeV", onmousedown: treeThumbDrag }, el("div", { id: "treeVThumb" }))));
  const treeShow = el("button", { id: "treeShow", title: t("show_tree"), onclick: () => setTreeHidden(false) }, "»");
  toolbar.insertBefore(treeShow, toolbar.firstChild);

  const editorWrap = el("div", { id: "editorWrap" },
    el("div", { id: "gutter" }),
    el("div", { id: "codeArea" },
      el("pre", { id: "highlight", "aria-hidden": "true" }),
      el("div", { id: "refHover" }),
      el("div", { id: "tip" }),
      el("textarea", { id: "editor", spellcheck: "false", wrap: "off",
        oninput: onEdit,
        onkeydown: e => handleKey($("#editor"), e),
        onkeyup: e => { markActiveError(); noteCaretSoon(); if (S.hover !== "on" && !e.ctrlKey && !e.metaKey) hideRefHover(); },
        onclick: e => { markActiveError(); noteCaretSoon(); if (e.ctrlKey || e.metaKey) ctrlClickRef(e); },
        onselect: () => { markActiveError(); noteCaretSoon(); },
        onmousemove: refHoverAt,
        onmouseleave: hideRefHover,
        // the wheel moves the text under a still pointer: no mousemove fires, so the tip would
        // keep pointing at the old word
        onwheel: hideRefHover,
        onblur: () => { setTimeout(acClose, 150); hideRefHover(); },
        onscroll: () => { $("#highlight").scrollTop = $("#editor").scrollTop; $("#highlight").scrollLeft = $("#editor").scrollLeft; syncGutter(); drawDocScroll(); noteScroll(); } }),
      el("div", { id: "docV", onmousedown: e => docThumbDrag(e, true) }, el("div", { id: "docVThumb" })),
      el("div", { id: "docH", onmousedown: e => docThumbDrag(e, false) }, el("div", { id: "docHThumb" })),
      el("div", { id: "ac" },
      el("div", { id: "acList" }),
      el("div", { id: "acDesc", class: "ac-desc", style: "display:none" }),
        el("div", { id: "acThumb", onmousedown: e => acThumbDrag(e, true) }),
        el("div", { id: "acHThumb", onmousedown: e => acThumbDrag(e, false) }))));

  const main = el("main", {}, aside, el("div", { id: "workspace" }, toolbar, el("div", { id: "tabs" }), findBar, editorWrap, el("div", { id: "errbox", class: "errbox", style: "display:none" }), el("div", { id: "status", class: "statusbar" })));

  app.append(main);
  setTreeHidden(localStorage.getItem("facilis.tree") === "hidden");

  // live data ages while the panel sits open: the user adds a device in another HA tab/integration
  // or restarts HA. Coming back to the window re-reads entities and lists, at most once per 30 s.
  const reloadLive = () => {
    if (Date.now() - (S.liveAt || 0) < 30000) return;
    S.liveAt = Date.now();   // a failed fetch must not hammer HA on every focus
    S.entities = []; S.states = {}; S.services = []; S.serviceDesc = {};
    S.liveTriggers = []; S.liveConditions = [];
    loadEntities();
    loadLists();
  };
  window.addEventListener("focus", reloadLive);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) reloadLive(); });

  // Leaving the page: flush the debounced workspace write with keepalive (a normal fetch is
  // dropped when the page goes away).
  window.addEventListener("beforeunload", () => {
    if (!S.tabs.length) return;
    const tabs = S.tabs.map(t2 => ({ path: t2.path, line: t2.line || 1, col: t2.col || 0, scroll: Math.round(t2.scroll || 0) }));
    const active = S.tabs[S.active] ? S.tabs[S.active].path : "";
    try {
      fetch("api/workspace/tabs", { method: "POST", keepalive: true,
        headers: { "content-type": "application/json" }, body: JSON.stringify({ tabs, active }) });
    } catch (_) {}
  });

  let resizeTimer = null;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { renderTabs(); drawDocScroll(); drawTreeScroll(); }, 120);
  });

  document.addEventListener("mousedown", acCloseOnOutside);

  // Keys are looked up by e.code, not e.key: in the Russian layout Ctrl+Z gives e.key = "я".
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && document.activeElement !== $("#findInput")) { toggleFind(false); return; }
    // typing into a dialog or a field: leave its keys alone (except Escape handled above)
    const tag = (document.activeElement && document.activeElement.tagName || "").toLowerCase();
    if (tag === "input" || tag === "select" || tag === "textarea") {
      // the editor is a textarea: its own keys (save, find, ...) must still work
      if (document.activeElement !== $("#editor")) return;
    }
    if (e.defaultPrevented) return; // the editor already handled it (Ctrl+Space hints)
    const act = actionForKey(e);
    if (!act) return;
    e.preventDefault();
    runAction(act);
  });
}

function onEdit() {
  const tab = S.tabs[S.active];
  if (!tab) return;
  const ta = $("#editor");
  applyEditToModel(tab, ta.value.split("\n"));
  noteCaret();
  // a stale error disappears at once, a fresh one comes with the check in 300 ms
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
  drawDocScroll();
  renderStatus();
  scheduleSyntax();
  const t0 = tab;
  clearTimeout(S.undoTimer);
  S.undoTimer = setTimeout(() => { if (t0.text !== undefined) pushUndo(t0); }, 400);
  S.acDismissed = false;
  // typing opens the list for the word being typed (and keeps an already open one filtering)
  if (S.acNoAuto) { S.acNoAuto = false; acClose(); return; }
  acUpdate("auto");
}

async function boot() {
  build();
  try {
    await loadDir("");
  } catch (e) { uiAlert(e.message); }
  renderTree();
  await loadCustomSchemas();   // before the first tab: the dictionary must know them by then
  showEditor();
  loadEntities();
  loadLists();
  scheduleHaCheck(0); // config check on panel open (immediately, no waiting)
  const hash = location.hash.replace(/^#\//, "");
  if (hash) { openFile(decodeURIComponent(hash)); return; }
  // last open tabs: the server copy per Home Assistant user first, then the localStorage one
  S.wsRestoring = true;
  try {
    const ws = await loadWorkspace();
    let saved = ws && Array.isArray(ws.tabs) && ws.tabs.length ? ws : null;
    if (!saved) {
      saved = JSON.parse(localStorage.getItem("facilis.open") || "null");
      // older localStorage copies hold plain paths, newer ones hold {path, line, col, scroll}
      if (saved && Array.isArray(saved.tabs) && typeof saved.tabs[0] === "string") {
        saved.tabs = saved.tabs.map(p => Object.assign({ path: p }, (saved.places || {})[p] || {}));
      }
      if (saved && Array.isArray(saved.tabs) && saved.places) {
        S.wsPlaces = Object.assign({}, saved.places, S.wsPlaces || {});
      }
    }
    if (saved && Array.isArray(saved.tabs)) {
      for (const p of saved.tabs) {
        const path = typeof p === "string" ? p : p.path;
        if (!path) continue;
        // the tab list is written on switch/open (its line may be stale): the per-file place
        // from the server wins, the tab entry only fills a file that has no place yet
        if (typeof p === "object" && !(S.wsPlaces || {})[path]) {
          S.wsPlaces[path] = { line: p.line || 1, col: p.col || 0, scroll: p.scroll || 0 };
        }
        await openFile(path);
      }
      const ai = S.tabs.findIndex(t2 => t2.path === saved.active);
      if (ai >= 0) { S.active = ai; renderTabs(); showEditor(); renderTree(); }
    }
  } catch (_) {}
  S.wsRestoring = false;
}

boot();
