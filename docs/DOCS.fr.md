<p><img src="https://raw.githubusercontent.com/VadimKryuchkov/facilis-editor/master/facilis/logo.svg" alt="Facilis Editor" width="250"></p>

# Facilis Editor

Un éditeur de fichiers léger pour Home Assistant. Il ouvre un panneau **Facilis** dans la barre latérale de Home Assistant (ingress, connexion via Home Assistant) : vous y modifiez les fichiers de votre dossier de configuration, vous vérifiez la configuration et gardez un historique des versions — sans quitter le navigateur et sans Samba ni l’app SSH.

Autres langues : [English](https://github.com/VadimKryuchkov/facilis-editor/blob/master/facilis/DOCS.md) · [Русский](https://github.com/VadimKryuchkov/facilis-editor/blob/master/docs/DOCS.ru.md) · [Deutsch](https://github.com/VadimKryuchkov/facilis-editor/blob/master/docs/DOCS.de.md) · [Nederlands](https://github.com/VadimKryuchkov/facilis-editor/blob/master/docs/DOCS.nl.md) · [中文](https://github.com/VadimKryuchkov/facilis-editor/blob/master/docs/DOCS.zh-Hans.md)

## Fonctionnalités

- Arborescence du dossier de configuration (les fichiers cachés, les bases de données et les journaux sont masqués), onglets, Ctrl+S, Ctrl+F, Alt+W.
- Coloration pour tous les types de fichiers que l’éditeur ouvre : `.yaml`, `.yml`, `.json`, `.txt`, `.md`, `.py`, `.sh`, `.conf`, `.cfg`, `.ini`, `.env`, `.toml`, `.csv`, `.html`, `.css`, `.js`, `.xml` — chacun avec son icône dans l’arborescence.
- Les erreurs de syntaxe, avec la ligne et la colonne, s’affichent pendant la frappe pour YAML et JSON (les deux types contrôlés) ; les autres sont colorés mais jamais refusés à l’enregistrement.
- Numéros de ligne, pliage des blocs, Tab/Maj+Tab (2 espaces), indentation automatique après `key:` et `-`.
- Un YAML ou un JSON invalide n’est jamais enregistré ; l’erreur disparaît dès qu’elle est corrigée.
- Après l’enregistrement, la configuration de Home Assistant est vérifiée automatiquement ; cliquez sur **Config HA : invalid** pour voir les erreurs, sur le badge pour revérifier.
- Suggestions intelligentes (un réglage expérimental dans **Paramètres**) : à la position du curseur, l’éditeur propose les clés autorisées à cet endroit — celles de Home Assistant, de zigbee2mqtt et des intégrations personnalisées installées — ainsi que les valeurs autorisées pour les champs vrai/faux, les énumérations et les entités ; les services et les plateformes de déclencheur/condition viennent de votre Home Assistant en marche. Ctrl+Space ouvre la liste. Là où le dictionnaire est complet (zigbee2mqtt, intégrations personnalisées), une clé que le schéma ne connaît pas est signalée comme avertissement. Après `icon:`, la liste montre les noms `mdi:` avec un aperçu de l’icône (les plus courantes sont intégrées, le reste vient de Home Assistant), et Ctrl+survol d’un nom `mdi:` montre le même aperçu.
- Complétion des entités (`entity_id`) depuis votre Home Assistant, annuler/rétablir (Ctrl+Z / Ctrl+Shift+Z), guides d’indentation, thème comme dans l’application, restauration des derniers onglets ouverts.
- L’espace de travail suit votre utilisateur Home Assistant : les onglets ouverts, l’onglet actif et la position du curseur et du défilement dans chaque fichier sont conservés sur le serveur (`/data/workspace.json`), si bien que le panneau ouvert sur un autre appareil retrouve les mêmes onglets aux mêmes lignes.
- Historique des versions : un dépôt git dans `/data/config.git`, chaque enregistrement est un commit. Cliquez sur le badge « enregistré »/« modifié » de la barre d’état pour voir l’historique, le diff et revenir à une version précédente.
- Appliquer la configuration : **Recharger** (`homeassistant.reload_all`) ou **Redémarrer** — uniquement si la vérification de la configuration a réussi et qu’aucune modification n’est en attente.
- Raccourcis clavier en trois jeux : **VS Code** (par défaut), **IntelliJ IDEA** et le vôtre (copie de la liste par défaut, une combinaison par action). `Ctrl+G` va à une ligne, `F8`/`F2` passe à l’erreur de vérification suivante, `Ctrl+Shift+P` (ou `?`) affiche la liste.
- Info-bulles au survol (un réglage dans **Paramètres** : avec Ctrl ou tout de suite) : au-dessus d’une entité, d’un service ou d’une clé de schéma, son état, son unité et sa dernière modification, ou la description du dictionnaire ; Ctrl+clic ouvre la description complète dans une carte.
- Ctrl+clic vers la source : `!secret name` ouvre `secrets.yaml` à cette clé, `!include file.yaml` ouvre le fichier, `!include_dir_* folder` le dossier dans l’arborescence, `filename:` le fichier. Si la référence n’existe pas, l’info-bulle le dit ; le survol (ou Ctrl+survol) indique si le fichier ou la clé existe, sa taille et sa date de modification.
- Commandes d’édition au clavier : supprimer la ligne, dupliquer la ligne, basculer le commentaire (YAML et Python) et formater le document (JSON réindenté, en YAML les espaces en fin de ligne supprimés) — touches dans la liste des raccourcis.
- Fichiers Python (`.py`) : icône, coloration, pliage, indentation de 4 espaces, modification et enregistrement ; la même indentation de 4 espaces avec Tab s’applique à `.sh` et `.js`.
- Langue de l’interface : 23 langues (ru, en, de, nl, fr, es, it, pl, pt, pt-BR, sv, cs, da, nb, ro, uk, hu, fi, zh-Hans, zh-Hant, ja, ko, tlh) — dans les paramètres ou via l’option `language`.

## Installation

1. Installez **Facilis Editor** depuis le magasin d’applications (ou depuis votre propre dépôt si vous utilisez une copie locale).
2. Démarrez l’application. **Afficher dans la barre latérale** est activé par défaut : l’entrée **Facilis Editor** apparaît dans la barre latérale.
3. Si l’entrée de la barre latérale affiche une icône vide, voir [Icône dans la barre latérale](#icône-dans-la-barre-latérale) : le module d’icône doit être ajouté une fois dans `configuration.yaml`.

L’application n’a besoin de rien d’autre : la connexion est assurée par `ingress` et le dossier de configuration est monté en lecture-écriture.

Nécessite **Home Assistant 2026.12 ou plus récent** : l’application déclare `homeassistant: 2026.12.0`, le Supervisor refuse donc l’installation ou la mise à jour sur un Core plus ancien. Sur les versions plus anciennes (2025.8 et au-delà) l’éditeur fonctionne, mais les listes en direct des plateformes trigger et condition y reviennent vides : les suggestions se limitent au dictionnaire intégré, les suggestions intelligentes complètes demandent 2026.12.

## Configuration

L’application a deux options, réglées dans l’onglet **Configuration** de l’application. Exemple du bloc `options` :

```yaml
log_level: info
language: auto
```

### Option `log_level`

Le niveau de détail des messages de Facilis dans le journal du Supervisor (`debug`, `info`, `warning` ou `error`). Par défaut `info`. Utilisez `debug` pour signaler un problème.

### Option `language`

La langue de l’interface du panneau. `auto` suit la langue du navigateur. Tout code de langue pris en charge impose la langue :

```yaml
language: fr
```

Valeurs autorisées : `auto`, `ru`, `en`, `de`, `nl`, `fr`, `es`, `it`, `pl`, `pt`, `pt-BR`, `sv`, `cs`, `da`, `nb`, `ro`, `uk`, `hu`, `fi`, `zh-Hans`, `zh-Hant`, `ja`, `ko`, `tlh`. `tlh` (klingon) est un easter egg, la traduction est inventée. La langue se choisit aussi dans les **paramètres** du panneau ; ce choix s’applique jusqu’à ce que vous le changiez là.

## Icône dans la barre latérale

Par défaut, la barre latérale affiche la marque Facilis — une silhouette issue de `logo-mark-mono.svg` qui prend la couleur du texte de la barre latérale. Cela demande une modification dans Home Assistant, car cette marque ne fait pas partie des icônes livrées avec Home Assistant :

1. L’application copie elle-même son module d’icône dans `/config/www/facilis-icons.js` à chaque démarrage.
2. Ajoutez le module dans `configuration.yaml` et redémarrez Home Assistant :

```yaml
frontend:
  themes: !include_dir_merge_named themes
  extra_module_url:
    - /local/facilis-icons.js
```

3. Le `panel_icon` de l’application est déjà `facilis:mark`. Sans l’étape 2, le préfixe `facilis` est inconnu et l’entrée de la barre latérale n’a pas d’icône ; remettez alors `panel_icon: mdi:file-document-edit` (ou une autre icône Material Design Icons) dans la configuration de l’application.

## Autorisations et pourquoi elles sont nécessaires

- **Dossier de configuration, lecture et écriture** (`map: homeassistant_config`) : c’est lui que l’éditeur modifie. Les modifications sont limitées à ce dossier ; les fichiers système, `.storage`, les bases de données et les journaux sont refusés par le serveur.
- **API Home Assistant** (`homeassistant_api`) : uniquement pour `config/core/check_config` et les services `homeassistant.reload_all` / `homeassistant.restart`. Le jeton Supervisor est utilisé côté serveur et n’est jamais envoyé au navigateur.
- **Ingress** : l’application écoute sur le port 8099 et n’accepte que les connexions passant par le Supervisor (ingress). Elle n’a pas de connexion à elle.
- **Pas** de `host_network`, **pas** de mode privilégié, **pas** d’accès complet au disque. L’application tourne sous son propre profil AppArmor ; note de sécurité **8/8**.

## Limites

- Seuls les fichiers du dossier de configuration (dans le conteneur `/homeassistant`) sont modifiables ; `.storage`, les bases de données et les journaux sont inaccessibles.
- Seuls les fichiers texte sont ouverts : `yaml`, `yml`, `json`, `txt`, `md`, `py`, `sh`, `conf`, `cfg`, `ini`, `env`, `toml`, `csv`, `html`, `css`, `js`, `xml` ; la limite est de 16 Mo. Les fichiers binaires et ceux qui ne sont pas en UTF-8 sont refusés.
- L’historique ne suit pas les bases de données, `.storage`, les journaux, `www/community`, `deps`, `tts`, `image`, `__pycache__` ni les archives (voir `info/exclude` du dépôt git).
- L’historique est conservé dans le dossier de données de l’application (`/data/config.git`). Désinstaller l’application ou effacer ses données supprime l’historique. Faites-en une sauvegarde si vous en avez besoin.
- Les fichiers Python sont modifiables et vérifiés syntaxiquement, mais il n’y a pas de complétion pour Python.
- Les suggestions pour `extra_module_url` (et les autres clés de liste de chemins) ne montrent que les fichiers directement dans `www/` : un module rangé dans un sous-dossier de `www/` n’est pas proposé. La liste est lue une fois par session du panneau, donc un fichier ajouté plus tard dans `www/` n’apparaît qu’après le rechargement du panneau.
- La vérification de syntaxe n’existe que pour YAML et JSON ; les autres types sont colorés et enregistrés tels quels.
- La vérification de configuration montre ce que rapporte `check_config` ; une vérification réussie ne garantit pas que la configuration fait ce que vous vouliez.

## Aide et support

- Problèmes et demandes : https://github.com/VadimKryuchkov/facilis-editor/issues
- E-mail : vadim@levia.team
- Pour signaler un problème, joignez le journal Supervisor de l’application (Paramètres → Applications → Facilis Editor → Journal) avec `log_level: debug`.
- L’application n’est pas maintenue par le projet Home Assistant.

## Licence

MIT. Sources : https://github.com/VadimKryuchkov/facilis-editor
