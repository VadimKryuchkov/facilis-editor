// Autocompletion for YAML files.
// Two sources: Home Assistant keys and enum values from web/ha-schema.js (generated from the
// Home Assistant JSON Schema), and entity_id values from the live Home Assistant API.

(function () {
  const HA = window.HA_SCHEMA || {
    root: [], automation: [], script: [], actions: [], triggers: {}, conditions: {},
    triggerCommon: [], conditionCommon: [], triggerTypes: [], conditionTypes: [], enums: {},
  };
  // The dictionary in effect: the Home Assistant one, or the schema of another app whose file
  // is open (window.APP_SCHEMAS, matched by path). Switched by app.js on tab change.
  let H = HA;
  window.AC_USE_TABLE = (table) => { H = table || HA; };

  const BLOCK = {
    triggers: "trigger", trigger: "trigger",
    conditions: "condition", condition: "condition",
    actions: "action", action: "action", sequence: "action",
  };

  const indentOf = (s) => s.match(/^ */)[0].length;
  const keyOf = (s) => {
    const m = s.match(/^\s*(?:-\s+)?([\w.$@/-]+)\s*:/);
    return m ? m[1] : null;
  };
  const valueOf = (s) => {
    const m = s.match(/^\s*(?:-\s+)?[\w.$@/-]+\s*:\s*(\S+)/);
    return m ? m[1] : null;
  };
  const uniq = (arr) => [...new Set(arr)].sort();

  // ancestor chain of a line: [{key, value, indent}] from the document root down
  function ancestors(pre) {
    const chain = [];
    let indent = Infinity;
    for (let i = pre.length - 1; i >= 0; i--) {
      const l = pre[i];
      if (!l.trim() || l.trim().startsWith("#")) continue;
      const ind = indentOf(l);
      if (ind < indent) {
        chain.unshift({ key: keyOf(l), value: valueOf(l), indent: ind, line: l });
        indent = ind;
      }
    }
    return chain;
  }

  // keys of an integration path ("mqtt.sensor") from the generated tree; a "*" segment stands
  // for a user-chosen name ("input_boolean: my_flag:")
  function treeKeys(chain) {
    if (!H.tree) return null;
    // a custom-component package: the whole document is the integration's block
    if (H.rootKey) {
      const first = chain[0];
      const rest = first && first.key === H.rootKey ? chain.slice(1) : chain;
      let path = "";
      let keys = H.root;
      for (const a of rest) {
        if (!a.key) continue;
        const next = path ? path + "." + a.key : a.key;
        const hit = H.tree[next] || H.tree[next + ".*"];
        if (!hit) break;
        path = next;
        keys = hit;
      }
      return keys;
    }
    let path = "";
    let keys = null;
    for (const a of chain) {
      if (!a.key) continue;
      const next = path ? path + "." + a.key : a.key;
      // exact path first, then a named entry ("input_boolean: my_flag:" -> "input_boolean.*")
      let hit = H.tree[next];
      let stored = next;
      if (!hit) {
        // a named entry of THIS key: "homeassistant.packages.input_boolean" -> "...input_boolean.*"
        const star = next + ".*";
        hit = H.tree[star];
        stored = star;
      }
      // a package name ("homeassistant: packages: my_pkg:") is a user-chosen level the tree omits
      if (!hit && /(^|\.)packages$/.test(path)) continue;
      if (!hit) break;
      path = stored;
      keys = hit;
    }
    return keys;
  }

  // keys allowed at the caret's position in the document
  function keyCandidates(pre, indent) {
    // nearest ancestor with a smaller indent
    let parent = null;
    for (let i = pre.length - 1; i >= 0; i--) {
      const l = pre[i];
      if (!l.trim() || l.trim().startsWith("#")) continue;
      if (indentOf(l) < indent) { parent = l; break; }
    }
    if (!parent) return indent === 0 ? (H.root || []) : [];
    // custom-component package: keys at the top level of the file
    if (H.rootKey) {
      const atRoot = indent === 0 && !pre.some(l => l.trim() && !l.trim().startsWith("#"));
      if (atRoot) return H.rootKey ? [H.rootKey] : [];
      const chain0 = ancestors(pre);
      const fromTree0 = treeKeys(chain0);
      if (fromTree0 && fromTree0.length) return fromTree0;
    }
    // generic path lookup first: an integration block ("mqtt:" -> "sensor:" -> item keys) has its
    // own key set in the generated tree, independent of automation/script shapes
    const chain = ancestors(pre);
    const fromTree = treeKeys(chain);
    if (fromTree && fromTree.length) return fromTree;
    // an item of a list ("- platform: state") inherits the block of the key above it:
    // the keys are those of the trigger/condition/action type from platform:/trigger:/condition:
    if (/^\s*-\s/.test(parent)) {
      const clause = keyOf(parent);
      const type = valueOf(parent);
      const outer = pre.slice(0, pre.lastIndexOf(parent)).reverse().find(x => x.trim() && !x.trim().startsWith("#") && indentOf(x) < indentOf(parent));
      const outerKey = outer && keyOf(outer);
      const outerBlock = outerKey && BLOCK[outerKey];
      if ((clause === "platform" || clause === "trigger") && outerBlock === "trigger") {
        return type && H.triggers[type] ? uniq(H.triggers[type]) : uniq(H.triggerCommon);
      }
      if (clause === "condition" && outerBlock === "condition") {
        return type && H.conditions[type] ? uniq(H.conditions[type]) : uniq(H.conditionCommon);
      }
      if (outerBlock === "trigger") return uniq(H.triggerCommon);
      if (outerBlock === "condition") return uniq(H.conditionCommon);
      if (outerBlock === "action") return H.actions;
    }
    // a non-HA schema has no automation blocks; its keys all come from the tree
    if (!H.automation) return [];
    const key = keyOf(parent);
    const block = key && BLOCK[key];
    if (block === "trigger") {
      // "- trigger: state" fixes the type for the rest of this item
      const type = valueOf(parent);
      if (type && H.triggers[type]) return uniq(H.triggers[type]);
      return uniq(H.triggerCommon.concat(H.triggerTypes));
    }
    if (block === "condition") {
      const type = valueOf(parent);
      if (type && H.conditions[type]) return uniq(H.conditions[type]);
      return uniq(H.conditionCommon.concat(H.conditionTypes));
    }
    if (block === "action") return H.actions;
    // a list item ("- id: ...", "- alias: ...") is an automation item
    if (/^\s*-\s/.test(parent)) return H.automation;
    // inside a script ("script:" -> "name:" -> keys)
    for (let i = pre.length - 1; i >= 0; i--) {
      if (indentOf(pre[i]) === 0 && keyOf(pre[i]) === "script") return H.script;
    }
    if (indentOf(parent) === 0) return H.root;
    return [];
  }

  // values for a known key on this line, chosen by the schema's value kind:
  // enum -> its values, bool -> true/false, entity -> live entities, anything else -> nothing
  function valueCandidates(key) {
    if (H === HA) {
      // live lists from the installed Home Assistant: the new-style platforms (light.turned_on)
      // are not in the static dictionary at all, and the legacy ones (state, time) are only there
      if (key === "condition") return uniq((H.conditionTypes || []).concat(S.liveConditions || []));
      if (key === "trigger" || key === "platform") return uniq((H.triggerTypes || []).concat(S.liveTriggers || []));
      if (key === "action" || key === "service" || key === "service_template") return (S.services || []).slice(0, 400);
    }
    if (H.enums && H.enums[key]) return H.enums[key];
    const kind = H.kinds && H.kinds[key];
    if (kind === "bool") return ["true", "false"];
    if (kind === "entity") return (S.entities || []).slice(0, 200);
    return null; // unknown key or a free-form value: no list
  }

  // the key a list item belongs to: the nearest line above with a smaller indent
  function listOwner(pre, indent) {
    for (let i = pre.length - 1; i >= 0; i--) {
      const l = pre[i];
      if (!l.trim() || l.trim().startsWith("#")) continue;
      if (indentOf(l) < indent) return keyOf(l);
    }
    return null;
  }

  function suggest(ta, open) {
    const v = ta.value, pos = ta.selectionStart;
    const upToCaret = v.slice(0, pos);
    const nl = upToCaret.lastIndexOf("\n");
    const line = upToCaret.slice(nl + 1);
    const pre = v.slice(0, nl < 0 ? 0 : nl).split("\n");
    const indent = indentOf(line);
    // inside an unclosed quoted string there is nothing to suggest
    if ((line.match(/"/g) || []).length % 2 || (line.match(/'/g) || []).length % 2) return [];
    // the word being typed right before the caret ("/" kept: /local/a.js is one word)
    const wm = line.match(/[A-Za-z0-9_.!/-]*$/);
    const word = wm ? wm[0].toLowerCase() : "";
    // open = the caret is on a fresh line after Enter or the list is already showing
    if (!word && !open) return [];
    // filtered list; when nothing matches, keep the whole list so the popup does not vanish
    // under the user's hands while typing
    const pick = (arr) => {
      const hit = arr.filter(x => x.toLowerCase().startsWith(word));
      return (hit.length ? hit : arr).slice(0, 12);
    };

    // a YAML tag in a value position, only where the schema allows one, and only while the
    // tag itself is being typed: "mode: !sec" -> !secret, "sensor: !inc" -> !include / dir_*
    const mTag = line.match(/^\s*(?:-\s+)?([\w.$@/-]+)\s*:\s*(!\S*)?$/);
    if (mTag && mTag[2] !== undefined) {
      const tags = (H.tags && H.tags[mTag[1]]) || [];
      if (tags.length) return pick(tags);
      // !secret is a plain YAML tag Home Assistant resolves in any scalar value, so it is
      // offered for keys the dictionary does not know (url:, password:, token: ...)
      return pick(["!secret"]);
    }

    // 5b: the argument of a tag that is already written — the folder tree for !include and
    // !include_dir_*, the key names of the secrets file for !secret. Rows come from
    // window.AC_PICK (app.js), which reads the config folder on the server.
    const mArg = line.match(/^\s*(?:-\s+)?([\w.$@/-]+)\s*:\s*(!\S+)[ \t]+([^\s'"]*)$/);
    if (mArg && window.AC_PICK) {
      // !secret works for any key, the rest only where the dictionary allows them
      const allowed = (H.tags && H.tags[mArg[1]]) || [];
      if (mArg[2] === "!secret" || allowed.includes(mArg[2])) return window.AC_PICK(mArg[2].slice(1), mArg[3]);
      return [];
    }
    ;

    // 5f: a list item of a list key that holds paths (extra_module_url, extra_html_url...):
    // offer the /local/... files of the www folder. Rows come from window.AC_LOCAL (app.js).
    if (window.AC_LOCAL && (word || open)) {
      const mItem = line.match(/^\s*-\s+(\S*)$/);
      if (mItem) {
        const owner = listOwner(pre, indent);
        if (owner && H.lists && H.lists.includes(owner) && /module|html|url/i.test(owner)) {
          const files = window.AC_LOCAL(/module/i.test(owner) ? ["js"] : ["html"]);
          const hit = word ? files.filter(f => f.toLowerCase().startsWith(word)) : files;
          return (hit.length ? hit : files).slice(0, 12);
        }
      }
    }

    // icon: — mdi: names (lazy-loaded list, web/mdi-icons.js via app.js loadMdi)
    const mIcon = line.match(/^\s*(?:-\s+)?icon\s*:\s*(mdi:)?([\w-]*)$/i);
    if (mIcon && H.kinds && H.kinds.icon === "string") {
      if (typeof window.AC_MDI === "function") {
        const names = window.AC_MDI();
        if (!names) return [];
        const pref = (mIcon[2] || "").toLowerCase();
        const hit = pref ? names.filter(n => n.startsWith(pref)) : names;
        return (hit.length ? hit : names).slice(0, 12).map(n => "mdi:" + n);
      }
      return [];
    }

    // a value of a known key on this line: "mode: s" -> single, "enabled: t" -> true
    const mVal = line.match(/^\s*(?:-\s+)?([\w.$@/-]+)\s*:\s*(.*)$/);
    if (mVal) {
      const vals = valueCandidates(mVal[1]);
      if (vals) return pick(vals);
      return []; // a value position of a free-form key: no suggestions at all
    }

    // at the start of a line: keys of the current block
    const keys = keyCandidates(pre, indent);
    if (!keys.length) return [];
    return word ? pick(keys) : keys.slice(0, 12);
  }

  // true when the caret sits in the value of a key that has a fixed set of values and the
  // value is not one of them yet (so Enter lists the values instead of adding a newline)
  function valuePosition(ta) {
    const up = ta.value.slice(0, ta.selectionStart);
    const line = up.slice(up.lastIndexOf("\n") + 1);
    if ((line.match(/"/g) || []).length % 2 || (line.match(/'/g) || []).length % 2) return false;
    const m = line.match(/^\s*(?:-\s+)?([\w.$@/-]+)\s*:\s*(.*)$/);
    if (!m) return false;
    const vals = valueCandidates(m[1]);
    if (!vals) return false;
    const typed = m[2].trim().toLowerCase();
    return !(typed && vals.some(v => v.toLowerCase() === typed));
  }

  // true whenever the caret is in the value of a key that has a fixed set of values
  function inValue(ta) {
    const up = ta.value.slice(0, ta.selectionStart);
    const line = up.slice(up.lastIndexOf("\n") + 1);
    if ((line.match(/"/g) || []).length % 2 || (line.match(/'/g) || []).length % 2) return false;
    const m = line.match(/^\s*(?:-\s+)?([\w.$@/-]+)\s*:\s*(.*)$/);
    return !!(m && valueCandidates(m[1]));
  }

  // is this item a schema key (then the editor adds ": " and opens its value list)?
  const KEY_SET = new Set([
    ...(HA.root || []), ...(HA.automation || []), ...(HA.script || []), ...(HA.actions || []),
    ...(HA.triggerCommon || []), ...(HA.conditionCommon || []),
    ...(HA.triggerTypes || []), ...(HA.conditionTypes || []),
    ...Object.values(HA.triggers || {}).flat(), ...Object.values(HA.conditions || {}).flat(),
  ]);

  // keys of the active non-HA schema: its root plus every key of its tree
  let appSet = null, appSetFor = null;
  function appKeySet() {
    if (appSetFor !== H) {
      appSet = new Set([...(H.root || [])]);
      for (const list of Object.values(H.tree || {})) for (const k of list) appSet.add(k);
      appSetFor = H;
    }
    return appSet;
  }

  // Keys the active dictionary does not know, as warnings. Only for tables whose schema lists
  // every allowed key (`closed`, a list of paths): there an unknown key is a typo. Home
  // Assistant's own dictionary has dynamic keys everywhere, so it never warns.
  function issues(text) {
    if (!H.closed) return [];
    const closed = new Set(H.closed);
    const extra = H.extra || {};
    const lines = text.split("\n");
    const out = [];
    const stack = []; // [{indent, key}]
    let block = -1;   // indent of a block scalar header (| or >): its body is text
    const hdr = /(?:^|\s)[|>][+-]?\d*\s*(?:#.*)?$/;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      const ind = indentOf(l);
      if (block >= 0) {
        if (!l.trim() || ind > block) continue;
        block = -1;
      }
      const t = l.trim();
      if (!t || t.startsWith("#")) continue;
      if (hdr.test(l) && keyOf(l)) { block = ind; continue; }
      if (t.startsWith("-")) continue; // list items keep the keys of their block
      // a quoted key is always a user's name ("'0xabc':"), never a schema key
      const key = keyOf(l) || ((l.match(/^\s*["']([^"']+)["']\s*:/) || [])[1] ? "*" : null);
      if (!key) continue;
      while (stack.length && stack[stack.length - 1].indent >= ind) stack.pop();
      const ok = allowedHere(stack, key);
      if (ok === false) out.push({ line: i + 1, column: ind + 1, key });
      stack.push({ indent: ind, key });
    }
    return out;

    // false = the dictionary knows this block and does not list this key
    function allowedHere(ancestors, key) {
      let path = "";
      let chain = ancestors;
      if (H.rootKey) {
        if (!ancestors.length) return key === H.rootKey;
        if (ancestors[0].key !== H.rootKey) return null;
        chain = ancestors.slice(1);
      }
      for (let i = 0; i < chain.length; i++) {
        const next = path ? path + "." + chain[i].key : chain[i].key;
        if (H.tree[next]) { path = next; continue; }
        if (H.tree[next + ".*"]) {
          // this block holds user-named entries: the last ancestor IS the name (that is the key
          // we are judging), otherwise the next ancestor is the name
          if (i === chain.length - 1) return true;
          path = next + ".*"; i++; continue;
        }
        return null; // an unknown block above: nothing to judge against
      }
      const next = path ? path + "." + key : key;
      // "*" is a quoted user name ("devices: '0xabc':"): it is the open block's entry itself
      if (key === "*" && H.tree[next.replace(/\.\*$/, ".*")]) return true;
      if (H.tree[next] || H.tree[next + ".*"]) return true;
      const keys = path ? (H.tree[path] || []) : (H.root || []);
      if (keys.includes(key)) return true;
      if ((extra[path] || []).includes(key)) return true;
      return closed.has(path) ? false : null;
    }
  }

  window.AC_MODULES = window.AC_MODULES || {};
  window.AC_MODULES.yaml = {
    suggest,
    issues,
    valuePosition,
    inValue,
    isKey: (item) => (H === HA ? KEY_SET.has(item) : appKeySet().has(item)),
    // one-line description for an item (schema descriptions, keys only)
    desc: (item) => (H.descs && H.descs[item]) || "",
    // the same description before it was cut to one line, for the full card
    descFull: (item) => (H.descsFull && H.descsFull[item]) || (H.descs && H.descs[item]) || "",
    // keys whose value is a list: Enter puts the "- " item indent in (5f)
    isListKey: (key) => !!(H.lists && H.lists.includes(key)),
  };
})();
