<p><img src="https://raw.githubusercontent.com/VadimKryuchkov/facilis-editor/master/facilis/logo.svg" alt="Facilis Editor" width="250"></p>

# Facilis Editor

Ein schlanker Datei-Editor für Home Assistant. Er öffnet eine **Facilis**-Leiste in der Seitenleiste von Home Assistant (Ingress, Anmeldung über Home Assistant): dort bearbeitest du die Dateien deines Konfigurationsordners, prüfst die Konfiguration und behältst eine Versionsgeschichte — ohne den Browser zu verlassen und ohne Samba oder das SSH-App.

Andere Sprachen: [English](https://github.com/VadimKryuchkov/facilis-editor/blob/master/facilis/DOCS.md) · [Русский](https://github.com/VadimKryuchkov/facilis-editor/blob/master/docs/DOCS.ru.md) · [Nederlands](https://github.com/VadimKryuchkov/facilis-editor/blob/master/docs/DOCS.nl.md) · [Français](https://github.com/VadimKryuchkov/facilis-editor/blob/master/docs/DOCS.fr.md) · [中文](https://github.com/VadimKryuchkov/facilis-editor/blob/master/docs/DOCS.zh-Hans.md)

## Funktionen

- Dateibaum des Konfigurationsordners (versteckte Dateien, Datenbanken und Logs werden ausgeblendet), Tabs, Ctrl+S, Ctrl+F, Alt+W.
- Hervorhebung für alle Dateitypen, die der Editor öffnet: `.yaml`, `.yml`, `.json`, `.txt`, `.md`, `.py`, `.sh`, `.conf`, `.cfg`, `.ini`, `.env`, `.toml`, `.csv`, `.html`, `.css`, `.js`, `.xml` — jeder mit eigenem Symbol im Dateibaum.
- Syntaxfehler mit Zeile und Spalte werden beim Tippen für YAML und JSON angezeigt (die beiden geprüften Typen); die übrigen werden hervorgehoben, aber beim Speichern nie abgelehnt.
- Zeilennummern, Code-Faltung, Tab/Umschalt+Tab (2 Leerzeichen), automatische Einrückung nach `key:` und `-`.
- Ungültiges YAML oder JSON wird nie gespeichert; der Fehler verschwindet, sobald er behoben ist.
- Nach dem Speichern wird die Home-Assistant-Konfiguration automatisch geprüft; klicke auf **HA-Konfig: invalid**, um die Fehler zu sehen, und auf das Abzeichen, um erneut zu prüfen.
- Intelligente Vorschläge (eine experimentelle Einstellung in den **Einstellungen**): an der Schreibmarke bietet der Editor die dort erlaubten Schlüssel an — die von Home Assistant, von zigbee2mqtt und der installierten eigenen Integrationen — sowie die erlaubten Werte für Ja/Nein-Felder, Aufzählungen und Entitäten; Dienste und Trigger-/Bedingungsplattformen kommen aus deinem laufenden Home Assistant. Ctrl+Space öffnet die Liste. Wo das Wörterbuch vollständig ist (zigbee2mqtt, eigene Integrationen), wird ein Schlüssel, den das Schema nicht kennt, als Warnung angezeigt. Nach `icon:` zeigt die Liste die `mdi:`-Symbolnamen mit Vorschau des Symbols (die beliebten sind eingebaut, der Rest kommt aus Home Assistant), und über einem `mdi:`-Namen zeigt Strg dieselbe Vorschau.
- Autovervollständigung von Entitäten (`entity_id`) aus deinem Home Assistant, Rückgängig/Wiederholen (Ctrl+Z / Ctrl+Shift+Z), Einrückhilfen, Design wie in der App, die zuletzt offenen Tabs werden wiederhergestellt.
- Der Arbeitsplatz folgt deinem Home-Assistant-Benutzer: offene Tabs, der aktive Tab und die Schreibmarke und die Scrollposition in jeder Datei liegen auf dem Server (`/data/workspace.json`), sodass die Leiste auf einem anderen Gerät dieselben Tabs an denselben Zeilen öffnet.
- Versionsgeschichte: ein Git-Repository in `/data/config.git`, jedes Speichern ist ein Commit. Klicke auf das Abzeichen „gespeichert“/„geändert“ in der Statusleiste, um Verlauf, Diff zu sehen und eine frühere Version zurückzuholen.
- Konfiguration anwenden: **Neu laden** (`homeassistant.reload_all`) oder **Neu starten** — nur wenn die Konfigurationsprüfung bestanden ist und keine ungespeicherten Änderungen offen sind.
- Tastenkürzel in drei Sätzen: **VS Code** (Standard), **IntelliJ IDEA** und ein eigener (Kopie der Standardliste, eine Kombination pro Aktion). `Ctrl+G` springt zur Zeile, `F8`/`F2` zur nächsten Prüfungsfehlermeldung, `Ctrl+Shift+P` (oder `?`) zeigt die Liste.
- Tipps beim Überfahren (eine Einstellung in den **Einstellungen**: mit Strg oder sofort): über einer Entität, einem Dienst oder einem Schema-Schlüssel zeigt es den aktuellen Zustand, die Einheit und die letzte Änderung, oder die Beschreibung aus dem Wörterbuch; Strg+Klick öffnet die vollständige Beschreibung in einer Karte.
- Strg+Klick zur Quelle: `!secret name` öffnet `secrets.yaml` an diesem Schlüssel, `!include file.yaml` öffnet die Datei, `!include_dir_* folder` den Ordner im Baum, `filename:` die Datei. Fehlt die Referenz, sagt es der Tipp; Überfahren (oder Strg+Überfahren) zeigt, ob Datei oder Schlüssel existiert, samt Größe und Änderungszeit.
- Bearbeitungsbefehle auf Tasten: Zeile löschen, Zeile duplizieren, Kommentar umschalten (YAML und Python) und Dokument formatieren (JSON neu eingerückt, in YAML Leerzeichen am Zeilenende entfernt) — Tasten in der Kürzelliste.
- Python-Dateien (`.py`): Symbol, Hervorhebung, Faltung, 4 Leerzeichen Einrückung, Bearbeiten und Speichern; dieselbe 4-Leerzeichen-Einrückung per Tab gilt für `.sh` und `.js`.
- Oberflächensprache: 23 Sprachen (ru, en, de, nl, fr, es, it, pl, pt, pt-BR, sv, cs, da, nb, ro, uk, hu, fi, zh-Hans, zh-Hant, ja, ko, tlh) — Auswahl in den Einstellungen oder App-Option `language`.

## Installation

1. Installiere **Facilis Editor** aus dem App-Store (oder aus deinem eigenen Repository, wenn du eine lokale Kopie nutzt).
2. Starte die App. **In Seitenleiste anzeigen** ist standardmäßig an, der Eintrag **Facilis Editor** erscheint also in der Seitenleiste.
3. Zeigt der Eintrag in der Seitenleiste ein leeres Symbol, siehe [Symbol in der Seitenleiste](#symbol-in-der-seitenleiste): das Symbolmodul muss einmal in `configuration.yaml` eingetragen werden.

Die App braucht sonst nichts: die Anmeldung übernimmt `ingress`, der Konfigurationsordner ist les- und schreibbar eingebunden.

Benötigt **Home Assistant 2026.12 oder neuer**: die App deklariert `homeassistant: 2026.12.0`, daher verweigert der Supervisor die Installation oder das Update auf einer älteren Core. Auf älteren Versionen (ab 2025.8) läuft der Editor, aber die Live-Listen der Trigger- und Condition-Plattformen kommen dort leer zurück — die Hinweise bleiben auf das eingebaute Wörterbuch beschränkt; für die vollen intelligenten Hinweise braucht es 2026.12.

## Konfiguration

Die App hat zwei Optionen, sie stehen im Tab **Configuration** der App. Beispiel des Blocks `options`:

```yaml
log_level: info
language: auto
```

### Option `log_level`

Wie ausführlich Facilis ins Supervisor-Log schreibt (`debug`, `info`, `warning` oder `error`). Standard ist `info`. Für Fehlermeldungen `debug` verwenden.

### Option `language`

Die Oberflächensprache der Leiste. `auto` folgt der Browsersprache. Jeder unterstützte Sprachcode erzwingt die Sprache:

```yaml
language: de
```

Erlaubte Werte: `auto`, `ru`, `en`, `de`, `nl`, `fr`, `es`, `it`, `pl`, `pt`, `pt-BR`, `sv`, `cs`, `da`, `nb`, `ro`, `uk`, `hu`, `fi`, `zh-Hans`, `zh-Hant`, `ja`, `ko`, `tlh`. `tlh` (Klingonisch) ist ein Easter Egg, die Übersetzung ist ausgedacht. Die Sprache wählst du auch in den **Einstellungen** der Leiste; die Wahl dort gilt, bis du sie dort änderst.

## Symbol in der Seitenleiste

Standardmäßig zeigt die Seitenleiste die Facilis-Marke — eine Silhouette aus `logo-mark-mono.svg`, die die Textfarbe der Seitenleiste annimmt. Dafür ist eine Änderung in Home Assistant nötig, denn diese Marke gehört nicht zu den Symbolen, die Home Assistant mitbringt:

1. Die App kopiert ihr Symbolmodul bei jedem Start selbst nach `/config/www/facilis-icons.js`.
2. Trage das Modul in `configuration.yaml` ein und starte Home Assistant neu:

```yaml
frontend:
  themes: !include_dir_merge_named themes
  extra_module_url:
    - /local/facilis-icons.js
```

3. Das `panel_icon` der App ist bereits `facilis:mark`. Ohne Schritt 2 ist das Präfix `facilis` unbekannt und der Eintrag in der Seitenleiste zeigt kein Symbol; stelle dann in der App-Konfiguration `panel_icon: mdi:file-document-edit` (oder ein anderes Material-Design-Icons-Symbol) ein.

## Berechtigungen und warum sie nötig sind

- **Konfigurationsordner, lesen und schreiben** (`map: homeassistant_config`): genau diesen Ordner bearbeitet der Editor. Änderungen sind darauf begrenzt; Systemdateien, `.storage`, Datenbanken und Logs lehnt der Server ab.
- **Home-Assistant-API** (`homeassistant_api`): nur für `config/core/check_config` und die Dienste `homeassistant.reload_all` / `homeassistant.restart`. Das Supervisor-Token nutzt die Serverseite der App und gibt es nie an den Browser weiter.
- **Ingress**: die App lauscht auf Port 8099 und nimmt nur Verbindungen über den Supervisor (Ingress) an. Ein eigenes Login hat sie nicht.
- **Kein** `host_network`, **kein** privilegierter Modus, **kein** Vollzugriff auf die Festplatte. Die App läuft unter ihrem eigenen AppArmor-Profil; Sicherheitsbewertung **8/8**.

## Einschränkungen

- Bearbeitet werden nur Dateien im Konfigurationsordner (im Container `/homeassistant`); `.storage`, Datenbanken und Logs sind nicht erreichbar.
- Geöffnet werden nur Textdateien: `yaml`, `yml`, `json`, `txt`, `md`, `py`, `sh`, `conf`, `cfg`, `ini`, `env`, `toml`, `csv`, `html`, `css`, `js`, `xml`; Größenlimit 16 MB. Binärdateien und Nicht-UTF-8-Dateien werden abgelehnt.
- Die Versionsgeschichte verfolgt keine Datenbanken, kein `.storage`, keine Logs, kein `www/community`, `deps`, `tts`, `image`, `__pycache__` und keine Archive (siehe `info/exclude` im Git-Repository).
- Die Geschichte liegt im Datenordner der App (`/data/config.git`). Deinstallation der App oder Löschen ihrer Daten löscht die Geschichte. Sichere sie, wenn du sie brauchst.
- Python-Dateien lassen sich bearbeiten und syntaktisch prüfen, eine Autovervollständigung für Python gibt es aber nicht.
- Hinweise für `extra_module_url` (und die anderen Pfadlisten-Schlüssel) zeigen nur die Dateien direkt in `www/`: ein Modul in einem Unterordner von `www/` wird nicht angeboten. Die Liste wird einmal pro Sitzung der Leiste gelesen, daher erscheinen später in `www/` hinzugefügte Dateien erst nach dem Neuladen der Leiste.
- Syntaxprüfung gibt es nur für YAML und JSON; die übrigen Typen werden hervorgehoben und unverändert gespeichert.
- Die Konfigurationsprüfung zeigt, was `check_config` meldet; eine bestandene Prüfung garantiert nicht, dass die Konfiguration das tut, was du gemeint hast.

## Hilfe und Support

- Probleme und Wünsche: https://github.com/VadimKryuchkov/facilis-editor/issues
- E-Mail: vadim@levia.team
- Bei einer Fehlermeldung hänge das Supervisor-Log der App an (Einstellungen → Apps → Facilis Editor → Protokoll) mit `log_level: debug`.
- Die App wird nicht vom Home-Assistant-Projekt betreut.

## Lizenz

MIT. Quellcode: https://github.com/VadimKryuchkov/facilis-editor
