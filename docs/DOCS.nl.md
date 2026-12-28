<p><img src="https://raw.githubusercontent.com/VadimKryuchkov/facilis-editor/master/facilis/logo.svg" alt="Facilis Editor" width="250"></p>

# Facilis Editor

Een lichtgewicht bestandseditor voor Home Assistant. Hij opent een **Facilis**-paneel in de zijbalk van Home Assistant (ingress, aanmelding via Home Assistant): daar bewerk je de bestanden in je configuratiemap, controleer je de configuratie en houd je een versiegeschiedenis bij — zonder de browser te verlaten en zonder Samba of de SSH-app.

Andere talen: [English](https://github.com/VadimKryuchkov/facilis-editor/blob/master/facilis/DOCS.md) · [Русский](https://github.com/VadimKryuchkov/facilis-editor/blob/master/docs/DOCS.ru.md) · [Deutsch](https://github.com/VadimKryuchkov/facilis-editor/blob/master/docs/DOCS.de.md) · [Français](https://github.com/VadimKryuchkov/facilis-editor/blob/master/docs/DOCS.fr.md) · [中文](https://github.com/VadimKryuchkov/facilis-editor/blob/master/docs/DOCS.zh-Hans.md)

## Mogelijkheden

- Bestandsboom van de configuratiemap (verborgen bestanden, databases en logs worden verborgen), tabbladen, Ctrl+S, Ctrl+F, Alt+W.
- Markering voor elk bestandstype dat de editor opent: `.yaml`, `.yml`, `.json`, `.txt`, `.md`, `.py`, `.sh`, `.conf`, `.cfg`, `.ini`, `.env`, `.toml`, `.csv`, `.html`, `.css`, `.js`, `.xml` — elk met een eigen pictogram in de bestandsboom.
- Syntaxisfouten met regel en kolom zie je tijdens het typen voor YAML en JSON (de twee gecontroleerde typen); de overige worden gemarkeerd maar nooit geweigerd bij opslaan.
- Regelnummers, codevouwing, Tab/Shift+Tab (2 spaties), automatische inspringing na `key:` en `-`.
- Ongeldige YAML of JSON wordt nooit opgeslagen; de fout verdwijnt zodra die is opgelost.
- Na opslaan wordt de Home Assistant-configuratie automatisch gecontroleerd; klik op **HA-config: invalid** om de fouten te zien en op de badge om opnieuw te controleren.
- Slimme suggesties (een experimentele instelling in **Instellingen**): op de cursorpositie biedt de editor de daar toegestane sleutels aan — van Home Assistant, van zigbee2mqtt en van de geïnstalleerde eigen integraties — en de toegestane waarden voor ja/nee-velden, opsommingen en entiteiten; services en trigger-/conditieplatforms komen uit je draaiende Home Assistant. Ctrl+Space opent de lijst. Waar het woordenboek volledig is (zigbee2mqtt, eigen integraties) verschijnt een sleutel die het schema niet kent als waarschuwing.
- Aanvulling van entiteiten (`entity_id`) uit jouw Home Assistant, ongedaan maken/opnieuw (Ctrl+Z / Ctrl+Shift+Z), inspringhulpen, thema zoals in de app, de laatst geopende tabbladen worden hersteld.
- De werkplek volgt je Home Assistant-gebruiker: open tabbladen, het actieve tabblad en de cursorpositie en de scrollpositie in elk bestand staan op de server (`/data/workspace.json`), zodat de panel op een ander apparaat dezelfde tabbladen op dezelfde regels opent.
- Versiegeschiedenis: een git-repository in `/data/config.git`, elke opslag is een commit. Klik op de badge „opgeslagen“/„gewijzigd“ in de statusbalk om de geschiedenis en de diff te zien en een eerdere versie terug te zetten.
- Configuratie toepassen: **Herladen** (`homeassistant.reload_all`) of **Herstarten** — alleen als de configuratiecontrole geslaagd is en er geen niet-opgeslagen wijzigingen zijn.
- Sneltoetsen in drie sets: **VS Code** (standaard), **IntelliJ IDEA** en een eigen set (kopie van de standaardlijst, één combinatie per actie). `Ctrl+G` gaat naar een regel, `F8`/`F2` naar de volgende configuratiecontrolefout, `Ctrl+Shift+P` (of `?`) toont de lijst.
- Python-bestanden (`.py`): pictogram, markering, vouwing, inspringing van 4 spaties, bewerken en opslaan.
- Taal van de interface: 23 talen (ru, en, de, nl, fr, es, it, pl, pt, pt-BR, sv, cs, da, nb, ro, uk, hu, fi, zh-Hans, zh-Hant, ja, ko, tlh) — te kiezen in de instellingen of met de app-optie `language`.

## Installatie

1. Installeer **Facilis Editor** uit de app store (of uit je eigen repository als je een lokale kopie gebruikt).
2. Start de app. **In zijbalk tonen** staat standaard aan, zodat **Facilis Editor** in de zijbalk verschijnt.
3. Heeft het item in de zijbalk een leeg pictogram, zie [Pictogram in de zijbalk](#pictogram-in-de-zijbalk): de pictogrammodule moet een keer in `configuration.yaml` worden opgenomen.

Verder heeft de app niets nodig: de aanmelding loopt via `ingress`, en de configuratiemap is lees- en schrijfbaar gekoppeld.

## Configuratie

De app heeft twee opties, ze staan op het tabblad **Configuration** van de app. Voorbeeld van het blok `options`:

```yaml
log_level: info
language: auto
```

### Optie `log_level`

Hoe uitgebreid Facilis in het Supervisor-log schrijft (`debug`, `info`, `warning` of `error`). Standaard `info`. Gebruik `debug` als je een probleem meldt.

### Optie `language`

De taal van de interface. `auto` volgt de taal van de browser. Elke ondersteunde taalcode dwingt de taal af:

```yaml
language: de
```

Toegestane waarden: `auto`, `ru`, `en`, `de`, `nl`, `fr`, `es`, `it`, `pl`, `pt`, `pt-BR`, `sv`, `cs`, `da`, `nb`, `ro`, `uk`, `hu`, `fi`, `zh-Hans`, `zh-Hant`, `ja`, `ko`, `tlh`. `tlh` (Klingon) is een easter egg, de vertaling is verzonnen. Je kiest de taal ook in de **Instellingen** van het paneel; die keuze geldt tot je hem daar wijzigt.

## Pictogram in de zijbalk

Standaard toont de zijbalk het Facilis-merk — een silhouet uit `logo-mark-mono.svg` dat de tekstkleur van de zijbalk overneemt. Daarvoor is één wijziging in Home Assistant nodig, want dit merk hoort niet bij de pictogrammen die Home Assistant meelevert:

1. De app kopieert zijn pictogrammodule bij elke start zelf naar `/config/www/facilis-icons.js`.
2. Neem de module op in `configuration.yaml` en herstart Home Assistant:

```yaml
frontend:
  themes: !include_dir_merge_named themes
  extra_module_url:
    - /local/facilis-icons.js
```

3. Het `panel_icon` van de app is al `facilis:mark`. Zonder stap 2 is het voorvoegsel `facilis` onbekend en toont het item in de zijbalk geen pictogram; zet dan in de app-configuratie `panel_icon: mdi:file-document-edit` (of een ander Material Design Icons-pictogram).

## Rechten en waarom ze nodig zijn

- **Configuratiemap, lezen en schrijven** (`map: homeassistant_config`): precies die map bewerkt de editor. Bewerkingen blijven daartoe beperkt; systeembestanden, `.storage`, databases en logs weigert de server.
- **Home Assistant-API** (`homeassistant_api`): alleen voor `config/core/check_config` en de diensten `homeassistant.reload_all` / `homeassistant.restart`. Het Supervisor-token gebruikt de serverkant van de app en gaat nooit naar de browser.
- **Ingress**: de app luistert op poort 8099 en accepteert alleen verbindingen via de Supervisor (ingress). Een eigen login heeft hij niet.
- **Geen** `host_network`, **geen** geprivilegieerde modus, **geen** volledige schijftoegang. De app draait onder een eigen AppArmor-profiel; beveiligingsscore **8/8**.

## Beperkingen

- Alleen bestanden in de configuratiemap (in de container `/homeassistant`) zijn te bewerken; `.storage`, databases en logs zijn niet bereikbaar.
- Alleen tekstbestanden worden geopend: `yaml`, `yml`, `json`, `txt`, `md`, `py`, `sh`, `conf`, `cfg`, `ini`, `env`, `toml`, `csv`, `html`, `css`, `js`, `xml`; de limiet is 16 MB. Binaire bestanden en bestanden die niet in UTF-8 zijn worden geweigerd.
- De versiegeschiedenis volgt geen databases, `.storage`, logs, `www/community`, `deps`, `tts`, `image`, `__pycache__` en archieven (zie `info/exclude` van de git-repository).
- De geschiedenis staat in de datamap van de app (`/data/config.git`). De app verwijderen of de data wissen wist ook de geschiedenis. Maak een back-up als je die nodig hebt.
- Python-bestanden kun je bewerken en op syntaxis controleren, maar aanvulling voor Python is er niet.
- De configuratiecontrole toont wat `check_config` meldt; een geslaagde controle garandeert niet dat de configuratie doet wat je bedoelde.

## Hulp en ondersteuning

- Problemen en wensen: https://github.com/VadimKryuchkov/facilis-editor/issues
- E-mail: vadim@levia.team
- Meld je een probleem, voeg dan het Supervisor-log van de app toe (Instellingen → Apps → Facilis Editor → Logboek) met `log_level: debug`.
- De app wordt niet onderhouden door het Home Assistant-project.

## Licentie

MIT. Broncode: https://github.com/VadimKryuchkov/facilis-editor
