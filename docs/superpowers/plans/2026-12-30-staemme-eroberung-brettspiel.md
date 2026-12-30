# Stämme, Eroberung, Brettspiel: Umsetzungsplan

**Spec:** `docs/superpowers/specs/2026-12-30-staemme-eroberung-brettspiel-design.md`

**Ausführung:** nach `CLAUDE.md` mit `world-gameplay-dev` und `ui-netcode-dev`; Planung, 3D, Prüfung und Commits zentral.

## Global Constraints
- `src/core/` deterministisch: kein DOM, kein `Math.random`/`Date.now`; Fließkomma nur mit `+ - * /` und `Math.sqrt`.
- UI deutsch, Code englisch, keine Emojis, keine neue Abhängigkeit.
- Keine parallelen Edits auf einer Datei; `main.ts`, `store.svelte.ts`, `game.ts` nur nacheinander.
- Ein Commit je Schritt, Autor `andrasmarro`, keine Trailer, kein Push.

## Review Focus
1. Gespeicherte Gegnerzahlen aus 1.11: bleiben gültig, der Spieler kommt per Knopf zum neuen Standard.
2. Stämme-Regler auf Maximum: nie über 500, sonst lehnt `validateMapPack` das Paket ab.
3. Ein Stamm, dessen letzte Felder als Tasche geschluckt werden (`smooth`), zahlt die Prämie trotzdem.
4. `prefers-reduced-motion` und Raster-Fallback: kein Gleiten, keine Dauer-Neuzeichnung.
5. Handybreite 375 px: beide Kacheln und die Würfelschale ohne Überlauf.

## Tasks

### Task 1: Friedliche Stämme und Beute (Kern)
**Files:** `src/core/{faction,ai,setup,game}.ts`, `src/core/maps/{presets,custom}.ts`, `src/ui/store.svelte.ts` (nur `maxOptions`), Tests daneben.
**Produces:** `peaceful(f): boolean` (faction.ts), `FactionSpec.area?: number`, `GameEvent` Typ `'conquest'` mit `owner` (Eroberer), `loser` (Fraktions-Id), `gold` (Prämie).
- [ ] Tests: friedlicher Stamm unverändert nach 1200 Ticks (Felder, Gebäude, Angriffe); schlägt nicht zurück; Beute je Feld und Prämie genau einmal, auch über `smooth`; Kosten 1,7- bis 2,5-fach gegen freies Land; Europa hat über 200 Stämme, 3–8 % Elite.
- [ ] Umsetzen, `npx tsc && npm test`, Commit.

### Task 2: Flüssige Front (Kern)
**Files:** `src/core/{game,faction}.ts`, `src/core/front.test.ts`.
**Produces:** `Faction.peak: number`.
- [ ] Test mit der Messung aus der Spec (Ziele dort), dazu: ein unbezahlbares Bergfeld beendet den Angriff auf der Ebene daneben nicht; ein Angriff ohne bezahlbares Feld endet nach höchstens 15 Ticks und gibt die Truppen zurück.
- [ ] Umsetzen, `npx tsc && npm test`, Commit.

### Task 3: Gleitende Front (Darstellung)
**Files:** `src/render/{territory,territory-layer}.ts`.
- [ ] `paint` behält die Warteschlange bei der regelmäßigen Vollzeichnung.
- [ ] Je Feld alte Farbe, alter Besitzer und Zeitpunkt des Wechsels als Texturen; der Shader mischt die Stimmen über 2,5 Ticks, Nachleuchten 600 ms.
- [ ] Commit nach Sichtprüfung im Browser.

### Task 4: Rückmeldung und Stämme in der Oberfläche
**Files:** `src/main.ts`, `src/render/{territory,labels,modes}.ts`, `src/ui/sound.ts`, `SetupScreen`, `CustomMaps`, `MapEditor`.
- [ ] Rangliste und Kriegsmeldungen ohne friedliche Stämme; Erdton für sie; Goldanzeige, Meldung und Ton bei `conquest`; Knopf „Standard“ bei den Gegnern.

### Task 5: 3D in Blender
**Files:** `scripts/blender/render-assets.py`, `src/assets/3d/*.webp`.
- [ ] Figuren (Infanterie, Reiter, Kanone) in neutralem Hellgrau zum Einfärben, Würfelbogen (2 Farben, 6 Seiten, 8 Rollbilder), Dioramen „Feldzug“ und „Provinzen“. Zusammen höchstens 400 kB.

### Task 6: Spielbrett
**Files:** `src/render/{basemap,territory,modes}.ts`, neu `src/render/pieces.ts`, `src/core/{provinces,game}.ts`, `src/main.ts`.
**Produces:** `GameEvent.rolls?: [number[], number[]][]` beim Typ `battle`.
- [ ] Test: `rolls` ergeben nachgerechnet genau die gemeldeten Verluste. Brettfarben, Figuren, Würfelschale.

### Task 7: Setup, HUD und Hilfe für Provinzen
**Files:** neu `src/ui/components/BoardSetup.svelte`, `SetupScreen.svelte`, `App.svelte`, `index.html`, `src/style.css`, `src/main.ts`.

### Task 8: Startmenü
**Files:** `src/ui/components/TitleScreen.svelte`.

### Task 9: Abschluss
- [ ] Messung wiederholen, alle Tests, Build, Browser (Desktop und 375 px, beide Spiele, zwei Tabs), `ARCHITECTURE.md`, `CHANGELOG.md`, `TODO.md`.
