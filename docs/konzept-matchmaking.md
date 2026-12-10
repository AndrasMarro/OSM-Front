# Konzept: Quickplay, Matchmaking und Wiedereinstieg

Stand: Entwurf, nicht umgesetzt. Heute gibt es Räume per Code/Link und die Freundesliste; das reicht vorerst.
Dieses Konzept beschreibt den Weg dorthin, ohne das Lockstep-Prinzip zu ändern.

## Ziele

1. **Schnelles Spiel:** ein Knopf, nach höchstens 30–60 s läuft eine Partie – mit Menschen, sonst mit KI aufgefüllt.
2. **Öffentliche Räume:** eine Liste offener Räume zum Beitreten.
3. **Wiedereinstieg:** wer kurz die Verbindung verliert, kommt ins laufende Spiel zurück; geht der Host, übernimmt ein anderer.
4. **Gratis bleiben:** alles auf Cloudflare Workers + Durable Objects (Gratis-Kontingent) und Supabase.

## Bausteine

```mermaid
flowchart LR
  P1[Browser A] -- "WS /queue" --> Q["Durable Object 'Queue'<br/>(eins je Region/Modus)"]
  P2[Browser B] -- "WS /queue" --> Q
  Q -- "match: raum=x7k2p9, host=A" --> P1 & P2
  P1 & P2 -- "WS /room/x7k2p9" --> R["Durable Object 'Room'<br/>(wie heute + Turn-Log)"]
  R -- "Raum offen/voll/gestartet" --> L["Durable Object 'Lobby-Index'"]
  B[Browser C] -- "GET /rooms" --> L
```

| Baustein | Aufgabe | Neu/Bestehend |
| --- | --- | --- |
| `Room` (Durable Object) | Nachrichten weiterleiten | besteht; bekommt Turn-Log und Host-Wahl |
| `Queue` (Durable Object) | Warteschlange je Modus (`2er`, `4er`, `frei für alle`) | neu |
| `Lobby-Index` (Durable Object) | Liste öffentlicher Räume (Name, Karte, Spieler, Status) | neu |
| Supabase | Konto, Elo-Wert, Spielergebnis | besteht (Tabelle `profiles`, `games`) |

## Ablauf „Schnelles Spiel“

1. Client öffnet `wss://…/queue?mode=4er` und schickt `{nation, elo?, version}`.
2. `Queue` sammelt Wartende. Sobald genug da sind **oder** der Älteste 45 s wartet, bildet sie eine Gruppe
   (mindestens 2 Menschen; Rest füllt das Spiel mit KI-Nationen).
3. `Queue` erzeugt einen Raum-Code, bestimmt den Host (bester Ping/ältester Wartender) und eine Karte aus einer
   Rotation (gleiche Spielerzahlen-Empfehlung wie in der Kartenauswahl), schickt allen `match`.
4. Die Clients verbinden sich wie heute mit `/room/<code>`; der Host startet automatisch, sobald alle `hello` geschickt
   haben (Zeitlimit 15 s, Fehlende werden durch KI ersetzt).
5. **Versionen:** nur Clients gleicher Spielversion (`package.json`-Version) werden zusammengeführt – sonst Desync.

Zuordnung ohne Konto nach Wartezeit; mit Konto später nach Elo (±200, Fenster wächst je 10 s um 100).

## Wiedereinstieg (wichtigster Teil, unabhängig von Quickplay)

Heute: reißt die WebSocket ab, gelten alle Mitspieler als gegangen; geht der Host, endet das Spiel.

1. **Turn-Log im Raum:** `Room` speichert Startnachricht (`start` + Gitter) und alle Turns des Hosts (je Turn ~50 Byte;
   30 min × 10 Turns/s ≈ 1 MB – passt in den Durable-Object-Speicher).
2. **Stabile Spieler-ID:** Client merkt sich eine zufällige `playerKey` (sessionStorage) und schickt sie beim Verbinden;
   der Raum ordnet sie derselben Fraktion wieder zu.
3. **Zurückkommen:** Client verbindet neu → `Room` schickt Start + Turn-Log → Client spielt die Turns ohne Zeichnen im
   Schnelldurchlauf nach (Simulation ≈ 0,5–1 ms je Tick → 30 min Spiel in ≈ 10–20 s) → ist wieder im Takt.
4. **Gnadenfrist:** ein getrennter Spieler gilt 60 s als „getrennt“ (seine Fraktion steht still, KI übernimmt nicht),
   danach als gegangen (KI übernimmt oder Fraktion wird neutral – Host-Regel).
5. **Host-Wechsel:** fällt der Host weg, bestimmt `Room` den nächsten (älteste Verbindung). Weil alle denselben Zustand
   haben (Lockstep + Hash-Prüfung), setzt der neue Host ab dem letzten bestätigten Turn fort.

## Was nicht nötig ist

- **Kein Spielserver mit Spiellogik:** der Server rechnet nie mit; er ordnet und speichert nur.
- **Kein Supabase Realtime** für Spielzüge (zu teuer bei 10 Nachrichten/s, siehe README).

## Reihenfolge der Umsetzung

| Schritt | Umfang | Nutzen |
| --- | --- | --- |
| 1 | Turn-Log + `playerKey` + Wiedereinstieg | kurze Abbrüche beenden keine Partie mehr |
| 2 | Host-Wechsel | Partie überlebt den Abgang des Hosts |
| 3 | `Lobby-Index` + Liste „Offene Räume“ | Mitspieler finden ohne Code |
| 4 | `Queue` + Knopf „Schnelles Spiel“ | Matchmaking |
| 5 | Elo in `profiles`, Wertung nur in Quickplay-Partien | Ranglisten mit Bedeutung |

Schritte 1–2 gehören zu Roadmap-Schritt 6 (Netz härten), 3–5 kommen danach.

## Kosten

Ein Durable Object je Raum wie heute; `Queue` und `Lobby-Index` sind je ein einziges Objekt mit wenigen Nachrichten pro
Spieler. Das Turn-Log kostet Speicher-Schreibvorgänge: gebündelt (z. B. alle 2 s ein Block) bleibt es im Gratis-Kontingent
für einige hundert Partien pro Tag.

## Offene Fragen

- Sollen Quickplay-Partien feste Regeln haben (keine Hausregeln), damit Wertungen vergleichbar sind? Vorschlag: ja.
- Ab wie vielen gleichzeitigen Spielern lohnt sich mehr als ein Modus? Bis dahin nur „frei für alle, 2–6 Spieler“.
