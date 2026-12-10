# OSM-Front

RTS im OpenFront-Stil auf echten OSM-Karten: Zellen-Fluten, Nationen, Diplomatie, Gebäude, Schiffe, Raketen.
Vite + TS strict, Svelte 5, MapLibre + Canvas, deterministische Lockstep-Engine in `src/core/`, Cloudflare-Relay
(`relay/`) / WebRTC, Supabase-Konten. `npm test`, `npm run build`. Details: `docs/ARCHITECTURE.md` (greppen), Fehler: `docs/audit/`.

## Delegation
- **Opus:** Architektur, Datenmodelle (Map-Schema Mars/Mond, Kampf, Matchmaking-Protokoll), Planung, Review, Commits.
- **`codebase-scout`:** jede Suche, Bug-Lokalisierung, Insel-/Settings-/Performance-Analyse vor größeren Änderungen.
- **`world-gameplay-dev`:** Spiellogik, Karten-Engine/Editor, Inseln, Nationen, Schiffe.
- **`ui-netcode-dev`:** UI, Settings, Fabrik-Linien, Performance, Matchmaking.
- **Keine parallelen Edits auf einer Datei**; `src/main.ts`, `src/ui/store.svelte.ts`, `src/core/game.ts` nur nacheinander.

## Qualität
- `src/core/` ohne DOM/Netz/`Math.random`/`Date.now`; Änderungen nur über `Command`s.
- Map-Format von der Erde entkoppelt: Gelände, Projektion, Spawns aus dem Pack (`validateMapPack`).
- Settings speichern (`osm-front:*`), sofort wirksam, zurücksetzbar; Gäste sehen Host-Werte.
- Inseln, Landungen, Fabrik-Linien per Vitest **und** Browser prüfen.
- UI deutsch, Code englisch, keine Emojis.

## Git
Nur `main`, Autor `andrasmarro <72513821+AndrasMarro@users.noreply.github.com>`. **Nie** `Co-Authored-By`,
`Claude-Session` oder KI-Nennung. Semantische Messages, ein Schritt pro Commit.
