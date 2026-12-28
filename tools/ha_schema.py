#!/usr/bin/env python3
"""Build web/ha-schema.js from the Home Assistant configuration JSON Schema.

The schema is the one used by the VS Code extension vscode-home-assistant
(MIT, github.com/keesschollaart81/vscode-home-assistant), published as
json-schemas/configuration.json at git.sr.ht/~johnhamelink/hass-json-schema.

    python3 tools/ha_schema.py            # downloads the schema, writes web/ha-schema.js
    python3 tools/ha_schema.py schema.json  # use a local copy

Only keys and enum values are kept — no descriptions, no validation rules:
the file is autocompletion data, not a validator.
"""
import json
import re
import sys
import urllib.request

URL = "https://git.sr.ht/~johnhamelink/hass-json-schema/blob/main/json-schemas/configuration.json"
OUT = "web/ha-schema.js"


def load():
    if len(sys.argv) > 1:
        return json.load(open(sys.argv[1], encoding="utf-8"))
    req = urllib.request.Request(URL, headers={"User-Agent": "facilis-schema-gen"})
    return json.loads(urllib.request.urlopen(req, timeout=60).read())


def keys(schema):
    return sorted((schema or {}).get("properties", {}).keys())


def describe(node, limit=140):
    """First line of a schema description, without URLs, cut to a readable length (limit=0: no cut)."""
    text = None
    if isinstance(node, dict):
        if node.get("description"):
            text = node["description"]
        else:
            for key in ("anyOf", "oneOf", "allOf"):
                for sub in node.get(key) or []:
                    if isinstance(sub, dict) and sub.get("description"):
                        text = sub["description"]
                        break
                if text:
                    break
    if not text:
        return None
    line = " ".join(text.split("\n")[0].split())
    line = re.sub(r"https?://\S+", "", line).strip()
    if limit and len(line) > limit:
        line = line[: limit - 3].rstrip() + "..."
    return line or None


def kind(node, defs, seen=()):
    """Value kind of a schema node: enum | bool | entity | number | string | array | object."""
    if not isinstance(node, dict):
        return None
    if "$ref" in node:
        name = node["$ref"].split("/")[-1]
        if name == "Entities":
            return "entity"
        if name in seen:
            return "string"
        return kind(defs.get(name, {}), defs, seen + (name,)) or "string"
    if "enum" in node:
        return "enum"
    if "const" in node:
        return "const"
    subs = []
    for key in ("anyOf", "oneOf", "allOf"):
        subs += node.get(key) or []
    if subs:
        kinds = [k for k in (kind(s, defs, seen) for s in subs) if k]
        if kinds and all(k == "bool" for k in kinds):
            return "bool"
        if kinds and all(k == "number" for k in kinds):
            return "number"
        # a numeric threshold that also accepts sensor/input_number entities is a number first
        if "number" in kinds:
            return "number"
        if "entity" in kinds:
            return "entity"
        if kinds and all(k in ("string", "enum") for k in kinds):
            return "string"
        return None
    t = node.get("type")
    if isinstance(t, list):
        t = [x for x in t if x != "null"]
        t = t[0] if t else None
    if t == "boolean":
        return "bool"
    if t in ("number", "integer"):
        return "number"
    if t == "array":
        items = node.get("items")
        if isinstance(items, dict) and kind(items, defs, seen) == "entity":
            return "entity"
        return "array"
    if t == "object":
        return "object"
    if t == "string":
        pat = node.get("pattern", "")
        # entity_id-ish patterns: the generic "anything with a dot", "zone.<name>", or a pattern
        # that alternates specific domains (time trigger: input_datetime|sensor plus HH:MM)
        if "[\\da-z_]+" in pat and "\\." in pat:
            return "entity"
        if ".*\\..*" in pat or "zone\\." in pat:
            return "entity"
        return "string"
    # a bare "string" node with a pattern (at: HH:MM or an entity) stays a string
    if "pattern" in node:
        return "string"
    return None


def main():
    defs = load()["definitions"]

    triggers, conditions = {}, {}
    for name, node in defs.items():
        props = node.get("properties", {})
        trig = (props.get("trigger") or {}).get("const")
        if trig:
            triggers[trig] = sorted(set(triggers.get(trig, [])) | set(props.keys()))
        cond = (props.get("condition") or {}).get("const")
        if cond:
            conditions[cond] = sorted(set(conditions.get(cond, [])) | set(props.keys()))

    action_nodes = [
        "ServiceAction", "DelayAction", "WaitTemplateAction", "WaitForTriggerAction", "EventAction",
        "SceneAction", "RepeatAction", "ChooseAction", "IfAction", "ParallelAction", "StopAction",
        "VariablesAction", "SequenceAction", "DeviceAction",
    ]
    actions = sorted({k for n in action_nodes for k in keys(defs.get(n))})

    enums = {}
    for k in ("mode", "max_exceeded"):
        enum = defs["AutomationItem"]["properties"].get(k, {}).get("enum")
        if enum:
            enums[k] = enum

    # value kind per key (enum / bool / entity / number / string / array / object), so the
    # editor knows what to offer in a value position: entities only where they are accepted
    kinds = {}
    kind_nodes = ["ConfigurationRoot", "AutomationItem", "ScriptItem"] + action_nodes + [
        n for n, node in defs.items()
        if (node.get("properties", {}).get("trigger") or {}).get("const")
        or (node.get("properties", {}).get("condition") or {}).get("const")
    ]
    for n in kind_nodes:
        for k, v in defs.get(n, {}).get("properties", {}).items():
            if k not in kinds:
                kk = kind(v, defs)
                if kk:
                    kinds[k] = kk
            if k not in enums and isinstance(v, dict) and v.get("enum"):
                enums[k] = v["enum"]

    # YAML tags allowed in a key's value: the !include_dir_* forms come from the schema
    # patterns; plain !include and !secret never appear there, so they are added for the
    # slots Home Assistant accepts them in (any value of a key the schema describes)
    def tag_patterns(node):
        out = set()
        if isinstance(node, dict):
            pat = node.get("pattern")
            if isinstance(pat, str):
                m = re.match(r"\^!([\w-]+)", pat)
                if m:
                    out.add("!" + m.group(1))
            for val in node.values():
                out |= tag_patterns(val)
        elif isinstance(node, list):
            for val in node:
                out |= tag_patterns(val)
        return out

    tags = {}
    for n, node in defs.items():
        for k, v in (node.get("properties") or {}).items():
            found = tag_patterns(v)
            if found:
                # a block key that accepts !include_dir_* also accepts a single !include
                tags.setdefault(k, set()).update(found | {"!include"})
                continue
            kk = kinds.get(k)
            if kk == "string":
                tags.setdefault(k, set()).update({"!include", "!secret"})
            elif kk in ("number", "bool", "enum", "const", "entity"):
                tags.setdefault(k, set()).add("!secret")
    tags = {k: sorted(v) for k, v in tags.items()}

    # short one-line description per key, taken from the schema (no URLs, first line only)
    descs = {}
    descs_full = {}
    nodes = ["ConfigurationRoot", "AutomationItem", "ScriptItem"] + action_nodes + [
        n for n, node in defs.items()
        if (node.get("properties", {}).get("trigger") or {}).get("const")
        or (node.get("properties", {}).get("condition") or {}).get("const")
    ]
    for n in nodes:
        for k, v in defs.get(n, {}).get("properties", {}).items():
            text = describe(v)
            if text:
                descs.setdefault(k, text)
                full = describe(v, 0)
                if full and full != text:
                    descs_full.setdefault(k, full)

    # key tree of every integration by path: "mqtt" -> its keys, "mqtt.sensor" -> the keys of
    # an mqtt sensor item, up to three levels deep (only object-ish nodes, small enough to keep)
    tree = {}

    def deref(node, depth=0):
        while isinstance(node, dict) and "$ref" in node and depth < 6:
            node = defs.get(node["$ref"].split("/")[-1], {})
            depth += 1
        return node

    def object_props(node):
        node = deref(node)
        if not isinstance(node, dict):
            return None
        if "properties" in node:
            return node["properties"]
        for key in ("anyOf", "oneOf", "allOf"):
            for sub in node.get(key) or []:
                props = object_props(sub)
                if props:
                    return props
        if "items" in node:
            return object_props(node["items"])
        return None

    def map_props(node):
        """An object keyed by user-chosen names ("input_boolean: <name>: {...}"): the keys of
        one entry. The path segment is "*" so any name matches."""
        node = deref(node)
        if not isinstance(node, dict):
            return None
        extra = node.get("additionalProperties")
        if isinstance(extra, dict):
            props = object_props(extra)
            if props:
                return props
        for key in ("anyOf", "oneOf", "allOf"):
            for sub in node.get(key) or []:
                props = map_props(sub)
                if props:
                    return props
        return None

    def walk(path, props, depth):
        # 4 levels: homeassistant.packages.mqtt.sensor is the last useful one;
        # depth 5 only repeats the packages tree inside itself
        if depth > 4 or len(props) > 80 or len(props) < 2:
            return
        if path:
            tree[path] = sorted(props)[:80]
        for k, v in props.items():
            sub = object_props(v)
            if sub and sub is not props:
                walk((path + "." if path else "") + k, sub, depth + 1)
                continue
            named = map_props(v)
            if named and named is not props:
                walk((path + "." if path else "") + k + ".*", named, depth + 1)

    walk("", defs["ConfigurationRoot"]["properties"], 0)

    # keys whose value is a list: the editor's Enter adds the "- " item indent for them.
    # The JSON schema has no right-hand-side shape for most of these, so the list is kept by
    # hand: http.trusted_proxies, frontend.extra_module_url/extra_js_url_es5 (the frontend
    # key is absent from the schema entirely — taken from the installed HA CONFIG_SCHEMA),
    # allowlist_external_dirs/urls.
    lists = sorted({
        "extra_module_url", "extra_js_url_es5", "trusted_proxies", "trusted_networks",
        "allowlist_external_dirs", "allowlist_external_urls", "cors_allowed_origins",
        "extra_html_url", "extra_html_url_es5",
    } | {k for k, v in kinds.items() if v == "array"})

    data = {
        "root": keys(defs["ConfigurationRoot"]),
        "automation": keys(defs["AutomationItem"]),
        "script": keys(defs["ScriptItem"]),
        "actions": actions,
        "triggers": triggers,
        "conditions": conditions,
        "triggerCommon": sorted({k for v in triggers.values() for k in v}),
        "conditionCommon": sorted({k for v in conditions.values() for k in v}),
        "triggerTypes": sorted(triggers),
        "conditionTypes": sorted(conditions),
        "enums": enums,
        "kinds": kinds,
        "tags": tags,
        "descs": descs,
        "descsFull": descs_full,
        "tree": tree,
        "lists": lists,
    }

    js = (
        "// Generated by tools/ha_schema.py from the Home Assistant configuration JSON Schema\n"
        "// (vscode-home-assistant, MIT). Do not edit by hand.\n"
        "window.HA_SCHEMA = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n"
    )
    open(OUT, "w", encoding="utf-8").write(js)
    print(f"{OUT}: {len(js)} bytes, {len(data['root'])} root keys, "
          f"{len(triggers)} trigger types, {len(conditions)} condition types")


if __name__ == "__main__":
    main()
