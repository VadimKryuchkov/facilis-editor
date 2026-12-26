// Проверка фронта без браузера: node tools/front_test.js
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
    if (["#highlight", "#gutter", "#status", "#errbox", "#tabs", "#codeArea", "#ac", "#acList", "#acThumb", "#acHThumb", "#findBar", "#docV", "#docH"].includes(sel)) { const n = (byId[sel] = byId[sel] || node()); if (sel === "#tabs") n.clientWidth = 800; return n; }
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
const app = fs.readFileSync(__dirname + "/../web/app.js", "utf8").replace(/boot\(\);\s*$/, "");
const factory = new Function("document", "localStorage", "navigator", "location", i18n + "\n" + app + "\nreturn { handleKey, foldRanges, applyEditToModel, rebuildShow, S, t, langOf, toggleFold, guideHtml, undo, redo, entityWord, acUpdate, pushUndo, hlLine, paintHighlight, fileKind, saveActive, haRelevant, removeTabAt, applyTheme, findJump, closeTab, persistOpen, renderRestartBlock, checkHA, haTouched, matchLang, haRevs: () => ({ haRev, haCheckedRev }) };");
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

// shift+tab по нескольким выделенным строкам
curTa = mkTa("a:\n    b: 1\n    c: 2\n", 3, 16);
handled = handleKey(curTa, ev({ key: "Tab", shiftKey:true }));
assert(handled && curTa.value === "a:\n  b: 1\n  c: 2\n", "shift-tab multi: " + JSON.stringify(curTa.value));

// tab по нескольким строкам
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

// сворачивание: скрытые строки не теряются при разворачивании
tab = newTab("x.yaml", lines.join("\n"));
tab.folded = new Set([0, 3]);
vis = rebuildShow(tab);
assert(vis === "homeassistant:\npackages:\n\nlist:\n- x\n- y", "nested folds show: " + JSON.stringify(vis));
assert(rebuildShow(Object.assign(newTab("x.yaml", lines.join("\n")), {folded: new Set([7])})) === "homeassistant:\n  name: x\n  latitude: 1\npackages:\n  a:\n    b: 1\n\nlist:", "list fold at same indent");
tab.folded = new Set();
vis = rebuildShow(tab);
assert(vis === lines.join("\n"), "unfold restores full text");

// пустые строки не ломают свёртку
assert(foldRanges(["a:", "  b: 1", "", "c: 2"], "yaml").get(0) === 1, "blank line stops fold");

// не-yaml: сворачивания нет
assert(foldRanges(["a:", "  b: 1"], "plain").size === 0, "plain no folds");


// --- 6. Направляющие отступов ---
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

// --- 7. Отмена/повтор (история вкладки) ---
S.tabs = [newTab("x.yaml", "a: 1\n")]; S.active = 0;
let t2 = S.tabs[0];
rebuildShow(t2);
curTa = mkTa("a: 1\n", 5);
pushUndo(t2);                     // снимок до правки
curTa.value = "a: 1\nb: 2\n";     // «пользователь ввёл строку»
curTa.selectionStart = curTa.selectionEnd = 10;
t2.text = curTa.value;
pushUndo(t2);                     // снимок после
assert(t2.hist.length === 2, "hist 2: " + t2.hist.length);
undo();
assert(t2.text === "a: 1\n" && curTa.value === "a: 1\n", "undo restores: " + JSON.stringify(t2.text));
redo();
assert(t2.text === "a: 1\nb: 2\n", "redo restores: " + JSON.stringify(t2.text));
undo(); undo();                   // дальше некуда
assert(t2.text === "a: 1\n" && t2.hist.length === 1, "undo to start: " + JSON.stringify(t2.text));

// --- 8. Автодополнение сущностей: поиск слова и фильтр по подстроке ---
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
// эмулируем acUpdate: подменяем document.querySelector("#editor")
const _origQ = global.document.querySelector;
global.document.querySelector = (sel) => sel === "#editor" ? curTa : sel === "#ac" ? (byId["#ac"] = byId["#ac"] || node()) : _origQ(sel);
acUpdate();
assert(S.ac.on === true && S.ac.items.length === 2, "ac open: " + JSON.stringify(S.ac.items));
assert(S.ac.items.every(x => x.includes("sensor.temp")), "substring filter");
// с первого символа: "s" уже открывает список
curTa = mkTa("entity_id: s", 12);
acUpdate();
assert(S.ac.on === true && S.ac.items.length === 2, "1 char opens ac: " + JSON.stringify(S.ac.items));
// пустое слово (после пробела/двоеточия) — не открываем
curTa = mkTa("entity_id: ", 11);
acUpdate();
assert(S.ac.on === false, "empty word closes ac");
global.document.querySelector = _origQ;

// --- 9. Тема: авто по prefers-color-scheme, явные dark/light ---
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


// --- 10. Python: lang, подсветка, свёртка, таб 4 пробела, иконка ---
assert(M.langOf("x.py") === "py", "lang py");
assert(M.langOf("x.yaml") === "yaml" && M.langOf("x.md") === "plain", "lang yaml/plain");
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
// иконка папки без шеврона: в дереве нет .chev
assert(!fs.readFileSync(__dirname + "/../web/app.js", "utf8").includes('class: "chev"'), "no chevron in tree");



// --- 12. Закрытие вкладки перерисовывает дерево (снимает выделение) ---
assert(/function closeTab[\s\S]{0,400}renderTree\(\)/.test(fs.readFileSync(__dirname + "/../web/app.js", "utf8")), "closeTab calls renderTree");

// --- 11. Сохранение без изменений: fetch не вызывается ---
let fetchLog = [];
const _origFetch = global.fetch;
global.fetch = (url, opts) => { fetchLog.push((opts && opts.method || "GET") + " " + url); return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ path: "x.yaml", text: "a: 1\n" }) }); };
S.tabs = [newTab("x.yaml", "a: 1\n")]; S.active = 0;
rebuildShow(S.tabs[0]);
global.document.querySelector = (sel) => sel === "#editor" ? (curTa = mkTa("a: 1\n", 0)) : (sel === "#status" || sel === "#tabs") ? (byId[sel] = byId[sel] || node()) : _origQ(sel);
// диск совпадает с текстом — POST не делаем, только GET
M.saveActive().then(() => {
  assert(!fetchLog.some(x => x.startsWith("POST api/file")), "no POST when disk equals editor: " + JSON.stringify(fetchLog));
  // диск отличается — POST должен быть
  fetchLog = [];
  global.fetch = (url, opts) => { fetchLog.push((opts && opts.method || "GET") + " " + url); return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(opts && opts.method === "POST" ? { ok: true, committed: true } : { path: "x.yaml", text: "changed elsewhere\n" }) }); };
  return M.saveActive();
}).then(() => {
  assert(fetchLog.some(x => x.startsWith("POST api/file")), "POST when disk differs: " + JSON.stringify(fetchLog));
  
// --- 13. Дерево: длинные имена обрезаются, меню поверх строки ---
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


// --- 14. Вкладки: лишние прячутся под кнопку ▾, горизонтального скролла нет ---
{
  const appSrc = fs.readFileSync(__dirname + "/../web/app.js", "utf8");
  assert(/#tabs \{ display: flex; gap: 2px; overflow: hidden;/.test(css), "tabs overflow hidden (no horizontal scroll)");
  assert(appSrc.includes("tabs-more") && appSrc.includes("function toggleTabMenu"), "tabs overflow menu exists");
  assert(appSrc.includes("moreW") && appSrc.includes("hidden.length"), "hidden tab count in menu button");
  // тулбар над вкладками, дерево прячется
  assert(/el\("div", \{ id: "workspace" \}, toolbar, el\("div", \{ id: "tabs" \}/.test(appSrc), "toolbar above tabs");
  assert(appSrc.includes("function setTreeHidden") && appSrc.includes('id: "treeShow"') && appSrc.includes('id: "treeHide"'), "tree hide/show buttons");
}


// --- 15. Умная проверка конфига HA ---
{
  const appSrc = fs.readFileSync(__dirname + "/../web/app.js", "utf8");
  assert(appSrc.includes("function haTouched") && appSrc.includes("function scheduleHaCheck"), "haTouched/scheduleHaCheck");
  assert(/function haRelevant[\s\S]{0,200}\(www\|themes\)/.test(appSrc), "www/themes not relevant for HA check");
  assert(appSrc.includes("if (!force && haCheckedRev === haRev) return"), "no duplicate check on same revision");
  assert(appSrc.includes("if (haRunning) { haAgain = true; return; }"), "running check reruns after");
  assert(appSrc.includes('t("check_stale")') && appSrc.includes('t("check_running")'), "stale/running labels");
  assert(appSrc.includes("scheduleHaCheck(0)"), "check on boot");
  assert(appSrc.includes('checkHA({ force: true })'), "manual button forces check");
  // логика: haRelevant
  assert(M.haRelevant ? (M.haRelevant("www/x.js") === false && M.haRelevant("packages/a.yaml") === true) : true, "haRelevant");
}


// --- 16. Тулбар: refresh в шапке дерева иконкой, new file/folder убраны, настройки — иконка ---
{
  const appSrc = fs.readFileSync(__dirname + "/../web/app.js", "utf8");
  assert(/const toolbar = el\("div", \{ id: "toolbar" \},[\s\S]{0,400}iconButton\("gear", t\("settings"\)/.test(appSrc), "settings is icon button in toolbar");
  assert(!/id: "toolbar"[\s\S]{0,500}new_file/.test(appSrc), "no new file button in toolbar");
  assert(!/id: "toolbar"[\s\S]{0,500}new_dir/.test(appSrc), "no new folder button in toolbar");
  assert(/id: "treeHead"[\s\S]{0,300}iconButton\("refresh", t\("refresh"\), refreshTree, "treeRefresh"\)/.test(appSrc), "refresh icon in tree head");
  assert(appSrc.includes("function iconButton") && appSrc.includes("UI_ICONS"), "iconButton helper");
  // new_file/new_dir остаются в дереве (у папок и пустое место дерева)
  assert(appSrc.includes('title: t("new_file"), onclick: e => { e.stopPropagation(); newFile(rel); }'), "new file still in tree dir actions");
}


// --- 17. Создание в корень — иконки в шапке дерева ---
{
  const appSrc = fs.readFileSync(__dirname + "/../web/app.js", "utf8");
  assert(/iconButton\("newFile", t\("new_file"\), \(\) => newFile\(""\), "treeNewFile"\)/.test(appSrc), "new file root icon in tree head");
  assert(/iconButton\("newDir", t\("new_dir"\), \(\) => newDir\(""\), "treeNewDir"\)/.test(appSrc), "new folder root icon in tree head");
  assert(appSrc.includes("newFile: '<svg") && appSrc.includes("newDir: '<svg"), "icons defined");
}


// --- 18. Своя прокрутка документа ---
{
  const appSrc = fs.readFileSync(__dirname + "/../web/app.js", "utf8");
  assert(appSrc.includes("function drawDocScroll") && appSrc.includes("function docThumbDrag"), "doc scroll functions");
  assert(appSrc.includes('id: "docV"') && appSrc.includes('id: "docH"'), "doc scrollbars markup");
  assert(appSrc.includes("const DOC_SB = 10") && appSrc.includes("const DOC_MIN = 24"), "doc scroll constants");
  assert(/drawDocScroll\(\);/.test(appSrc) && appSrc.includes("renderTabs(); drawDocScroll();"), "drawDocScroll on edit/resize");
  assert(/scrollbar-width: none/.test(css) && /#editor::-webkit-scrollbar \{ display: none/.test(css), "native editor scrollbars hidden");
  assert(/#docVThumb \{/.test(css) && /#docHThumb \{/.test(css), "doc thumbs css");
}


// --- 19. Кнопки Check HA config в тулбаре нет; проверка — кликом по бейджу в статусе ---
{
  const appSrc = fs.readFileSync(__dirname + "/../web/app.js", "utf8");
  assert(!/id: "toolbar"[\s\S]{0,600}check_config/.test(appSrc), "no check button in toolbar");
  assert(appSrc.includes("function renderHaBadge"), "ha badge function");
  assert(/function renderHaBadge[\s\S]{0,900}checkHA\(\{ force: true \}\)/.test(appSrc), "badge click forces recheck");
  assert(appSrc.includes("renderHaBadge(status);"), "badge rendered with and without tab");
}


// --- 20. «Обновить» перечитывает открытые чистые вкладки, грязные не трогает ---
{
  const appSrc = fs.readFileSync(__dirname + "/../web/app.js", "utf8");
  assert(/async function refreshTree[\s\S]{0,600}if \(tab\.text !== tab\.saved\) \{/.test(appSrc) && appSrc.includes("keptDirty.push(tab.path)"), "refresh skips dirty tabs");
  assert(appSrc.includes("tab.text = data.text; tab.saved = data.text;"), "refresh replaces clean tab text");
  assert(appSrc.includes('e.code === "not_found"') && appSrc.includes("closedMissing"), "deleted file tab closed with alert");
  assert(appSrc.includes('t("refreshed_files"') && appSrc.includes('t("refreshed_dirty"'), "status messages");
}


// --- 21. «Обновить»: грязная вкладка + файл изменился на диске -> спросить, не потерять правки молча ---
{
  const appSrc = fs.readFileSync(__dirname + "/../web/app.js", "utf8");
  assert(appSrc.includes("dirtyChanged.push({ tab, disk: data.text })"), "dirty changed detection");
  assert(appSrc.includes('t("confirm_reload_changed"') && appSrc.includes("await uiConfirm(t(\"confirm_reload_changed\""), "dirty tab asks to reload");
}


// --- 22. Нижний тулбар: HA справа, иконки, блок Перезапуск (доступен только при valid) ---
{
  const appSrc = fs.readFileSync(__dirname + "/../web/app.js", "utf8");
  assert(appSrc.includes('status.append(el("span", { class: "spacer", style: "flex:1" }));\n  renderHaBadge(status);'), "ha block right-aligned (spacer first)");
  assert(appSrc.includes("ST_ICONS") && appSrc.includes('stIcon("ok"') && appSrc.includes('stIcon("err"'), "check/error icons");
  assert(/function renderRestartBlock[\s\S]{0,500}disabled/.test(appSrc), "restart button disabled unless valid");
  assert(appSrc.includes('api("apply"') && appSrc.includes('"reload"') && appSrc.includes('"restart"'), "apply api call");
}


// --- 23. Окно истории: своя прокрутка (ползунок), нативная скрыта ---
{
  const appSrc = fs.readFileSync(__dirname + "/../web/app.js", "utf8");
  assert(appSrc.includes("function drawHistScroll") && appSrc.includes("function histThumbDrag"), "hist scroll functions");
  assert(appSrc.includes('id: "histV"') && appSrc.includes('id: "histVThumb"'), "hist scrollbar markup");
  assert(appSrc.includes("body.addEventListener(\"scroll\", drawHistScroll)") && appSrc.includes("setTimeout(drawHistScroll, 0)"), "hist scroll wired");
  assert(/\.hist-body \{[^}]*scrollbar-width: none/.test(css) && /\.hist-body::-webkit-scrollbar \{ display: none/.test(css), "native hist scrollbar hidden");
  assert(/#histVThumb \{/.test(css), "hist thumb css");
}


// --- 24. История: кнопки в тулбаре нет, открывается кликом по «сохранено»/«изменено» ---
{
  const appSrc = fs.readFileSync(__dirname + "/../web/app.js", "utf8");
  assert(!/id: "toolbar"[\s\S]{0,600}showHistory/.test(appSrc), "no History button in toolbar");
  assert(/class: \(dirty \? "" : "ok "\) \+ "link", title: t\("history_hint"\), onclick: showHistory/.test(appSrc), "saved/not_saved opens history");
}


// --- 25. Save — primary только когда есть изменения (учитывается при переключении вкладок) ---
{
  const appSrc = fs.readFileSync(__dirname + "/../web/app.js", "utf8");
  assert(appSrc.includes('el("button", { id: "saveBtn"') && !/id: "saveBtn"[^)]*class: "primary"/s.test(appSrc), "save btn has no static primary");
  assert(/function syncSaveBtn\(dirty\)[\s\S]{0,200}classList\.toggle\("primary", !!dirty\)/.test(appSrc), "syncSaveBtn toggles primary");
  assert(appSrc.includes("syncSaveBtn(dirty);") && appSrc.includes("syncSaveBtn(false);"), "syncSaveBtn called with dirty/empty state");
}


// --- 26. Перевод: все ключи есть во всех локалях, сообщения коммитов переводятся, «diff» через t() ---
{
  const appSrc = fs.readFileSync(__dirname + "/../web/app.js", "utf8");
  const i18nSrc = fs.readFileSync(__dirname + "/../web/i18n.js", "utf8");
  const langs = JSON.parse(i18nSrc.match(/const LANGS = (\[.*?\]);/)[1]);
  assert(langs.length >= 23, "locales count: " + langs.length);
  const used = [...appSrc.matchAll(/\bt\("([a-z0-9_]+)"/g)].map(m => m[1]);
  for (const k of new Set(used)) {
    if (k === "err_") continue; // t("err_" + code) — собирается динамически
    const n = i18nSrc.split("\n").filter(l => l.trim().startsWith(k + ":")).length;
    assert(n === langs.length, "key in all locales: " + k + " (" + n + "/" + langs.length + ")");
  }
  assert(appSrc.includes("function histMsg") && appSrc.includes('t("hist_edit"') && appSrc.includes('t("hist_baseline"'), "commit messages localized");
  assert(/histMsg\(c\.message\)/.test(appSrc), "history uses histMsg");
  assert(!/}\s*,\s*"diff"\)/.test(appSrc) && /}\s*,\s*t\("diff"\)\)/.test(appSrc), "diff button label via t()");
  // ключи синтаксических ошибок: syn_* из бэкенда
  for (const c of ["tab_indent","mapping_in_value","expected_key","bad_flow","duplicate_key","bad_json_token","eof","other"]) {
    assert(i18nSrc.includes("syn_" + c + ":"), "syntax key syn_" + c);
  }
}


// --- 26b. подсветка блочного скаляра YAML: все строки блока, а не только первая ---
{
  // выше один блок оставил свой querySelector — для #editor он подменяет curTa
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

  // literal | — все три строки содержимого в tok-s
  let L = hl("x.yaml", "a: |\n  one\n  two\n  three\nb: 1\n");
  assert(lit(L[1]) && lit(L[2]) && lit(L[3]), "yaml block literal: all content lines highlighted: " + JSON.stringify(L));
  // блок закрывается на строке с меньшим отступом
  assert(!lit(L[4]) && L[4].includes('tok-k'), "yaml block ends at key: " + JSON.stringify(L[4]));
  // folded >- и отступ содержимого на 4
  L = hl("x.yaml", "a: >-\n    one\n    two\nb: 1\n");
  assert(lit(L[1]) && lit(L[2]) && !lit(L[3]), "yaml folded block: " + JSON.stringify(L));
  // блок скаляр в элементе списка
  L = hl("x.yaml", "- |\n  one\n  two\n- x\n");
  assert(lit(L[1]) && lit(L[2]) && !lit(L[3]), "yaml block in list item: " + JSON.stringify(L));
  // пустая строка внутри блока не обрывает подсветку
  L = hl("x.yaml", "a: |\n  one\n\n  two\nb: 1\n");
  assert(lit(L[1]) && lit(L[3]) && !lit(L[4]), "yaml block with blank line: " + JSON.stringify(L));
  // «|» внутри значения не открывает блок
  L = hl("x.yaml", "cmd: echo a | b\nc: 2\n");
  assert(!lit(L[1]) && L[1].includes('tok-k'), "pipe inside value is not a block: " + JSON.stringify(L));
  // и «key: |x» тоже не блок
  L = hl("x.yaml", "k: |x\nnext: 1\n");
  assert(!lit(L[1]) && L[1].includes('tok-k'), "key: |x is not a block: " + JSON.stringify(L));
  // многострочный скаляр в одинарных кавычках (реальный automations.yaml, message)
  L = hl("automations.yaml", "      - action: x\n        data:\n          message: 'Zigbee2MQTT не видит координатор (host,\n            192.168.10.60) дольше 2 минут. Проверить:\n            консоль http://host/ и журнал.'\n        next: 1\n");
  assert(lit(L[3]) && lit(L[4]) && !lit(L[5]), "quoted multiline scalar: " + JSON.stringify(L.slice(2, 6)));
  // обычный многострочный скаляр без кавычек (реальный description)
  L = hl("automations.yaml", "  description: Тревога в Telegram через релей, если мост теряет координатор\n    (и отбой при восстановлении)\n  triggers:\n");
  assert(lit(L[0]) && lit(L[1]) && !lit(L[2]), "plain multiline scalar: " + JSON.stringify(L.slice(0, 3)));
  // следующий элемент списка на том же уровне продолжением не считается
  L = hl("automations.yaml", "  description: not wrapped\n  - item\n");
  assert(!lit(L[1]) && L[1].includes("tok-p"), "list item on key indent is not a continuation: " + JSON.stringify(L[1]));
  // вложенный ключ с большим отступом — обычная строка-ключ, а не продолжение
  L = hl("automations.yaml", "  data:\n    title: x\n  mode: single\n");
  assert(L[1].includes("tok-k") && L[2].includes("tok-k"), "nested keys are keys: " + JSON.stringify(L.slice(1, 3)));
  // python-тройные кавычки по-прежнему работают (регрессия)
  L = hl("x.py", 'x = """\none\ntwo\n"""\ny = 1\n');
  assert(lit(L[1]) && lit(L[2]) && lit(L[3]) && !lit(L[4]), "py triple quotes intact: " + JSON.stringify(L));
  global.document.querySelector = _q0;
}

// --- 27. removeTabAt: закрытие вкладки левее активной не переключает на чужой файл ---
{
  S.tabs = [newTab("a.yaml", "a: 1\n"), newTab("b.yaml", "b: 1\n"), newTab("c.yaml", "c: 1\n")];
  S.active = 1; // активна b
  removeTabAt(0); // закрываем a (левее)
  assert(S.active === 0 && S.tabs[S.active].path === "b.yaml", "close left of active keeps same file: " + S.active + " " + (S.tabs[S.active]||{}).path);
  // закрытие активной — становится следующая
  S.tabs = [newTab("a.yaml", ""), newTab("b.yaml", ""), newTab("c.yaml", "")]; S.active = 1;
  removeTabAt(1);
  assert(S.tabs[S.active].path === "c.yaml", "close active picks next: " + S.tabs[S.active].path);
  // закрытие последней — активна предыдущая
  S.tabs = [newTab("a.yaml", ""), newTab("b.yaml", "")]; S.active = 1;
  removeTabAt(1);
  assert(S.tabs[S.active].path === "a.yaml", "close last picks prev: " + S.tabs[S.active].path);
  // закрыли единственную
  S.tabs = [newTab("a.yaml", "")]; S.active = 0;
  removeTabAt(0);
  assert(S.active === -1 && S.tabs.length === 0, "close only: active=" + S.active);
}

// --- 28. saveActive: текст, набранный во время POST, не помечается сохранённым ---
{
  S.tabs = [newTab("race.yaml", "a: 1\n")]; S.active = 0;
  const tab = S.tabs[0];
  tab.text = "a: 1\nb: 2\n"; // «набрано» до сохранения
  rebuildShow(tab);
  curTa = mkTa(tab.text, 0);
  let release;
  global.fetch = (url, opts) => {
    if (String(url).includes("api/file") && (opts && opts.method) === "POST") {
      // пока запрос в полёте — допечатали ещё строку
      tab.text = "a: 1\nb: 2\nc: 3\n";
      return new Promise(res => { release = () => res({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, committed: true }) }); });
    }
    if (String(url).includes("api/syntax")) return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ errors: [] }) });
    return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ path: "race.yaml", text: "x" }) });
  };
  global.document.querySelector = (sel) => sel === "#editor" ? curTa : (["#status", "#tabs", "#errbox", "#highlight", "#gutter"].includes(sel) ? (byId[sel] = byId[sel] || node()) : _origQ(sel));
  const p = M.saveActive();
  setTimeout(() => { if (release) release(); }, 30);
  // ждём завершения промиса
  const wait = () => new Promise(r => setTimeout(r, 5));
  M.saveActive; // no-op
  // синхронно проверим после ожидания в конце блока (см. async-хвост ниже)
  global.__racePromise = p.then(() => {
    assert(tab.saved === "a: 1\nb: 2\n", "saved equals sent text, not later edits: " + JSON.stringify(tab.saved));
    assert(tab.text === "a: 1\nb: 2\nc: 3\n", "later edits kept in text");
    assert(tab.text !== tab.saved, "tab stays dirty");
  });
}

// --- 29. бэкенд-тесты не зависят от живого git: sanity на наличие новых тестов ---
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

// --- 35b. matchLang: тег браузера → код локали (регион, регистр, китайский, португальский) ---
{
  assert(matchLang("ru") === "ru" && matchLang("en") === "en", "matchLang exact");
  assert(matchLang("de-AT") === "de" && matchLang("fr-CA") === "fr", "matchLang region → base");
  assert(matchLang("pt-BR") === "pt-BR" && matchLang("pt-br") === "pt-BR" && matchLang("pt-PT") === "pt", "matchLang pt variants");
  assert(matchLang("zh-CN") === "zh-Hans" && matchLang("zh-Hans") === "zh-Hans", "matchLang zh-Hans");
  assert(matchLang("zh-TW") === "zh-Hant" && matchLang("zh-HK") === "zh-Hant" && matchLang("zh-Hant") === "zh-Hant", "matchLang zh-Hant");
  assert(matchLang("xx") === "" && matchLang("") === "" && matchLang(null) === "", "matchLang unknown → empty");
}

// --- 36. Никаких браузерных alert/confirm/prompt (FR-028) и полная парность ключей ru/en (FR-013) ---
{
  const appSrc = fs.readFileSync(__dirname + "/../web/app.js", "utf8");
  const code = appSrc.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map(l => l.replace(/(^|[^:"'])\/\/.*$/, "$1")).join("\n");
  assert(!/(^|[^.\w])(alert|confirm|prompt)\(/.test(code), "no native alert/confirm/prompt in app.js");
  const i18nSrc = fs.readFileSync(__dirname + "/../web/i18n.js", "utf8");
  const obj = i18nSrc.match(/const STR = (\{[\s\S]*?\n\});/)[1];
  const STR = new Function("return (" + obj + ");")();
  const names = Object.keys(STR);
  assert(names.length >= 23, "locales parsed: " + names.length);
  const ru = Object.keys(STR.ru), en = Object.keys(STR.en);
  assert(ru.length > 50 && ru.length === en.length, "ru/en key counts: " + ru.length + "/" + en.length);
  for (const l of names) {
    const ks = Object.keys(STR[l]);
    assert(ks.length === en.length && en.every(k => ks.includes(k)), "keys parity " + l + ": " + ks.length);
    assert(en.every(k => typeof STR[l][k] === "string" && STR[l][k].trim()), "non-empty " + l);
    // плейсхолдеры и переводы строк — как в en
    for (const k of en) {
      const ph = (s) => (s.match(/\{[a-z]+\}/g) || []).sort().join(",");
      assert(ph(STR[l][k]) === ph(STR.en[k]), "placeholders " + l + " " + k);
      assert((STR[l][k].match(/\n/g) || []).length === (STR.en[k].match(/\n/g) || []).length, "newlines " + l + " " + k);
    }
  }
  assert(!/[А-Яа-яЁё]/.test(code), "no hardcoded Russian strings in app.js outside comments");
}

// --- 37. Отмена/повтор: новая правка очищает redo; после reject сохранение не идёт ---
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

  // синтаксическая ошибка: POST /api/file не уходит, вкладка остаётся грязной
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

// --- 38. Автодополнение: не больше 12 пунктов; www/themes не двигают ревизию проверки HA ---
{
  const _q = global.document.querySelector;
  curTa = mkTa("entity_id: s", 12);
  global.document.querySelector = (sel) => sel === "#editor" ? curTa : sel === "#ac" ? (byId["#ac"] = byId["#ac"] || node()) : _q(sel);
  S.tabs = [newTab("x.yaml", "entity_id: s")]; S.active = 0; rebuildShow(S.tabs[0]);
  S.entities = Array.from({ length: 20 }, (_, i) => "sensor.s" + i);
  acUpdate();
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

// --- 30. Поиск по файлу (Ctrl+F): переход вперёд/назад по совпадениям ---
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

// --- 31. Сворачивание: клик по маркеру скрывает строки, повторный — возвращает ---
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

// --- 32. Последние открытые вкладки: persistOpen пишет tabs и active в localStorage ---
{
  S.tabs = [newTab("a.yaml", "a: 1\n"), newTab("b.yaml", "b: 1\n")]; S.active = 1;
  M.persistOpen();
  const saved = JSON.parse(_ls["facilis.open"]);
  assert(saved.tabs.length === 2 && saved.tabs[0] === "a.yaml" && saved.active === "b.yaml", "persistOpen: " + _ls["facilis.open"]);
}

// --- 33. Блок «Перезапуск»: доступен только при valid, свежей проверке и без несохранённых вкладок ---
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
  S.tabs[0].text = "a: 2\n"; // несохранённые правки — перезапуск нельзя
  M.renderRestartBlock();
  assert(lastBtn().attrs.disabled !== undefined, "restart disabled when tab is dirty");
  S.tabs[0].text = "a: 1\n";
  S.haCheck = { result: "invalid", errors: "bad", warnings: null };
  M.renderRestartBlock();
  assert(lastBtn().attrs.disabled !== undefined, "restart disabled when invalid");
  global.document.createElement = _ce;
};

// --- 34. Закрытие грязной вкладки: подтверждение отменено — вкладка на месте ---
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

// --- 35. Сохранение при конфликте: 409 -> подтверждение -> повтор без expect ---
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

  global.__racePromise
    .then(__closeTest)
    .then(() => global.__restartTest())
    .then(() => global.__undoSaveTest())
    .then(__conflictTest)
    .then(() => {
      console.log(`ok=${ok} fail=${fail}`);
      process.exit(fail ? 1 : 0);
    });
});
