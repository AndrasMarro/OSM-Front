# ToDo

Offene Punkte, die nicht direkt umgesetzt wurden. Stand: nach den Arbeiten an 1.12.0 (friedliche Stämme, flüssige Front, Provinzen als Brettspiel).

## Leistung und Darstellung
- [ ] **Leistung auf echter Hardware messen** (Menü → Leistungsanzeige), vor allem auf Welt und Asien. Bisher nur
      ohne Grafikkarte gemessen.
- [ ] **Weiche Gebiete auf echter Grafikkarte prüfen:** ohne GPU gemessen kostete die neue Ebene mehr als die alte
      (Welt, nah: 91 statt 67 ms je Bild, alles in Software gerechnet). Auf echter Hardware messen; der Globus-Modus
      von MapLibre wird von der Ebene nicht unterstützt.
- [ ] **Restliches Spiel-HUD auf Svelte:** Rangliste, Alarme, Radialmenü und Hover-Info sind noch DOM/TypeScript.

- [ ] **Namen und Gebäude überdecken sich:** Gebäude-Symbole und Front-Zahlen liegen oft auf Nationsnamen und
      Truppenzahlen, vor allem bei kleinen Reichen.
- [ ] **Handy-HUD:** Namen in der Rangliste sind abgeschnitten; Uhr, Fronten und Rangliste belegen viel Karte.
- [ ] **Restliche Farben auf Tokens:** einige Canvas-Zeichnungen, Cursor und Editor-Marker nutzen noch alte Farben.
- [ ] **Bundle verkleinern:** das Haupt-Skript ist 1,6 MB groß (491 kB gzip).
- [ ] **`npm audit`:** 3 Meldungen der Stufe „high“, noch nicht untersucht.

## Spielmechanik und Balance
- [ ] **Stärkste KI wächst davon:** Seit die KI Silos, SAM und Fliegerhorste baut, hält die stärkste Nation nach
      12 Minuten Mars (Normal, ohne Mitspieler) 82 % statt 57–61 % Land. Mit echten Spielern prüfen; auch die Zahl
      der Raketen (88–95, davon 11–13 Wasserstoffbomben).
- [ ] **KI hortet Gold**, sobald alle Bauziele erreicht sind.
- [ ] **Balance durch echte Partien prüfen:** Truppen-Knie, Stadtwert 25 000, Abbau über der Obergrenze. Die KI
      baut eine Stadt je 900 Zellen (auf der Weltkarte über 100); eventuell seltener.
- [ ] **Antarktis:** riesige Eisfläche mit Stämmen; prüfen, ob sie das Spiel bremst oder zu viel Kapazität bringt.
- [ ] **Spielmodi durch echte Partien abstimmen:** Provinzen-Größe, Verstärkung, Regionsbonus, Hauptstadt-Verteidigung.
- [ ] **Führungsmächte abstimmen:** Startstärke 4 und +60 % Wachstum sind nur ohne Mitspieler gemessen; auf Karten mit
      Kolonien (Spanien, Frankreich) fällt das kleine Mutterland trotzdem zurück.
- [ ] **MIRV-Balance:** 5000 Gold + 2500 je Start, rund 70 % Land und 75 % Truppen. In echten Partien prüfen, ob der Aufpreis
      reicht. Sehr schmale Länder verlieren weniger (4 Zellen breit: 54 %).
- [ ] **Welt (echte Größen):** Balance und Leistung in echten Partien prüfen (1200 × 584 Zellen).
- [ ] **Provinzen, Ecken:** Großregionen in einer Ecke (Alaska, Sizilien, Westösterreich) gewinnen in KI-Spielen öfter als andere.
- [ ] **Provinzen:** die KI nimmt dort Verträge an oder lehnt sie ab, schlägt aber selbst keine vor.
- [ ] **KI ist schwächer geworden:** ihre zehn stärksten Nationen haben nach 10 Minuten rund ein Drittel weniger Truppen-Obergrenze
      (weniger Städte). Falls zu leicht: Wunschkurve für Städte in `ai.ts` anheben.
- [ ] **Klänge anhören:** bisher nur nach Messwerten und Spektrogramm geprüft.
- [ ] **Kleine Eroberungen:** ein Stamm mit 37 Feldern fiel mit einer Pause von 0,4 s (Ziel 0,3 s).
- [ ] **Teams und Hauptstadt im Mehrspieler** mit echten Spielern testen (nur Provinzen mit zwei Tabs geprüft).
- [ ] **Kriegsschiff-Routen mit mehreren Wegpunkten** und Befehle für mehrere Schiffe auf einmal (jetzt: ein
      Patrouillengebiet je Schiff).
- [ ] **KI-Doktrin** (Marine-, Luft-, Raketen-Schwerpunkt je Nation).

## Handy
- [ ] **Langes Tippen auf echten Geräten** testen (iPhone, Android); bisher nur mit simulierten Berührungen.

## Mehrspieler
- [ ] **Neue Kriegsschiff-Befehle und gleitende Einheiten beim Gast** im echten Mehrspieler testen.
- [ ] **Host-Übernahme**, wenn der Host neu lädt oder geht.
- [ ] **Wiedereinstieg** mit dem echten Cloudflare-Server testen (lokal hing er in 2 von 5 Versuchen).
- [ ] **Quickplay / Matchmaking** nach `docs/konzept-matchmaking.md`.

## Inhalte
- [ ] **Stadtkarten näher heranholen:** Das Umland besteht aus ganzen Bundesländern oder Provinzen, weil die Quelle keine
      Bezirke kennt; Wien und Berlin sind darin klein. Mit feineren Bezirksgrenzen ließe sich enger zuschneiden.
- [ ] **Historische Flaggen:** rund 70 weitere Nationen (Polen-Litauen, Mogulreich, Kirchenstaat, Joseon …) sind eingetragen und
      erscheinen, sobald ihre Bilddatei da ist; Liste mit Links in `docs/flaggen-quellen.md` („Noch offen“).
- [ ] **Flaggen** für antike Staaten und Mars-/Mond-Kolonien (lokal erzeugen nach `docs/konzept-flaggen.md`).
