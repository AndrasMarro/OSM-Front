# Stämme, flüssige Eroberung, Provinzen als Brettspiel

Stand: 30.12.2026, freigegeben. Umsetzung: `docs/superpowers/plans/2026-12-30-staemme-eroberung-brettspiel.md`.

## Warum
- Eroberung fühlt sich stockig an und soll mehr Spaß machen.
- Freies Land soll umkämpft sein: viele kleine, friedliche Stämme als Platzhalter, die Gold bringen.
- „Provinzen“ (das Spiel mit Würfeln) wirkt wie eine Variante des Hauptspiels. Es soll als eigenes Spiel erkennbar sein.
- Dabei sollen eigene 3D-Modelle (Blender) sichtbar werden.

## Befund (Version 1.11.0)
- Gegner ohne Gegenwehr, 938 Felder, 1,5-fache Übermacht: 33 % der Ticks ohne ein einziges Feld, längste Pause 1,4 s,
  drei Befehle nötig, das letzte Viertel dauert so lang wie die ersten drei.
- Ein Angriff endet beim ersten unbezahlbaren Feld (`Game.advance`), auch wenn andere bezahlbar wären.
- Alle 10 s zeichnet `TerritoryPainter.paint` alles neu und verwirft dabei die Warteschlange der Einblendung.
- Setup, Karte und HUD sind in beiden Spielen dieselben, `SetupScreen.svelte` verzweigt 14-mal auf `provinces`.

## Entscheidungen

### 1. Stämme
- **Friedliche Stämme** (`AI_TRIBE` ohne `elite`): greifen nie an, breiten sich nicht aus, bauen nichts, schlagen nicht zurück.
- **Elite-Stämme** bleiben wie bisher: bauen Bunker und Städte, wehren sich.
- Deutlich mehr: fünfmal so viele Zufallsstämme je Karte (höchstens 300), Elite-Anteil 5 % statt 17 %.
- Größe 25–150 Felder in unregelmäßiger Form. Ein Feld kostet etwa doppelt so viel wie freies Land.
- **Beute:** friedlich 0,5 Gold je Feld und 40 am Ende; Elite 1 je Feld und 300 am Ende; mal Einkommens-Regel.
  Sie geht an jeden Eroberer, auch an KI-Nationen.
- KI-Nationen nehmen angrenzende friedliche Stämme, sobald kein freies Land mehr angrenzt.
- Rangliste, Kriegsmeldungen und Kriegsliste nennen friedliche Stämme nicht.

### 2. Eroberung
- Die ersten Felder fallen sofort nach dem Befehl (gestaffelter Start statt einer Welle).
- Zu teure Felder werden zurückgestellt; der Angriff endet, sobald kein Feld der Front mehr bezahlbar ist (spätestens nach 1 s
  ohne Eroberung). Freies Land behält sein Tempo, dort fallen nur die ersten zwei Felder sofort.
- **Zusammenbruch:** Hat ein Gegner unter einem Viertel seiner früheren Größe und weniger Truppen als der Angreifer,
  hält nichts die Front mehr auf und die Verteidigung zählt halb.
- Darstellung: Die Front gleitet durch die Felder statt zu springen und leuchtet kurz nach.
- Rückmeldung: Meldung, Goldanzeige und Ton, wenn eine Fraktion erobert ist.
- **Ziel** in der Messung oben: unter 10 % leere Ticks, keine Pause über 3 Ticks, letztes Viertel höchstens 35 % der Zeit.

### 3. Provinzen als Brettspiel
- Eigener Look „Spieltisch“: Holz und Pergament statt Petrol, helles Papiermeer, jede Großregion in eigener Farbe,
  keine OSM-Beschriftung.
- 3D-Figuren statt Kreisen: Infanterie (1–4), Reiter (5–9), Kanone (ab 10), dazu die Truppenzahl.
- 3D-Würfel zeigen bei eigenen Kämpfen die echten Würfe.
- Eigenes Setup auf einer Seite, eigenes HUD mit Reserve, Rundenuhr und Großregionen, Rangliste nach Provinzen, eigene Hilfe.

### 4. Startmenü
- Zwei gleichwertige Kacheln mit gerenderten Dioramen: „Feldzug“ (Hauptspiel) und „Provinzen“.
- „Nation“ steht nur noch oben als Karte. Darunter Mehrspieler und Tutorial.

## Nicht-Ziele
- Kein Echtzeit-3D im Browser, keine neue Abhängigkeit. Gebäude- und Einheitensymbole auf der Karte bleiben flach.
- Keine Regeländerung im Provinzen-Spiel.
- Keine Veröffentlichung (Push) ohne ausdrückliches Ja.

## Geprüfte Alternativen
- **three.js im Menü:** beweglich, aber rund 150 kB gzip mehr bei schon 491 kB. Verworfen.
- **Provinzen nur umfärben:** billig, bliebe aber dasselbe Spielgefühl. Verworfen.
- **Kürzere Ticks (50 ms):** glatter, verdoppelt aber Rechenzeit und Netzlast und verschiebt die ganze Balance. Verworfen.
