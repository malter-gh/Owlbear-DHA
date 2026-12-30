# Basic Usage

## Interface and Modes

The extension is an Owlbear Rodeo popover intended for the game master (GM). It has two modes: use **Edit Mode** to manage your adversaries and encounter templates, and **Encounter Mode** to run a template and track creature stats in the current room.

Open the extension from its action in Owlbear Rodeo. Encounter Mode displays the running encounter for the current room. If there is none, start one from a template. The library and templates are shared across rooms; running encounter values are room-specific.

## Selecting the Language

The interface is available in English and German. On first launch, it follows the browser language: German is used when the browser language is German; otherwise, English is used. A manually selected language is saved locally and restored the next time you open the extension.

# Managing Adversaries

## Adding and Editing Adversaries

Open the adversary library in Edit Mode. Create an adversary manually or import a JSON file. Recognized details—including name, tier, type, difficulty, attack, weapon, motives, features, damage thresholds, HP, and Stress—can be edited. Features are managed as individual entries that you can add, delete, and reorder.

Imported adversaries are added to the library; they do not overwrite existing entries. Unrecognized source fields are preserved where possible so they are not lost when you export later.

## Inline Notation in Features

Feature descriptions support inline notation. Write a notation directly in the description; in Encounter Mode, supported dice notations appear as clickable buttons that send the roll to Dice+. Use `**text**` to emphasize text in bold.

- `[damage:DICE_NOTATION]` creates a clickable damage roll.
- `[damage:DICE_NOTATION|LABEL]` creates the same roll with a custom button label.
- `[roll:DICE_NOTATION]` and `[roll:DICE_NOTATION|LABEL]` create a clickable general roll.

Examples: `[damage:2d8+2]`, `[damage:1d6|Claw]`, `[roll:1d20+3|Check]`.

The notation must contain valid dice characters and at least one digit. Unsupported or invalid notation remains displayed as plain text. This inline notation is for feature descriptions; it does not change the adversary's other fields.

## Searching and Sorting

Use the library search to find adversaries by their displayed details. Sort the library by newest or oldest, name ascending or descending, or difficulty ascending or descending. Your sort selection is saved locally. You can delete entries from the library.

## Importing and Exporting JSON

Import adversaries from FreshCutGrass JSON files or from the existing Fetcher export. Choose the import option and select the JSON file. FreshCutGrass is an import source only; the extension does not export data to FreshCutGrass.

An adversary export contains the selected adversaries in a stable JSON format (`dha-adversary-library`, version 1). Unknown source data is included where available. Only import files from sources you trust.

# Running Encounters

## Creating Encounter Templates

In Edit Mode, open the encounter templates section. Create a template, add the adversaries you want, and set their quantities. You can search, manually sort, edit, or delete templates.

## Starting an Encounter and Tracking Stats

Start a template as a running encounter in the Owlbear Rodeo room where you want to play. The template remains unchanged; changes made during play affect only that room's running encounter. Only one encounter can be active in a room at a time.

In Encounter Mode, each adversary type and its shared details and features are displayed once. HP and Stress are tracked separately for each creature. Change the quantity in the running encounter as needed: new creatures start with full HP and Stress. When you reduce the quantity, the most recently added creatures are removed and the remaining creatures keep their individual values.

Adversary panels are arranged horizontally, each with its own vertical scroll area. The key stats—damage thresholds, HP, and Stress—are available for the encounter.

# Fear Tracker

The Fear tracker displays twelve PIPs in the footer. The GM can manage the value for the current room; it persists after reload and is separate from other rooms. Players see the current Fear value in a read-only view. A notification may appear when Fear changes.

# Saving and Backing Up Data

The adversary library and encounter templates are saved locally in the browser profile and are available across rooms in that profile. Running encounter stats and Fear values are saved per room. Data is not automatically synced between devices or GM accounts.

## Importing and Exporting a Full Backup

Use the backup feature to save the library, encounter templates, running encounter stats, and Fear values together. A full backup uses the `dha-extension-backup` format, version 1. Importing a backup replaces the existing data with the contents of that file. Check the file before importing and only use backups from sources you trust.

## Access and Storage Notes

The extension checks the Owlbear Rodeo role. Non-GMs do not receive adversary library or encounter data. This role check restricts the interface; it does not encrypt data stored locally. Use a separate browser profile on shared devices.

Data is stored in the local browser profile and is not automatically synced or transferred to other devices. To use another device or browser profile, export a backup and import it in the destination profile.

---

# Grundsätzliche Bedienung

## Oberfläche und Modi

Die Extension ist ein Popover für Owlbear Rodeo und richtet sich an die Spielleitung (GM). Die Oberfläche bietet zwei Modi: Im **Edit Mode** verwaltest du deine Adversaries und Encounter-Vorlagen. Im **Encounter Mode** verwendest du eine Vorlage als laufenden Encounter und verfolgst die Werte der Kreaturen im aktuellen Raum.

Öffne die Extension über ihre Aktion in Owlbear Rodeo. Im Encounter Mode wird der laufende Encounter dieses Raums angezeigt. Gibt es noch keinen, starte einen aus einer Vorlage. Bibliothek und Vorlagen sind unabhängig vom Raum; laufende Werte sind raumbezogen.

## Sprache auswählen

Die Oberfläche unterstützt Deutsch und Englisch. Beim ersten Öffnen wird die Browsersprache verwendet: Deutsch, wenn die Browsersprache Deutsch ist, andernfalls Englisch. Eine manuelle Sprachauswahl wird lokal gespeichert und beim nächsten Öffnen wiederhergestellt.

# Adversaries verwalten

## Adversaries hinzufügen und bearbeiten

Öffne die Adversary-Bibliothek im Edit Mode. Du kannst einen Adversary manuell neu anlegen oder eine JSON-Datei importieren. Bekannte Angaben wie Name, Tier, Typ, Difficulty, Angriff, Waffe, Motive, Fähigkeiten, Schadensschwellen, HP und Stress können bearbeitet werden. Fähigkeiten werden als einzelne Einträge verwaltet; sie können hinzugefügt, gelöscht und umsortiert werden.

Importierte Adversaries werden der Bibliothek hinzugefügt. Sie überschreiben keine vorhandenen Einträge. Unbekannte Felder aus der Quelldatei bleiben soweit möglich erhalten, damit sie beim späteren Export nicht verloren gehen.

## Inline-Notation in Fähigkeiten

In Fähigkeitsbeschreibungen kannst du Inline-Notationen verwenden. Schreibe die Notation direkt in die Beschreibung. Im Encounter Mode werden unterstützte Würfelnotationen als anklickbare Schaltflächen angezeigt und an Dice+ übermittelt. Mit `**Text**` hebst du Text fett hervor.

- `[damage:WÜRFELNOTATION]` erstellt einen anklickbaren Schadenswurf.
- `[damage:WÜRFELNOTATION|BESCHRIFTUNG]` erstellt denselben Wurf mit einer eigenen Schaltflächen-Beschriftung.
- `[roll:WÜRFELNOTATION]` und `[roll:WÜRFELNOTATION|BESCHRIFTUNG]` erstellen einen anklickbaren allgemeinen Wurf.

Beispiele: `[damage:2d8+2]`, `[damage:1d6|Klaue]`, `[roll:1d20+3|Probe]`.

Die Notation muss gültige Würfelzeichen und mindestens eine Ziffer enthalten. Nicht unterstützte oder ungültige Notationen bleiben als normaler Text stehen. Inline-Notationen gelten für Fähigkeitsbeschreibungen und ändern keine anderen Adversary-Felder.

## Suchen und sortieren

Verwende die Suche in der Bibliothek, um Adversaries nach den angezeigten Angaben zu finden. Die Bibliothek lässt sich nach neuestem oder ältestem Eintrag, Name auf- oder absteigend sowie Difficulty auf- oder absteigend sortieren. Deine Sortierauswahl wird lokal gespeichert. Einträge können gelöscht werden.

## JSON importieren und exportieren

Importiere Adversaries aus FreshCutGrass-JSON-Dateien oder aus dem bestehenden Fetcher-Export. Wähle die Importfunktion und anschließend die gewünschte JSON-Datei. FreshCutGrass ist eine Importquelle; die Extension exportiert keine Daten dorthin.

Ein Adversary-Export enthält die ausgewählten Adversaries in einem stabilen JSON-Format (`dha-adversary-library`, Version 1). Unbekannte Quelldaten werden, soweit vorhanden, mitgeführt. Teile Importdateien nur aus vertrauenswürdigen Quellen.

# Encounter spielen

## Encounter-Vorlagen erstellen

Wechsle in den Edit Mode und öffne den Bereich für Encounter-Vorlagen. Erstelle eine Vorlage, füge die gewünschten Adversaries hinzu und passe ihre Anzahl an. Vorlagen können gesucht, manuell sortiert und bearbeitet oder gelöscht werden.

## Encounter starten und Werte verfolgen

Starte eine Vorlage im gewünschten Owlbear-Rodeo-Raum als laufenden Encounter. Die Vorlage bleibt unverändert; Änderungen während des Spiels betreffen nur den laufenden Spielstand dieses Raums. Pro Raum ist jeweils eine laufende Encounter-Instanz aktiv.

Im Encounter Mode wird jeder Adversary-Typ mit gemeinsamen Angaben und Fähigkeiten einmal dargestellt. Für jede Kreatur werden HP und Stress separat verfolgt. Erhöhe oder verringere die Anzahl direkt im laufenden Encounter: Neue Kreaturen starten mit vollen HP und Stress. Beim Verringern werden die zuletzt hinzugefügten Kreaturen entfernt; die Werte der übrigen Kreaturen bleiben erhalten.

Die Adversary-Blöcke sind horizontal erreichbar und haben jeweils einen eigenen vertikalen Scrollbereich. Die wichtigsten Werte – Schadensschwellen, HP und Stress – werden für die laufende Begegnung angezeigt.

# Fear-Tracker

Der Fear-Tracker zeigt zwölf PIPs im Footer. Der GM kann den Wert für den aktuellen Raum verwalten; der Wert bleibt nach einem Neuladen erhalten und ist von anderen Räumen getrennt. Die Spieleransicht zeigt den aktuellen Fear-Wert schreibgeschützt an. Bei Änderungen kann eine Benachrichtigung erscheinen.

# Daten speichern und sichern

Die Adversary-Bibliothek und Encounter-Vorlagen werden lokal im Browserprofil gespeichert und sind in den Räumen dieses Profils verfügbar. Laufende Encounter-Spielstände und Fear-Werte werden raumbezogen gespeichert. Die Daten werden nicht automatisch zwischen Geräten oder GM-Konten synchronisiert.

## Vollständiges Backup importieren und exportieren

Verwende die Backup-Funktion, um Bibliothek, Encounter-Vorlagen, laufende Encounter-Spielstände und Fear-Werte gemeinsam zu sichern. Ein vollständiges Backup verwendet das Format `dha-extension-backup`, Version 1. Beim Import eines Backups wird der vorhandene Bestand durch die Daten aus der Datei ersetzt. Prüfe daher die Datei vor dem Import und importiere Backups nur aus vertrauenswürdigen Quellen.

## Hinweise zu Zugriff und Speicherung

Die Extension prüft die Owlbear-Rodeo-Rolle. Nicht-GMs erhalten keine Bibliotheks- oder Encounterdaten. Diese Rollenprüfung ist eine Beschränkung der Oberfläche und keine Verschlüsselung lokal gespeicherter Daten. Verwende ein eigenes Browserprofil auf gemeinsam genutzten Geräten.

Die Daten liegen im lokalen Browserprofil und werden nicht automatisch synchronisiert oder auf andere Geräte übertragen. Wenn du ein anderes Gerät oder Browserprofil verwendest, exportiere dort ein Backup und importiere es im Zielprofil.
