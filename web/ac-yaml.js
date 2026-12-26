// Autocompletion for YAML files.
// Two sources: Home Assistant keys and enum values from web/ha-schema.js (generated from the
// Home Assistant JSON Schema), and entity_id values from the live Home Assistant API.

(function () {
  const H = window.HA_SCHEMA || {
    root: [], automation: [], script: [], actions: [], triggers: {}, conditions: {},
    triggerCommon: [], conditionCommon: [], triggerTypes: [], conditionTypes: [], enums: {},
  };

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

  // keys allowed at the caret's position in the document
  function keyCandidates(pre, indent) {
    // nearest ancestor with a smaller indent
    let parent = null;
    for (let i = pre.length - 1; i >= 0; i--) {
      const l = pre[i];
      if (!l.trim() || l.trim().startsWith("#")) continue;
      if (indentOf(l) < indent) { parent = l; break; }
    }
    if (!parent) return indent === 0 ? H.root : [];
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

  // values for a known key on this line ("mode: s" -> the mode enum)
  function valueCandidates(key) {
    if (key === "mode") return H.enums.mode || [];
    if (key === "max_exceeded") return H.enums.max_exceeded || [];
    if (key === "condition") return H.conditionTypes;
    if (key === "trigger" || key === "platform") return H.triggerTypes;
    return [];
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
    // the word being typed right before the caret
    const wm = line.match(/[A-Za-z0-9_.-]*$/);
    const word = wm ? wm[0].toLowerCase() : "";
    // open = the caret is on a fresh line after Enter: offer the keys of the block
    if (!word && !open) return [];
    const pick = (arr) => arr.filter(x => x.toLowerCase().startsWith(word)).slice(0, 12);

    // a value of a known key on this line: "mode: s" -> single
    const mVal = line.match(/^\s*(?:-\s+)?([\w.$@/-]+)\s*:\s*(.*)$/);
    if (mVal) {
      const vals = valueCandidates(mVal[1]);
      if (vals.length) return pick(vals);
    }

    // at the start of a line: keys of the current block
    if (!mVal) {
      const keys = keyCandidates(pre, indent);
      const found = keys.length ? (word ? pick(keys) : keys) : [];
      if (found.length) return found;
    }
    if (!word) return [];

    // everything else: entity_id from Home Assistant
    return (S.entities || []).filter(e => e.includes(word)).slice(0, 12);
  }

  window.AC_MODULES = window.AC_MODULES || {};
  window.AC_MODULES.yaml = {
    suggest,
    // one-line description for an item (schema descriptions, keys only)
    desc: (item) => (H.descs && H.descs[item]) || "",
  };
})();
