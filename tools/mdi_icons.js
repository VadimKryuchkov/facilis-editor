#!/usr/bin/env node
// Regenerate web/mdi-icons.js from the @mdi/js package (names only, no SVG paths).
//   npm i @mdi/js && node tools/mdi_icons.js node_modules/@mdi/js/mdi.js
const fs = require("fs");
const path = require("path");
const src = process.argv[2] || "node_modules/@mdi/js/mdi.js";
const text = fs.readFileSync(src, "utf8");
const names = [];
const re = /export var (mdi[A-Za-z0-9]+) = /g;
let m;
while ((m = re.exec(text))) {
  const camel = m[1].slice(3);
  // mdiAbTesting -> ab-testing
  names.push(camel.replace(/([a-z0-9])([A-Z])/g, "$1-$2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1-$2").toLowerCase());
}
names.sort();
const out = path.join(__dirname, "..", "web", "mdi-icons.js");
fs.writeFileSync(out,
  "// Material Design Icons names for the icon: field, one " + names.length + " list.\n" +
  "// Generated from @mdi/js by tools/mdi_icons.js — do not edit by hand.\n" +
  "// Kept out of i18n/app so the panel loads it only when the user types mdi:.\n" +
  "window.MDI_ICONS = \"" + names.join(" ") + "\".split(\" \");\n");
console.log(out, names.length, "icons");
