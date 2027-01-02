# Konzept: Was es im Shop noch geben könnte

Stand: 2. Januar 2027, nach Version 1.18.0. Das ist ein Vorschlag, gebaut ist davon noch nichts.

## Grundsätze

1. **Nichts macht stärker.** Gekauft wird Aussehen, Klang oder Auswahl. Doktrinen gibt es nur über Erfolge; sie spielen
   sich anders, liegen aber nah beieinander (in 526 KI-Spielen gewann jede 10 bis 16 %).
2. **Kein echtes Geld.** Gold gibt es nur fürs Spielen, für Aufgaben und für Erfolge.
3. **Keine Zufallskisten zu kaufen.** Man sieht vorher, was man bekommt und was es kostet. Die Willkommenstruhe ist ein
   Geschenk: einmal je Konto, kostenlos und nicht käuflich.
4. **Lesbarkeit geht vor.** Was andere auf der Karte sehen, darf Fronten, Farben und Gebäude nicht verwechselbar machen.
   Jeder Artikel muss auch mit „Farbsehen“ funktionieren.
5. **Nichts läuft ab.** Was man besitzt, behält man. Saisonware kommt jedes Jahr wieder.

## Was es heute gibt

| Regal | Artikel | Preis |
|---|---|---|
| Profilbilder | 28, davon 3 gratis und 3 nur über Erfolge | 0 bis 600 |
| Farben | 4 Farbsets und die freie Farbwahl | 150 bis 600 |
| Flaggenplätze | Platz 4 bis 8 (3 sind gratis) | 100 bis 400 |

Ein Spieler mit zwei bis drei Partien am Tag und erledigten Aufgaben verdient grob 150 bis 300 Gold am Tag. Ein kleiner
Artikel soll damit einen Tag dauern, ein mittlerer zwei bis vier Tage, ein großer ein bis zwei Wochen.

## Vorschläge

Aufwand: **S** unter einem Tag, **M** ein bis drei Tage, **L** mehr.

### Zuerst: viel Wirkung, wenig Aufwand

| Artikel | Was es ist | Preis | Aufwand |
|---|---|---|---|
| **Titel** | Ein Zusatz unter dem Namen in Raum, Rangliste und Schlussbildschirm: „Feldmarschall“, „Kartograf“, „Würfelkönig“ | 100 bis 400 | S |
| **Rahmen fürs Profilbild** | Ring aus Lorbeer, Messing, Zahnrädern oder Sternen | 150 bis 500 | S |
| **Würfel (Provinzen)** | Holz, Marmor, Messing, Nachtblau; Blender rendert sie mit demselben Skript wie heute | 200 bis 500 | S |
| **Siegesjubel** | Anderes Konfetti auf dem Schlussbildschirm: Goldregen, Papierflieger, Feuerwerk | 200 bis 400 | S |

### Danach: sichtbar auf der Karte

| Artikel | Was es ist | Preis | Aufwand |
|---|---|---|---|
| **Gebietsmuster** | Feine Schraffur, Punkte oder Wellen über der eigenen Farbe. Die Muster von „Farbsehen“ bleiben reserviert | 300 bis 600 | M |
| **Grenzstile** | Doppellinie, Zinnen, Strichpunkt für die eigene Grenze im Ruhezustand. Die Angriffslinie bleibt für alle gleich | 300 bis 500 | M |
| **Figuren (Provinzen)** | Römer, Wikinger oder Ritter statt Infanterie, Reiter und Kanone. Form und Größe bleiben ähnlich, damit man den Wert erkennt | 600 bis 900 | M |
| **Schiffsmodelle** | Segelschiff, Dampfer, Drachenboot für Transport- und Handelsschiffe | 400 | M |
| **Hauptstadt-Zeichen** | Krone, Burg oder Turm an der Hauptstadt statt des Sterns | 250 | S |

### Später: braucht mehr Vorbereitung

| Artikel | Was es ist | Preis | Aufwand |
|---|---|---|---|
| **Kartenstile** | Pergament, Nachtkarte oder Blaupause als Grundkarte, nur für einen selbst | 500 bis 800 | L |
| **Klangpakete** | Andere Töne für Eroberung, Bau und Alarm, nur für einen selbst | 400 | M |
| **Zurufe** | Kurze feste Sätze und Zeichen im Mehrspieler („Gut gespielt“, „Hilfe im Norden“), abschaltbar und mit Pause dazwischen | 150 je Paket | L |
| **Embleme für den Flaggenbauer** | Drachen, Eule, Kompassrose, Eiche | 100 je Paket | S |
| **Mehr Platz für eigene Karten** | Zusätzliche Speicherplätze im Konto | 300 | M |

## Was ich nicht verkaufen würde

- **Startgold, mehr Truppen, schnelleres Bauen:** Das wäre ein gekaufter Vorteil.
- **Karten und Nationen:** Sie sind der Kern des Spiels, und im Mehrspieler müsste sie jeder im Raum besitzen.
- **Farbsehen, Sprache, Bedienhilfen:** Das gehört allen.
- **Historische Flaggen:** Politische Zeichen sollen keine Belohnung sein.
- **Gold-Verdoppler:** Sie entwerten Aufgaben und Erfolge.

## Gold im Gleichgewicht

- Der Bestand kostet heute zusammen rund 9000 Gold. Die erste Gruppe oben käme auf etwa 4000 dazu.
- Gold aus Spielen ist auf 1000 am Tag begrenzt. Aufgaben und Erfolge kommen dazu, zahlen aber jeweils nur einmal.
- Steigt das mittlere Guthaben dauerhaft über etwa 2000, fehlt Ware. Dann lieber neue Artikel bauen als Preise erhöhen.
- **Angebot der Woche** (M): drei wechselnde Artikel mit 25 % Nachlass. Der Server wählt sie aus der Kalenderwoche, wie
  heute schon die Belohnung der Woche.

## Technik

- Ein neuer Artikel braucht zwei Zeilen: eine in `supabase/schema.sql` (`shop_items`) und eine in `src/ui/shop.ts`. Ein
  Test hält beide gleich. Danach muss `schema.sql` einmal im SQL-Editor laufen.
- Was andere sehen sollen (Titel, Rahmen, Muster), reist wie Flagge und Farben im Nationsprofil mit und wird dort geprüft.
  Der Besitz wird nur beim Auswählen geprüft, im Raum vertraut das Spiel dem Profil. Da nichts davon stärker macht, reicht das.
- Muster, Grenzen und Figuren zeichnet nur die Darstellung. Die Spielregeln in `src/core/` erfahren davon nichts, der
  Gleichlauf im Mehrspieler bleibt also unberührt.

## Empfehlung

Mit **Titeln, Rahmen, Würfeln und Siegesjubel** anfangen. Sie sind schnell gebaut, für andere sichtbar und stören auf der
Karte niemanden. Danach **Gebietsmuster** und **Figuren**, weil sie dem eigenen Reich am meisten Charakter geben.
