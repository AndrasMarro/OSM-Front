# Konzept: Flaggen lokal mit einem Bildmodell erzeugen

Seit Version 1.4 zeigt das Spiel nur noch Flaggen, die als echtes Bild vorliegen: heutige Staaten aus dem Paket
`flag-icons`, historische Reiche als Dateien von Wikimedia Commons. Selbst gezeichnete Ersatzflaggen gibt es
nicht mehr. Nationen ohne Bild bleiben in den Daten erhalten, tauchen im Flaggen-Designer aber erst auf, wenn ihre
Datei da ist. Dieses Dokument beschreibt, wie du diese Flaggen lokal mit einem Bildmodell erzeugst.

## Wie das Spiel eine Flagge findet

- Ablage: `src/assets/flags/<id>.webp` (auch `.png` oder `.svg`). Die `<id>` steht in der Tabelle unten.
- Format: **3:2**, empfohlen 900 × 600 px, sRGB, ohne Rand, ohne Transparenz, unter 150 kB.
- Mehr ist nicht zu tun. Liegt die Datei da, erscheint die Nation im Designer unter „Vorlagen“ in ihrer Kategorie.
  Eine KI-Nation gleichen Namens (etwa die Mars-Kolonie „Tharsis“) trägt die Flagge automatisch.
- `npm test` prüft, dass jede Datei 3:2 ist und zu einer Nation gehört.

## Ablauf

1. **Motiv festlegen** (Tabelle unten). Antike Staaten hatten keine Nationalflaggen, nur Feldzeichen und Symbole.
   Ziel ist daher eine glaubwürdige Flagge aus dem echten Symbol, nicht die Erfindung eines neuen Symbols.
2. **Erzeugen** mit einem lokalen Bildmodell, 4 bis 8 Varianten je Nation, die beste nehmen.
3. **Nachbearbeiten:** auf 3:2 zuschneiden, Farben reduzieren, als WebP speichern.
4. **Prüfen:** Ist die Flagge auch winzig lesbar (30 × 20 px, so groß ist sie in der Rangliste)? Steht nirgends
   Pseudo-Schrift? Stimmen die Farben?
5. **Ablegen**, `npm test`, im Spiel ansehen (`npm run dev`, Nation → Vorlagen), committen.

### Modell und Einstellungen

| Modell | Werkzeug | Auflösung | Hinweise |
| --- | --- | --- | --- |
| FLUX.1 [schnell] | ComfyUI, Forge, Draw Things (Mac) | 1536 × 1024 | 4 Schritte; folgt Farbangaben gut |
| SDXL 1.0 | ComfyUI, Automatic1111, Fooocus | 1216 × 832 | 25–30 Schritte, CFG 6–7; danach auf 3:2 zuschneiden |

Bildmodelle zeichnen Flaggen gern als wehendes Tuch mit Mast und erfinden Schrift. Dagegen helfen der Prompt unten
und die Farbreduktion beim Nachbearbeiten. Text (etwa SPQR) nie vom Modell schreiben lassen: Wenn nötig, setzt du
ihn danach in einem Vektor-Programm.

**Lizenz:** Prüfe vor dem Einchecken die Lizenz des Modells, denn das Repository ist öffentlich. FLUX.1 [schnell]
(Apache 2.0) und SDXL (OpenRAIL++) gelten als unproblematisch. Bei anderen Modellen lies die Bedingungen für die
Nutzung der Bilder nach.

### Prompt-Vorlage (Englisch, Modelle verstehen es besser)

```text
flat vector flag, exact 3:2 rectangle, perfectly front-facing, full bleed, {FIELD} field,
centered {MOTIF} in {MOTIF_COLOR}, bold simple heraldic shapes, solid flat colours, crisp edges,
vexillology style, few details, readable at very small size
```

Negativ-Prompt:

```text
waving, cloth, fabric, folds, flagpole, perspective, shadow, 3d, photo, frame, border, text, letters,
numbers, watermark, signature, gradient, noise, people, landscape
```

`{FIELD}` und `{MOTIF_COLOR}` sind die Farben aus der Tabelle (Hex-Werte in Worte fassen, z. B. „deep lapis blue“,
„metallic gold“). So passt die Flagge zur Gebiets- und Grenzfarbe der Nation.

### Nachbearbeiten mit ImageMagick

```bash
magick roh.png -resize 900x600^ -gravity center -extent 900x600 -colors 16 -quality 90 src/assets/flags/h-egypt.webp
```

`-colors 16` macht aus dem Modellbild flache Farbflächen und entfernt Rauschen. Für gestochen scharfe Kanten kann
man das Ergebnis zusätzlich vektorisieren (z. B. `vtracer`) und als `.svg` ablegen. Das ist optional.

## Welche Flaggen fehlen

Farben: erst Gebiet (Feld), dann Grenze (Motiv). Die Motive sind Vorschläge nach den bekannten Symbolen. Wo ich mir
historisch nicht sicher bin, steht „nachsehen“.

### Historische Reiche

| Id | Name | Farben | Motiv |
| --- | --- | --- | --- |
| `h-macedon` | Makedonien | #1f4fa3 · #ffd700 | Stern von Vergina (16 Strahlen), Gold auf Königsblau |
| `h-carthage` | Karthago | #5b2a86 · #f5f0e1 | Zeichen der Tanit (Dreieck, Querbalken, Kreis) in Elfenbein auf Purpur; keine Flagge überliefert |
| `h-jerusalem` | Königreich Jerusalem | #e8e2cf · #d4af37 | Jerusalemkreuz: goldenes Krückenkreuz mit vier kleinen Kreuzen auf Silberweiß |

### Antike Staaten

| Id | Name | Farben | Motiv |
| --- | --- | --- | --- |
| `h-egypt` | Altes Ägypten | #1e4fa0 · #d4af37 | Geflügelte Sonnenscheibe mit zwei Uräus-Schlangen, Gold auf Lapisblau |
| `h-assyria` | Assyrien | #7a1f2b · #d4af37 | Geflügelte Scheibe des Assur, Gold auf Dunkelrot |
| `h-hittites` | Hethiterreich | #8c2f1b · #f2c230 | Bronzene Sonnenscheibe von Alaca Höyük (Gitter im Strahlenkranz) |
| `h-achaemenid` | Achämenidenreich | #1b2f6b · #f2c230 | Goldener Falke (Shahbaz) mit ausgebreiteten Flügeln; überliefert auf Purpurrot, Blau als Spielfarbe |
| `h-han` | Han-Dynastie | #c4161c · #f2c230 | Zinnobervogel (Zhuque) in Gold auf Rot, schmaler schwarzer Saum |
| `h-maurya` | Maurya-Reich | #d9731a · #1a237e | Rad des Dharma (24 Speichen) in Indigo auf Safran |
| `h-inca` | Inkareich | #c0392b · #f2c230 | Sonne Inti mit Gesicht, Gold auf Rot (die Wiphala ist ein modernes Symbol) |
| `h-aztec` | Aztekenreich | #1f9e9a · #8b2500 | Adler auf dem Kaktus mit Schlange, Türkis und Rotbraun |
| `h-maya` | Maya | #2e7d32 · #f2c230 | Stufenpyramide unter der Sonne, Gold auf Jadegrün |
| `h-mali` | Reich von Mali | #d9a400 · #7a3b12 | Lehmmoschee mit Balkenköpfen, Braun auf Gold |
| `h-aksum` | Aksum | #8b1a1a · #d4af37 | Stele von Aksum, Gold auf Rot |
| `h-venice` | Republik Venedig | #c8102e · #d4af37 | Geflügelter Markuslöwe mit Buch, Gold auf Karmesin |
| `h-hanse` | Hanse | #d4181f · #ffffff | Weiß über Rot (Lübeck); zwei Streifen, dafür braucht es kein Modell |
| `h-golden-horde` | Goldene Horde | #d4a017 · #a31515 | Rotes Tamga-Zeichen auf hellem Grund nach der Katalanischen Weltkarte (1375), nachsehen |

### Fantasy-Kolonien (Mars und Mond)

Für Kolonien gibt es kein historisches Vorbild. Ein gemeinsamer Stil hält sie als Familie erkennbar:

- **Mars:** Feld in Rost- und Ockertönen, eine helle Querbinde unten (Horizont), darüber ein Symbol.
- **Mond:** Feld in Grau- und Nachtblautönen, eine Sichel oder ein Kraterring als Grundform, darüber ein Symbol.
- **Symbol nach Doktrin:** Raketen = stilisierte Rakete, Luftmacht = Schwingen, Handel = Ring mit Pfeilen,
  Festung = Mauerkrone, Industrie = Zahnrad, Expansion = Pfeilspitze oder Stern.

| Id | Name | Farben | Doktrin |
| --- | --- | --- | --- |
| `f-tharsis` | Tharsis | #b7410e · #f4e3d0 | Raketen |
| `f-elysium` | Elysium | #cc7722 · #ffffff | Luftmacht |
| `f-arabia` | Arabia | #d9a066 · #6b2d0e | Handel |
| `f-noachis` | Noachis | #8c3b17 · #e8c39e | Festung |
| `f-syrtis-major` | Syrtis Major | #5a2a14 · #cc7722 | Industrie |
| `f-terra-cimmeria` | Terra Cimmeria | #a0522d · #ffffff | Expansion |
| `f-terra-sirenum` | Terra Sirenum | #c1440e · #e8c39e | Expansion |
| `f-meridiani` | Meridiani | #cc7722 · #6b2d0e | Handel |
| `f-chryse` | Chryse | #e0a050 · #8c3b17 | Industrie |
| `f-amazonis` | Amazonis | #9c3d1b · #f4e3d0 | Luftmacht |
| `f-promethei` | Promethei | #e8d5c0 · #b7410e | Festung |
| `f-aeolis` | Aeolis | #b7410e · #cc7722 | Raketen |
| `f-tempe` | Tempe | #d08a4a · #ffffff | Handel |
| `f-hesperia` | Hesperia | #7a3414 · #e8c39e | Industrie |
| `f-tycho` | Tycho | #8a8f98 · #14213d | Raketen |
| `f-kopernikus` | Kopernikus | #c9ced6 · #1d3557 | Industrie |
| `f-kepler` | Kepler | #14213d · #c9ced6 | Luftmacht |
| `f-aristarchus` | Aristarchus | #e8ecf1 · #14213d | Handel |
| `f-plato` | Plato | #4a5568 · #c9ced6 | Festung |
| `f-clavius` | Clavius | #1d3557 · #8a8f98 | Festung |
| `f-fra-mauro` | Fra Mauro | #8a8f98 · #ffffff | Expansion |
| `f-descartes` | Descartes | #c9ced6 · #14213d | Luftmacht |
| `f-grimaldi` | Grimaldi | #2d3748 · #e2e8f0 | Raketen |
| `f-langrenus` | Langrenus | #14213d · #8a8f98 | Expansion |
| `f-petavius` | Petavius | #a0a7b3 · #1d3557 | Industrie |
| `f-taurus-littrow` | Taurus-Littrow | #1d3557 · #e2e8f0 | Handel |

## Neue Nation hinzufügen

Eine Nation, die es noch gar nicht gibt, braucht eine Zeile in `src/core/nation-presets.ts` (Id, Name, Farben,
Doktrin) und die Datei unter derselben Id. Soll eine KI-Nation auf einer Karte sie tragen, muss ihr Name dort genau
so geschrieben sein wie im Spawn-Katalog der Karte.
