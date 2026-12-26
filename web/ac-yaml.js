// Autocompletion for YAML files: Home Assistant entity_id values.
// One module per file type. app.js loads the one for the current language (acLoadModule)
// and falls back to nothing when there is none.

window.AC_MODULES = window.AC_MODULES || {};

window.AC_MODULES.yaml = {
  items: () => S.entities,
  // characters that make up a candidate word: entity_id: sensor.temp
  word: /[A-Za-z0-9_.]/,
};
