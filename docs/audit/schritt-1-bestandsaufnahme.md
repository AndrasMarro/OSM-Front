# Schritt 1 – Bestandsaufnahme, Fehlerliste, Leistungs-Basis

Stand: Version 1.2.0 (Commit `2763ec2`). Alles hier ist gemessen oder mit Szenario-Tests nachgestellt, nicht nur gelesen.
Die Szenario-Tests waren vorübergehend; sie werden in den Schritten 4 und 5 als echte Regressionstests wieder eingebaut.

## 1. Architektur in einem Bild

```mermaid
flowchart LR
  subgraph UI["Oberfläche"]
    Svelte["Svelte: Titel, Einrichtung,<br/>Nation, Lobby, Konto, Angebote<br/>(src/ui/components)"]
    HUD["DOM-HUD in main.ts:<br/>Werte, Rangliste, Alarme,<br/>Hotkeys, Tempo, Radialmenü"]
    Store["store.svelte.ts<br/>ui + actions"]
  end
  subgraph Render["Darstellung"]
    Map["MapLibre: OSM-Basiskarte,<br/>Grenzlinien, Abdunklung"]
    Terr["TerritoryPainter<br/>1 Pixel je Zelle → canvas-Quelle"]
    Ovl["overlay.ts + labels.ts<br/>2D-Canvas je Frame"]
  end
  subgraph Core["Simulation src/core (deterministisch)"]
    Game["Game: Grid, Fluten,<br/>Front-Glättung, Landungen"]
    Units["units.ts: Schiffe, Luft, Raketen"]
    Bld["buildings.ts: Bau, Stufen,<br/>Versorgung"]
    AI["ai.ts"]
  end
  subgraph Net["Netz"]
    Lock["Lockstep: Host ordnet Turns"]
    Tr["Transport: Relay (Cloudflare) /<br/>P2P (trystero) / BroadcastChannel"]
    Acc["account.ts → Supabase"]
  end
  Terrain["osm/terrain.ts: OSM-Kacheln<br/>+ Höhen + Ländermaske"] --> Game
  Svelte <--> Store <--> HUD
  HUD -->|Kommandos| Lock --> Game
  Lock <--> Tr
  Game --> Terr & Ovl
  Terr --> Map
```

| Bereich | Wo | Zustand |
| --- | --- | --- |
| Zustand der Oberfläche | `src/ui/store.svelte.ts` (`ui`, `actions`) | Svelte-Runes; `main.ts` schreibt hinein |
| Einstellungen | `localStorage`-Schlüssel `osm-front:*` (Nation, Schwierigkeit, Karte, Regeln, Lautstärke, Hilfe gesehen), angemeldet zusätzlich `profiles.settings` | siehe Fehler E1–E3 |
| Karte und Gelände | `src/osm/terrain.ts` → `Uint8Array` Terrain; Presets in `src/core/maps/presets.ts` | fest an Erde/OSM gebunden (Web-Mercator-`GridProjection`, Kacheln, Natural Earth) |
| Darstellungsschleife | `main.ts` `frame()`: Spieluhr → `Lockstep.due()` → `game.step()` → `painter.paint()` → `drawOverlay()`/`drawLabels()` → HUD | ein `requestAnimationFrame` |
| Fabrik-Linien | `overlay.ts` Zeile ~274 | siehe F1 |
| Seekampf | `units.ts`: `seaRoute` (BFS, 4 Nachbarn), `fire()` (Kriegsschiffe), `land()` in `game.ts` | siehe S1–S4 |
| Mehrspieler | `lockstep.ts`, `transport.ts`, `lobby.ts`, `relay/worker.js` | Räume per Code, kein Matchmaking, kein Wiedereinstieg |

## 2. Fehlerliste

Schwere: **A** = macht eine Spielmechanik kaputt, **B** = spürbar falsch oder irreführend, **C** = Schönheitsfehler/Hygiene.

### Kampf, Landungen, Inseln

| # | Schwere | Fehler | Nachgestellt | Ursache |
| --- | --- | --- | --- | --- |
| L1 | **A** | **Jede Landung von See und jeder Fallschirmsprung auf feindliches Land wird im nächsten Tick rückgängig gemacht.** 10 000 Mann landen, die Zelle gehört sofort wieder dem Verteidiger, nach 20 s hält der Angreifer jenseits des Wassers 0 Zellen. | Szenario: Landung an der Küste und Fallschirmjäger mitten ins Feindesland, beide `landing`-Ereignis, danach 0 Zellen | `smooth()` (Enklaven-Bereinigung aus Phase 7) sieht die gelandete Zelle als 1-Zellen-Tasche, nur vom Feind umgeben, im Kampf → gibt sie zurück. Der Brückenkopf aus Phase 9 greift dadurch nie. Erklärt die Beschwerde „man fasst per Boot/Flugzeug kaum Fuß“. |
| L2 | **A** | Kleine feindliche Inseln (2×2) lassen sich nicht erobern – gleiche Ursache wie L1. | Szenario | wie L1 |
| L3 | B | Auf Inseln unter etwa 3×3 Zellen kann niemand starten: Stämme werden still übersprungen, ein Spieler bekommt „Hier ist kein freies Land für ein Startgebiet“. | Szenario (1 Zelle, 2×2) | `addFaction` verlangt eine Mindestfläche; die Meldung nennt den falschen Grund |
| L4 | B | Inseln, die kleiner als eine Zelle sind, fehlen im Gitter: auf der Karte sichtbar, aber nicht anklickbar/eroberbar. | Rasterauflösung (Europa: 1 Zelle ≈ 8 km) | Raster-Auflösung, keine Mindestgröße für Inseln |
| L5 | C | Eine Landung mit zu wenig Truppen verliert die Truppen still (`land()` → `false`, nur Ereignis „repelled“). | Code | gewollt, aber ohne Meldung mit Zahlen |

Freie Inseln (1 Zelle, 5×5) werden korrekt eingenommen – geprüft.

### Schiffe

| # | Schwere | Fehler | Nachgestellt | Ursache |
| --- | --- | --- | --- | --- |
| S1 | B | Meerengen, deren Wasserzellen sich nur an den Ecken berühren, sind für jedes Schiff unpassierbar; die Meldung sagt „Außer Reichweite“. | Szenario Zickzack-Kanal | `seaRoute` sucht nur über 4 Nachbarn |
| S2 | B | Ein Transporter auf ein Ziel mehr als 6 Zellen landeinwärts wird mit „Das ist kein gültiges Ziel“ abgelehnt. | Szenario | Küstensuche `nearest(target, 6)`; Meldung ohne Grund |
| S3 | B | Keine Vorschau von Seeweg und Reichweite vor dem Befehl; die Route wird erst nach dem Absenden berechnet. | Code (`launchProblem`: „Sea routes are only known once ordered“) | – |
| S4 | C | Schiffe fahren eckig (4-verbunden), kein Weg über die Datumsgrenze. | bekannt seit Phase 2 | – |

### Einstellungen und Oberfläche

| # | Schwere | Fehler | Nachgestellt |
| --- | --- | --- | --- |
| E1 | B | Die Gegner-Regler (KI-Nationen, Stämme) gehen beim Neuladen verloren (5/7 → 33/49). | Browser |
| E2 | B | Hausregeln bleiben still für alle weiteren Spiele bestehen (z. B. Bunker aus), es gibt kein „Zurücksetzen“. | Browser |
| E3 | B | Im Raum zeigt die Einrichtung den **Gästen ihre eigenen** Regeln und Regler, nicht die des Hosts – das Spiel läuft dann mit anderen Werten als angezeigt. | Code (`ui.rules`/`ui.options` sind lokal; nur der Host schickt sie beim Start) |
| E4 | C | Hausregeln und Gegnerzahl werden nicht mit dem Konto abgeglichen (nur Schwierigkeit, Karte, Lautstärke). | Code |
| E5 | C | Spiel-HUD ist noch DOM-Code mit eigenem Stil; Menüs sind Svelte – zwei Welten. | – |
| E6 | C | `relay/.wrangler/` (lokaler Zustand von `wrangler dev`, SQLite-Dateien) ist ins Repository geraten. | `git ls-files` |

### Fabrik-Linien

| # | Schwere | Fehler |
| --- | --- | --- |
| F1 | B | Versorgungslinien sind 2 px breit, gestrichelt, 80 % Gold ohne Kontur – auf der hellen Basiskarte kaum von gelb-orangen Autobahnen zu unterscheiden; fremde nur 1 px, 25 % Weiß. |
| F2 | C | Keine Hervorhebung beim Überfahren/Auswählen einer Fabrik, kein Ein-/Ausschalter; die Laufrichtung ist nur an der wandernden Strichelung zu ahnen. |

## 3. Leistungs-Basis

Gemessen im Container mit Chromium headless, **Grafik in Software (SwiftShader)**: Bildraten sind deshalb nur relativ
aussagekräftig. 30 s Spiel bei 4-fachem Tempo mit laufender Ausbreitung.

| Messwert | Europa (768 × 737 = 566 016 Zellen, 82 Fraktionen) | Asien (1024 × 1148 = 1 175 552 Zellen, 115 Fraktionen) |
| --- | --- | --- |
| Laden bis Spielbeginn (Gelände aus Kacheln) | 1,3–1,9 s | 1,7–2,0 s |
| Bildrate (Mittel / p95-Frame / längster Frame) | 15 FPS / 150 ms / 2,4 s | 26 FPS / – / – |
| Simulation `game.step()` je Tick (Mittel / p95 / max) | 0,5 / 2,6 / 9,4 ms | 1,0 ms Mittel |
| Territorium-Canvas `paint()` je Tick | 0,9 / 2,8 / 10 ms | 2,4 ms Mittel |
| Zustands-Hash | 0,7 ms | 2,5 ms |
| JS-Speicher | 74–89 MB | 70–106 MB |
| Hauptthread im Leerlauf | 91 % | 83 % |

**Größte JS-Posten (CPU-Profil, Eigenzeit über 30 s):** Territorium-Canvas (`paint`, `putImageData`), Enklaven-Prüfung in
`smooth()`, `renderAlarms` (baut die Alarme jedes Frame neu), `refreshNeighbors` (ganzes Gitter einmal je Sekunde),
`hearEvents`, `refreshEconomy`.

**Deutung:** Der Hauptthread hat Luft; die ruckelnden Frames kommen aus der Grafik – die Territorium-Textur (bis 1,2 MB)
wird nach jedem Tick neu an MapLibre übergeben, dazu das Overlay-Canvas über den ganzen Bildschirm. Auf echter Grafikhardware
muss das erneut gemessen werden (Schritt 6 bringt dafür eine eingebaute FPS-/Zeit-Anzeige).

### Netz

| Messwert | Wert |
| --- | --- |
| Spielstart: Karten-Paket (JSON) | ≈ 2,7 kB |
| Spielstart: Gelände-Gitter | Europa 566 kB roh / 755 kB Base64 (Relay: 2 Stücke), Asien 1,18 MB / 1,57 MB (3 Stücke) |
| Laufender Turn | ~30–60 Byte JSON + Hülle; bei 1x ≈ 10 Turns/s, bei 4x bis 40 Ticks/s gebündelt; Hash alle 50 Ticks |
| Beitritt P2P (früher gemessen) | 1,2 s |
| Beitritt Relay | im Container nicht messbar (`workers.dev` gesperrt); lokal mit `wrangler dev` < 1 s |
| Matchmaking | keines: Räume nur per Code/Link |
| Wiedereinstieg | **keiner**: reißt die WebSocket-Verbindung zum Relay ab, gelten alle Mitspieler als gegangen; geht der Host, endet das Spiel |
| Desync | wird erkannt (Hash), nicht repariert |

## 4. Vorschlag für die nächsten Schritte

1. **Vorgezogen, falls gewünscht:** L1/L2 sind ein Ein-Stellen-Fehler in `smooth()` (Zellen eines frischen Brückenkopfs
   nicht als Tasche behandeln) mit großer Wirkung – eigentlich Schritt 4, aber spielentscheidend.
2. **Schritt 2:** E1–E4 (Gegnerzahl speichern, „Standard wiederherstellen“, Gäste sehen die Werte des Hosts, Konto-Abgleich),
   F1/F2 (Linie mit dunkler Kontur, Pfeilen in Laufrichtung, Hervorhebung, Schalter), E6.
3. **Schritt 3 (Mars/Mond):** braucht eine zweite Gelände-Quelle neben OSM – prozedural (Krater, Becken, Polkappen) oder aus
   frei verfügbaren Höhenmodellen (NASA MOLA/LOLA, gemeinfrei) –, eine flache Projektion statt Web-Mercator, eine leere
   Basiskarte statt OSM und einen Editor (Malen von Gelände, Spawns setzen, Export/Import).

## 5. Offene Fragen

- Mars/Mond: prozedural erzeugtes Gelände (schnell, beliebig groß) oder echte NASA-Höhendaten (näher an „echter Welt“,
  aber große Dateien)?
- Matchmaking: eine öffentliche Warteschlange („schnelles Spiel“) über den Cloudflare-Server – gewünscht, oder genügen Räume
  per Code plus Freundesliste?
- Subagenten: Der Plan beschreibt Rollen (map-world-architect usw.). Soll ich die Schritte tatsächlich auf parallele Agenten
  verteilen, oder weiter selbst Schritt für Schritt arbeiten?
