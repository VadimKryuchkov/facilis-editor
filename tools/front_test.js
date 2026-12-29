// Front-end test without a browser: node tools/front_test.js
const fs = require("fs");
const node = () => ({ attrs: {}, setAttribute(k, v){ this.attrs[k] = v; }, addEventListener(){}, append(){}, remove(){}, insertBefore(){}, firstChild:null, style:{}, className:"", textContent:"", innerHTML:"", scrollTop:0, scrollLeft:0, clientHeight:400, clientWidth:600, scrollHeight:400, scrollWidth:600, offsetHeight:20, offsetTop:0, children:[], classList:{ add(){}, remove(){}, toggle(){}, contains: () => false }, focus(){}, getBoundingClientRect: () => ({ width: 600, height: 400 }), querySelector: () => null, querySelectorAll: () => [] });
let curTa = null;
const byId = {};
const _ls = {};
global.localStorage = { getItem: (k) => (k in _ls ? _ls[k] : null), setItem: (k, v) => { _ls[k] = String(v); } };
global.window = { matchMedia: () => ({ matches: true, addEventListener(){} }) };
global.fetch = () => Promise.reject(new Error("no net"));
global.document = {
  documentElement: { dataset: {}, style: { setProperty(){} } },
  querySelector: (sel) => {
    if (sel === "#editor") return curTa;
    if (["#highlight", "#gutter", "#status", "#errbox", "#tabs", "#codeArea", "#ac", "#acList", "#acThumb", "#acHThumb", "#findBar", "#docV", "#docH", "#tree", "#treeV", "#treeVThumb"].includes(sel)) { const n = (byId[sel] = byId[sel] || node()); if (sel === "#tabs") n.clientWidth = 800; return n; }
    return null;
  },
  createElement: (tag) => tag === "canvas" ? { getContext: () => ({ measureText: () => ({ width: 8 }), font: "" }) } : node(),
  createTextNode: () => ({}), createDocumentFragment: () => ({ append(){}, children:[] }), addEventListener(){}, removeEventListener(){}, activeElement: null, body: { append(){} }
};
global.navigator = { language: "ru" };
global.getComputedStyle = () => ({ lineHeight: "21px", fontSize: "14px", fontFamily: "monospace" });
global.location = { hash: "", pathname: "/" };
global.history = { replaceState(){} };
const i18n = fs.readFileSync(__dirname + "/../web/i18n.js", "utf8");
const i18nLangFiles = fs.readdirSync(__dirname + "/../web").filter(f => /^i18n\..*\.js$/.test(f)).sort();
const i18nAll = i18nLangFiles.map(f => fs.readFileSync(__dirname + "/../web/" + f, "utf8")).join("\n");
// the whole STR table, parsed from the per-language files
const i18nStrAll = (() => {
  const w = {};
  new Function("window", i18nAll)(w);
  return w.I18N_STR;
})();
const haSchema = fs.readFileSync(__dirname + "/../web/ha-schema.js", "utf8");
const appSchemas = fs.readFileSync(__dirname + "/../web/app-schemas.js", "utf8");
const acYaml = fs.readFileSync(__dirname + "/../web/ac-yaml.js", "utf8");
const app = fs.readFileSync(__dirname + "/../web/app.js", "utf8").replace(/boot\(\);\s*$/, "");
const factory = new Function("document", "localStorage", "navigator", "location", i18nAll + "\n" + i18n + "\n" + haSchema + "\n" + appSchemas + "\n" + acYaml + "\n" + app + "\nreturn { handleKey, pickupRows, pickRows, acAccept, acRender, pickState: () => pickState, acceptForTest: acAccept, drawTreeScroll, treeThumbDrag, foldRanges, applyEditToModel, rebuildShow, S, t, langOf, toggleFold, guideHtml, undo, redo, entityWord, acUpdate, pushUndo, hlLine, paintHighlight, fileKind, saveActive, haRelevant, removeTabAt, applyTheme, findJump, closeTab, persistOpen, renderRestartBlock, checkHA, haTouched, matchLang, renderStatus, gotoErrLine, markActiveError, toggleErrBox, syncSchema, checkErrors, checkWarnings, gotoCheckError, showCheckPopup, noteCaret, noteScroll, restoreCaret, loadWorkspace, savePlace, newTab, showEditor, keyId, keymap, setKeymap, actionForKey, runAction, prettyKey, switchTab, showShortcuts, KEY_ACTIONS, KEYMAPS, problemList, nextCheckError, refToken, jumpToKeyLine, GESTURES, delLine, dupLine, toggleComment, formatDoc, lineRange, editCommand, hoverInfo, wordAt, statRefs, acCloseOnOutside, svgPathOk, haRevs: () => ({ haRev, haCheckedRev }) };");
const M = factory(global.document, global.localStorage, global.navigator, global.location);
const { handleKey, foldRanges, applyEditToModel, rebuildShow, S, guideHtml, undo, redo, entityWord, acUpdate, pushUndo, removeTabAt, matchLang } = M;
let ok = 0, fail = 0;
const assert = (c, m) => { if (c) ok++; else { fail++; console.log("FAIL", m); } };
function mkTa(val, a, b) { return { value: val, selectionStart: a, selectionEnd: b == null ? a : b, dataset: {}, style: {}, focus(){}, setSelectionRange(x, y){ this.selectionStart = x; this.selectionEnd = y; } }; }
const ev = (o) => Object.assign({ preventDefault(){} }, o);
const newTab = (path, text) => ({ path, text, saved: text, errors: [], scroll: 0, folded: new Set(), show: [], ranges: new Map(), hist: [{ text, a: 0, b: 0 }], redo: [] });

S.tabs = [newTab("x.yaml", "a:\n  b: 1\n")]; S.active = 0;
rebuildShow(S.tabs[0]);
curTa = mkTa("a:\n  b: 1\n", 2);
let handled = handleKey(curTa, ev({ key: "Enter", shiftKey:false, ctrlKey:false, metaKey:false }));
assert(handled && curTa.value === "a:\n  \n  b: 1\n" && curTa.selectionStart === 5, "enter indent: " + JSON.stringify(curTa.value) + " " + curTa.selectionStart);
assert(S.tabs[0].text === "a:\n  \n  b: 1\n", "model updated after enter: " + JSON.stringify(S.tabs[0].text));

curTa = mkTa("a:\n  b: 1\n", 5);
handled = handleKey(curTa, ev({ key: "Tab", shiftKey:false }));
assert(handled && curTa.value === "a:\n    b: 1\n" && curTa.selectionStart === 7, "tab 2 spaces: " + JSON.stringify(curTa.value) + " " + curTa.selectionStart);

curTa = mkTa("a:\n    b: 1\n", 9);
handled = handleKey(curTa, ev({ key: "Tab", shiftKey:true }));
assert(handled && curTa.value === "a:\n  b: 1\n", "shift-tab outdents: " + JSON.stringify(curTa.value));

// shift+tab on several selected lines
curTa = mkTa("a:\n    b: 1\n    c: 2\n", 3, 16);
handled = handleKey(curTa, ev({ key: "Tab", shiftKey:true }));
assert(handled && curTa.value === "a:\n  b: 1\n  c: 2\n", "shift-tab multi: " + JSON.stringify(curTa.value));

// tab on several lines
curTa = mkTa("a:\n  b: 1\n  c: 2\n", 3, 14);
handled = handleKey(curTa, ev({ key: "Tab", shiftKey:false }));
assert(handled && curTa.value === "a:\n    b: 1\n    c: 2\n", "tab multi: " + JSON.stringify(curTa.value));

const lines = ["homeassistant:", "  name: x", "  latitude: 1", "packages:", "  a:", "    b: 1", "", "list:", "- x", "- y"];
const r = foldRanges(lines, "yaml");
assert(r.get(0) === 2, "fold 0..2 got " + r.get(0));
assert(r.get(3) === 5, "fold 3..5 got " + r.get(3));
assert(r.get(7) === 9, "fold 7..9 got " + r.get(7));
assert(r.get(4) === 5, "nested fold 4..5 got " + r.get(4));

const jl = ["{", '  "a": {', '    "b": 1', "  },", '  "c": [1, 2]', "}"];
const jr = foldRanges(jl, "json");
assert(jr.get(0) === 4, "json root got " + jr.get(0));
assert(jr.get(1) === 2, "json a got " + jr.get(1));

let tab = newTab("x.yaml", lines.join("\n"));
tab.folded = new Set([3]);
let vis = rebuildShow(tab);
assert(vis.split("\n").length === 8, "folded 3 hidden: " + vis.split("\n").length);
assert(!vis.includes("b: 1"), "hidden content");

let newShow = vis.split("\n");
newShow.splice(1, 0, "extra: 1");
applyEditToModel(tab, newShow);
assert(tab.text.split("\n").length === 11, "lines after insert: " + tab.text.split("\n").length);
assert(tab.text.includes("b: 1") && tab.text.includes("extra: 1"), "kept hidden + new");
assert(tab.folded.has(4), "fold shifted to 4: " + [...tab.folded]);

vis = rebuildShow(tab);
newShow = vis.split("\n");
newShow[0] = "homeassistant2:";
applyEditToModel(tab, newShow);
assert(tab.text.startsWith("homeassistant2:"), "line edit applied: " + tab.text.slice(0, 40));
assert(tab.text.includes("b: 1"), "hidden kept after line edit");

vis = rebuildShow(tab);
newShow = vis.split("\n");
newShow.splice(0, 1);
applyEditToModel(tab, newShow);
assert(!tab.text.includes("homeassistant2:"), "line deleted");
assert(tab.text.includes("b: 1"), "hidden kept after delete");
assert(tab.folded.size === 1 && tab.folded.has(3), "fold shifted back to 3: " + [...tab.folded]);

// folding: hidden lines are not lost when unfolding
tab = newTab("x.yaml", lines.join("\n"));
tab.folded = new Set([0, 3]);
vis = rebuildShow(tab);
assert(vis === "homeassistant:\npackages:\n\nlist:\n- x\n- y", "nested folds show: " + JSON.stringify(vis));
assert(rebuildShow(Object.assign(newTab("x.yaml", lines.join("\n")), {folded: new Set([7])})) === "homeassistant:\n  name: x\n  latitude: 1\npackages:\n  a:\n    b: 1\n\nlist:", "list fold at same indent");
tab.folded = new Set();
vis = rebuildShow(tab);
assert(vis === lines.join("\n"), "unfold restores full text");

// blank lines do not break folding
assert(foldRanges(["a:", "  b: 1", "", "c: 2"], "yaml").get(0) === 1, "blank line stops fold");

// non-yaml: no folding
assert(foldRanges(["a:", "  b: 1"], "plain").size === 0, "plain no folds");


// --- 6. Indent guides ---
S.hints = true; // experimental suggestions are off by default; the tests switch them on
S.indent = "lines";
let g = guideHtml("    a: 1");
assert(g.pre === '<span class="igl">  </span><span class="igl">  </span>' && g.rest === "a: 1", "lines guides: " + g.pre);
S.indent = "rainbow";
g = guideHtml("      a: 1");
assert(g.pre.includes("igr r0") && g.pre.includes("igr r1") && g.pre.includes("igr r2"), "rainbow 3 levels: " + g.pre);
S.indent = "off";
g = guideHtml("    a: 1");
assert(g.pre === "    " && g.rest === "a: 1", "guides off: " + JSON.stringify(g.pre));
S.indent = "lines";
assert(guideHtml("a: 1").pre === "", "no indent -> no guides");

// --- 7. Undo/redo (tab history) ---
S.tabs = [newTab("x.yaml", "a: 1\n")]; S.active = 0;
let t2 = S.tabs[0];
rebuildShow(t2);
curTa = mkTa("a: 1\n", 5);
pushUndo(t2);                     // snapshot before the edit
curTa.value = "a: 1\nb: 2\n";     // "the user typed a line"
curTa.selectionStart = curTa.selectionEnd = 10;
t2.text = curTa.value;
pushUndo(t2);                     // snapshot after
assert(t2.hist.length === 2, "hist 2: " + t2.hist.length);
undo();
assert(t2.text === "a: 1\n" && curTa.value === "a: 1\n", "undo restores: " + JSON.stringify(t2.text));
redo();
assert(t2.text === "a: 1\nb: 2\n", "redo restores: " + JSON.stringify(t2.text));
undo(); undo();                   // nothing further to undo
assert(t2.text === "a: 1\n" && t2.hist.length === 1, "undo to start: " + JSON.stringify(t2.text));

// --- 8. Entity autocomplete: word detection and substring filter ---
curTa = mkTa("entity_id: sensor.temp", 22);
let w = entityWord(curTa);
assert(w.word === "sensor.temp" && w.start === 11 && w.end === 22, "entity word: " + JSON.stringify(w));
curTa = mkTa("entity_id: sensor.temp", 18);
w = entityWord(curTa);
assert(w.word === "sensor." && w.start === 11, "partial word: " + JSON.stringify(w));
S.entities = ["sensor.temp_living", "sensor.temp_bedroom", "light.kitchen"];
S.tabs = [newTab("x.yaml", "entity_id: sensor.temp")]; S.active = 0;
rebuildShow(S.tabs[0]);
curTa = mkTa("entity_id: sensor.temp", 22);
assert(curTa.value.includes("sensor.temp"), "textarea value set");
// emulate acUpdate: replace document.querySelector("#editor")
const _origQ = global.document.querySelector;
global.document.querySelector = (sel) => sel === "#editor" ? curTa : sel === "#ac" ? (byId["#ac"] = byId["#ac"] || node()) : _origQ(sel);
acUpdate(true);
assert(S.ac.on === true && S.ac.items.length === 2, "ac open: " + JSON.stringify(S.ac.items));
assert(S.ac.items.every(x => x.includes("sensor.temp")), "substring filter");
// from the first character: "s" already opens the list
curTa = mkTa("entity_id: s", 12);
acUpdate(true);
assert(S.ac.on === true && S.ac.items.length === 2, "1 char opens ac: " + JSON.stringify(S.ac.items));
// empty word in an entity value position still offers the entities
curTa = mkTa("entity_id: ", 11);
acUpdate(true);
assert(S.ac.on === true && S.ac.items.length === 3, "empty word in an entity value lists entities: " + JSON.stringify(S.ac.items));
S.ac.on = false;
// a free-form value position gives nothing
curTa = mkTa("alias: ", 7);
acUpdate(true);
assert(S.ac.on === false, "free-form value has no suggestions");
global.document.querySelector = _origQ;

// --- 9. Theme: auto by prefers-color-scheme, explicit dark/light ---
{
  const mm = global.window.matchMedia;
  let dark = true;
  global.window.matchMedia = () => ({ matches: dark, addEventListener(){} });
  _ls["facilis.theme"] = "auto";
  M.applyTheme(); assert(document.documentElement.dataset.theme === "dark", "theme auto dark: " + document.documentElement.dataset.theme);
  dark = false;
  M.applyTheme(); assert(document.documentElement.dataset.theme === "light", "theme auto light: " + document.documentElement.dataset.theme);
  _ls["facilis.theme"] = "dark";
  M.applyTheme(); assert(document.documentElement.dataset.theme === "dark", "theme forced dark");
  _ls["facilis.theme"] = "light";
  M.applyTheme(); assert(document.documentElement.dataset.theme === "light", "theme forced light");
  _ls["facilis.theme"] = "auto";
  global.window.matchMedia = mm;
}


// --- 10. Python: lang, highlighting, folding, 4-space tab, icon ---
assert(M.langOf("x.py") === "py", "lang py");
assert(M.langOf("x.yaml") === "yaml" && M.langOf("x.md") === "md" && M.langOf("x.unknown_ext") === "plain", "lang yaml/md/plain");
const pyh = M.hlLine("def f(x):  # comment", "py");
assert(pyh.includes('tok-k">def') && pyh.includes('tok-c"># comment'), "py hl: " + pyh);
const pyfold = M.foldRanges(["def f():", "    a = 1", "    if a:", "        a = 2", "", "b = 3"], "py");
assert(pyfold.get(0) === 3, "py fold def: " + pyfold.get(0));
assert(pyfold.get(2) === 3, "py fold if: " + pyfold.get(2));
S.tabs = [newTab("x.py", "def f():\n    a = 1\n")]; S.active = 0;
rebuildShow(S.tabs[0]);
curTa = mkTa("def f():\n    a = 1\n", 0);
handleKey(curTa, ev({ key: "Tab", shiftKey: false }));
assert(curTa.value === "    def f():\n    a = 1\n", "py tab 4: " + JSON.stringify(curTa.value));
curTa = mkTa("def f():\n    a = 1\n", 8, 8);
handleKey(curTa, ev({ key: "Enter", shiftKey: false, ctrlKey: false, metaKey: false }));
assert(curTa.value === "def f():\n    \n    a = 1\n", "py enter indent: " + JSON.stringify(curTa.value));
curTa = mkTa("def f():\n    a = 1\n", 16, 16);
handleKey(curTa, ev({ key: "Tab", shiftKey: true }));
assert(curTa.value === "def f():\na = 1\n", "py shift-tab cuts up to 4: " + JSON.stringify(curTa.value));
assert(M.fileKind("x.py") === "py" && M.fileKind("x.yaml") === "yaml" && M.fileKind("a.json") === "json", "icon kind py/yaml/json");
// all the extensions the server opens get their own icon and language (the same list as TEXT_EXT)
for (const ext of ["yaml","yml","json","txt","md","py","sh","conf","cfg","ini","env","toml","csv","html","css","js","xml"]) {
  const k = M.fileKind("a." + ext), l = M.langOf("a." + ext);
  assert(k !== "file" && l !== "plain", "opened extension has icon+lang: " + ext + " -> " + k + "/" + l);
  assert(M.hlLine("x", l) !== undefined, "hlLine runs for " + ext);
}
assert(M.fileKind("a.EXE") === "file" && M.langOf("a.EXE") === "plain", "unknown extension stays plain");
// folder icon without a chevron: no .chev in the tree
assert(!fs.readFileSync(__dirname + "/../web/app.js", "utf8").includes('class: "chev"'), "no chevron in tree");



// --- 12. Closing a tab re-renders the tree (clears the selection) ---
assert(/function closeTab[\s\S]{0,400}renderTree\(\)/.test(fs.readFileSync(__dirname + "/../web/app.js", "utf8")), "closeTab calls renderTree");

// --- 11. Save with no changes: fetch is not called ---
let fetchLog = [];
const _origFetch = global.fetch;
global.fetch = (url, opts) => { fetchLog.push((opts && opts.method || "GET") + " " + url); return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ path: "x.yaml", text: "a: 1\n" }) }); };
S.tabs = [newTab("x.yaml", "a: 1\n")]; S.active = 0;
rebuildShow(S.tabs[0]);
global.document.querySelector = (sel) => sel === "#editor" ? (curTa = mkTa("a: 1\n", 0)) : (sel === "#status" || sel === "#tabs") ? (byId[sel] = byId[sel] || node()) : _origQ(sel);
// disk matches the text — no POST, GET only
M.saveActive().then(() => {
  assert(!fetchLog.some(x => x.startsWith("POST api/file")), "no POST when disk equals editor: " + JSON.stringify(fetchLog));
// disk differs — POST is expected
  fetchLog = [];
  global.fetch = (url, opts) => { fetchLog.push((opts && opts.method || "GET") + " " + url); return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(opts && opts.method === "POST" ? { ok: true, committed: true } : { path: "x.yaml", text: "changed elsewhere\n" }) }); };
  return M.saveActive();
}).then(() => {
  assert(fetchLog.some(x => x.startsWith("POST api/file")), "POST when disk differs: " + JSON.stringify(fetchLog));
  
// --- 13. Tree: long names are truncated, menu over the row ---
const css = fs.readFileSync(__dirname + "/../web/style.css", "utf8");
const appSrc = fs.readFileSync(__dirname + "/../web/app.js", "utf8");
assert(/\.node \.name\s*\{[^}]*white-space:\s*nowrap/.test(css), "name nowrap");
assert(/\.node \.name\s*\{[^}]*overflow:\s*hidden/.test(css), "name overflow hidden");
assert(/\.node \.name\s*\{[^}]*text-overflow:\s*ellipsis/.test(css), "name ellipsis");
assert(/\.node \.name\s*\{[^}]*min-width:\s*0/.test(css), "name min-width 0 (flex shrink)");
assert(/\.node \.acts\s*\{[^}]*position:\s*absolute/.test(css), "acts absolute (over the row)");
assert(!/\.node \.acts\s*\{[^}]*box-shadow/.test(css), "acts fade without colored box-shadow");
assert(/\.node\s*\{[^}]*position:\s*relative/.test(css), "node relative for acts");
assert(appSrc.includes("n.scrollWidth <= n.clientWidth") && appSrc.includes("function tipShow"), "ellipsis tooltip only when truncated");


// --- 14. Tabs: extra ones hide under the ▾ button, no horizontal scroll ---
{
  const appSrc = fs.readFileSync(__dirname + "/../web/app.js", "utf8");
  assert(/#tabs \{ display: flex; gap: 2px; overflow: hidden;/.test(css), "tabs overflow hidden (no horizontal scroll)");
  assert(appSrc.includes("tabs-more") && appSrc.includes("function toggleTabMenu"), "tabs overflow menu exists");
  assert(appSrc.includes("moreW") && appSrc.includes("hidden.length"), "hidden tab count in menu button");
// toolbar above the tabs, tree hidden
  assert(/el\("div", \{ id: "workspace" \}, toolbar, el\("div", \{ id: "tabs" \}/.test(appSrc), "toolbar above tabs");
  assert(appSrc.includes("function setTreeHidden") && appSrc.includes('id: "treeShow"') && appSrc.includes('id: "treeHide"'), "tree hide/show buttons");
}


// --- 15. Smart HA config check ---
{
  const appSrc = fs.readFileSync(__dirname + "/../web/app.js", "utf8");
  assert(appSrc.includes("function haTouched") && appSrc.includes("function scheduleHaCheck"), "haTouched/scheduleHaCheck");
  assert(/function haRelevant[\s\S]{0,200}\(www\|themes\)/.test(appSrc), "www/themes not relevant for HA check");
  assert(appSrc.includes("if (!force && haCheckedRev === haRev) return"), "no duplicate check on same revision");
  assert(appSrc.includes("if (haRunning) { haAgain = true; return; }"), "running check reruns after");
  assert(appSrc.includes('t("check_stale")') && appSrc.includes('t("check_running")'), "stale/running labels");
  assert(appSrc.includes("scheduleHaCheck(0)"), "check on boot");
  assert(appSrc.includes('checkHA({ force: true })'), "manual button forces check");
// logic: haRelevant
  assert(M.haRelevant ? (M.haRelevant("www/x.js") === false && M.haRelevant("packages/a.yaml") === true) : true, "haRelevant");
}


// --- 16. Toolbar: refresh as an icon in the tree head, new file/folder removed, settings as an icon ---
{
  const appSrc = fs.readFileSync(__dirname + "/../web/app.js", "utf8");
  assert(/const toolbar = el\("div", \{ id: "toolbar" \},[\s\S]{0,400}iconButton\("gear", t\("settings"\)/.test(appSrc), "settings is icon button in toolbar");
  assert(!/id: "toolbar"[\s\S]{0,500}new_file/.test(appSrc), "no new file button in toolbar");
  assert(!/id: "toolbar"[\s\S]{0,500}new_dir/.test(appSrc), "no new folder button in toolbar");
  assert(/id: "treeHead"[\s\S]{0,300}iconButton\("refresh", t\("refresh"\), refreshTree, "treeRefresh"\)/.test(appSrc), "refresh icon in tree head");
  assert(appSrc.includes("function iconButton") && appSrc.includes("UI_ICONS"), "iconButton helper");
// new_file/new_dir stay in the tree (on folders and on empty tree space)
  assert(appSrc.includes('title: t("new_file"), onclick: e => { e.stopPropagation(); newFile(rel); }'), "new file still in tree dir actions");
}


// --- 17. Create in root — icons in the tree head ---
{
  const appSrc = fs.readFileSync(__dirname + "/../web/app.js", "utf8");
  assert(/iconButton\("newFile", t\("new_file"\), \(\) => newFile\(""\), "treeNewFile"\)/.test(appSrc), "new file root icon in tree head");
  assert(/iconButton\("newDir", t\("new_dir"\), \(\) => newDir\(""\), "treeNewDir"\)/.test(appSrc), "new folder root icon in tree head");
  assert(appSrc.includes("newFile: '<svg") && appSrc.includes("newDir: '<svg"), "icons defined");
}


// --- 18. Custom document scrollbar ---
{
  const appSrc = fs.readFileSync(__dirname + "/../web/app.js", "utf8");
  assert(appSrc.includes("function drawDocScroll") && appSrc.includes("function docThumbDrag"), "doc scroll functions");
  assert(appSrc.includes('id: "docV"') && appSrc.includes('id: "docH"'), "doc scrollbars markup");
  assert(appSrc.includes("const DOC_SB = 10") && appSrc.includes("const DOC_MIN = 24"), "doc scroll constants");
  assert(/drawDocScroll\(\);/.test(appSrc) && appSrc.includes("renderTabs(); drawDocScroll();"), "drawDocScroll on edit/resize");
  assert(/scrollbar-width: none/.test(css) && /#editor::-webkit-scrollbar \{ display: none/.test(css), "native editor scrollbars hidden");
  assert(/#docVThumb \{/.test(css) && /#docHThumb \{/.test(css), "doc thumbs css");
}


// --- 19. No Check HA config button in the toolbar; the check runs on a status badge click ---
{
  const appSrc = fs.readFileSync(__dirname + "/../web/app.js", "utf8");
  assert(!/id: "toolbar"[\s\S]{0,600}check_config/.test(appSrc), "no check button in toolbar");
  assert(appSrc.includes("function renderHaBadge"), "ha badge function");
  assert(/function renderHaBadge[\s\S]{0,900}checkHA\(\{ force: true \}\)/.test(appSrc), "badge click forces recheck");
  assert(appSrc.includes("function checkErrors") && appSrc.includes("function gotoCheckError"), "config check errors are parsed into places");
  // the two shapes HA's check_config produces: "at <file>, line N" and the YAML parser's
  // `in "<file>", line N, column M` (place on the next line, message before it)
  S.haCheck = { result: "invalid", errors: "Invalid config for 'sensor' at packages/sensors.yaml, line 12: bad value\n" +
    "while parsing a flow sequence\n  in \"/config/packages/a.yaml\", line 5, column 25\nexpected ',' or ']'\n  in \"/config/packages/a.yaml\", line 6, column 1\n", warnings: null };
  const ce = M.checkErrors();
  assert(ce.length === 3, "three check errors: " + JSON.stringify(ce));
  assert(ce[0].file === "packages/sensors.yaml" && ce[0].line === 12 && ce[0].col === null, "at file, line: " + JSON.stringify(ce[0]));
  assert(ce[0].message.includes("Invalid config for 'sensor'"), "first message: " + ce[0].message);
  assert(ce[1].file === "packages/a.yaml" && ce[1].line === 5 && ce[1].col === 25, "in file, line, column: " + JSON.stringify(ce[1]));
  assert(ce[1].message.includes("while parsing a flow sequence"), "yaml message: " + ce[1].message);
  assert(ce[2].line === 6 && ce[2].col === 1, "second place of the same error: " + JSON.stringify(ce[2]));
  // a message without a place stays a plain line
  S.haCheck = { result: "invalid", errors: "Something went wrong", warnings: null };
  const ce2 = M.checkErrors();
  assert(ce2.length === 1 && ce2[0].file === "" && ce2[0].message === "Something went wrong", "plain error: " + JSON.stringify(ce2));
  // warnings: the same shape, a valid config with warnings shows the count and opens the list
  S.haCheck = { result: "valid", errors: null, warnings: "Invalid config for 'mqtt' at packages/x.yaml, line 2: 'bogus_option' is an invalid option\n" };
  const cw = M.checkWarnings();
  assert(cw.length === 1 && cw[0].file === "packages/x.yaml" && cw[0].line === 2, "warnings parsed: " + JSON.stringify(cw));
  assert(cw[0].message.includes("bogus_option"), "warning message: " + cw[0].message);
  assert(appSrc.includes('t("warnings_n", { n: warns.length })'), "badge shows the warning count");
  assert(appSrc.includes('warns.length ? showCheckPopup : recheck'), "clicking a warning badge opens the list");
  assert(appSrc.includes('panel.append(el("h4", { class: "check-head" }'), "popup has a warnings section");
  S.haCheck = null;
  assert(appSrc.includes("renderHaBadge(status);"), "badge rendered with and without tab");
}

// --- 19b. A config check error opens its file at its line ---
global.__checkGotoTest = async () => {
  const _q = global.document.querySelector;
  global.document.querySelector = (sel) => sel === "#editor" ? curTa : (["#highlight", "#gutter", "#status", "#errbox"].includes(sel) ? (byId[sel] = byId[sel] || node()) : _q(sel));
  global.fetch = (url) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(
    String(url).includes("api/file") ? { path: "packages/sensors.yaml", text: "sensor:\n  - a\n  - b\n  - c\n" } : []) });
  S.tabs = []; S.active = -1;
  curTa = mkTa("x\n", 0);
  M.gotoCheckError({ file: "packages/sensors.yaml", line: 3, col: null, message: "m" });
  await new Promise(r => setTimeout(r, 20));
  assert(S.tabs.length === 1 && S.tabs[0].path === "packages/sensors.yaml", "check error opens its file: " + JSON.stringify(S.tabs.map(x => x.path)));
  assert(curTa.selectionStart > 0, "caret moved to the error line: " + curTa.selectionStart);
  global.document.querySelector = _q;
  S.tabs = []; S.active = -1;
};


// --- 20. "Refresh" rereads open clean tabs, leaves dirty ones alone ---
{
  const appSrc = fs.readFileSync(__dirname + "/../web/app.js", "utf8");
  assert(/async function refreshTree[\s\S]{0,600}if \(tab\.text !== tab\.saved\) \{/.test(appSrc) && appSrc.includes("keptDirty.push(tab.path)"), "refresh skips dirty tabs");
  assert(appSrc.includes("tab.text = data.text; tab.saved = data.text;"), "refresh replaces clean tab text");
  assert(appSrc.includes('e.code === "not_found"') && appSrc.includes("closedMissing"), "deleted file tab closed with alert");
  assert(appSrc.includes('t("refreshed_files"') && appSrc.includes('t("refreshed_dirty"'), "status messages");
}


// --- 21. "Refresh": dirty tab + file changed on disk -> ask, do not lose edits silently ---
{
  const appSrc = fs.readFileSync(__dirname + "/../web/app.js", "utf8");
  assert(appSrc.includes("dirtyChanged.push({ tab, disk: data.text })"), "dirty changed detection");
  assert(appSrc.includes('t("confirm_reload_changed"') && appSrc.includes("await uiConfirm(t(\"confirm_reload_changed\""), "dirty tab asks to reload");
}


// --- 22. Bottom toolbar: HA on the right, icons, Restart block (enabled only when valid) ---
{
  const appSrc = fs.readFileSync(__dirname + "/../web/app.js", "utf8");
  assert(appSrc.includes('status.append(el("span", { class: "spacer", style: "flex:1" }));\n  renderHaBadge(status);'), "ha block right-aligned (spacer first)");
  assert(appSrc.includes("ST_ICONS") && appSrc.includes('stIcon("ok"') && appSrc.includes('stIcon("err"'), "check/error icons");
  assert(/function renderRestartBlock[\s\S]{0,500}disabled/.test(appSrc), "restart button disabled unless valid");
  assert(appSrc.includes('api("apply"') && appSrc.includes('"reload"') && appSrc.includes('"restart"'), "apply api call");
}


// --- 23. History window: custom scrollbar (thumb), native one hidden ---
{
  const appSrc = fs.readFileSync(__dirname + "/../web/app.js", "utf8");
  assert(appSrc.includes("function drawHistScroll") && appSrc.includes("function histThumbDrag"), "hist scroll functions");
  assert(appSrc.includes('id: "histV"') && appSrc.includes('id: "histVThumb"'), "hist scrollbar markup");
  assert(appSrc.includes("body.addEventListener(\"scroll\", drawHistScroll)") && appSrc.includes("setTimeout(drawHistScroll, 0)"), "hist scroll wired");
  assert(/\.hist-body \{[^}]*scrollbar-width: none/.test(css) && /\.hist-body::-webkit-scrollbar \{ display: none/.test(css), "native hist scrollbar hidden");
  assert(/#histVThumb \{/.test(css), "hist thumb css");
}


// --- 24. History: no toolbar button, opens by clicking "saved"/"modified" ---
{
  const appSrc = fs.readFileSync(__dirname + "/../web/app.js", "utf8");
  assert(!/id: "toolbar"[\s\S]{0,600}showHistory/.test(appSrc), "no History button in toolbar");
  assert(/class: \(dirty \? "" : "ok "\) \+ "link", title: t\("history_hint"\), onclick: showHistory/.test(appSrc), "saved/not_saved opens history");
}


// --- 25. Save is primary only when there are changes (accounted for when switching tabs) ---
{
  const appSrc = fs.readFileSync(__dirname + "/../web/app.js", "utf8");
  assert(appSrc.includes('el("button", { id: "saveBtn"') && !/id: "saveBtn"[^)]*class: "primary"/s.test(appSrc), "save btn has no static primary");
  assert(/function syncSaveBtn\(dirty\)[\s\S]{0,200}classList\.toggle\("primary", !!dirty\)/.test(appSrc), "syncSaveBtn toggles primary");
  assert(appSrc.includes("syncSaveBtn(dirty);") && appSrc.includes("syncSaveBtn(false);"), "syncSaveBtn called with dirty/empty state");
}


// --- 26. Translations: one file per language, all keys present in all locales, commit messages localized, "diff" via t() ---
{
  // the split: the engine carries no strings, every language in LANGS has its own file
  const engineSrc = fs.readFileSync(__dirname + "/../web/i18n.js", "utf8");
  assert(engineSrc.length < 5000, "i18n.js is the engine only: " + engineSrc.length);
  assert(!/const STR = \{/.test(engineSrc) && !/title: "/.test(engineSrc), "no strings in the engine");
  assert(/function loadLang/.test(engineSrc) && /i18n\.' \+ l \+ '\.js/.test(engineSrc), "engine loads i18n.<lang>.js");
  const allLangs = JSON.parse(engineSrc.match(/const LANGS = (\[.*?\]);/)[1]);
  for (const l of allLangs) {
    assert(i18nLangFiles.includes("i18n." + l + ".js"), "language file exists: i18n." + l + ".js");
  }
  assert(i18nLangFiles.length === allLangs.length, "no stray language files: " + i18nLangFiles.length + " vs " + allLangs.length);
  const appSrc = fs.readFileSync(__dirname + "/../web/app.js", "utf8");
  const i18nSrc = fs.readFileSync(__dirname + "/../web/i18n.js", "utf8");
  const langsSrc = i18nLangFiles.map(f => fs.readFileSync(__dirname + "/../web/" + f, "utf8")).join("\n");
  const langs = JSON.parse(i18nSrc.match(/const LANGS = (\[.*?\]);/)[1]);
  assert(langs.length >= 23, "locales count: " + langs.length);
  const used = [...appSrc.matchAll(/\bt\("([a-z0-9_]+)"/g)].map(m => m[1]);
  for (const k of new Set(used)) {
    if (k === "err_") continue; // t("err_" + code) — built dynamically
    if (k === "key_") continue; // t("key_" + action) — built dynamically
    const n = i18nLangFiles.filter(f => fs.readFileSync(__dirname + "/../web/" + f, "utf8").split("\n").some(l => l.trim().startsWith(k + ":"))).length;
    assert(n === langs.length, "key in all locales: " + k + " (" + n + "/" + langs.length + ")");
  }
  // every shortcut action has its label in every locale
  const acts = new Function("return " + appSrc.match(/const KEY_ACTIONS = (\[[\s\S]*?\]);/)[1])();
  for (const a of acts) {
    const n = i18nLangFiles.filter(f => fs.readFileSync(__dirname + "/../web/" + f, "utf8").split("\n").some(l => l.trim().startsWith("key_" + a + ":"))).length;
    assert(n === langs.length, "key_" + a + " in all locales (" + n + "/" + langs.length + ")");
  }
  assert(appSrc.includes("function histMsg") && appSrc.includes('t("hist_edit"') && appSrc.includes('t("hist_baseline"'), "commit messages localized");
  assert(/histMsg\(c\.message\)/.test(appSrc), "history uses histMsg");
  assert(!/}\s*,\s*"diff"\)/.test(appSrc) && /}\s*,\s*t\("diff"\)\)/.test(appSrc), "diff button label via t()");
// syntax error keys: syn_* from the backend
  for (const c of ["tab_indent","mapping_in_value","expected_key","bad_flow","duplicate_key","bad_json_token","eof","other"]) {
    assert(langsSrc.includes("syn_" + c + ":"), "syntax key syn_" + c);
  }
}


// --- 26b. YAML block scalar highlighting: all lines of the block, not just the first ---
{
// a block above left its own querySelector — for #editor it replaces curTa
  const _q0 = global.document.querySelector;
  global.document.querySelector = (sel) => sel === "#editor" ? curTa : (["#highlight", "#gutter"].includes(sel) ? (byId[sel] = byId[sel] || node()) : _q0(sel));
  const hl = (path, text) => {
    curTa = mkTa(text, 0);
    const tab = newTab(path, text);
    S.tabs = [tab]; S.active = 0;
    rebuildShow(tab);
    M.paintHighlight();
    return document.querySelector("#highlight").innerHTML.split("\n");
  };
  const lit = (line) => line.includes('tok-s');

// literal | — all three content lines in tok-s
  let L = hl("x.yaml", "a: |\n  one\n  two\n  three\nb: 1\n");
  assert(lit(L[1]) && lit(L[2]) && lit(L[3]), "yaml block literal: all content lines highlighted: " + JSON.stringify(L));
// block ends at a line with a smaller indent
  assert(!lit(L[4]) && L[4].includes('tok-k'), "yaml block ends at key: " + JSON.stringify(L[4]));
// folded >- with content indented by 4
  L = hl("x.yaml", "a: >-\n    one\n    two\nb: 1\n");
  assert(lit(L[1]) && lit(L[2]) && !lit(L[3]), "yaml folded block: " + JSON.stringify(L));
// block scalar in a list item
  L = hl("x.yaml", "- |\n  one\n  two\n- x\n");
  assert(lit(L[1]) && lit(L[2]) && !lit(L[3]), "yaml block in list item: " + JSON.stringify(L));
// a blank line inside the block does not break highlighting
  L = hl("x.yaml", "a: |\n  one\n\n  two\nb: 1\n");
  assert(lit(L[1]) && lit(L[3]) && !lit(L[4]), "yaml block with blank line: " + JSON.stringify(L));
// "|" inside a value does not open a block
  L = hl("x.yaml", "cmd: echo a | b\nc: 2\n");
  assert(!lit(L[1]) && L[1].includes('tok-k'), "pipe inside value is not a block: " + JSON.stringify(L));
// and "key: |x" is not a block either
  L = hl("x.yaml", "k: |x\nnext: 1\n");
  assert(!lit(L[1]) && L[1].includes('tok-k'), "key: |x is not a block: " + JSON.stringify(L));
// quoted multiline scalar (real automations.yaml, message)
  L = hl("automations.yaml", "      - action: x\n        data:\n          message: 'Zigbee2MQTT не видит координатор (host,\n            192.168.10.60) дольше 2 минут. Проверить:\n            консоль http://host/ и журнал.'\n        next: 1\n");
  assert(lit(L[3]) && lit(L[4]) && !lit(L[5]), "quoted multiline scalar: " + JSON.stringify(L.slice(2, 6)));
// plain multiline scalar without quotes (real description)
  L = hl("automations.yaml", "  description: Тревога в Telegram через релей, если мост теряет координатор\n    (и отбой при восстановлении)\n  triggers:\n");
  assert(lit(L[0]) && lit(L[1]) && !lit(L[2]), "plain multiline scalar: " + JSON.stringify(L.slice(0, 3)));
// the next list item at the same indent is not a continuation
  L = hl("automations.yaml", "  description: not wrapped\n  - item\n");
  assert(!lit(L[1]) && L[1].includes("tok-p"), "list item on key indent is not a continuation: " + JSON.stringify(L[1]));
// a nested key with a larger indent is a regular key line, not a continuation
  L = hl("automations.yaml", "  data:\n    title: x\n  mode: single\n");
  assert(L[1].includes("tok-k") && L[2].includes("tok-k"), "nested keys are keys: " + JSON.stringify(L.slice(1, 3)));
// a key inside a list item ("- trigger: time") is a key too, with the dash as the marker
  L = hl("automations.yaml", "triggers:\n  - trigger: time\n    - platform: state\n");
  assert(L[1].includes("tok-k") && L[1].includes(">trigger<") && L[1].includes("tok-p"), "key after dash is a key: " + JSON.stringify(L[1]));
  assert(L[2].includes("tok-k") && L[2].includes(">platform<"), "deeper key after dash is a key: " + JSON.stringify(L[2]));
// python triple quotes still work (regression)
  L = hl("x.py", 'x = """\none\ntwo\n"""\ny = 1\n');
  assert(lit(L[1]) && lit(L[2]) && lit(L[3]) && !lit(L[4]), "py triple quotes intact: " + JSON.stringify(L));
  global.document.querySelector = _q0;
}

// --- 27. removeTabAt: closing a tab left of the active one does not switch to another file ---
{
  S.tabs = [newTab("a.yaml", "a: 1\n"), newTab("b.yaml", "b: 1\n"), newTab("c.yaml", "c: 1\n")];
  S.active = 1; // b is active
  removeTabAt(0); // close a (to the left)
  assert(S.active === 0 && S.tabs[S.active].path === "b.yaml", "close left of active keeps same file: " + S.active + " " + (S.tabs[S.active]||{}).path);
// closing the active tab — the next one becomes active
  S.tabs = [newTab("a.yaml", ""), newTab("b.yaml", ""), newTab("c.yaml", "")]; S.active = 1;
  removeTabAt(1);
  assert(S.tabs[S.active].path === "c.yaml", "close active picks next: " + S.tabs[S.active].path);
// closing the last tab — the previous one becomes active
  S.tabs = [newTab("a.yaml", ""), newTab("b.yaml", "")]; S.active = 1;
  removeTabAt(1);
  assert(S.tabs[S.active].path === "a.yaml", "close last picks prev: " + S.tabs[S.active].path);
// closed the only tab
  S.tabs = [newTab("a.yaml", "")]; S.active = 0;
  removeTabAt(0);
  assert(S.active === -1 && S.tabs.length === 0, "close only: active=" + S.active);
}

// --- 28. saveActive: text typed during POST is not marked as saved ---
{
  S.tabs = [newTab("race.yaml", "a: 1\n")]; S.active = 0;
  const tab = S.tabs[0];
  tab.text = "a: 1\nb: 2\n"; // "typed" before saving
  rebuildShow(tab);
  curTa = mkTa(tab.text, 0);
  let release;
  global.fetch = (url, opts) => {
    if (String(url).includes("api/file") && (opts && opts.method) === "POST") {
// while the request is in flight — another line was typed
      tab.text = "a: 1\nb: 2\nc: 3\n";
      return new Promise(res => { release = () => res({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, committed: true }) }); });
    }
    if (String(url).includes("api/syntax")) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ errors: [] }) });
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ path: "race.yaml", text: "x" }) });
  };
  global.document.querySelector = (sel) => sel === "#editor" ? curTa : (["#status", "#tabs", "#errbox", "#highlight", "#gutter"].includes(sel) ? (byId[sel] = byId[sel] || node()) : _origQ(sel));
  const p = M.saveActive();
  setTimeout(() => { if (release) release(); }, 30);
// wait for the promise to finish
  const wait = () => new Promise(r => setTimeout(r, 5));
  M.saveActive; // no-op
// check synchronously after waiting at the end of the block (see async tail below)
  global.__racePromise = p.then(() => {
    assert(tab.saved === "a: 1\nb: 2\n", "saved equals sent text, not later edits: " + JSON.stringify(tab.saved));
    assert(tab.text === "a: 1\nb: 2\nc: 3\n", "later edits kept in text");
    assert(tab.text !== tab.saved, "tab stays dirty");
  });
}

// --- 29. backend tests do not depend on live git: sanity check for the new tests ---
{
  const gitSrc = fs.readFileSync(__dirname + "/../src/git.rs", "utf8");
  assert(gitSrc.includes("commit_paths") && gitSrc.includes("dot_files_excluded_from_repo"), "git commit_paths tests present");
  const fsSrc = fs.readFileSync(__dirname + "/../src/fs.rs", "utf8");
  assert(fsSrc.includes("symlink_to_excluded_is_denied") && fsSrc.includes("write_keeps_file_mode"), "fs symlink/permissions tests present");
  const mainSrc = fs.readFileSync(__dirname + "/../src/main.rs", "utf8");
  assert(mainSrc.includes("DefaultBodyLimit") && mainSrc.includes("spawn_blocking"), "main: body limit + spawn_blocking");
  const synSrc = fs.readFileSync(__dirname + "/../src/syntax.rs", "utf8");
  assert(synSrc.includes("duplicate_keys_and_multidoc_allowed_like_ha"), "syntax duplicate/multidoc test present");
}

// --- 35b. matchLang: browser tag → locale code (region, case, Chinese, Portuguese) ---
{
  assert(matchLang("ru") === "ru" && matchLang("en") === "en", "matchLang exact");
  assert(matchLang("de-AT") === "de" && matchLang("fr-CA") === "fr", "matchLang region → base");
  assert(matchLang("pt-BR") === "pt-BR" && matchLang("pt-br") === "pt-BR" && matchLang("pt-PT") === "pt", "matchLang pt variants");
  assert(matchLang("zh-CN") === "zh-Hans" && matchLang("zh-Hans") === "zh-Hans", "matchLang zh-Hans");
  assert(matchLang("zh-TW") === "zh-Hant" && matchLang("zh-HK") === "zh-Hant" && matchLang("zh-Hant") === "zh-Hant", "matchLang zh-Hant");
  assert(matchLang("xx") === "" && matchLang("") === "" && matchLang(null) === "", "matchLang unknown → empty");
}

// --- 49e. Secret picker: key names from the stat answer, never values; filter and empty state ---
{
  const _q = global.document.querySelector;
  global.document.querySelector = (sel) => sel === "#editor" ? curTa : (["#ac", "#acList", "#acThumb", "#acHThumb", "#codeArea"].includes(sel) ? (byId[sel] = byId[sel] || node()) : _q(sel));
  const prevFetch = global.fetch;
  let asked = null;
  global.fetch = (url, opts) => {
    if (String(url).includes("api/stat")) {
      asked = JSON.parse(opts.body);
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ paths: {}, secretKeys: { "secrets.yaml": ["mqtt_pass", "api_key"] } }) });
    }
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) });
  };
  S.secretKeys = {};
  // no keys cached yet: asks the server for the names, returns nothing for now
  const first = M.pickRows("secret", "");
  assert(asked && asked.secrets && asked.secrets[0] === "secrets.yaml", "asks for the secret key names: " + JSON.stringify(asked));
  assert(first.length === 0, "no rows before the names arrive: " + JSON.stringify(first));
  // rows come back after the answer
  S.secretKeys = { "secrets.yaml": ["mqtt_pass", "api_key"] };
  const all = M.pickRows("secret", "");
  assert(all.map(r => r.text).join(",") === "mqtt_pass,api_key", "every key is a row: " + JSON.stringify(all));
  const filt = M.pickRows("secret", "api");
  assert(filt.length === 1 && filt[0].text === "api_key", "typed prefix filters: " + JSON.stringify(filt));
  const none = M.pickRows("secret", "zzz");
  assert(none.length === 1 && none[0].placeholder && !none[0].text.includes("zzz"), "no match is a placeholder row: " + JSON.stringify(none));
  // a named secrets file is asked for by its own name
  asked = null;
  S.secretKeys = { "secret.other": ["k"] };
  const named = M.pickRows("secret.other", "");
  assert(asked === null, "a known secrets file is not asked again");
  assert(named.length === 1 && named[0].text === "k", "rows come from the named file: " + JSON.stringify(named));
  global.fetch = prevFetch;
  global.document.querySelector = _q;
}

// --- 49f. Problems walk (nextCheckError): the open tab first, then config-check entries ---
{
  const _q = global.document.querySelector;
  global.document.querySelector = (sel) => sel === "#editor" ? curTa : (["#highlight", "#gutter", "#errbox", "#status", "#codeArea", "#docH", "#docV"].includes(sel) ? (byId[sel] = byId[sel] || node()) : _q(sel));
  const tab = newTab("x.yaml", "a: 1\nb: 2\nc: 3\nd: 4\n");
  tab.errors = [{ line: 2, column: 1, code: "tab_indent", message: "tab" }];
  S.tabs = [tab]; S.active = 0; rebuildShow(tab);
  curTa = mkTa(tab.text, 0);
  S.haCheck = { result: "invalid", errors: "Invalid config for 'a' at packages/y.yaml, line 3: bad\nInvalid config for 'b' at x.yaml, line 4: bad", warnings: "" };
  const list = M.problemList();
  assert(list.some(p => p.file === "x.yaml" && p.line === 2) && list.some(p => p.file === "x.yaml" && p.line === 4) && list.some(p => p.file === "packages/y.yaml" && p.line === 3), "problems from both sources: " + JSON.stringify(list));
  // forward from the top: the open file's own line 2 comes before anything else
  M.nextCheckError(1);
  const lineOf = (ta) => ta.value.slice(0, ta.selectionStart).split("\n").length;
  assert(lineOf(curTa) === 2, "next goes to the open tab's error first: line " + lineOf(curTa));
  M.nextCheckError(1);
  assert(lineOf(curTa) === 4, "then the next problem in the same file: line " + lineOf(curTa));
  // warnings are in the same list
  S.haCheck = { result: "valid", errors: "", warnings: "Unknown key 'foo' at x.yaml, line 3" };
  const w = M.checkWarnings();
  assert(w.length === 1 && w[0].file === "x.yaml" && w[0].line === 3, "warning parsed with its place: " + JSON.stringify(w));
  assert(M.problemList().some(p => p.file === "x.yaml" && p.line === 3), "a config-check warning is a problem too");
  // a check text with no place is one entry with no file
  S.haCheck = { result: "invalid", errors: "Duplicate key 'a'\nsecond line", warnings: "" };
  const np = M.checkErrors();
  assert(np.length === 1 && np[0].file === "" && np[0].line === 0, "no-place message stays one entry: " + JSON.stringify(np));
  S.haCheck = null;
  global.document.querySelector = _q;
}

// --- 49g. lineRange: the lines touched by a selection (start/end inclusive, clamped) ---
{
  const v = "a\nb\nc\nd";
  assert(M.lineRange(v, 0, 0).start === 0 && M.lineRange(v, 0, 0).end === 0, "a caret in line 0 touches one line");
  assert(M.lineRange(v, 2, 5).start === 1 && M.lineRange(v, 2, 5).end === 2, "a selection over 2..5 covers lines 1-2");
  assert(M.lineRange(v, 6, 1000).end === 3, "an end past the text clamps to the last line");
  assert(M.lineRange(v, 0, 6).lines.length === 4, "the line list comes back whole");
}

// --- 49h. switchTab: wraps around the open tabs and keeps the caret bookkeeping ---
{
  S.tabs = [newTab("a.yaml", "a: 1\n"), newTab("b.yaml", "b: 2\n"), newTab("c.yaml", "c: 3\n")];
  S.active = 0; rebuildShow(S.tabs[0]); curTa = mkTa("a: 1\n", 0);
  M.switchTab(1);
  assert(S.active === 1 && S.tabs[S.active].path === "b.yaml", "next tab: " + S.active);
  M.switchTab(-1);
  assert(S.active === 0, "previous tab back to 0: " + S.active);
  M.switchTab(-1);
  assert(S.active === 2, "previous from the first wraps to the last: " + S.active);
  M.switchTab(1);
  assert(S.active === 0, "next from the last wraps to the first: " + S.active);
  // one tab: switching does nothing
  S.tabs = [newTab("a.yaml", "a: 1\n")]; S.active = 0;
  M.switchTab(1);
  assert(S.active === 0, "a single tab does not switch");
}

// --- 49i. runAction: every keymap action has a handler and the common ones do what they say ---
{
  const appSrc = fs.readFileSync(__dirname + "/../web/app.js", "utf8");
  const acts = new Function("return " + appSrc.match(/const KEY_ACTIONS = (\[[\s\S]*?\]);/)[1])();
  const handled = [...appSrc.matchAll(/case "([a-zA-Z]+)":/g)].map(m => m[1]);
  for (const a of acts) assert(handled.includes(a), "runAction handles " + a);
  // "delLine" goes through editCommand and really deletes the line under the caret
  const _q = global.document.querySelector;
  global.document.querySelector = (sel) => sel === "#editor" ? curTa : (["#highlight", "#gutter", "#errbox", "#status"].includes(sel) ? (byId[sel] = byId[sel] || node()) : _q(sel));
  S.tabs = [newTab("d.yaml", "a: 1\nb: 2\nc: 3\n")]; S.active = 0; rebuildShow(S.tabs[0]);
  curTa = mkTa("a: 1\nb: 2\nc: 3\n", 1);
  M.runAction("delLine");
  assert(S.tabs[0].text === "b: 2\nc: 3\n", "runAction(delLine) removed the line: " + JSON.stringify(S.tabs[0].text));
  assert(curTa.value === "b: 2\nc: 3\n", "the textarea follows: " + JSON.stringify(curTa.value));
  global.document.querySelector = _q;
}

// --- 35c. Error-code contract: every backend ApiError code has err_<code> in every locale ---
{
  const backend = ["src/fs.rs", "src/main.rs", "src/git.rs", "src/ha.rs", "src/syntax.rs", "src/workspace.rs", "src/schema.rs"]
    .map(f => fs.readFileSync(__dirname + "/../" + f, "utf8")).join("\n");
  const codes = new Set();
  for (const m of backend.matchAll(/ApiError::(?:new|with)\(\s*"([a-z_]+)"/g)) codes.add(m[1]);
  for (const m of backend.matchAll(/"code":\s*"([a-z_]+)"/g)) codes.add(m[1]);
  assert(codes.size >= 14, "codes found in the backend: " + codes.size);
  const STR = i18nStrAll;
  for (const c of codes) {
    assert(STR.en["err_" + c] !== undefined, "err_" + c + " exists in en");
    for (const l of Object.keys(STR)) {
      assert(typeof STR[l]["err_" + c] === "string" && STR[l]["err_" + c].trim(), "err_" + c + " in " + l);
    }
  }
  // the same for the syntax codes the backend classifies
  const synSrc = fs.readFileSync(__dirname + "/../src/syntax.rs", "utf8");
  const synCodes = new Set([...synSrc.matchAll(/return\s+"([a-z_]+)"/g)].map(m => m[1]));
  // the catch-all "other" is what a message without a guess maps to
  for (const c of synCodes) assert(STR.en["syn_" + c] !== undefined, "syn_" + c + " exists in en");
  assert(typeof STR.en["syn_other"] === "string", "syn_other exists");
  // a code with no translation would be shown raw: api() falls back to err_other, never the bare key
  const appSrc = fs.readFileSync(__dirname + "/../web/app.js", "utf8");
  assert(appSrc.includes('t("err_" + code) || t("err_other")'), "api() falls back to err_other");
}

// --- 35d. A rejected request shows the translated error, not the code ---
const __errorUiTest = async () => {
  const _q = global.document.querySelector;
  const seen = [];
  const _ct = global.document.createTextNode;
  global.document.createTextNode = (v) => { seen.push(String(v)); return _ct(v); };
  global.document.querySelector = (sel) => sel === "#editor" ? curTa : (sel === "#tree" ? (byId[sel] = byId[sel] || node()) : _q(sel));
  const prevFetch = global.fetch;
  let sent = null;
  global.fetch = (url, opts) => {
    if (String(url).includes("api/file")) {
      sent = opts && opts.body ? JSON.parse(opts.body) : null;
      return Promise.resolve({ ok: false, status: 409, json: () => Promise.resolve({ code: "exists" }) });
    }
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ errors: [] }) });
  };
  S.tabs = [newTab("x.yaml", "a: 1\n")]; S.active = 0; rebuildShow(S.tabs[0]);
  curTa = mkTa("a: 1\n", 0);
  try { await M.saveActive(); } catch (_) {}
  const text = seen.join(" | ");
  const wanted = [i18nStrAll.en.err_exists, i18nStrAll.ru.err_exists, i18nStrAll.de.err_exists];
  assert(wanted.some(w => text.includes(w)), "a 409 shows the translated message: " + text.slice(0, 160));
  assert(!/err_exists/.test(text), "the raw code is not shown");
  global.document.createTextNode = _ct;
  global.document.querySelector = _q;
  global.fetch = prevFetch;
};

// --- 36. No browser alert/confirm/prompt (FR-028) and full ru/en key parity (FR-013) ---
{
  const appSrc = fs.readFileSync(__dirname + "/../web/app.js", "utf8");
  const code = appSrc.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map(l => l.replace(/(^|[^:"'])\/\/.*$/, "$1")).join("\n");
  assert(!/(^|[^.\w])(alert|confirm|prompt)\(/.test(code), "no native alert/confirm/prompt in app.js");
  const STR = i18nStrAll;
  const names = Object.keys(STR);
  assert(names.length >= 23, "locales parsed: " + names.length);
  const ru = Object.keys(STR.ru), en = Object.keys(STR.en);
  assert(ru.length > 50 && ru.length === en.length, "ru/en key counts: " + ru.length + "/" + en.length);
  for (const l of names) {
    const ks = Object.keys(STR[l]);
    assert(ks.length === en.length && en.every(k => ks.includes(k)), "keys parity " + l + ": " + ks.length);
    assert(en.every(k => typeof STR[l][k] === "string" && STR[l][k].trim()), "non-empty " + l);
// placeholders and newlines — same as in en
    for (const k of en) {
      const ph = (s) => (s.match(/\{[a-z]+\}/g) || []).sort().join(",");
      assert(ph(STR[l][k]) === ph(STR.en[k]), "placeholders " + l + " " + k);
      assert((STR[l][k].match(/\n/g) || []).length === (STR.en[k].match(/\n/g) || []).length, "newlines " + l + " " + k);
    }
  }
  assert(!/[А-Яа-яЁё]/.test(code), "no hardcoded Russian strings in app.js outside comments");
}

// --- 39. Several syntax errors: every error line is marked in the editor ---
{
  const _q = global.document.querySelector;
  global.document.querySelector = (sel) => sel === "#editor" ? curTa : (["#highlight", "#gutter", "#errbox", "#status"].includes(sel) ? (byId[sel] = byId[sel] || node()) : _q(sel));
  const text = "a: 1\n\tb: 2\nc: 3\n\td: 4\n";
  curTa = mkTa(text, 0);
  const tab = newTab("x.yaml", text);
  tab.errors = [{ line: 2, column: 1, code: "tab_indent", message: "tab" }, { line: 4, column: 1, code: "tab_indent", message: "tab" }];
  S.tabs = [tab]; S.active = 0;
  rebuildShow(tab);
  M.paintHighlight();
  const html = document.querySelector("#highlight").innerHTML;
  const marked = (html.match(/class="errline"/g) || []).length;
  assert(marked === 2, "both error lines highlighted: " + marked);
  M.renderStatus();
  assert(S.tabs[0].errors.length === 2, "both errors kept on the tab");
  global.document.querySelector = _q;
}

// --- Workspace: caret memory (server-side, per user) ---
{
  // a tab remembers its caret: line and column are taken from the textarea
  const tab = newTab("packages/a.yaml", "a: 1\nb: 2\nc: 3\n");
  S.tabs = [tab]; S.active = 0;
  curTa = mkTa(tab.text, 12); // start of "c: 3" line (a: 1\nb: 2\n = 10 chars + 2)
  M.noteCaret();
  assert(tab.line === 3 && tab.col === 2, "noteCaret line/col: " + tab.line + ":" + tab.col);
  // a new tab with a remembered place starts with that line/col and restores it
  S.wsPlaces = { "packages/a.yaml": { line: 2, col: 1, scroll: 30 } };
  const t2 = M.newTab("packages/a.yaml", "a: 1\nb: 2\nc: 3\n");
  assert(t2.line === 2 && t2.col === 1 && t2.scroll === 30, "newTab picks the place: " + JSON.stringify([t2.line, t2.col, t2.scroll]));
  // restoreCaret puts the caret at that line/column of the textarea's current text
  S.tabs = [t2]; S.active = 0;
  curTa = mkTa(t2.text, 0);
  M.restoreCaret(t2);
  assert(curTa.selectionStart === 6, "restoreCaret offset: " + curTa.selectionStart); // line 2 starts at 5, +1 col
  // a file without a remembered place starts at the top
  const t3 = M.newTab("packages/other.yaml", "x: 1\n");
  assert(t3.line === 1 && t3.col === 0 && t3.scroll === 0, "no place: " + JSON.stringify([t3.line, t3.col, t3.scroll]));
  // persistOpen keeps the place in the localStorage fallback too
  S.tabs = [tab]; S.active = 0; tab.line = 3; tab.col = 2; tab.scroll = 10;
  M.persistOpen();
  const saved = JSON.parse(localStorage.getItem("facilis.open"));
  assert(saved.places["packages/a.yaml"].line === 3 && saved.active === "packages/a.yaml", "persistOpen places: " + localStorage.getItem("facilis.open"));
  // scrolling away from the caret saves the scroll offset (the caret itself did not move)
  S.tabs = [Object.assign(newTab("s.yaml", "a: 1\nb: 2\n"), { line: 1, col: 0, scroll: 0 })]; S.active = 0;
  curTa = mkTa("a: 1\nb: 2\n", 0);
  curTa.scrollTop = 400;
  M.noteScroll();
  assert(S.tabs[0].scroll === 400, "noteScroll keeps the offset: " + S.tabs[0].scroll);
  M.persistOpen();
  const sv = JSON.parse(localStorage.getItem("facilis.open"));
  assert(sv.places["s.yaml"].scroll === 400, "scroll saved for the tab: " + JSON.stringify(sv.places));
  // restoreCaret clamps a line past the end of the file
  curTa = mkTa("only one line", 0);
  const t4 = Object.assign(M.newTab("z.yaml", "only one line"), { line: 99, col: 5 });
  M.restoreCaret(t4);
  assert(curTa.selectionStart === 5, "clamped restore: " + curTa.selectionStart);
}

// --- Keymaps: profiles (VS Code default, IDEA) and a custom set ---
{
  const ev = (o) => Object.assign({ ctrlKey:false, shiftKey:false, altKey:false, metaKey:false, key:"", code:"" }, o);
  // keyId: modifiers in a fixed order, physical code (works in the Russian layout)
  assert(M.keyId(ev({ ctrlKey:true, code:"KeyS", key:"ы" })) === "ctrl+s", "keyId ctrl+s: " + M.keyId(ev({ ctrlKey:true, code:"KeyS" })));
  assert(M.keyId(ev({ ctrlKey:true, shiftKey:true, code:"KeyP" })) === "ctrl+shift+p", "keyId ctrl+shift+p");
  assert(M.keyId(ev({ altKey:true, code:"ArrowRight" })) === "alt+arrowright", "keyId alt+right");
  assert(M.keyId(ev({ code:"F8" })) === "f8", "keyId f8");
  // default profile is VS Code
  localStorage.setItem("facilis.keymap", "");
  assert(M.actionForKey(ev({ ctrlKey:true, code:"KeyS" })) === "save", "vscode ctrl+s = save");
  assert(M.actionForKey(ev({ ctrlKey:true, code:"KeyY" })) === "redo", "vscode ctrl+y = redo");
  assert(M.actionForKey(ev({ code:"F8" })) === "nextError", "vscode F8 = next error");
  assert(M.actionForKey(ev({ ctrlKey:true, code:"PageDown" })) === "nextTab", "vscode ctrl+pagedown = next tab");
  assert(M.actionForKey(ev({ ctrlKey:true, shiftKey:true, code:"KeyP" })) === "showShortcuts", "vscode ctrl+shift+p = shortcuts");
  // IDEA profile: F2 next error, Shift+F2 previous, Alt+arrows tabs, Ctrl+Shift+Z redo
  localStorage.setItem("facilis.keymap", "idea");
  assert(M.actionForKey(ev({ code:"F2" })) === "nextError", "idea F2 = next error");
  assert(M.actionForKey(ev({ shiftKey:true, code:"F2" })) === "prevError", "idea shift+F2 = prev error");
  assert(M.actionForKey(ev({ altKey:true, code:"ArrowRight" })) === "nextTab", "idea alt+right = next tab");
  assert(M.actionForKey(ev({ altKey:true, code:"ArrowLeft" })) === "prevTab", "idea alt+left = prev tab");
  assert(M.actionForKey(ev({ ctrlKey:true, shiftKey:true, code:"KeyZ" })) === "redo", "idea ctrl+shift+z = redo");
  assert(M.actionForKey(ev({ ctrlKey:true, code:"KeyY" })) === "delLine", "idea ctrl+y deletes the line, not redo");
  assert(M.actionForKey(ev({ ctrlKey:true, code:"Slash" })) === "toggleComment", "idea ctrl+slash = comment");
  assert(M.actionForKey(ev({ ctrlKey:true, altKey:true, code:"KeyL" })) === "format", "idea ctrl+alt+l = format");
  // Ctrl+W cannot be intercepted (the browser closes the window), so close-tab is Alt+W
  for (const set of ["vscode", "idea"]) {
    localStorage.setItem("facilis.keymap", set);
    assert(M.keymap().closeTab === "alt+w", set + " closeTab is alt+w, not ctrl+w: " + M.keymap().closeTab);
  }
  localStorage.setItem("facilis.keymap", "vscode");
  assert(M.actionForKey(ev({ ctrlKey:true, code:"KeyW" })) === null, "ctrl+w is not bound");
  assert(M.actionForKey(ev({ altKey:true, code:"KeyW" })) === "closeTab", "alt+w closes the tab");
  // custom: first switch loads the whole default list, so every action has a key
  localStorage.setItem("facilis.keymap", "vscode");
  localStorage.setItem("facilis.keys", "");
  M.setKeymap("custom");
  const custom = JSON.parse(localStorage.getItem("facilis.keys"));
  for (const a of M.KEY_ACTIONS) assert(typeof custom[a] === "string" && custom[a].length > 0, "custom starts from the full default list: " + a);
  // rebind one action: the others keep their keys
  custom.save = "ctrl+alt+e";
  localStorage.setItem("facilis.keys", JSON.stringify(custom));
  assert(M.actionForKey(ev({ ctrlKey:true, altKey:true, code:"KeyE" })) === "save", "custom rebind");
  assert(M.actionForKey(ev({ ctrlKey:true, code:"KeyS" })) === null, "custom old key is gone");
  assert(M.actionForKey(ev({ ctrlKey:true, code:"KeyF" })) === "find", "custom untouched key stays");
  // pretty keys for the list
  assert(M.prettyKey("ctrl+shift+p") === "Ctrl+Shift+P", "prettyKey ctrl+shift+p: " + M.prettyKey("ctrl+shift+p"));
  assert(M.prettyKey("ctrl+space") === "Ctrl+Space", "prettyKey space");
  assert(M.prettyKey("alt+arrowright") === "Alt+→", "prettyKey arrow");
  assert(M.prettyKey("f8") === "F8", "prettyKey f8");
  // back to the default profile
  localStorage.setItem("facilis.keymap", "vscode");
}

// --- Editing commands (6b): delete/duplicate line, toggle comment, format ---
{
  const v = "a: 1\nb: 2\nc: 3";
  // caret on line 2 (offset 6) with no selection: one line goes, the rest join without a blank
  assert(M.delLine(v, 6, 6).text === "a: 1\nc: 3", "delLine one: " + JSON.stringify(M.delLine(v, 6, 6).text));
  assert(M.delLine(v, 6, 6).a === 6, "delLine keeps the caret at the same column");
  // last line goes: the text ends without a dangling newline
  assert(M.delLine(v, 11, 11).text === "a: 1\nb: 2", "delLine last: " + JSON.stringify(M.delLine(v, 11, 11).text));
  // a selection over two lines deletes both
  assert(M.delLine(v, 1, 8).text === "c: 3", "delLine range: " + JSON.stringify(M.delLine(v, 1, 8).text));
  // duplicate repeats the line below and puts the caret on the copy at the same column
  const dup = M.dupLine(v, 8, 8);
  assert(dup.text === "a: 1\nb: 2\nb: 2\nc: 3", "dupLine: " + JSON.stringify(dup.text));
  assert(dup.a === 13, "dupLine caret: " + dup.a);
  // a block of two lines duplicates as a block
  assert(M.dupLine(v, 0, 8).text === "a: 1\nb: 2\na: 1\nb: 2\nc: 3", "dupLine block");
  // comments: add to every non-empty line of the block, back on a second press
  const c1 = M.toggleComment("a: 1\n\n  b: 2\n", 0, 11, "yaml");
  assert(c1.text === "# a: 1\n\n  # b: 2\n", "toggleComment on: " + JSON.stringify(c1.text));
  assert(M.toggleComment(c1.text, 0, c1.text.length, "yaml").text === "a: 1\n\n  b: 2\n", "toggleComment off");
  assert(M.toggleComment("a: 1\n", 0, 4, "json") === null, "json has no comments");
  // format: JSON is re-indented and re-ordered only by key order; broken JSON is left alone
  assert(M.formatDoc('{"b":1,"a":[1,2]}', "json") === '{\n  "b": 1,\n  "a": [\n    1,\n    2\n  ]\n}\n', "formatDoc json");
  assert(M.formatDoc("{oops", "json") === null, "broken json is not formatted");
  const y = M.formatDoc("a: 1   \nb: 2\t\n", "yaml");
  assert(y === "a: 1\nb: 2\n", "formatDoc yaml trims trailing blanks: " + JSON.stringify(y));
}

// --- Ctrl+click to the source: the reference under the caret column ---
{
  const at = (s, sub) => s.indexOf(sub) + 1;
  const line = "  password: !secret mqtt_pass";
  const sec = M.refToken(line, at(line, "mqtt"));
  assert(sec.kind === "secret" && sec.value === "mqtt_pass" && sec.start === at(line, "mqtt") - 1 && sec.end === at(line, "mqtt") - 1 + 9,
    "secret token: " + JSON.stringify(sec));
  assert(M.refToken(line, at(line, "password")) === null, "no token outside the value");
  const inc = "sensors: !include packages/sensors.yaml";
  assert(M.refToken(inc, at(inc, "packages")).kind === "include" && M.refToken(inc, at(inc, "packages")).value === "packages/sensors.yaml", "include token");
  assert(M.refToken(inc, at(inc, "sensors")) === null, "include key is not a reference");
  const dir = "packages: !include_dir_named my_pkgs";
  assert(M.refToken(dir, at(dir, "my_pkgs")).kind === "dir" && M.refToken(dir, at(dir, "my_pkgs")).value === "my_pkgs", "dir token");
  const fn = "  filename: /config/www/pic.png";
  assert(M.refToken(fn, at(fn, "/config")).kind === "file" && M.refToken(fn, at(fn, "/config")).value === "/config/www/pic.png", "filename token");
  assert(M.refToken("name: hello", at("name: hello", "hello")) === null, "plain line has no reference");
  // the Ctrl+hover tip is a translated string and a hover element exists
  assert(appSrc.includes('id: "tip"') && appSrc.includes('"ref_tip"'), "tooltip element and label");
  assert(appSrc.includes('ref.kind === "dir" ? "ref_tip_dir" : "ref_tip"'), "include_dir gets its own tooltip");
  assert(/tip\.style\.left = Math\.max\(0, Math\.min\(x, area\.width - tip\.offsetWidth - 4\)\)/.test(appSrc), "tooltip stays inside the area");
  // Zigbee2MQTT writes '!secret.yaml key' in quotes: the tag names the file, quotes are skipped
  const z2m = "  password: '!secret.yaml mqtt_password'";
  const zr = M.refToken(z2m, at(z2m, "mqtt_password"));
  assert(zr && zr.kind === "secret" && zr.value === "mqtt_password" && zr.file === "secret.yaml", "secret with a file: " + JSON.stringify(zr));
  assert(zr.start === at(z2m, "mqtt_password") - 1 && zr.end === at(z2m, "mqtt_password") - 1 + 13, "secret file bounds: " + JSON.stringify(zr));
  assert(M.refToken("  password: '!secret.yaml mqtt_password'", at(z2m, "secret.yaml")) === null, "the tag itself is not the reference");
  const zk = "  network_key: '!secret.yaml network_key'";
  assert(M.refToken(zk, zk.lastIndexOf("network_key") + 2).file === "secret.yaml", "second form, same file");
  const zabs = "  password: '!/config/secrets.yaml mqtt_password'";
  const za = M.refToken(zabs, at(zabs, "mqtt_password"));
  assert(za && za.value === "mqtt_password" && za.file === "/config/secrets.yaml", "absolute secret file: " + JSON.stringify(za));
  assert(M.jumpToKeyLine("a: 1\nmqtt_pass: x\nb: 2\n", "mqtt_pass") === 2, "key line found");
  assert(M.jumpToKeyLine("a: 1\n", "nope") === 0, "missing key");
  assert(M.jumpToKeyLine("mqtt: 1\nmqtt_pass: x\n", "mqtt") === 1, "exact key, not a prefix");
}

// --- 42c. A click outside the suggestion list closes it (a click inside picks an item) ---
{
  const box = byId["#ac"] = node();
  box.contains = (t) => t === "inside";
  S.ac.on = true; S.ac.items = ["a"];
  M.acCloseOnOutside({ target: "inside" });
  assert(S.ac.on === true, "a click inside the list keeps it open");
  M.acCloseOnOutside({ target: "elsewhere" });
  assert(S.ac.on === false && S.ac.items.length === 0, "a click outside closes the list");
  // and the listener is wired on the document at boot
  assert(appSrc.includes('document.addEventListener("mousedown", acCloseOnOutside)'), "outside-click listener registered");
  // a row's mousedown must not reach the document: after ".." or a folder click the row is
  // detached by the rebuild, and acCloseOnOutside would close the picker
  assert(/onmousedown: e => \{ e\.preventDefault\(\); e\.stopPropagation\(\); ac\.idx = i; acAccept\(\); \}/.test(appSrc), "row mousedown stops propagation");
  // the hover tip goes away when Ctrl is released or the text scrolls under a still pointer
  assert(appSrc.includes("onwheel: hideRefHover") && /onkeyup: e => \{[^}]*hideRefHover\(\)/.test(appSrc), "tip hidden on wheel and on Ctrl release");
}

// --- 43. Hover tips (6c): entities, services, references, schema keys, problems ---
{
  const tab = newTab("packages/a.yaml",
    "light_kitchen:\n  entity_id: light.kitchen\n  action: light.turn_on\n  password: !secret mqtt_pass\n  sensors: !include packages/sensors.yaml\n  mode: single\nbadline: !include missing.yaml\n");
  S.tabs = [tab]; S.active = 0;
  S.states = { "light.kitchen": { state: "on", name: "Kitchen", unit: null, changed: null } };
  S.serviceDesc = { "light.turn_on": "Turn on one or more lights" };
  S.statPaths = {
    "packages/a.yaml": { exists: true, is_dir: false, size: 100, mtime: 1700000000 },
    "packages/sensors.yaml": { exists: true, is_dir: false, size: 2048, mtime: 1700000000 },
    "missing.yaml": { exists: false, is_dir: false },
  };
  S.secretKeys = { "secrets.yaml": ["mqtt_pass"] };
  const at = (line, sub) => tab.text.split("\n")[line].indexOf(sub) + 1;

  // an entity: its live state as the main line, its name as the detail
  let h = M.hoverInfo(tab, 1, at(1, "light.kitchen"));
  assert(h && h.main === "on" && /Ctrl\+click/.test(h.detail) && /description/.test(h.detail), "entity tip: " + JSON.stringify(h));
  assert(h.card && h.card.title === "Kitchen", "entity card title is the friendly name: " + JSON.stringify(h.card));
  assert(h.span.start === at(1, "light.kitchen") - 1 && h.span.end === h.span.start + "light.kitchen".length, "entity span: " + JSON.stringify(h.span));
  // a service: its description from get_services
  h = M.hoverInfo(tab, 2, at(2, "light.turn_on"));
  assert(h && h.main === "Turn on one or more lights" && /Ctrl\+click/.test(h.detail) && h.card.title === "light.turn_on", "service tip: " + JSON.stringify(h));
  // a secret that exists: key name and file, never a value
  h = M.hoverInfo(tab, 3, at(3, "mqtt_pass"));
  assert(h && /mqtt_pass/.test(h.main) && /secrets\.yaml/.test(h.main) && !/v$/.test(h.main), "secret ok tip: " + JSON.stringify(h));
  // an include that exists: size; a missing one: "not found"
  h = M.hoverInfo(tab, 4, at(4, "packages/sensors.yaml"));
  assert(h && /2\.0 KB/.test(h.main) && h.ref.kind === "include", "include tip: " + JSON.stringify(h));
  h = M.hoverInfo(tab, 6, at(6, "missing.yaml"));
  assert(h && /not found/i.test(h.main) || /не найден/i.test(h.main), "missing include tip: " + JSON.stringify(h));
  // a schema key: the dictionary description, not only while typing
  h = M.hoverInfo(tab, 5, at(5, "mode"));
  assert(h && /Ctrl\+click/.test(h.detail) && h.card.title === "mode" && h.main.length > 5, "schema key tip: " + JSON.stringify(h));
  // a secret that is not in the file
  S.secretKeys = { "secrets.yaml": ["other"] };
  h = M.hoverInfo(tab, 3, at(3, "mqtt_pass"));
  assert(h && /mqtt_pass/.test(h.main) && /secrets\.yaml/.test(h.main) && !/mqtt_pass ·/.test(h.main), "secret missing tip: " + JSON.stringify(h));
  S.secretKeys = { "secrets.yaml": ["mqtt_pass"] };
  // a line with a syntax error shows that error instead of nothing
  tab.errors = [{ line: 7, column: 1, code: "tab_indent", message: "Tab in indentation" }];
  h = M.hoverInfo(tab, 6, 2);
  assert(h && h.main && h.main.length > 3, "error line tip: " + JSON.stringify(h));
  // a line with a dictionary warning shows the key
  tab.errors = [];
  tab.warn = [{ line: 5, column: 1, key: "bogus_key", code: "unknown_key" }];
  h = M.hoverInfo(tab, 4, 2);
  assert(h && h.detail === "bogus_key", "warning line tip: " + JSON.stringify(h));
  tab.warn = [];
  // nothing under the pointer: no tip
  // the full card: an entity carries its title (the friendly name) and the whole body
  h = M.hoverInfo(tab, 1, at(1, "light.kitchen"));
  assert(h.card && h.card.title === "Kitchen" && /light\.kitchen/.test(h.card.body) && /^on/.test(h.card.body), "entity card: " + JSON.stringify(h.card));
  // a schema key card keeps the text the one-line tip had to cut
  h = M.hoverInfo(tab, 5, at(5, "mode"));
  assert(h.card && h.card.title === "mode" && h.card.body.length >= h.main.length, "schema key card: " + JSON.stringify(h.card));
  assert(M.hoverInfo(tab, 0, 0) === null || M.hoverInfo(tab, 0, 0).main !== undefined, "plain key line");
  assert(M.hoverInfo(tab, 99, 0) === null, "line out of range");
  // the word under the pointer: dots and dashes are part of it
  assert(M.wordAt("  x: light.kitchen", 10).word === "light.kitchen", "wordAt dots");
  // every reference in a text is found, several on one line too
  const refs = M.statRefs("a: !include one.yaml\nb: !secret k\nc: !include_dir_list dir1\nd: !secret k2 # c\n");
  assert(refs.length === 4 && refs.some(r => r.kind === "dir" && r.value === "dir1"), "statRefs: " + JSON.stringify(refs));
  // the tip follows a Settings choice: Ctrl only by default, plain hover when switched on
  assert(S.hover === "ctrl" || S.hover === "on", "hover mode default");
  assert(/localStorage\.setItem\("facilis\.hover"/.test(appSrc) && /S\.hover === "on"/.test(appSrc), "hover setting persisted and read");
  assert(appSrc.includes('t("hover_tips")') && appSrc.includes('t("hover_ctrl")') && appSrc.includes('t("hover_on")'), "hover settings labels");
  assert(/held \|\| S\.hover === "on"/.test(appSrc), "plain hover only when switched on");
}

// --- Settings dialog: two tabs, the shortcut list follows the set chosen ---
{
  const src = appSrc;
  assert(src.includes('t("tab_general")') && src.includes('t("tab_shortcuts")'), "settings has the two tab labels");
  assert(/const editable = kmSel\.value === "custom"/.test(src), "presets are read-only, the custom set is editable");
  // Ctrl+click is a gesture: listed in both lists, never a rebindable action
  assert(M.GESTURES.length === 1 && M.GESTURES[0].action === "gotoRef" && M.GESTURES[0].keys === "Ctrl+Click", "gesture listed");
  assert(!M.KEY_ACTIONS.includes("gotoRef"), "a gesture is not a key action");
  assert(/keysBox\.append\(\.\.\.gestureRows\(\)\)/.test(src) && /\.\.\.rows, \.\.\.gestureRows\(\)/.test(src), "gesture in both lists");
}

// --- Problems walk (F8/F2): the open tab's own errors first, then the config check ---
{
  const tab = M.newTab("packages/a.yaml", "a: 1\nb: 2\nc: 3\n");
  tab.errors = [{ line: 2, column: 1, code: "tab_indent", message: "tab" }];
  tab.warn = [{ line: 3, column: 1, key: "bogus", code: "unknown_key", message: "bogus" }];
  S.tabs = [tab]; S.active = 0;
  S.haCheck = { result: "invalid", errors: "Invalid config for 'x' at packages/b.yaml, line 4: bad\n", warnings: null };
  const list = M.problemList();
  assert(list.length === 3, "problemList size: " + JSON.stringify(list));
  assert(list[0].file === "packages/a.yaml" && list[0].line === 2 && list[0].kind === "syntax", "own syntax error first: " + JSON.stringify(list[0]));
  assert(list[1].kind === "warn" && list[1].line === 3, "own dictionary warning second: " + JSON.stringify(list[1]));
  assert(list[2].file === "packages/b.yaml" && list[2].kind === "check", "config check entry third: " + JSON.stringify(list[2]));
  // a syntax error that also shows up in the config check is one entry, not two
  S.haCheck = { result: "invalid", errors: "Invalid config for 'x' at packages/a.yaml, line 2: bad\n", warnings: null };
  const list2 = M.problemList();
  assert(list2.filter(p => p.file === "packages/a.yaml" && p.line === 2).length === 1, "dedupe same place: " + JSON.stringify(list2));
  S.haCheck = null;
  S.tabs = [M.newTab("x.yaml", "a: 1\n")]; S.active = 0;
}

// --- 40. Autocompletion only in YAML: no module for the language means no suggestions ---
{
  const _q = global.document.querySelector;
  global.document.querySelector = (sel) => sel === "#editor" ? curTa : sel === "#ac" ? (byId["#ac"] = byId["#ac"] || node()) : _q(sel);
  S.entities = ["sensor.temp_living"];
  // JSON has no module — entities do not pop up there
  S.tabs = [newTab("x.json", "{\"entity_id\": \"sensor.\"}")]; S.active = 0;
  rebuildShow(S.tabs[0]);
  curTa = mkTa("{\"entity_id\": \"sensor.", 22);
  acUpdate(true);
  assert(S.ac.on === false, "json has no autocompletion");
  // YAML still has it
  S.tabs = [newTab("x.yaml", "entity_id: sensor.")]; S.active = 0;
  rebuildShow(S.tabs[0]);
  curTa = mkTa("entity_id: sensor.", 18);
  acUpdate(true);
  assert(S.ac.on === true && S.ac.items.length === 1, "yaml autocompletion still works");
  S.ac.on = false;
  global.document.querySelector = _q;
}

// --- 41. YAML keys from the Home Assistant schema: block context decides the key list ---
{
  const _q = global.document.querySelector;
  global.document.querySelector = (sel) => sel === "#editor" ? curTa : sel === "#ac" ? (byId["#ac"] = byId["#ac"] || node()) : _q(sel);
  S.entities = ["sensor.temp_living"];
  const at = (text) => { S.tabs = [newTab("a.yaml", text)]; S.active = 0; rebuildShow(S.tabs[0]); curTa = mkTa(text, text.length); acUpdate(true); return S.ac.items || []; };
  // "- trigger: state" -> keys of the state trigger (typed "e")
  let items = at("triggers:\n  - trigger: state\n    e");
  assert(items.includes("entity_id") && items.includes("enabled") && !items.includes("calendar"), "state trigger keys: " + JSON.stringify(items));
  // value of "trigger:" -> trigger types
  items = at("triggers:\n  - trigger: st");
  assert(items.includes("state") && !items.includes("time"), "trigger type values: " + JSON.stringify(items));
  // "mode:" -> mode enum
  items = at("  mode: q");
  assert(items.includes("queued"), "mode enum: " + JSON.stringify(items));
  // top level -> root keys
  items = at("hom");
  assert(items.includes("homeassistant"), "root keys: " + JSON.stringify(items));
  // action block -> action keys (typed "s")
  items = at("actions:\n  - s");
  assert(items.includes("service") && items.includes("scene"), "action keys: " + JSON.stringify(items));
  // entity_id still gets entities
  items = at("triggers:\n  - trigger: state\n    entity_id: sensor.");
  assert(items.length === 1 && items[0] === "sensor.temp_living", "entities inside entity_id: " + JSON.stringify(items));
  // a list item inside triggers: "- platform: state" -> trigger keys, not automation keys
  items = at("- id: '1'\n  trigger:\n    - platform: state\n      e");
  assert(items.includes("entity_id") && !items.includes("actions"), "trigger list item keys: " + JSON.stringify(items));
  items = at("  actions:\n    - ");
  assert(items.includes("action") && items.includes("choose"), "action list item keys: " + JSON.stringify(items));
  // integration blocks have their own keys from the generated tree (mqtt.sensor ...)
  items = at("mqtt:\n  sensor:\n    st");
  assert(items.includes("state_topic") && items.includes("state_class"), "mqtt sensor keys: " + JSON.stringify(items));
  items = at("mqtt:\n  se");
  assert(items.includes("sensor") && items.includes("select"), "mqtt platforms: " + JSON.stringify(items));
  items = at("template:\n  sensor:\n    ");
  assert(items.includes("state") && !items.includes("state_topic"), "template sensor keys: " + JSON.stringify(items));
  // another app's config file gets its own dictionary by path (zigbee2mqtt/configuration.yaml)
  M.syncSchema("zigbee2mqtt/configuration.yaml");
  items = at("mqtt:\n  ");
  assert(items.includes("base_topic") && items.includes("server"), "z2m mqtt keys: " + JSON.stringify(items));
  items = at("mqtt:\n  base");
  assert(items.length === 1 && items[0] === "base_topic", "z2m filter: " + JSON.stringify(items));
  items = at("serial:\n  ");
  assert(items.includes("adapter") && items.includes("baudrate"), "z2m serial keys: " + JSON.stringify(items));
  const z2mMod = global.window.AC_MODULES.yaml;
  assert(z2mMod.desc("base_topic").includes("base topic"), "z2m description: " + z2mMod.desc("base_topic"));
  // back to Home Assistant for a normal file
  M.syncSchema("configuration.yaml");
  items = at("mqtt:\n  sensor:\n    st");
  assert(items.includes("state_topic"), "HA schema back: " + JSON.stringify(items));
  // a custom-component package: the top-level key is the integration domain (auth_oidc);
  // the table comes from the server (/api/custom-schemas) and is put on window by the loader
  global.window.CUSTOM_COMPONENTS = [{
    name: "auth_oidc", rootKey: "auth_oidc", match: "^$",
    root: ["additional_scopes", "claims", "client_id", "client_secret", "discovery_url", "display_name", "features", "groups_scope", "id_token_signing_alg", "network", "roles"],
    tree: { features: ["automatic_person_creation", "automatic_user_linking", "disable_rfc7636", "force_https", "require_existing_user"],
            claims: ["display_name", "groups", "username"], roles: ["admin", "read_only", "user"],
            network: ["tls_ca_path", "tls_verify"] },
    kinds: { client_id: "string", automatic_user_linking: "bool", force_https: "bool", tls_verify: "bool", additional_scopes: "array" },
    descs: { client_id: "Required client ID as registered with the OIDC provider" },
  }];
  S.tabs = [newTab("packages/auth_oidc.yaml", "auth_oidc:\n  client_id: x\n")]; S.active = 0;
  M.syncSchema("packages/auth_oidc.yaml");
  items = at("auth_oidc:\n  ");
  assert(items.includes("client_id") && items.includes("discovery_url") && items.includes("features"), "auth_oidc keys: " + JSON.stringify(items));
  items = at("auth_oidc:\n  features:\n    ");
  assert(items.includes("automatic_user_linking") && items.includes("force_https"), "auth_oidc features: " + JSON.stringify(items));
  items = at("auth_oidc:\n  network:\n    ");
  assert(items.includes("tls_verify") && items.includes("tls_ca_path"), "auth_oidc network: " + JSON.stringify(items));
  items = at("auth_oidc:\n  features:\n    force_https: ");
  assert(items.includes("true") && items.includes("false"), "auth_oidc bool values: " + JSON.stringify(items));
  assert(global.window.AC_MODULES.yaml.desc("client_id").includes("client ID"), "auth_oidc description: " + global.window.AC_MODULES.yaml.desc("client_id"));
  // a custom integration whose schema rejects unknown keys warns about a typo
  global.window.CUSTOM_COMPONENTS[0].closed = ["", "claims", "features", "network", "roles"];
  {
    const mod2 = global.window.AC_MODULES.yaml;
    let iss = mod2.issues("auth_oidc:\n  client_id: x\n  bogus_key: 1\n  features:\n    force_https: true\n    nope: 2\n");
    assert(iss.length === 2 && iss[0].key === "bogus_key" && iss[1].key === "nope", "auth_oidc unknown keys: " + JSON.stringify(iss));
    iss = mod2.issues("auth_oidc:\n  client_id: x\n  features:\n    force_https: true\n");
    assert(iss.length === 0, "auth_oidc known keys: " + JSON.stringify(iss));
  }
  // unknown keys: only dictionaries whose schema is closed (zigbee2mqtt) warn
  {
    const mod = global.window.AC_MODULES.yaml;
    M.syncSchema("zigbee2mqtt/configuration.yaml");
    let iss = mod.issues("version: 5\nmqtt:\n  base_topic: z\n  bogus_option: 1\n");
    assert(iss.length === 1 && iss[0].line === 4 && iss[0].key === "bogus_option", "z2m unknown key: " + JSON.stringify(iss));
    iss = mod.issues("devices:\n  '0xabc':\n    friendly_name: x\n    bogus: 1\n");
    assert(iss.length === 1 && iss[0].key === "bogus", "z2m device entry: " + JSON.stringify(iss));
    iss = mod.issues("devices:\n  '0xabc':\n    friendly_name: x\n    homeassistant:\n      name: Hall\n");
    assert(iss.length === 0, "z2m known device keys: " + JSON.stringify(iss));
    iss = mod.issues("advanced:\n  log_file: |\n    some: text\n  log_level: info\n");
    assert(iss.length === 0, "z2m block scalar body is not parsed: " + JSON.stringify(iss));
    M.syncSchema("configuration.yaml");
    iss = mod.issues("mqtt:\n  bogus_option: 1\nfrontend:\n  nope: 2\n");
    assert(iss.length === 0, "HA dictionary never warns: " + JSON.stringify(iss));
  }
  // back to Home Assistant for a normal file
  M.syncSchema("configuration.yaml");
  // named entries ("input_boolean: my_flag:") use the "*" path in the tree
  items = at("input_boolean:\n  my_flag:\n    ");
  assert(items.includes("icon") && items.includes("initial") && items.includes("name"), "input_boolean entry keys: " + JSON.stringify(items));
  items = at("timer:\n  tm:\n    ");
  assert(items.includes("duration") && items.includes("restore"), "timer entry keys: " + JSON.stringify(items));
  // a named entry inside a package: homeassistant.packages.input_boolean.<name>
  items = at("homeassistant:\n  packages:\n    input_boolean:\n      my_flag:\n        ");
  assert(items.includes("icon") && items.includes("name"), "package input_boolean entry: " + JSON.stringify(items));
  // the 4th level is the last one: mqtt sensor keys inside a package
  items = at("homeassistant:\n  packages:\n    mqtt:\n      sensor:\n        state_topic: a/b\n        ");
  assert(items.includes("availability") && items.includes("device_class") && items.includes("expire_after"), "package mqtt sensor: " + JSON.stringify(items));
  // a package name is a user-chosen level the tree does not know: "packages: my_pkg: mqtt:"
  items = at("homeassistant:\n  packages:\n    my_pkg:\n      mqtt:\n        sensor:\n          ");
  assert(items.includes("availability") && items.includes("device_class"), "named package mqtt sensor: " + JSON.stringify(items));
  items = at("homeassistant:\n  packages:\n    my_pkg:\n      input_boolean:\n        flag:\n          ");
  assert(items.includes("icon") && items.includes("name"), "named package input_boolean: " + JSON.stringify(items));
  // value kinds: a bool key offers true/false (no entities), a number key offers nothing
  items = at("  enabled: t");
  assert(items.length === 1 && items[0] === "true", "bool values: " + JSON.stringify(items));
  items = at("  mode: q");
  assert(items.includes("queued") && !items.includes("sensor.temp_living"), "enum values only: " + JSON.stringify(items));
  items = at("  max: 3");
  assert(items.length === 0, "number key has no list: " + JSON.stringify(items));
  items = at("  alias: x");
  assert(items.length === 0, "string key has no list: " + JSON.stringify(items));
  // live lists from the installed Home Assistant (WebSocket API): new-style trigger platforms and
  // services are not in the static dictionary
  S.liveTriggers = ["light.turned_on", "switch.turned_off"];
  S.liveConditions = ["light.is_on"];
  S.services = ["light.turn_on", "switch.turn_off", "notify.mobile_app"];
  items = at("trigger: light.tu");
  assert(items.length === 1 && items[0] === "light.turned_on", "live trigger platforms: " + JSON.stringify(items));
  items = at("  action: light.tu");
  assert(items.includes("light.turn_on") && !items.includes("notify.mobile_app"), "live services filtered: " + JSON.stringify(items));
  items = at("  action: ");
  assert(items.length > 0 && items.includes("light.turn_on"), "services listed on an empty value: " + JSON.stringify(items));
  items = at("condition: light.i");
  assert(items.includes("light.is_on"), "live condition platforms: " + JSON.stringify(items));
  S.liveTriggers = []; S.liveConditions = []; S.services = [];
  // a device added while the panel is open: the live data is re-read on window focus (30 s throttle)
  // and by the Refresh button, never by a timer
  assert(/addEventListener\("focus", reloadLive\)/.test(appSrc) && /visibilitychange/.test(appSrc), "live lists reloaded on focus");
  assert(appSrc.includes("Date.now() - (S.liveAt || 0) < 30000"), "focus reload is throttled");
  assert(!/setInterval/.test(appSrc), "no polling timers");
  assert(/S\.services = \[\]; S\.serviceDesc = \{\}; S\.liveTriggers = \[\]; S\.liveConditions = \[\];\n  loadLists\(\);/.test(appSrc), "refresh re-reads the live lists");
  // schema descriptions: a key has a one-line description, entities do not
  const mod = global.window.AC_MODULES.yaml;
  assert(mod.desc("entity_id").length > 5 && mod.desc("mode").length > 5, "key descriptions present: " + mod.desc("mode"));
  assert(mod.desc("sensor.temp_living") === "", "no description for an entity");
  S.ac.on = false;
  global.document.querySelector = _q;
}

// --- 42a. YAML tags as value hints, only where the schema allows them ---
{
  const _q = global.document.querySelector;
  global.document.querySelector = (sel) => sel === "#editor" ? curTa : sel === "#ac" ? (byId["#ac"] = byId["#ac"] || node()) : _q(sel);
  S.entities = ["sensor.temp_living"];
  const at = (text) => { S.tabs = [newTab("a.yaml", text)]; S.active = 0; rebuildShow(S.tabs[0]); curTa = mkTa(text, text.length); acUpdate(true); return S.ac.items || []; };
  // a block key gets !include and the !include_dir_* forms the schema names
  let items = at("sensor: !");
  assert(items.includes("!include") && items.includes("!include_dir_list") && items.includes("!include_dir_merge_list") && !items.includes("!secret"),
    "sensor tags: " + JSON.stringify(items));
  items = at("sensor: !inc");
  assert(items.includes("!include") && items.includes("!include_dir_named") === false, "typed tag filters: " + JSON.stringify(items));
  // a scalar key gets !secret, never !include_dir_*
  items = at("  mode: !");
  assert(items.includes("!secret") && !items.some(x => x.startsWith("!include")), "mode is !secret only: " + JSON.stringify(items));
  // a key the dictionary does not know still gets !secret: HA resolves that tag in any
  // scalar value (url:, password:, token: ...)
  items = at("  something_unknown: !");
  assert(items.length === 1 && items[0] === "!secret", "unknown key offers !secret only: " + JSON.stringify(items));
  items = at("  url: !");
  assert(items.length === 1 && items[0] === "!secret", "url offers !secret: " + JSON.stringify(items));
  // after a complete tag the tag list is gone and the key's own values come back
  items = at("sensor: !include ");
  // after the tag the rows are picker rows (objects), never tag names
  assert(!items.some(x => (typeof x === "string" ? x : x.text).startsWith("!")), "no tag list after the argument: " + JSON.stringify(items));
  // the word must not cut the "!": entityWord keeps it so the filter sees the whole tag
  S.tabs = [newTab("a.yaml", "sensor: !inc")]; S.active = 0; rebuildShow(S.tabs[0]);
  curTa = mkTa("sensor: !inc", 13);
  const w = entityWord(curTa);
  assert(w.word === "!inc", "entityWord keeps the tag: " + JSON.stringify(w));
  S.ac.on = false;
  global.document.querySelector = _q;
}

// --- 42b. An editing command must not pop the hints window open (Alt+Shift+F) ---
{
  const _q = global.document.querySelector;
  global.document.querySelector = (sel) => sel === "#editor" ? curTa : sel === "#ac" ? (byId["#ac"] = byId["#ac"] || node()) : _q(sel);
  S.entities = ["sensor.temp_living"];
  S.hints = true;
  S.tabs = [newTab("a.yaml", "entity_id: sensor.  \n")]; S.active = 0; rebuildShow(S.tabs[0]);
  curTa = mkTa("entity_id: sensor.  \n", 18);
  S.ac.on = true; S.ac.items = ["sensor.temp_living"];
  M.editCommand("format");
  assert(curTa.value === "entity_id: sensor.\n", "format trimmed the line: " + JSON.stringify(curTa.value));
  assert(S.ac.on === false, "format closes hints instead of opening them");
  // and the next real keystroke still brings the list back (the suppression is one-shot)
  curTa = mkTa("entity_id: sensor.", 18);
  S.tabs[0].text = "entity_id: sensor."; rebuildShow(S.tabs[0]);
  acUpdate("auto");
  assert(S.ac.on === true, "typing still opens hints after a command");
  global.document.querySelector = _q;
  S.ac.on = false;
}

// --- 43. Suggestions are an experimental setting, off by default ---
{
  const _q = global.document.querySelector;
  global.document.querySelector = (sel) => sel === "#editor" ? curTa : sel === "#ac" ? (byId["#ac"] = byId["#ac"] || node()) : _q(sel);
  S.entities = ["sensor.temp_living"];
  S.tabs = [newTab("a.yaml", "entity_id: sensor.")]; S.active = 0; rebuildShow(S.tabs[0]);
  curTa = mkTa("entity_id: sensor.", 18);
  S.hints = false;
  assert(acUpdate(true) === false && S.ac.on === false, "hints off: no suggestions");
  S.hints = true;
  assert(acUpdate(true) === true && S.ac.on === true, "hints on: suggestions work");
  S.ac.on = false;
  global.document.querySelector = _q;
}

// --- 42. Suggestions open on Enter only; the error block is toggled from the status bar ---
{
  const _q = global.document.querySelector;
  global.document.querySelector = (sel) => sel === "#editor" ? curTa : (["#highlight", "#gutter", "#errbox", "#status", "#ac", "#acList", "#acThumb", "#acHThumb"].includes(sel) ? (byId[sel] = byId[sel] || node()) : _q(sel));
  S.entities = ["sensor.temp_living"];
  const text = "triggers:\n  - trigger: state";
  S.tabs = [newTab("a.yaml", text)]; S.active = 0; rebuildShow(S.tabs[0]);
  curTa = mkTa(text, text.length);
  // while typing nothing opens by itself
  assert(acUpdate() === false && S.ac.on === false, "no popup on a keystroke");
  // Enter is a plain newline and opens the list for the fresh line
  const handled = handleKey(curTa, ev({ key: "Enter", shiftKey: false, ctrlKey: false, metaKey: false }));
  assert(handled && curTa.value === text + "\n    " && S.ac.on === true, "enter newline + list: " + JSON.stringify(curTa.value) + " on=" + S.ac.on);
  assert(S.ac.items.includes("entity_id"), "keys of the block offered: " + JSON.stringify(S.ac.items));
  // Enter on a fresh line stays a newline; once a word is typed Enter accepts the suggestion
  handleKey(curTa, ev({ key: "Enter", shiftKey: false, ctrlKey: false, metaKey: false }));
  assert(curTa.value === text + "\n    \n    ", "enter on a fresh line is a newline: " + JSON.stringify(curTa.value));
  curTa = mkTa("triggers:\n  - trigger: state\n    en", ("triggers:\n  - trigger: state\n    en").length);
  S.ac.on = false; S.ac.justAccepted = false;
  assert(acUpdate(true) === true, "list opens for a word");
  const first = S.ac.items[0];
  assert(first === "enabled", "enabled comes first: " + first);
  // a key is inserted as "key: " and its value list opens at once
  handleKey(curTa, ev({ key: "Enter", shiftKey: false, ctrlKey: false, metaKey: false }));
  assert(curTa.value === "triggers:\n  - trigger: state\n    enabled: ", "enter inserts key with colon: " + JSON.stringify(curTa.value));
  assert(S.ac.on === true && S.ac.items.includes("true") && S.ac.items.includes("false"), "value list opens after the key: " + JSON.stringify(S.ac.items));
  S.ac.on = false;
  // a value item is inserted as is, without a colon
  curTa = mkTa("  enabled: t", 12);
  S.tabs = [newTab("a.yaml", "  enabled: t")]; S.active = 0; rebuildShow(S.tabs[0]);
  S.ac.on = false; S.ac.justAccepted = false;
  acUpdate(true);
  handleKey(curTa, ev({ key: "Enter", shiftKey: false, ctrlKey: false, metaKey: false }));
  assert(curTa.value === "  enabled: true", "enter inserts a value plain: " + JSON.stringify(curTa.value));
  // arrows pick the item, Enter inserts exactly that one (value list with an empty word)
  curTa = mkTa("  mode: ", 8);
  S.tabs = [newTab("a.yaml", "  mode: ")]; S.active = 0; rebuildShow(S.tabs[0]);
  S.ac.on = false; S.ac.justAccepted = false;
  assert(acUpdate(true) === true, "value list opens");
  handleKey(curTa, ev({ key: "ArrowDown" }));
  assert(S.ac.idx === 1, "arrow moves the selection");
  const second = S.ac.items[1];
  handleKey(curTa, ev({ key: "Enter" }));
  assert(curTa.value === "  mode: " + second, "enter inserts the highlighted value: " + JSON.stringify(curTa.value));
  // Enter on a complete value is a newline again, Ctrl+Space reopens the list
  curTa.selectionStart = curTa.selectionEnd = curTa.value.length;
  S.tabs[0].text = curTa.value; rebuildShow(S.tabs[0]);
  const nl = handleKey(curTa, ev({ key: "Enter", shiftKey: false, ctrlKey: false, metaKey: false }));
  assert(nl && curTa.value.startsWith("  mode: " + second + "\n"), "enter on a complete value is a newline: " + JSON.stringify(curTa.value));
  curTa = mkTa("  mode: " + second, ("  mode: " + second).length);
  S.tabs = [newTab("a.yaml", curTa.value)]; S.active = 0; rebuildShow(S.tabs[0]);
  S.ac.on = false; S.ac.justAccepted = false;
  assert(handleKey(curTa, ev({ key: " ", code: "Space", ctrlKey: true })) === true && S.ac.on === true, "ctrl+space reopens the list");
  // the hints key is read from the keymap: in the IDEA profile too, and a rebind in custom
  localStorage.setItem("facilis.keymap", "idea");
  assert(M.actionForKey(ev({ key: " ", code: "Space", ctrlKey: true })) === "hints", "idea ctrl+space is hints");
  localStorage.setItem("facilis.keymap", "custom");
  const kk = JSON.parse(localStorage.getItem("facilis.keys") || "{}");
  kk.hints = "ctrl+alt+h";
  localStorage.setItem("facilis.keys", JSON.stringify(kk));
  S.ac.on = false;
  assert(handleKey(curTa, ev({ key: " ", code: "Space", ctrlKey: true })) === false, "after a rebind ctrl+space no longer opens hints");
  assert(handleKey(curTa, ev({ key: "h", code: "KeyH", ctrlKey: true, altKey: true })) === true && S.ac.on === true, "the rebound key opens hints");
  localStorage.setItem("facilis.keymap", "vscode");
  S.ac.on = false;
  // a list that is showing stays on screen when the typed word is erased
  curTa = mkTa("triggers:\n  - trigger: state\n    ", 30);
  S.tabs = [newTab("a.yaml", curTa.value)]; S.active = 0; rebuildShow(S.tabs[0]);
  S.ac.on = false; S.ac.justAccepted = false;
  assert(acUpdate(true) === true && S.ac.on === true, "list opens on a fresh line");
  curTa.value = "triggers:\n  - trigger: state\n    en"; curTa.selectionStart = curTa.selectionEnd = curTa.value.length;
  S.tabs[0].text = curTa.value; rebuildShow(S.tabs[0]);
  acUpdate(S.ac.on);
  assert(S.ac.on === true && S.ac.items.includes("enabled"), "typing narrows the list");
  curTa.value = "triggers:\n  - trigger: state\n    "; curTa.selectionStart = curTa.selectionEnd = curTa.value.length;
  S.tabs[0].text = curTa.value; rebuildShow(S.tabs[0]);
  acUpdate(S.ac.on);
  assert(S.ac.on === true && S.ac.items.length > 3, "erasing the word keeps the list: " + JSON.stringify(S.ac.items.slice(0,5)));
  S.ac.on = false;
  // Enter in a value position of an enum key opens the value list instead of a newline
  curTa = mkTa("  mode: ", 8);
  S.tabs = [newTab("a.yaml", "  mode: ")]; S.active = 0; rebuildShow(S.tabs[0]);
  S.ac.on = false; S.ac.justAccepted = false;
  const h2 = handleKey(curTa, ev({ key: "Enter", shiftKey: false, ctrlKey: false, metaKey: false }));
  assert(h2 && curTa.value === "  mode: " && S.ac.on === true && S.ac.items.includes("queued"), "enter in an enum value opens values: " + JSON.stringify(S.ac.items));
  S.ac.on = false;
  // inside an unclosed quote there is no list
  S.tabs = [newTab("a.yaml", 'message: "sensor.')]; S.active = 0; rebuildShow(S.tabs[0]);
  curTa = mkTa('message: "sensor.', 18);
  S.ac.on = false; S.ac.justAccepted = false;
  assert(acUpdate() === false, "no suggestions inside an unclosed quote");
  S.ac.on = false;

  // error block: hidden until the status bar label is clicked
  const tab = newTab("x.yaml", "a: 1\n\tb: 2\n");
  tab.errors = [{ line: 2, column: 1, code: "tab_indent", message: "tab" }];
  tab.syntaxChecked = true;
  S.tabs = [tab]; S.active = 0; S.errOpen = false;
  rebuildShow(tab);
  M.renderStatus();
  assert(document.querySelector("#errbox").style.display === "none", "error block hidden by default");
  // the item carries the line and column visibly, not only in the hover title
  assert(/err-pos/.test(fs.readFileSync(__dirname + "/../web/app.js", "utf8")), "error item shows its position");
  M.toggleErrBox();
  assert(S.errOpen === true, "toggle opens the error block");
  M.toggleErrBox();
  assert(S.errOpen === false, "second toggle hides it");
  global.document.querySelector = _q;
}

// --- 37. Undo/redo: a new edit clears redo; after reject the save does not go through ---
global.__undoSaveTest = async () => {
  S.tabs = [newTab("u.yaml", "a: 1\n")]; S.active = 0; rebuildShow(S.tabs[0]);
  curTa = mkTa("a: 1\n", 0);
  const tab = S.tabs[0];
  tab.text = "a: 2\n"; pushUndo(tab);
  tab.text = "a: 3\n"; pushUndo(tab);
  undo();
  assert(tab.text === "a: 2\n", "undo step: " + JSON.stringify(tab.text));
  assert(tab.redo.length === 1, "redo has 1: " + tab.redo.length);
  tab.text = "a: 9\n"; pushUndo(tab);
  assert(tab.redo.length === 0, "new edit clears redo: " + tab.redo.length);
  redo();
  assert(tab.text === "a: 9\n", "redo after cleared is no-op: " + JSON.stringify(tab.text));

// syntax error: POST /api/file is not sent, the tab stays dirty
  const calls = [];
  global.fetch = (url, opts) => {
    calls.push((opts && opts.method || "GET") + " " + url);
    if (String(url).includes("api/syntax")) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ errors: [{ line: 2, column: 1, code: "tab_indent", message: "tab" }] }) });
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ path: "u.yaml", text: "a: 1\n" }) });
  };
  S.tabs = [newTab("u.yaml", "a: 1\n")]; S.tabs[0].text = "a:\n\tb: 1\n"; S.active = 0; rebuildShow(S.tabs[0]);
  curTa = mkTa(S.tabs[0].text, 0);
  await M.saveActive();
  assert(!calls.some(x => x.startsWith("POST api/file")), "syntax error blocks POST: " + JSON.stringify(calls));
  assert(S.tabs[0].saved === "a: 1\n" && S.tabs[0].errors.length === 1, "tab keeps saved text and errors");
};

// --- 38. Autocomplete: at most 12 items; www/themes do not bump the HA check revision ---
{
  const _q = global.document.querySelector;
  curTa = mkTa("entity_id: s", 12);
  global.document.querySelector = (sel) => sel === "#editor" ? curTa : sel === "#ac" ? (byId["#ac"] = byId["#ac"] || node()) : _q(sel);
  S.tabs = [newTab("x.yaml", "entity_id: s")]; S.active = 0; rebuildShow(S.tabs[0]);
  S.entities = Array.from({ length: 20 }, (_, i) => "sensor.s" + i);
  acUpdate(true);
  assert(S.ac.on === true && S.ac.items.length === 12, "ac capped at 12: " + S.ac.items.length);
  global.document.querySelector = _q;

  const before = M.haRevs().haRev;
  M.haTouched("www/theme.css");
  assert(M.haRevs().haRev === before, "www/ does not bump haRev");
  M.haTouched("themes/x.yaml");
  assert(M.haRevs().haRev === before, "themes/ does not bump haRev");
  M.haTouched("packages/a.yaml");
  assert(M.haRevs().haRev === before + 1, "config path bumps haRev: " + M.haRevs().haRev + " vs " + before);
}

// --- 30. Find in file (Ctrl+F): forward/backward through matches ---
{
  const _q = global.document.querySelector;
  const findInput = { value: "1", focus(){}, select(){} };
  global.document.querySelector = (sel) => sel === "#findInput" ? findInput : sel === "#findBar" ? (byId[sel] = byId[sel] || node()) : _q(sel);
  S.tabs = [newTab("x.yaml", "a: 1\nb: 2\nc: 1\n")]; S.active = 0; rebuildShow(S.tabs[0]);
  curTa = mkTa("a: 1\nb: 2\nc: 1\n", 0);
  M.findJump(1);
  assert(curTa.selectionStart === 3 && curTa.selectionEnd === 4, "find first: " + curTa.selectionStart);
  M.findJump(1);
  assert(curTa.selectionStart === 13 && curTa.selectionEnd === 14, "find next: " + curTa.selectionStart);
  M.findJump(1);
  assert(curTa.selectionStart === 3, "find wraps around: " + curTa.selectionStart);
  M.findJump(-1);
  assert(curTa.selectionStart === 13, "find back: " + curTa.selectionStart);
  findInput.value = "zzz";
  M.findJump(1);
  assert(curTa.selectionStart === 13, "find no match keeps selection: " + curTa.selectionStart);
  global.document.querySelector = _q;
}

// --- 31. Folding: clicking the marker hides lines, clicking again restores them ---
{
  S.tabs = [newTab("x.yaml", "a:\n  b: 1\nc: 2\n")]; S.active = 0; rebuildShow(S.tabs[0]);
  curTa = mkTa("a:\n  b: 1\nc: 2\n", 0);
  M.toggleFold(0);
  assert(curTa.value === "a:\nc: 2\n", "fold hides block: " + JSON.stringify(curTa.value));
  assert(S.tabs[0].folded.has(0), "folded set has 0");
  assert(S.tabs[0].text === "a:\n  b: 1\nc: 2\n", "fold keeps model text");
  M.toggleFold(0);
  assert(curTa.value === "a:\n  b: 1\nc: 2\n", "unfold restores: " + JSON.stringify(curTa.value));
}

// --- 32. Recent open tabs: persistOpen writes tabs and active to localStorage ---
{
  S.tabs = [newTab("a.yaml", "a: 1\n"), newTab("b.yaml", "b: 1\n")]; S.active = 1;
  M.persistOpen();
  const saved = JSON.parse(_ls["facilis.open"]);
  assert(saved.tabs.length === 2 && saved.tabs[0] === "a.yaml" && saved.active === "b.yaml", "persistOpen: " + _ls["facilis.open"]);
}

// --- 33. "Restart" block: enabled only when valid, freshly checked and with no unsaved tabs ---
global.__restartTest = async () => {
  const _ce = global.document.createElement;
  const buttons = [];
  global.document.createElement = (tag) => { const n = _ce(tag); if (tag === "button") buttons.push(n); return n; };
  const lastBtn = () => buttons[buttons.length - 1];
  global.fetch = () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ result: "valid", errors: null, warnings: null }) });
  S.tabs = [newTab("x.yaml", "a: 1\n")]; S.active = 0; rebuildShow(S.tabs[0]);
  curTa = mkTa("a: 1\n", 0);
  S.haCheck = null;
  await M.checkHA({ force: true });
  M.renderRestartBlock();
  assert(lastBtn().attrs.disabled === undefined, "restart enabled after fresh valid check");
  S.tabs[0].text = "a: 2\n"; // unsaved edits — restart is not allowed
  M.renderRestartBlock();
  assert(lastBtn().attrs.disabled !== undefined, "restart disabled when tab is dirty");
  S.tabs[0].text = "a: 1\n";
  S.haCheck = { result: "invalid", errors: "bad", warnings: null };
  M.renderRestartBlock();
  assert(lastBtn().attrs.disabled !== undefined, "restart disabled when invalid");
  global.document.createElement = _ce;
};

// --- 34. Closing a dirty tab: confirmation cancelled — tab stays ---
const __closeTest = async () => {
  const created = [];
  const _ce = global.document.createElement;
  global.document.createElement = (tag) => { const n = _ce(tag); created.push(n); return n; };
  const _q = global.document.querySelector;
  global.document.querySelector = (sel) => sel === "#findBar" ? (byId[sel] = byId[sel] || node()) : _q(sel);
  S.tabs = [newTab("a.yaml", "a: 1\n")]; S.tabs[0].text = "a: 2\n"; S.active = 0;
  curTa = mkTa("a: 2\n", 0);
  let p = M.closeTab(0);
  await new Promise(r => setTimeout(r, 5));
  const panel1 = created.filter(n => /dialog/.test(String(n.className))).pop();
  assert(!!panel1 && typeof panel1._finish === "function", "dirty close opens dialog");
  panel1._finish(false);
  await p;
  assert(S.tabs.length === 1 && S.tabs[0].path === "a.yaml", "cancel keeps tab: " + S.tabs.length);
  created.length = 0;
  p = M.closeTab(0);
  await new Promise(r => setTimeout(r, 5));
  const panel2 = created.filter(n => /dialog/.test(String(n.className))).pop();
  panel2._finish(true);
  await p;
  assert(S.tabs.length === 0, "confirm closes tab: " + S.tabs.length);
  global.document.createElement = _ce;
  global.document.querySelector = _q;
};

// --- 35. Save on conflict: 409 -> confirmation -> retry without expect ---
const __conflictTest = async () => {
  const _q = global.document.querySelector;
  const created = [];
  const _ce = global.document.createElement;
  global.document.createElement = (tag) => { const n = _ce(tag); created.push(n); return n; };
  global.document.querySelector = (sel) => sel === "#findBar" ? (byId[sel] = byId[sel] || node()) : _q(sel);
  const posts = [];
  global.fetch = (url, opts) => {
    if (String(url).includes("api/syntax")) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ errors: [] }) });
    if (String(url).includes("api/file") && opts && opts.method === "POST") {
      const body = JSON.parse(opts.body);
      posts.push(body);
      if (posts.length === 1) return Promise.resolve({ ok: false, status: 409, json: () => Promise.resolve({ code: "conflict" }) });
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, committed: true }) });
    }
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ path: "x.yaml", text: "a: 1\n" }) });
  };
  S.tabs = [newTab("x.yaml", "a: 1\n")]; S.tabs[0].text = "a: 2\n"; S.active = 0;
  rebuildShow(S.tabs[0]); curTa = mkTa("a: 2\n", 0);
  const p = M.saveActive();
  await new Promise(r => setTimeout(r, 5));
  const panel = created.filter(n => /dialog/.test(String(n.className))).pop();
  assert(!!panel, "conflict opens confirm dialog");
  panel._finish(true);
  await p;
  assert(posts.length === 2, "conflict retried: " + posts.length);
  assert(posts[0].expect === "a: 1\n", "first POST carries expect: " + JSON.stringify(posts[0]));
  assert(posts[1].expect === null, "retry drops expect: " + JSON.stringify(posts[1]));
  assert(S.tabs[0].saved === "a: 2\n", "saved updated after retry");
  global.document.createElement = _ce;
  global.document.querySelector = _q;
};

  // --- 44. Custom tree scrollbar (thumb, lane click, native one hidden) ---
{
  const appSrc = fs.readFileSync(__dirname + "/../web/app.js", "utf8");
  assert(/#tree \{[^}]*scrollbar-width: none/.test(css) && /#tree::-webkit-scrollbar \{ display: none/.test(css), "native tree scrollbar hidden");
  assert(/#treeWrap \{[^}]*position: relative/.test(css) && /#treeV \{[^}]*position: absolute/.test(css), "tree thumb lane positioned");
  assert(/#treeVThumb \{/.test(css) && /#treeVThumb\.drag/.test(css), "tree thumb css + drag state");
  assert(appSrc.includes("function drawTreeScroll") && appSrc.includes("function treeThumbDrag"), "tree scroll functions");
  assert(appSrc.includes('id: "treeV"') && appSrc.includes('id: "treeVThumb"'), "tree scrollbar markup");
  assert(appSrc.includes('id: "tree", onscroll: drawTreeScroll'), "tree scroll redraws the thumb");
  assert(/function renderTree\(\)[\s\S]{0,300}drawTreeScroll\(\)/.test(appSrc), "renderTree redraws the thumb");
  assert(/resizeTimer = setTimeout\(\(\) => \{ renderTabs\(\); drawDocScroll\(\); drawTreeScroll\(\); \}, 120\)/.test(appSrc), "resize redraws the tree thumb");
  assert(appSrc.includes("const TREE_SB = 10"), "tree scrollbar gutter constant");

  const tree = document.querySelector("#tree"), lane = document.querySelector("#treeV"), thumb = document.querySelector("#treeVThumb");
  tree.scrollHeight = 200; tree.clientHeight = 400; tree.style = {};
  M.drawTreeScroll();
  assert(lane.style.display === "none" && !tree.style.paddingRight, "no tree bar when everything fits");
  tree.scrollHeight = 1000; tree.scrollTop = 300;
  M.drawTreeScroll();
  const th = Math.max(24, Math.round(400 * 400 / 1000));
  assert(lane.style.display === "block" && thumb.style.height === th + "px", "tree thumb height from the ratio: " + thumb.style.height);
  const top = Math.round((300 / (1000 - 400)) * (400 - th)) + "px";
  assert(thumb.style.top === top, "tree thumb position follows scrollTop: " + thumb.style.top);
  assert(tree.style.paddingRight === "16px", "tree gets room for the thumb: " + tree.style.paddingRight);
}
// --- 45. 5b: the argument of a tag — folder navigation for !include, key names for !secret ---
{
  const _q = global.document.querySelector;
  global.document.querySelector = (sel) => sel === "#editor" ? curTa : sel === "#ac" ? (byId["#ac"] = byId["#ac"] || node()) : _q(sel);
  S.hints = true;
  S.dirCache = new Map([
    ["packages", [
      { name: "sub", is_dir: true }, { name: "sub2", is_dir: true },
      { name: "a.yaml", is_dir: false }, { name: "b.yml", is_dir: false },
      { name: "notes.md", is_dir: false },
    ]],
    ["packages/sub", [{ name: "deep", is_dir: true }, { name: "c.yaml", is_dir: false }]],
    ["packages/sub/deep", [{ name: "d.yaml", is_dir: false }]],
  ]);
  S.secretKeys = { "secrets.yaml": ["mqtt_pass", "mqtt_user", "token"] };
  S.tabs = [newTab("packages/main.yaml", "sensor: !include \n")]; S.active = 0; rebuildShow(S.tabs[0]);

  // one level at a time: folders always, files only of the asked extensions
  let rows = M.pickupRows("packages", ["yaml", "yml"]);
  assert(rows.map(r => r.text).join(",") === "sub,sub2,a.yaml,b.yml", "include level: " + rows.map(r => r.text));
  assert(rows[0].isDir && rows[0].path === "packages/sub", "row shape: " + JSON.stringify(rows[0]));
  rows = M.pickupRows("packages", null);
  assert(rows.every(r => r.isDir) && rows.length === 2, "folders only when no extensions: " + rows.map(r => r.text));

  // !include -> files and folders; !include_dir_* -> folders only
  curTa = mkTa("sensor: !include ", 17);
  acUpdate(true);
  assert(S.ac.on && S.ac.items.map(r => r.text).join(",") === "sub,sub2,a.yaml,b.yml", "include rows: " + JSON.stringify(S.ac.items.map(r => r.text)));
  const dirLine = "homeassistant: !include_dir_merge_list ";
  curTa = mkTa(dirLine, dirLine.length);
  acUpdate(true);
  assert(S.ac.on && S.ac.items.every(r => r.isDir), "dir tag lists folders only: " + JSON.stringify(S.ac.items));

  // typing narrows the list
  curTa = mkTa("sensor: !include su", 20);
  acUpdate(true);
  assert(S.ac.items.map(r => r.text).join(",") === "sub,sub2", "typed prefix filters: " + JSON.stringify(S.ac.items));

  // an unknown key still gets the secret names after !secret
  S.tabs = [newTab("packages/main.yaml", "  url: !secret ")]; S.active = 0; rebuildShow(S.tabs[0]);
  curTa = mkTa("  url: !secret ", 16);
  acUpdate(true);
  assert(S.ac.on && S.ac.items.map(r => r.text).join(",") === "mqtt_pass,mqtt_user,token", "url !secret argument: " + JSON.stringify(S.ac.items.map(r => r.text)));

  // a secret key is inserted by Enter
  S.tabs = [newTab("packages/main.yaml", "  mode: !secret mq")]; S.active = 0; rebuildShow(S.tabs[0]);
  curTa = mkTa("  mode: !secret mq", 18);
  acUpdate(true);
  assert(S.ac.on && S.ac.items.map(r => r.text).join(",") === "mqtt_pass,mqtt_user", "secret keys: " + JSON.stringify(S.ac.items));
  assert(S.ac.tree === true && S.ac.items.every(r => typeof r === "object"), "secret rows are picker rows too: " + JSON.stringify(S.ac.items[0]));
  let hs = handleKey(curTa, ev({ key: "Enter", shiftKey: false, ctrlKey: false, metaKey: false }));
  assert(hs && curTa.value === "  mode: !secret mqtt_pass", "Enter accepts a secret row: " + JSON.stringify(curTa.value));

  // Enter on a folder walks into it: the list becomes that folder's content plus ".."
  S.tabs = [newTab("packages/main.yaml", "sensor: !include ")]; S.active = 0; rebuildShow(S.tabs[0]);
  curTa = mkTa("sensor: !include ", 17);
  acUpdate(true);
  let h = handleKey(curTa, ev({ key: "Enter", shiftKey: false, ctrlKey: false, metaKey: false }));
  assert(h && curTa.value === "sensor: !include " && S.ac.on === true, "Enter does not insert a folder: " + JSON.stringify(curTa.value));
  assert(S.ac.items[0].text === ".." && S.ac.items[0].up, "a .. row is first inside a folder: " + JSON.stringify(S.ac.items.map(r => r.text)));
  assert(S.ac.items.map(r => r.text).join(",") === "..,deep,c.yaml", "inside sub: " + S.ac.items.map(r => r.text));

  // two levels deep still work, and ".." steps back up
  S.ac.idx = S.ac.items.findIndex(r => r.text === "deep");
  h = handleKey(curTa, ev({ key: "ArrowRight", shiftKey: false, ctrlKey: false, metaKey: false }));
  assert(S.ac.items.map(r => r.text).join(",") === "..,d.yaml", "inside sub/deep: " + S.ac.items.map(r => r.text));
  h = handleKey(curTa, ev({ key: "ArrowLeft", shiftKey: false, ctrlKey: false, metaKey: false }));
  assert(S.ac.items.map(r => r.text).join(",") === "..,deep,c.yaml", "Left goes back up: " + S.ac.items.map(r => r.text));
  S.ac.idx = 0;   // ".."
  h = handleKey(curTa, ev({ key: "Enter", shiftKey: false, ctrlKey: false, metaKey: false }));
  assert(S.ac.items.map(r => r.text).join(",") === "sub,sub2,a.yaml,b.yml", ".. returns to the file folder: " + S.ac.items.map(r => r.text));

  // Tab accepts a file row; the path is relative to the file's folder
  S.ac.idx = S.ac.items.findIndex(r => r.text === "sub");
  h = handleKey(curTa, ev({ key: "Enter", shiftKey: false, ctrlKey: false, metaKey: false }));   // into sub
  S.ac.idx = S.ac.items.findIndex(r => r.text === "c.yaml");
  h = handleKey(curTa, ev({ key: "Tab", shiftKey: false, ctrlKey: false, metaKey: false }));
  assert(h && curTa.value === "sensor: !include sub/c.yaml" && S.ac.on === false, "Tab inserts the nested path: " + JSON.stringify(curTa.value));

  // Shift+Tab does not accept
  S.tabs = [newTab("packages/main.yaml", "sensor: !include ")]; S.active = 0; rebuildShow(S.tabs[0]);
  curTa = mkTa("sensor: !include ", 17);
  acUpdate(true);
  h = handleKey(curTa, ev({ key: "Tab", shiftKey: true, ctrlKey: false, metaKey: false }));
  assert(curTa.value === "sensor: !include ", "Shift+Tab does not accept: " + JSON.stringify(curTa.value));

  // !include_dir_*: a folder IS the value — Enter inserts it, Right walks into it
  S.tabs = [newTab("packages/main.yaml", "packages: !include_dir_named ")]; S.active = 0; rebuildShow(S.tabs[0]);
  curTa = mkTa("packages: !include_dir_named ", 29);
  acUpdate(true);
  assert(S.ac.on && S.ac.items[0].isDir && S.ac.items[0].pickAsValue, "dir tag rows are folders with pickAsValue: " + JSON.stringify(S.ac.items[0]));
  S.ac.idx = S.ac.items.findIndex(r => r.text === "sub");
  h = handleKey(curTa, ev({ key: "ArrowRight", shiftKey: false, ctrlKey: false, metaKey: false }));
  assert(h && curTa.value === "packages: !include_dir_named " && S.ac.items.map(r => r.text).join(",") === "..,deep", "Right walks in without inserting: " + S.ac.items.map(r => r.text));
  S.ac.idx = 0;
  h = handleKey(curTa, ev({ key: "ArrowLeft", shiftKey: false, ctrlKey: false, metaKey: false }));
  assert(S.ac.items.map(r => r.text).join(",") === "sub,sub2", "Left walks back out: " + S.ac.items.map(r => r.text));
  S.ac.idx = 0;
  h = handleKey(curTa, ev({ key: "Enter", shiftKey: false, ctrlKey: false, metaKey: false }));
  assert(h && curTa.value === "packages: !include_dir_named sub", "Enter inserts the folder for a dir tag: " + JSON.stringify(curTa.value));

  // nothing to pick (a folder with no subfolders for a dir tag): a placeholder row keeps the
  // list open instead of closing it, which looked like the picker stopped working
  S.dirCache.set("packages/sub2", [{ name: "only.yaml", is_dir: false }]);
  S.tabs = [newTab("packages/sub2/main.yaml", "packages: !include_dir_merge_named ")]; S.active = 0; rebuildShow(S.tabs[0]);
  curTa = mkTa("packages: !include_dir_merge_named ", 35);
  acUpdate(true);
  assert(S.ac.on && S.ac.items.length === 1 && S.ac.items[0].placeholder && S.ac.items[0].text === M.t("no_subfolders"),
    "placeholder when a folder has no subfolders: " + JSON.stringify(S.ac.items));
  const phValue = curTa.value;
  M.acceptForTest();
  assert(curTa.value === phValue, "the placeholder is not inserted: " + JSON.stringify(curTa.value));

  // a file at the config root (base = ""): no leading slash in the walked path, so the
  // cache finds the folder and ".." keeps the list open
  S.dirCache.set("", [{ name: "packages", is_dir: true }, { name: "configuration.yaml", is_dir: false }]);
  S.tabs = [newTab("configuration.yaml", "sensor: !include ")]; S.active = 0; rebuildShow(S.tabs[0]);
  curTa = mkTa("sensor: !include ", 17);
  acUpdate(true);
  assert(S.ac.on && S.ac.items.map(r => r.text).join(",") === "packages,configuration.yaml", "root list: " + JSON.stringify(S.ac.items.map(r => r.text)));
  S.ac.idx = 0;
  h = handleKey(curTa, ev({ key: "Enter", shiftKey: false, ctrlKey: false, metaKey: false }));
  assert(S.ac.on && S.ac.items[0].text === ".." && M.pickState().dir === "packages", "entered packages from the root: " + JSON.stringify(M.pickState()));
  S.ac.idx = 0;   // ".."
  h = handleKey(curTa, ev({ key: "Enter", shiftKey: false, ctrlKey: false, metaKey: false }));
  assert(S.ac.on && S.ac.items.map(r => r.text).join(",") === "packages,configuration.yaml", ".. from the root subfolder keeps the list: " + JSON.stringify(S.ac.items.map(r => r.text)));
  assert(M.pickState().dir === "", "back at the root folder: " + JSON.stringify(M.pickState()));

  // a selection is replaced by the chosen item, not only the word before the caret
  S.tabs = [newTab("a.yaml", "entity_id: sensor.temp_living\nx: 1\n")]; S.active = 0; rebuildShow(S.tabs[0]);
  S.entities = ["sensor.temp_living", "sensor.temp_other"];
  curTa = mkTa("entity_id: sensor.temp_living\nx: 1\n", 11, 29);   // the whole value selected (18 chars)
  acUpdate(true);
  assert(S.ac.on && S.ac.items.includes("sensor.temp_living"), "selection opens the list: " + JSON.stringify(S.ac.items.slice(0, 3)));
  S.ac.idx = S.ac.items.indexOf("sensor.temp_other");
  M.acceptForTest();
  assert(curTa.value === "entity_id: sensor.temp_other\nx: 1\n", "the selected value is replaced and the rest kept: " + JSON.stringify(curTa.value));
  // a multi-line selection goes too
  S.tabs = [newTab("a.yaml", "a: 1\nb: 2\nkeep: 1\n")]; S.active = 0; rebuildShow(S.tabs[0]);
  curTa = mkTa("a: 1\nb: 2\nkeep: 1\n", 0, 10);
  acUpdate(true);
  if (S.ac.on) { S.ac.idx = 0; M.acceptForTest(); }
  assert(curTa.value.endsWith("keep: 1\n") && !curTa.value.includes("b: 2"), "multi-line selection replaced: " + JSON.stringify(curTa.value));

  // the argument may be a path: the whole one is replaced, not its last segment
  S.tabs = [newTab("packages/main.yaml", "sensor: !include a.yaml")]; S.active = 0; rebuildShow(S.tabs[0]);
  curTa = mkTa("sensor: !include a.yaml", 23);
  acUpdate(true);
  M.acceptForTest();
  assert(curTa.value === "sensor: !include a.yaml", "argument relative to the file folder: " + JSON.stringify(curTa.value));

  global.document.querySelector = _q;
  S.ac.on = false;
  S.dirCache = new Map();
}


// --- 47. 5d: icon: hints — mdi: names, preview paths (popular local, rest from HA) ---
{
  const _q = global.document.querySelector;
  global.document.querySelector = (sel) => sel === "#editor" ? curTa : sel === "#ac" ? (byId["#ac"] = byId["#ac"] || node()) : _q(sel);
  S.hints = true;
  // names come from window.AC_MDI (lazy-loaded list); stub it for the test
  global.window.AC_MDI = () => ["home", "home-outline", "lightbulb", "motion-sensor"];
  S.tabs = [newTab("a.yaml", "icon: mdi:")]; S.active = 0; rebuildShow(S.tabs[0]);
  curTa = mkTa("icon: mdi:", 10);
  acUpdate(true);
  assert(S.ac.on && S.ac.items.every(x => x.startsWith("mdi:")), "icon: offers mdi: names: " + JSON.stringify(S.ac.items));
  assert(S.ac.items.includes("mdi:home") && S.ac.items.includes("mdi:lightbulb"), "mdi names listed: " + JSON.stringify(S.ac.items));
  // typing narrows by the part after mdi:
  curTa = mkTa("icon: mdi:li", 13);
  S.tabs = [newTab("a.yaml", "icon: mdi:li")]; S.active = 0; rebuildShow(S.tabs[0]);
  acUpdate(true);
  assert(S.ac.items.includes("mdi:lightbulb") && !S.ac.items.includes("mdi:home"), "prefix filters: " + JSON.stringify(S.ac.items));
  // the whole mdi: name is replaced on accept
  const w = entityWord(curTa);
  assert(w.word === "mdi:li", "the word keeps the colon: " + JSON.stringify(w));
  M.acceptForTest();
  assert(curTa.value === "icon: mdi:lightbulb", "mdi name inserted whole: " + JSON.stringify(curTa.value));
  // preview: popular path comes from the local set, the rest asks HA for its chunk
  global.window.MDI_POPULAR = { home: "M10,20V14H14V20H19V12H22L12,3L2,12H5V20H" };
  assert(global.window.ICON_PATH("home") === global.window.MDI_POPULAR.home, "popular path is local");
  assert(global.window.ICON_PATH("motion-sensor") === null, "unknown path waits for HA (no throw)");
  // the renderer draws an <svg> preview into the mdi: row (the node mock cannot hold children,
  // so the wiring is checked on the source and the call must not throw)
  const appSrc2 = fs.readFileSync(__dirname + "/../web/app.js", "utf8");
  assert(appSrc2.includes("window.ICON_PATH") && appSrc2.includes('<svg viewBox="0 0 24 24"><path d="'), "mdi row renders an svg preview");
  assert(/\.ac-item\.mdi \{ display: flex/.test(fs.readFileSync(__dirname + "/../web/style.css", "utf8")), "mdi row layout css");
  const ac = S.ac;
  ac.on = true; ac.idx = 0; ac.items = ["mdi:home", "lightbulb"]; ac.tree = false;
  M.acRender();
  delete global.window.AC_MDI;
  delete global.window.MDI_POPULAR;
  global.document.querySelector = _q;
  S.ac.on = false;
}

// --- 48. hover tip shows the mdi: icon preview ---
{
  global.window.MDI_POPULAR = { home: "M10,20V14H14V20H19V12H22L12,3L2,12H5V20H" };
  const tab = newTab("a.yaml", "icon: mdi:home\nsensor:\n  - mdi:nope");
  const info = M.hoverInfo(tab, 0, 9);
  assert(info && info.icon === global.window.MDI_POPULAR.home, "hover on mdi:name gives the icon path: " + JSON.stringify(info));
  assert(info.span.start === 6 && info.span.end === 14, "span covers mdi:home: " + JSON.stringify(info.span));
  assert(info.main === "mdi:home", "title stays the name");
  // an unknown name with no path yet: no tip (it appears once the path arrives)
  assert(M.hoverInfo(tab, 1, 8) === null, "unknown mdi name: no tip yet");
  // outside the token: no mdi tip
  assert(!(M.hoverInfo(tab, 0, 2) || {}).icon, "not on the token: no mdi icon");
  const appSrc3 = fs.readFileSync(__dirname + "/../web/app.js", "utf8");
  assert(appSrc3.includes('class: "tip-ico"') && appSrc3.includes('<svg viewBox="0 0 24 24"><path d="'), "tip renders an svg preview");
  assert(appSrc3.includes("lastHover") && appSrc3.includes("refHoverAt(lastHover)"), "the tip redraws when the path arrives");
  delete global.window.MDI_POPULAR;
}

// --- 46. 5f: Enter on a list key starts its "- " item ---
{
  const _q = global.document.querySelector;
  global.document.querySelector = (sel) => sel === "#editor" ? curTa : sel === "#ac" ? (byId["#ac"] = byId["#ac"] || node()) : _q(sel);
  S.hints = true;
  const enter = () => handleKey(curTa, ev({ key: "Enter", shiftKey: false, ctrlKey: false, metaKey: false }));
  // extra_module_url: (nothing after the colon) -> "  - " at the next indent
  S.tabs = [newTab("configuration.yaml", "frontend:\n  extra_module_url:")]; S.active = 0; rebuildShow(S.tabs[0]);
  curTa = mkTa("frontend:\n  extra_module_url:", 29);
  assert(enter() && curTa.value === "frontend:\n  extra_module_url:\n    - ", "list key gets the item indent: " + JSON.stringify(curTa.value));
  assert(curTa.selectionStart === curTa.value.length, "caret after the dash: " + curTa.selectionStart);
  // trusted_proxies: under http: -> same
  S.tabs = [newTab("configuration.yaml", "http:\n  trusted_proxies:")]; S.active = 0; rebuildShow(S.tabs[0]);
  curTa = mkTa("http:\n  trusted_proxies:", 24);   // 5 + 2 + 16 + 1 = 24
  assert(enter() && curTa.value === "http:\n  trusted_proxies:\n    - ", "trusted_proxies list indent: " + JSON.stringify(curTa.value));
  // a key that is not a list keeps the plain newline
  S.tabs = [newTab("configuration.yaml", "http:\n  server_port:")]; S.active = 0; rebuildShow(S.tabs[0]);
  curTa = mkTa("http:\n  server_port:", 20);
  assert(enter() && curTa.value === "http:\n  server_port:\n    ", "non-list key keeps the plain indent: " + JSON.stringify(curTa.value));
  // an existing scalar list item continues the list (another "- " at the same indent)
  S.tabs = [newTab("configuration.yaml", "frontend:\n  extra_module_url:\n    - /local/a.js")]; S.active = 0; rebuildShow(S.tabs[0]);
  curTa = mkTa("frontend:\n  extra_module_url:\n    - /local/a.js", 47);
  assert(enter() && curTa.value.endsWith("\n    - "), "scalar list item continues the list: " + JSON.stringify(curTa.value));
  // a mapping item ("- trigger: state") keeps the deeper newline where its keys go
  S.tabs = [newTab("a.yaml", "triggers:\n  - trigger: state")]; S.active = 0; rebuildShow(S.tabs[0]);
  curTa = mkTa("triggers:\n  - trigger: state", 28);
  assert(enter() && curTa.value === "triggers:\n  - trigger: state\n    ", "mapping item keeps the deeper indent: " + JSON.stringify(curTa.value));
  const schema = JSON.parse(require("fs").readFileSync(__dirname + "/../web/ha-schema.js", "utf8").replace(/^[^=]*=\s*/, "").replace(/;\s*$/, ""));
  assert(schema.lists.includes("extra_module_url") && schema.lists.includes("trusted_proxies"), "lists in the schema: " + JSON.stringify(schema.lists));
  S.tabs = [newTab("configuration.yaml", "frontend:\n  extra_module_url:")]; S.active = 0; rebuildShow(S.tabs[0]);
  assert(global.window.AC_MODULES.yaml.isListKey("extra_module_url") === true, "isListKey for a list key");
  assert(global.window.AC_MODULES.yaml.isListKey("server_port") === false, "isListKey for a plain key");
  // a list item of a path-list key offers the /local/... files of www
  S.dirCache.set("www", [{ name: "facilis-icons.js", is_dir: false }, { name: "img", is_dir: true }]);
  S.dirCache.set("www/img", [{ name: "logo.png", is_dir: false }]);
  global.window.AC_LOCAL = (exts) => ["/local/facilis-icons.js"].filter(f => exts.includes(f.split(".").pop()));
  S.tabs = [newTab("configuration.yaml", "frontend:\n  extra_module_url:\n    - ")]; S.active = 0; rebuildShow(S.tabs[0]);
  curTa = mkTa("frontend:\n  extra_module_url:\n    - ", 36);
  acUpdate(true);
  assert(S.ac.on && S.ac.items.includes("/local/facilis-icons.js"), "list item offers /local files: " + JSON.stringify(S.ac.items));
  // a typed prefix filters them, and the whole path is replaced
  curTa = mkTa("frontend:\n  extra_module_url:\n    - /loc", 40);
  S.tabs = [newTab("configuration.yaml", "frontend:\n  extra_module_url:\n    - /loc")]; S.active = 0; rebuildShow(S.tabs[0]);
  const w = entityWord(curTa);
  assert(w.word === "/loc", "the word keeps the slash: " + JSON.stringify(w));
  acUpdate(true);
  assert(S.ac.on && S.ac.items.includes("/local/facilis-icons.js"), "typed prefix filters local files: " + JSON.stringify(S.ac.items));
  M.acceptForTest();
  assert(curTa.value === "frontend:\n  extra_module_url:\n    - /local/facilis-icons.js", "the path is replaced whole: " + JSON.stringify(curTa.value));
  delete global.window.AC_LOCAL;

  global.document.querySelector = _q;
  S.ac.on = false;
}

// --- 49. XSS: user text never reaches HTML, only text nodes; the single innerHTML source (svg paths) is filtered ---
{
  const appSrc = fs.readFileSync(__dirname + "/../web/app.js", "utf8");
  const XSS = '<img src=x onerror="alert(1)"><script>window.__pwn=1</script>';

  // 49a. every innerHTML assignment in app.js is "" , a constant table, or the filtered svg path
  const assignments = [...appSrc.matchAll(/(\w+(?:\.\w+)?)\.innerHTML\s*=\s*([^;]+);/g)].map(m => m[2].trim());
  const allowed = [
    /^""$/,
    /^ICONS\[/,
    /^ST_ICONS\[/,
    /^UI_ICONS\[/,
    /^lines\.map\(/,
    /^'<svg viewBox="0 0 24 24"><path d="' \+ (okPath|info\.icon) \+ '"\/><\/svg>'$/,
  ];
  for (const a of assignments) {
    if (a === "") continue;
    const ok = allowed.some(re => re.test(a));
    assert(ok, "innerHTML assignment is a known constant or the svg path: " + a.slice(0, 90));
  }
  assert(!/\b(eval|new Function)\s*\(/.test(appSrc), "no eval / new Function in app.js");
  assert(!/insertAdjacentHTML|outerHTML\s*=|document\.write\s*\([^)]*\b(S|tab|info)/.test(appSrc), "no other html sinks");
  // document.write appears only in the i18n loader, with a literal list of languages
  const i18nSrc = fs.readFileSync(__dirname + "/../web/i18n.js", "utf8");
  assert(/document\.write\('\+*\s*'<script src="i18n\.' \+ l \+ '\.js'/.test(i18nSrc) || i18nSrc.includes(`document.write('<script src="i18n.' + l + '.js`), "document.write only loads a language file");
  assert(!/window\.eval|setTimeout\(\s*["'].*["']/.test(appSrc), "no string setTimeout");

  // 49a-bis. behavioural: an icon path that is not plain path data is dropped before innerHTML
  assert(M.svgPathOk("M10,20V14H14V20H19V12H22L12,3L2,12H5V20H") === true, "a real path passes");
  assert(M.svgPathOk('M0 0"/><img src=x onerror=alert(1)>') === false, "a path with a tag is refused");
  assert(M.svgPathOk('javascript:alert(1)') === false, "a script url is refused");
  assert(M.svgPathOk("") === false && M.svgPathOk(null) === false, "empty and null are refused");
  {
    const _q = global.document.querySelector;
    const seen = [];
    const _ce = global.document.createElement;
    global.document.createElement = (tag) => { const n = _ce(tag); seen.push(n); return n; };
    global.document.querySelector = (sel) => sel === "#editor" ? curTa
      : (["#ac", "#acList", "#acThumb", "#acHThumb", "#codeArea"].includes(sel) ? (byId[sel] = byId[sel] || node()) : _q(sel));
    global.window.MDI_POPULAR = { evil: 'M0 0"/><img src=x onerror=alert(1)>', home: "M10,20V14H14V20H19V12H22L12,3L2,12H5V20H" };
    S.ac.on = true; S.ac.idx = 0; S.ac.tree = false; S.ac.items = ["mdi:evil", "mdi:home"];
    M.acRender();
    const bad = seen.filter(n => /<img/i.test(String(n.innerHTML)));
    assert(bad.length === 0, "acRender never writes an svg path with markup: " + bad.map(n => n.innerHTML).join(" | "));
    assert(seen.some(n => /<svg viewBox/.test(String(n.innerHTML))), "a good path is still rendered");
    delete global.window.MDI_POPULAR;
    S.ac.on = false;
    global.document.createElement = _ce;
    global.document.querySelector = _q;
  }

  // 49b. esc() escapes the three characters that matter inside an element, and nothing is
  // inserted into an attribute from esc() — checked on the escapes themselves
  const escSrc = appSrc.match(/function esc\(s\) \{ (.*) \}/)[1];
  assert(escSrc.includes("&amp;") && escSrc.includes("&lt;") && escSrc.includes("&gt;"), "esc escapes & < >");
  assert(!/"\s*\+/.test(appSrc.match(/const el = \([\s\S]*?\n\};/)[0]), "el() does not build an attribute string");
  assert(appSrc.includes('n.setAttribute(k, v)') && appSrc.includes('document.createTextNode(String(k))'), "el() sets attributes via setAttribute and children as text nodes");

  // both svg interpolations are guarded by svgPathOk: a value outside the path alphabet is dropped
  assert((appSrc.match(/\+ okPath \+/g) || []).length === 1, "acRender interpolates the checked path");
  assert(/if \(info\.icon && svgPathOk\(info\.icon\)\)/.test(appSrc), "refHoverAt checks info.icon before innerHTML");
  assert(typeof global.window.ICON_PATH === "function", "ICON_PATH exported");

  // 49c. a highlighted line with markup in it comes back escaped, never as tags
  const h = M.hlLine(XSS, "yaml");
  assert(!/<img|<script/i.test(h), "hlLine escapes markup: " + h.slice(0, 120));
  assert(h.includes("&lt;img") && h.includes("&lt;script&gt;"), "hlLine shows the text escaped");
  for (const l of ["json", "py", "md", "sh"]) {
    const hl = M.hlLine(XSS, l);
    assert(!/<img|<script/i.test(hl), "hlLine " + l + " escapes markup");
  }

  // 49e. the restore button sends the tab's saved text as expect: a 409 asks before
  // overwriting edits Home Assistant made after the tab was opened
  {
    const src = appSrc.match(/const restoreBtn = el\("button", \{ onclick: async \(\) => \{[\s\S]*?\} \}, t\("restore"\)\);/)[0];
    assert(src.includes("confirm_restore_overwrite"), "restore asks again on a conflict");
    assert(/r = await send\(tab\.saved\)/.test(src), "restore sends the tab's saved text as expect");
    assert(/r = await send\(null\)/.test(src), "restore retry drops expect");
    for (const l of Object.keys(i18nStrAll)) assert(typeof i18nStrAll[l].confirm_restore_overwrite === "string", "confirm_restore_overwrite in " + l);
  }

  // 49d. paintHighlight on a tab whose text is an XSS payload: the #highlight html has no live tag
  const _q = global.document.querySelector;
  global.document.querySelector = (sel) => sel === "#editor" ? curTa
    : (["#highlight", "#gutter", "#status", "#errbox"].includes(sel) ? (byId[sel] = byId[sel] || node()) : _q(sel));
  const tab = newTab("evil.yaml", XSS + "\n  " + XSS + "\n");
  S.tabs = [tab]; S.active = 0; rebuildShow(tab);
  curTa = mkTa(tab.text, 0);
  M.paintHighlight();
  const html = document.querySelector("#highlight").innerHTML;
  assert(!/<img|<script/i.test(html), "paintHighlight leaves no live tag: " + html.slice(0, 160));
  assert(html.includes("&lt;img"), "payload is visible as text");
  // a schema-warning key with markup is not html either
  tab.warn = [{ line: 1, column: 1, key: XSS }];
  M.renderStatus();
  assert(!/<img|<script/i.test(document.querySelector("#errbox").innerHTML.replace(/&lt;[^&]*&gt;/g, "")), "errbox keeps the payload escaped");
  global.document.querySelector = _q;
}

global.__racePromise
    .then(__closeTest)
    .then(() => global.__restartTest())
    .then(() => global.__checkGotoTest())
    .then(() => global.__undoSaveTest())
    .then(() => __errorUiTest())
    .then(__conflictTest)
    .then(() => {
      console.log(`ok=${ok} fail=${fail}`);
      process.exit(fail ? 1 : 0);
    });
});
