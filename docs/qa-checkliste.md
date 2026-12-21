# QA-Checkliste

Vor jedem Release einmal durchgehen. Automatisch abgedeckt ist, was mit **[T]** markiert ist (Vitest, `npm test`);
alles andere im Browser prüfen – Desktop (1280 × 800) **und** Handy (390 × 844, Chrome-Gerätemodus reicht).

## Start und Einstellungen

- [ ] Titelbildschirm lädt ohne Konsolenfehler; Version unten stimmt mit `package.json` überein.
- [ ] Einrichtung: Karte wählen → Kamera fliegt hin; Gegner-Regler je Karte ändern; Regeln ändern.
- [ ] Neu laden: Karte, Schwierigkeit, Gegnerzahl, Regeln, Lautstärke, Versorgungslinien-Modus sind noch da.
- [ ] „Standard wiederherstellen“ setzt die Regeln zurück, „Eigene Regeln aktiv“ verschwindet.
- [ ] Spielmenü → „Zurücksetzen“ setzt Lautstärke und Versorgungslinien zurück.
- [ ] Angemeldet: Einstellungen landen im Konto (zweites Gerät/Inkognito-Fenster mit demselben Konto).

## Karten

- [ ] Erde: eine Welt-, eine Regionen-Karte starten; Grenzen leuchten, Umland gedämpft.
- [ ] Mars und Mond: Boden in Themenfarben, keine OSM-Kacheln, keine Erdgrenzen; KI breitet sich aus; Schiffe fahren.
- [ ] Zurück zu einer Erdkarte: Basiskarte und Grenzen sind wieder da.
- [ ] Editor: Mars-Vorlage, malen, füllen, Startpunkte, Prüfen, „Mini-Inseln entfernen“, Speichern, Spielen.
- [ ] Editor: Exportieren → Eigene Karten löschen → Importieren → gleiche Karte; „Bearbeiten“ zeigt Gitter und Startpunkte.
- [ ] Editor auf dem Handy bedienbar (malen mit einem Finger, verschieben/zoomen mit zwei).
- [T] Kartenpakete gültig, Mars/Mond-Generator deterministisch, Startpunkte auf Land, Editor-Prüfungen.

## Inseln und Landungen

- [ ] Ägäis (Balkan) herausgezoomt: kleine Inseln haben Ringe.
- [ ] Klick knapp neben eine kleine Insel startet/zielt auf die Insel.
- [ ] Start auf einer Insel mit 4+ Feldern geht; kleiner: Meldung „Diese Insel ist zu klein …“.
- [ ] Landung per Schiff auf feindlicher Küste hält und breitet sich aus; Fallschirmjäger ebenso.
- [ ] Zu schwache Landung: Meldung „Landung abgewehrt: X Mann gegen Y Verteidiger“.
- [T] Landungen halten, 2×2-Feindinsel wird erobert, Inseln unter einer Zelle bleiben im Raster, Fang-Funktion.

## Angriff und Rückzug

- [ ] Angriff auf Nachbarn: links erscheint die Front; „Zurückziehen“ bringt 80 % der Truppen heim, aus freiem Land alle.
- [ ] Hover über angreifbarem Nachbarland nennt Kosten je Feld und Reichweite; bei Pakt oder Bündnis nicht.
- [ ] Handy: „Spiel starten“ reagiert auf Antippen; langes Tippen öffnet das Kontextmenü; Alarm verdeckt nichts.
- [T] Rückzug: Verlust, ungültige Eingaben; Wachstumsanzeige; KI-Ausgaben.

## Seekampf

- [ ] Transporter zielen (`t`): Route, Landering, „ETA … · … Mann“; Ziel tief im Landesinneren → rote Begründung.
- [ ] Kriegsschiff (`k`) gegen Küstenbunker: Geschossspuren, Treffer-Pips, Versenken mit Animation, Alarm.
- [ ] Rechtsklick auf eigenes Kriegsschiff → „Zum Hafen zurück“; im Hafen repariert es sich.
- [ ] Eigener Transporter versenkt → Meldung mit verlorenen Truppen.
- [T] Diagonale Meerengen, Küstensuche, `planLaunch` ohne Nebenwirkungen, Küstenbatterie, Rückruf/Reparatur,
      Landung auf inzwischen eigenem/verbündetem Land.

## Fabrik-Linien

- [ ] Auf heller Karte klar von Autobahnen zu unterscheiden; Pfeile laufen von der Fabrik weg.
- [ ] Fabrik überfahren/auswählen: ihre Linien hervorgehoben, andere gedimmt.
- [ ] Modus „Nur eigene“ und „Aus“ wirken sofort und überleben Neuladen.

## Nationen

- [ ] Nation-Dialog: Kategorien Heute/Historisch/Antike/Fantasy, Suche über alle; Flaggen unverzerrt.
- [ ] Mars-Spiel: KI-Nationen tragen ihre Kolonie-Flaggen in Rangliste und Karte.
- [T] Jede Vorlage hat Flagge, Doktrin, gültige Farben; Doktrinen wirken auf Kosten/Einkommen.

## Mehrspieler

- [ ] Raum erstellen, Code eintippen (nicht nur Link), zweiter Browser tritt bei.
- [ ] Gast sieht Karte, Schwierigkeit, Gegner und Regeln des Hosts (gesperrt, „Vom Host festgelegt“).
- [ ] Spiel starten, beide sehen dieselbe Karte; nach einigen Minuten kein Desync-Hinweis.
- [ ] Gast verliert kurz die Verbindung (WLAN aus/an): Banner „Verbindung unterbrochen …“, danach „Hole auf …“,
      Host sieht den Gast nicht gehen.
- [ ] Gast lädt die Seite neu: kehrt ins laufende Spiel zurück.
- [ ] Host verlässt das Spiel: Gäste bekommen „Der Host hat das Spiel verlassen.“ (Host-Wechsel gibt es noch nicht).
- [T] Lockstep: doppelte und vertauschte Züge, Lücken, Zeitbudget beim Aufholen.

## Leistung

- [ ] Spielmenü → „Leistungsanzeige“ an: FPS und Zeiten sichtbar; Europa bei 4× flüssig auf echter Grafikhardware.
- [ ] Asien (größte Karte) bei 4×: kein Ruckeln über mehrere Sekunden.
