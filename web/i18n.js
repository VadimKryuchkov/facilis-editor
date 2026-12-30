// Translations engine. The strings of each language live in web/i18n.<lang>.js; here only
// the language list, the lookup and the one-language loader. A new language is added by
// dropping web/i18n.<lang>.js and listing it in LANGS.
const LANGS = ["en","ru","de","nl","fr","es","it","pl","pt","pt-BR","sv","cs","da","nb","ro","uk","hu","fi","zh-Hans","zh-Hant","ja","ko","tlh"];
const LANG_NAMES = {"en":"English", "ru":"Русский", "de":"Deutsch", "nl":"Nederlands", "fr":"Français", "es":"Español", "it":"Italiano", "pl":"Polski", "pt":"Português", "pt-BR":"Português (BR)", "sv":"Svenska", "cs":"Čeština", "da":"Dansk", "nb":"Norsk bokmål", "ro":"Română", "uk":"Українська", "hu":"Magyar", "fi":"Suomi", "zh-Hans":"简体中文", "zh-Hant":"繁體中文", "ja":"日本語", "ko":"한국어", "tlh":"tlhIngan Hol"};
// The loaded strings: STR[lang][key]. The language files fill window.I18N_STR; STR is the same
// object, so a file that arrives later is visible at once. Only the language in use is loaded
// (the loader below brings in i18n.<lang>.js synchronously before the first t() call).
window.I18N_STR = window.I18N_STR || {};
const STR = window.I18N_STR;

// Browser or app option tag → locale code: zh-CN→zh-Hans, zh-TW/HK→zh-Hant, pt-BR→pt-BR, de-AT→de.
function matchLang(tag) {
  if (!tag) return "";
  const raw = String(tag).replace("_", "-");
  if (LANGS.includes(raw)) return raw;
  const l = raw.toLowerCase();
  if (LANGS.includes(l)) return l;
  if (l === "pt-br") return "pt-BR";
  if (l.startsWith("zh")) return /-(hant|tw|hk|mo)(-|$)/.test(l) ? "zh-Hant" : "zh-Hans";
  const base = l.split("-")[0];
  return LANGS.includes(base) ? base : "";
}

const envLang = (document.documentElement.dataset.lang || "").replace("__LANG__", "");
let lang = matchLang(localStorage.getItem("facilis.lang"))
  || matchLang(envLang)
  || matchLang(navigator.language)
  || "en";
if (!LANGS.includes(lang)) lang = "en";

// Load one language file synchronously (document.write keeps the script order in index.html;
// the version in the query string is substituted by the server, as for every .js asset).
function loadLang(l) {
  if (STR[l]) return true;
  // the version comes from this script's own URL (the server adds .js?v=<version> in index.html)
  const cur = document.currentScript;
  const raw = cur && cur.src ? cur.src.slice(cur.src.indexOf("?")) : "";
  // only a plain ?v=<version> goes into the tag: the URL comes from the DOM
  const q = /^\?v=[0-9A-Za-z._-]+$/.test(raw) ? raw : "";
  document.write('<script src="i18n.' + l + '.js' + q + '"><\/script>');
  return !!STR[l];
}
loadLang(lang);
// English is the fallback for a missing key
if (lang !== "en") loadLang("en");
if (document.documentElement) document.documentElement.lang = lang;

function t(key, params) {
  let s = (STR[lang] && STR[lang][key]) || (STR.en && STR.en[key]) || key;
  if (params) for (const k of Object.keys(params)) s = s.replace("{" + k + "}", params[k]);
  return s;
}
function setLang(l) { if (LANGS.includes(l)) { lang = l; localStorage.setItem("facilis.lang", l); } }
