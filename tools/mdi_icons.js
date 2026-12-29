#!/usr/bin/env node
// Regenerate web/mdi-icons.js and web/mdi-popular.js from the @mdi/js package.
//   npm i @mdi/js && node tools/mdi_icons.js node_modules/@mdi/js/mdi.js
// mdi-icons.js: every name (the icon: suggestion list).
// mdi-popular.js: a hand-picked set with their SVG paths, so the preview of the common
// icons needs no request to Home Assistant.
const fs = require("fs");
const path = require("path");
const src = process.argv[2] || "node_modules/@mdi/js/mdi.js";
const text = fs.readFileSync(src, "utf8");
const paths = {};
const re = /export var mdi([A-Za-z0-9]+) = "([^"]+)"/g;
let m;
while ((m = re.exec(text))) {
  const kebab = m[1].replace(/([a-z0-9])([A-Z])/g, "$1-$2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1-$2").toLowerCase();
  paths[kebab] = m[2];
}
const names = Object.keys(paths).sort();

const POPULAR = `home home-outline lightbulb lightbulb-outline light-switch ceiling-light lamp floor-lamp wall-sconce power power-plug power-socket battery battery-charging thermometer thermometer-lines water water-percent droplet humidity weather-sunny weather-cloudy weather-rainy weather-snowy weather-windy weather-night white-balance-sunny sun-wireless cloud fan air-conditioner radiator fire stove microwave fridge dishwasher washing-machine dryer iron coffee silverware food food-apple cart gas-cylinder smoke-detector alarm alarm-light fire-alert shield-check lock lock-open key door door-open door-closed window-open window-closed garage garage-open car car-electric bike walk run human-male human-female baby account account-group dog cat pet camera cctv video television cast speaker volume-high music radio speaker-wireless phone cellphone laptop monitor printer keyboard wifi wifi-off ethernet lan network server router database cloud-upload cloud-download sync refresh restart power-cycle toggle-switch toggle-switch-off timer clock calendar bell bell-ring message email telegram whatsapp twitter reddit github google home-assistant robot-vacuum vacuum broom spray mop trash-can recycle bed bed-king sofa sofa-outline chair-rolling desk table-furniture lamp-desk curtain blinds stairs elevator thermometer-alert water-boiler shower bathtub toilet sink tap pipe water-pump pool sprinkler lawnmower flower flower-tulip tree tree-outline grass garden shovel rake plant seedling snowflake sun-thermometer thermometer-high thermometer-low gauge speedometer chart-line chart-bar chart-pie graph trend-up trend-down counter numeric eye eye-off magnify settings cog wrench screwdriver hammer saw-blade toolbox tape-measure ruler palette brush format-paint layers cube package box archive folder file file-document clipboard note pencil delete plus minus check close alert information help star heart thumb-up thumb-down lightning-bolt flash sparkles magic wand rocket airplane boat train bus tractor truck map-marker map compass navigation flag pin target crosshairs-gps radar satellite-variant antenna signal broadcast microphone headphones movie music-note playlist shuffle repeat stop pause play skip-next skip-previous record image images wallpaper palette-swatch`.split(/\s+/).filter(Boolean);
const popular = {};
const missing = [];
for (const n of POPULAR) {
  if (paths[n]) popular[n] = paths[n]; else missing.push(n);
}
if (missing.length) console.log("popular names not in @mdi/js:", missing.join(" "));

const outDir = path.join(__dirname, "..", "web");
fs.writeFileSync(path.join(outDir, "mdi-icons.js"),
  "// Material Design Icons names for the icon: field, one " + names.length + " list.\n" +
  "// Generated from @mdi/js by tools/mdi_icons.js — do not edit by hand.\n" +
  "// Kept out of i18n/app so the panel loads it only when the user types mdi:.\n" +
  "window.MDI_ICONS = \"" + names.join(" ") + "\".split(\" \");\n");
fs.writeFileSync(path.join(outDir, "mdi-popular.js"),
  "// Popular Material Design Icons with their SVG paths, for the preview in the mdi: hint.\n" +
  "// The full set is read from Home Assistant on demand (static/mdi/*.json).\n" +
  "// Generated from @mdi/js by tools/mdi_icons.js — do not edit by hand.\n" +
  "window.MDI_POPULAR = " + JSON.stringify(popular) + ";\n");
console.log("icons:", names.length, "popular:", Object.keys(popular).length);
