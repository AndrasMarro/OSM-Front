# OSM-Front

Webbasiertes Echtzeit-Strategiespiel (RTS) im Stil von *OpenFront.io* auf Basis echter
OpenStreetMap-Daten: hochauflösendes Pixel-/Zellen-Fluten über echtem OSM-Terrain.
Läuft komplett serverless via P2P und wird auf GitHub Pages gehostet.

Diese Datei enthält die Architektur-Regeln, die im gesamten Projektverlauf gelten.

## 1. Tech-Stack

| Bereich | Wahl |
| --- | --- |
| Build & Sprache | Vite + TypeScript (Strict Mode). `base: './'` in `vite.config.ts`, damit GitHub Pages sofort läuft. |
| UI | Svelte 5 (Runes) für Startmenü und Dialoge (`src/ui/App.svelte`, `src/ui/components/`); gemeinsamer Zustand mit `main.ts` in `src/ui/store.svelte.ts` (`ui`, `actions`). Das Spiel-HUD ist noch DOM-Code in `main.ts`. `svelte-check` passt noch nicht zu TypeScript 7, `.svelte`-Dateien prüft nur der Svelte-Compiler. |
| Karte | MapLibre GL JS als echter OSM-Kartenhintergrund. |
| Rendering | Darüberliegendes Canvas-/PixiJS-/WebGL-Overlay, das das Grid mit 60 FPS rendert und synchron mit der MapLibre-Kamera zoomt/verschiebt. Umgesetzt als Canvas mit einem Pixel pro Zelle, das MapLibre als `canvas`-Quelle über die Bounding-Box spannt; Namen und Truppenzahlen liegen auf einem zweiten 2D-Canvas darüber. |
| Netzwerk | Relay-Server als Cloudflare Worker (`relay/`, nur Weiterleitung, keine Spiellogik), sonst `trystero` (WebRTC, Vermittlung über Nostr-Relays). Raum-Beitritt über URL-Hash (`#room=xyz`). |
| Tests | `vitest` für die deterministische Simulations-Engine. |

## 2. Engine strikt getrennt vom Rendering

Deterministischer Lockstep / Host-Tick.

- Die gesamte Spiellogik liegt in `src/core/` und hat **keine** Abhängigkeiten zu DOM, MapLibre oder WebRTC.
- Zufall nur über einen Seeded PRNG (`mulberry32`), damit alle Berechnungen – inklusive KI-Entscheidungen von
  Nationen und Tribes – auf allen P2P-Clients identisch ablaufen. Kein `Math.random()`, kein `Date.now()` in `src/core/`.
- Das Spielfeld ist ein 2D-Zellen-Grid (z. B. 512×512 oder 1024×1024), abgeleitet aus OSM-Daten:
  `Uint16Array` für die Besitzer-ID, `Uint8Array` für den Terrain-Typ.

| Terrain | Wirkung |
| --- | --- |
| `WATER` | Flüsse/Meer; nur per Marine/Amphibien überquerbar |
| `PLAINS` | Standard-Bewegung |
| `URBAN` | OSM-Städte/Gebäude; höheres Bevölkerungswachstum, leichter Verteidigungsbonus |
| `MOUNTAIN` / `FOREST` | Langsame Eroberung, hoher Verteidigungsbonus |
| `HIGHWAY` / `RAIL` | Schnellerer Nachschub und Einheiten-Speed |
| `ICE` | Gletscher und Eisschilde: langsame Eroberung, kaum Bevölkerung (für `Antarctica` ergänzt) |
| `OUT_OF_BOUNDS` | Land außerhalb der Länder einer Karte: niemandem zugänglich, dunkel ausgegraut (`isLand()` prüft beides) |

**Terrain-Quellen** (`src/osm/terrain.ts`, außerhalb von `src/core/`, weil es Netzwerk und Canvas braucht):

- OSM-Vektorkacheln von OpenFreeMap (OpenMapTiles-Schema, kein API-Key): Wasser, Eis, Siedlungsflächen, Städte,
  Wald, Autobahnen, Schienen. Was verfügbar ist, hängt vom Kachel-Zoom der Karte ab: Wasser und Eis immer,
  Siedlungen und Autobahnen ab Zoom 4, Wald ab 7, Schienen ab 8.
- Gebirge aus Terrarium-Höhenkacheln (OSM enthält keine Höhendaten), Schwelle pro Karte einstellbar.
- Straßen und Schienen werden zuletzt gezeichnet und überbrücken damit Flüsse und Meerengen.
- **Echte Ländergrenzen** (`src/osm/countries.ts`): Natural Earth 1:50m aus dem Paket `world-atlas`. Nennt ein Pack
  `countries` (ISO-3166-Nummern, für Kosovo der Natural-Earth-Name), wird alles Land anderer Staaten zu
  `OUT_OF_BOUNDS`. Dieselben Daten zeichnen als MapLibre-Linien alle Grenzen fein und die Außengrenze der Karte
  leuchtend – hell im Startmenü, gedämpft im Spiel.
- **Synthese unterhalb dieser Zooms** (`src/core/maps/synth.ts`, deterministisch, ohne Zufall): Wald aus einem
  Biom-Modell (Breitengrad-Dichte × Value-Noise, Vorberge dichter bewaldet) und Schienen als Achsen zwischen den
  Hauptstädten der Karte und den größten OSM-Städten (Dijkstra über das Grid; Wasser nur für kurze Brücken,
  bestehende Autobahnbrücken werden genutzt). Damit haben alle 12 Presets `FOREST` und `RAIL`.

**Determinismus-Regeln für `src/core/`:** Gleitkomma nur mit `+ - * /` (keine `Math.sin/log/pow`), damit alle
JS-Engines bitgleich rechnen. Koordinaten werden außerhalb der Tick-Logik in Zellen umgerechnet.

## 3. Karten-System (`src/core/maps/`)

Eine erweiterbare `MapRegistry` stellt die im Startmenü/Lobby wählbaren Karten bereit. Jede Karte definiert:

- Bounding-Box `[minLng, minLat, maxLng, maxLat]`
- Zoom-Grenzen
- Terrain-Gewichtungen
- Historische/regionale Spawn-Punkte für KI-Nationen und Tribes

**Pflicht-Presets:** `World`, `Europe`, `Asia`, `Americas` (Nord- und Südamerika gesamt), `NorthAmerica`
(USA/Kanada/Mexiko), `SouthAmerica`, `Balkans`, `USA`, `China`, `Russia`, `Australia` (inkl. Ozeanien),
`Antarctica` (spezielles Eis-/Gebirgs-Terrain). Dazu (Version 1.2) `Africa`, `MiddleEast`, `Scandinavia`,
`BritishIsles`, `Iberia`, `Italy`, `CentralEurope`, `SouthAsia`, `EastAsia` (Japan & Korea), `SoutheastAsia`.

**Länder-Maskierung:** alle Karten außer `World`, `Asia`, `Americas` und `Antarctica` tragen ihre Staaten in
`countries` (`COUNTRIES` in `presets.ts`). Land außerhalb wird nicht im Spielfeld-Canvas gemalt, sondern als
MapLibre-Fläche entlang der echten Umrisse gleichmäßig abgedunkelt (`outsideArea()`), auch jenseits des Rechtecks –
Teile der eigenen Länder außerhalb des Ausschnitts werden per Rechteck-Clipping mit abgedunkelt. Umrisse, die die
Datumsgrenze kreuzen, werden entfaltet bzw. dort geteilt (keine Linien quer über die Welt).

**Weltstädte (`src/core/maps/cities.ts`):** 837 echte Städte aus GeoNames (CC BY 4.0) mit deutschen Namen, wo
gebräuchlich, und einer Stufe: 1 Weltmetropole, 2 Großstadt, 3 Regionalstadt. `createGame` legt die Städte jeder
Karte als Zellen in `Game.cities` ab. `CAPITALS` nennt die 169 Hauptstädte darunter; einige fehlen, weil im Katalog ein größerer
Nachbar für sie steht (z. B. Manila, Islamabad).

**Custom Maps:** Das Kartenformat ist ein standardisiertes JSON-/Binär-Schema (`MapPackDefinition`). Eigene
Regionen (per OSM-Bounding-Box-Generator) oder von Spielern gezeichnete/importierte Karten (PNG-Heightmap bzw.
Terrain-Maske + JSON-Metadaten) müssen sich **ohne Code-Änderung** laden lassen.

## 4. Fraktionen & Diplomatie

Jede Entität auf der Karte implementiert das Interface `Faction`.

| Typ | Beschreibung |
| --- | --- |
| `HUMAN_NATION` | Menschliche Spieler. Immer vollwertige Nation mit Zugriff auf alle Gebäude, Einheiten und Diplomatie-Optionen. |
| `AI_NATION` | Computergesteuerte Staaten, oft nach echten Ländern/Regionen der Karte benannt. Expandieren strategisch, bauen Wirtschaft, Luftwaffe, Marine und Raketensilos, führen aktiv Kriege. |
| `AI_TRIBE` | Lokale Platzhalter/Pufferstaaten zum Füllen der Karte, in zwei Unterkategorien (siehe unten). |

**Eigene Nation (`src/core/nation.ts`, `src/ui/components/NationDialog.svelte`, `FlagDesigner.svelte`):** Spieler gestalten vor dem Start ein
`NationProfile` – Nations- und Herrschername, Gebiets- und Grenzfarbe, Flagge und Doktrin. Die Flagge ist
geschichtet: Grundmuster (11, drei Farben), Auflage (Obereck, Liekbahn, Dreieck, Bord, Mittelstreifen, Kreis – eigene
Farbe), Emblem (12, Farbe, Position Mitte/Obereck/Liek, Größe S/M/L); jede Option erscheint als kleine Flagge in den
aktuellen Farben. Farben über eine Palette mit Hex-Feld und Systemwähler (`ColorPicker.svelte`). Alle Flaggen haben
3:2; Bildflaggen werden überall wie `object-fit: cover` zugeschnitten (`drawCover`), Vorschau und Karte sehen gleich aus. Es liegt im `localStorage`, geht per `hello` an die Lobby und mit dem `spawn`-Kommando ins Spiel;
`sanitizeNation()` bereinigt es auf jedem Peer gleich. Doktrinen sind Daten in `doctrineRegistry`, die Engine
liest nur ihre Zahlen. Die Vorlagen-Bibliothek (`src/core/nation-presets.ts`) bietet 101 heutige Staaten und
14 historische Reiche (u. a. Österreich-Ungarn, Römisches Reich, Byzanz, Preußen, Osmanisches Reich, UdSSR,
HRR); eine Wahl setzt Name, Farben, Flagge (`flag.preset`) und Doktrin, alles bleibt danach änderbar. Die Bilder
liegen in `src/render/flag-library.ts`: heutige Flaggen aus `flag-icons`, historische als Wikimedia-Commons-SVGs in `src/assets/flags/` (Karthago hat dort keine und bleibt
eine eigene Zeichnung; fehlt eine Datei, springt die Zeichnung ein; ein Test prüft, dass dort nur echte SVGs liegen). KI-Nationen,
die nach einem echten Staat heißen, tragen dessen Flagge (`Faction.flag`).



| Doktrin | Bonus |
| --- | --- |
| Industriemacht | +15 % Fabrik-Einkommen |
| Seemacht | Küstengebäude (Hafen) und Schiffe 20 % günstiger |
| Festungsdoktrin | Verteidigungsbonus eigener Bunker ×1,2 |
| Expansionsdrang | +10 % Bevölkerungswachstum |

**Tribes:**

- *Friedliche Tribes (ca. 95 %, `peaceful()` in `faction.ts`):* tun von sich aus nichts – kein Angriff, kein
  Gegenangriff, keine Ausdehnung, keine Gebäude. Sie belegen freies Land in unregelmäßigen Flecken von 25–150 Feldern
  (`FactionSpec.area`), ein Feld kostet etwa doppelt so viel wie freies Land. Beute (`loot()`): 0,5 Gold je Feld und
  40 Gold für das letzte, mal Einkommens-Regel; Elite-Tribes 1 je Feld und 300. Sie geht an jeden Eroberer, auch an die KI.
  Dazu sparen friedliche Tribes ihr Einkommen bis 600 Gold (`TRIBE_HOARD`); der Eroberer bekommt es anteilig mit dem Land.
  `tribeWorth()` nennt den ganzen Wert. Ein Zufallsstamm je 1000 Landfelder (höchstens 400, `setup.ts`), jeder auf dem freiesten
  von mehreren Kandidatenplätzen.
- *Elite-/Groß-Tribes (ca. 5 %, z. B. „Warlord-Clans“, „Stammeskonföderationen“):* hohe Start-Truppenzahlen,
  starke Verteidigungsboni auf ihrem Heimat-Terrain (Gebirge, Dschungel, Wüste …), bauen Basislager/Bunker und
  schlagen bei Angriffen massiv zurück.

**Diplomatie & Handel** – Interaktionsmenü bei Klick auf jede fremde Fraktion, ausdrücklich auch Tribes:

| Aktion | Wirkung |
| --- | --- |
| `NonAggressionPact` | Nichtangriffspakt auf Zeit |
| `Alliance` | Vollbündnis mit Sicht-Teilung und Verteidigungshilfe. Bruch → „Traitor“-Debuff mit −30 % Verteidigung |
| `TradeAgreement` | Handelsrouten: automatischer Gold-Bonus über Landstraßen oder Handelsschiffe. Tribes liefern z. B. Rohstoff-Tribute gegen Schutzgelder |
| `SendAid` | Gold- oder Truppenspenden an Verbündete oder Puffer-Tribes (Stellvertreterkrieg gegen Rivalen) |
| `Embargo` | Kappt Handelsrouten |

**KI-Reaktionslogik:** Beziehungswert von `-100` bis `+100`, beeinflusst durch Grenzkonflikte, Geschenke,
gemeinsame Feinde und Bündnistreue.

**Umsetzung (`src/core/diplomacy.ts`):** Status je Paar ist `War`, `Neutral`, `NonAggressionPact` oder `Alliance`.

- Ein Angebot wird angenommen, wenn `Beziehung ± Stärke (+15 / −15) + 20 je gemeinsamem Feind (max. 40)
  − 40 für Verräter − 30 im Krieg` die Schwelle erreicht: Handel 0, Pakt 10, Bündnis 50; Elite-Tribes +10,
  dazu `(Aggression − 50) / 5` bei Pakt und Bündnis. Rein deterministisch, kein Zufall.
- Krieg entsteht durch jede feindliche Handlung (Angriff, Landung, Beschuss) und endet 60 s nach der letzten.
  Verbündete des Opfers treten ein; Nationen, die mit einem angegriffenen Tribe handeln, nehmen es übel.
- Pakt: 120 s. Wer ihn bricht, verliert Ansehen (−30 beim Partner, −10 bei allen).
- Bündnisbruch: Traitor-Malus, 60 s lang nur 70 % Verteidigung, −25 Beziehung bei allen Fraktionen.
- Handel: 0,2 Gold/Tick je Seite; ein Tribe zahlt einer Nation das 1,5-Fache als Tribut und verteidigt dafür
  15 % besser. `SendAid`: bis +15 Beziehung je Geschenk (1 je 20 Gold bzw. 100 Truppen).

## 5. Gebäude & Einheiten (Registry-Pattern)

Gebäude und Einheiten werden über `BuildingDefinition` bzw. `UnitDefinition` definiert, sodass neue Typen
jederzeit per Konfiguration hinzukommen können.

| Gebäude | Funktion | Einheiten |
| --- | --- | --- |
| `City` | Versorgungszentrum: erhöht Max-Pop und Wachstum | – |
| `Factory` | Generiert Gold/Einkommen; aufrüstbar für vernetzte Logistik-Boni entlang von OSM-Straßen/Schienen | – |
| `Bunker` / `DefensePost` | Verlangsamt feindliches Zellen-Fluten im Radius drastisch | – |
| `Port` | Muss an `WATER` grenzen; ermöglicht Marine und schickt von selbst Handelsschiffe | `Warship` (Patrouille, Jagd auf Schiffe, Kapern), `TransportShip` (amphibische Landungen), `TradeShip` (automatisch, nicht käuflich) |
| `Airfield` | Fliegerhorst; ermöglicht Luftwaffe | `Fighter` (Luftraumüberwachung/Abfangen), `Bomber` (taktische Schläge gegen Gebäude/Fabriken), `Paratrooper` (Luftlandungen hinter feindlichen Linien) |
| `MissileSilo` | Rakete, Wasserstoffbombe, MIRV: verbrennen Land zu freiem Land und zerstören Gebäude; billiger als die SAM-Stellung | – |
| `SAMSite` | Fängt feindliche Raketen und Bomber im Radius ab | – |

**Umsetzung:** `Registry<T>` (`src/core/registry.ts`) mit den Instanzen `buildingRegistry`
(`src/core/buildings.ts`) und `unitRegistry` (`src/core/units.ts`). Die Engine fragt nie nach einer ID, sondern
liest optionale Felder der Definition – ein neuer Typ ist ein `register({...})`-Aufruf (siehe `/add-content`).

| Feld | Wirkung | Standardwerte |
| --- | --- | --- |
| `capacity`, `growthPct` | Max-Pop und Wachstum | `City`: +6000, +30 % |
| `income`, `linkBonusPct` | Gold/Tick; Bonus bei Straßen-/Schienenanschluss an eine eigene oder verbündete Stadt | `Factory`: 1,0, +50 % |
| `fort` | Verteidigungsbonus und Verzögerung im Radius | `Bunker`: Radius 8, +200 %, +4 Ticks |
| `coastal` | muss an `WATER` grenzen | `Port` |
| `intercept` | schießt fliegende Einheiten im Radius ab, mit Nachladezeit | `SAMSite`: Radius 18, 8 s, 100 %; `Fighter`: Radius 18, 6 s, 60 % |
| `carriesTroops` | landet den gewählten Truppenanteil am Ziel an | `TransportShip`, `Paratrooper` (Reichweite 70) |
| `blast` | Gebäudeschaden, Truppenverlust; `neutralize` macht das Land frei und verbrannt (`Game.scorched`, dunkel mit Asche, bis jemand es nimmt), `fallout` verstrahlt 60 s | `Bomber` (nur Schaden), `Missile` (Radius 3, 250), `Nuke` = Wasserstoffbombe (Radius 9, 1500, mit Fallout), `Warhead` (Radius 2) |
| `interceptPct` | Anteil der normalen Abfangchance | `Nuke` 35 %, `MIRV` 25 % (Rakete und Sprengköpfe 100 %) |
| `mirv` | zielt auf eine Fraktion; nach 60 % des Wegs (`MIRV_SPLIT`) trennt sie sich in 12 bis 80 Sprengköpfe (`mirvWarheads`: 1 je 100 Zellen), die binnen 4,5 s über das ganze Reich fallen; der Kraterradius (`mirvRadius`) ist so gewählt, dass die Salve rund 30 % des Landes verbrennt und verstrahlt und 35 % der Truppen tötet (`MIRV_COVERAGE_PCT`, `MIRV_KILL_PCT`); jeder ist einzeln abfangbar, SAM-Stellungen schießen alle 0,4 s auf einen (`FLAK_COOLDOWN`, neben dem großen Werfer; `child`-Einheiten sind nicht käuflich). Reichweite unbegrenzt | `MIRV`: 5000 + 2500 je bisher von irgendwem gestarteter (`MIRV_SURCHARGE`, `Game.mirvsLaunched`) |
| `guns` | Patrouille ohne Halt: beschießt feindliche Schiffe, nie Land; kapert feindliche (Krieg oder Embargo) Handelsschiffe samt Ladung und ruht danach `captureCooldown` Ticks; jedes versenkte Kriegsschiff hebt die Stufe (bis `maxLevel`, je `hpPerLevel` Trefferpunkte mehr) | `Warship`: 10 s Ruhe, Stufe 4, +2 |
| `trade` | fährt zu einem der vier nächsten fremden Häfen (kein Krieg, kein Embargo) bis `reach` Zellen, Gold an beide Enden, dann ist die Fahrt vorbei; je Hafen höchstens 1 + Stufe zugleich auf See (`auto`) | `TradeShip`: 20 + 0,6 je Zelle, alle 12 s |
| `arming` | Ticks nach dem Bau, bis es wirkt | `SAMSite`, `Port`: 150 (15 s) |
| `magazine` | Schüsse je Ladung = Stufe; `reload` Ticks nach dem ersten Schuss einer vollen Ladung ist sie wieder voll | `MissileSilo`: 300 |
| `supply` | versorgt eigene Gebäude im Radius (+2 je Stufe): Wirkung +`pct` %, Nachlade- und Abklingzeiten entsprechend kürzer; Linie auf der Karte | `Factory`: Radius 10, +25 % |
| `auto` (Einheit) | nicht käuflich; die Basis schickt alle `every` / Stufe Ticks eine los, höchstens Stufe viele gleichzeitig | `TradeShip`: 200 |
| `settles` | verschmilzt mit einer echten Stadt auf oder neben dem Bauplatz (2 Zellen): Name und Bonus nach Stufe – 1: +50 % Wachstum, +30 % Gold; 2: +30 %, +15 %; 3: +15 % (`CITY_TIERS`) | `City` |

**Stufen (`upgrade`-Kommando, `MAX_LEVEL` = 4):** Ausbau kostet Grundpreis × aktuelle Stufe. Je Stufe: Kapazität,
Wachstum und Einkommen +50 %, Bunker-Radius +1, Abfangradius +25 % (`reach()`), Fabrik-Versorgung +2 Zellen, ein
Trefferpunkt und – beim Silo – ein Schuss mehr. KI-Nationen bauen aus, wenn ihre Wunschliste erfüllt ist und sie das
Doppelte des Preises haben.

Seit Version 1.2 gibt es wenige, teure, starke Gebäude: Grundpreise Stadt 600, Fabrik 500, Bunker 400, Hafen 450,
Fliegerhorst 900, Raketensilo 1000, SAM 1200; zwischen zwei Gebäuden liegen mindestens 5 Zellen (`SPACING` 4), auf der
Karte sind sie entsprechend groß. Der Wachstumsbonus aller Gebäude ist bei +100 % gedeckelt.
Gebäudepreise steigen je weiterem Gebäude desselben Typs um die Hälfte des Grundpreises, höchstens für acht (`PRICE_STEPS`).
Verkaufen (`sell`, `sellUnit`): die Hälfte von Preis und Ausbau zurück (`sellValue`, `sellUnitValue`). Eroberte Zellen
übergeben ihr Gebäude dem Eroberer. Gold: Nationen 0,5/Tick + 0,0015 je Zelle (Tribes deutlich weniger).

**KI-Verhalten (`src/core/ai.ts`):** Friedliche Tribes entscheiden nichts, Elite-Tribes bauen bis zu fünf
Bunker/Städte. Nationen nehmen erst freies Land, dann angrenzende friedliche Tribes ohne Vertrag oder Handel (nie mit
Raketen), dann erst Kriegsziele; sie arbeiten die Wunschliste `NATION_WISHES` ab, bauen danach aus, stationieren Jäger, schicken
Kriegsschiffe, landen an feindlichen Küsten bzw. auf freien Inseln und setzen Bomber, Raketen und Nukes gegen
ihren Kriegsgegner ein – höchstens ein Schlag je 10 s und ein Atomschlag je 60 s pro Nation, damit ein
angespartes Vermögen nicht als eine Salve ankommt und SAM-Stellungen nachladen können.

## 6. Angriffs-Mechaniken

- **Freies Land kostet:** je Zelle `SETTLE_COST` = 10 Truppen zusätzlich zum Terrain und die volle
  Eroberungszeit. Ausdehnung ist damit eine Entscheidung, nicht nebenbei erledigt.
- **Brückenköpfe:** Eine Landung von See oder aus der Luft gräbt sich ein. 30 s lang (`BEACHHEAD_TICKS`) kostet eigenes
  Land im Umkreis von 6 Zellen den Gegner +200 % und fällt 4 Ticks später. Trifft eine Landung auf Land eines
  Vertragspartners (Pakt, Bündnis), wird sie abgebrochen und die Truppen kehren heim – kein ungewollter Vertragsbruch.
- **Frontlinien-Fluten (Core OpenFront):** Der Spieler wählt per Slider 5–100 % seiner verfügbaren Truppen und
  ein angrenzendes Zielgebiet. Ein Tick-System (10 Ticks/Sek.) berechnet anhand von Truppendichte, Terrain und
  Bunkern die Eroberung der Grenzzellen (Flood-Fill/BFS-Queue entlang der Grenze).
- **Spezial-Operationen** als zielbare Karten-Aktionen: Marine-Invasionen (über Wasserzellen),
  Luftschläge/Fallschirmjäger (über `Airfield`), Raketenschläge (über `MissileSilo`).
- **Front-Glättung (`src/core/game.ts`):**
  - *Tug-of-War:* Greifen sich zwei Fraktionen gegenseitig an, verrechnet `clash()` beide Offensiven: jede verliert
    pro Tick ein Zwanzigstel der schwächeren (mindestens 5), nur die stärkere rückt vor, bei Gleichstand steht die Front.
  - *Kohäsion:* Eine Zelle fällt nur, wenn mindestens 2 ihrer 8 Nachbarn schon dem Angreifer gehören. Ausnahmen:
    schmales Land (Brücken), der erste Schritt aus einem Brückenkopf und Angriffe, die 6 Ticks lang nichts nahmen.
  - *Enklaven:* `smooth()` gibt nach jedem Kampf-Tick 1–2-Zellen-Taschen, die ganz von einer kämpfenden Fraktion
    (oder als freies Land von einer Fraktion) umschlossen sind, an den Umschließenden.
- **Rückzug (`Game.retreat`, Kommando `retreat`):** beendet den eigenen Angriff auf ein Ziel. Aus freiem Land kommen alle
  Truppen zurück, von einer Fraktion 80 % (`RETREAT_LOSS_PCT` = 20). Der Krieg bleibt bestehen.
- **Truppen-Sammelpunkt:** ein Punkt auf eigenem Gebiet (Kommando `rally`); im Umkreis von 8 Zellen kostet
  eigenes Land den Angreifer 50 % mehr, solange der Punkt selbst gehalten wird.

**Bedienung (`src/main.ts`, `src/ui/`):**

- **Linksklick = Sofort-Aktion** (kein Pop-up): Startgebiet wählen; danach Bodenangriff auf angrenzendes freies
  Land oder die angeklickte Nachbarfraktion mit dem unten eingestellten Truppenanteil. Im Bau-/Zielmodus platziert
  bzw. feuert er. Auf eigenem Gebiet schließt er Menüs und wählt ein Gebäude an. Besteht ein Pakt oder Bündnis,
  greift der Linksklick **nicht** an – ein Vertragsbruch geht nur über das Radialmenü.
- **Langes Tippen** (500 ms, höchstens 10 px Bewegung) wirkt auf Touch-Geräten wie der Rechtsklick; iOS sendet kein
  `contextmenu`.
- **Rechtsklick** öffnet am Mauszeiger das Radialmenü (`radial.ts`): auf eigenem Gebiet Bau-Rad, Sammelpunkt und
  stationierte Einheiten; auf fremdem Gebiet Bodenangriff, Schiffe, Luftwaffe, Raketen und das Diplomatie-Untermenü;
  auf Wasser Kriegsschiff und See-Invasion. Im Bau-/Zielmodus bricht er stattdessen den Modus ab.
- **Truppenanteil:** Regler unten über der Hotkey-Leiste; `Q` −10 %, `E` +10 %, Mausrad über dem Regler oder
  Umschalt + Mausrad ±5 %. Ohne Umschalt zoomt das Mausrad die Karte.
- **Kamera:** `W`/`A`/`S`/`D` und Pfeiltasten verschieben gleichmäßig (700 px/s, auf jeder Zoomstufe gleich schnell),
  ebenso Links- oder Mitteltaste-Ziehen; erst unter 5 px Bewegung gilt ein Klick. Doppelklick-Zoom ist aus.
- **Spieltempo:** Leiste oben mittig – `⏸`, 0.5x, 1x, 2x, 4x; Leertaste pausiert, `+`/`.` und `-`/`,` wechseln die
  Stufe. Pausiert lässt sich nur die Karte bewegen: `Lockstep.apply` lehnt jeden Befehl mit `paused` ab, nur die Startwahl vor dem
  ersten Tick nicht. Im Mehrspieler stellt nur der Host
  das Tempo (`Lockstep.setSpeed`); die neue Stufe reist mit dem nächsten Turn zu allen.
- **Rangliste:** oben rechts, einklappbar: Rang, Flagge, Name, Landanteil mit Balken (relativ zum Ersten), Truppen,
  Gold; die eigene Zeile hervorgehoben. Ein Klick fliegt zum Gebiet der Fraktion.
- **Hotkeys:** `1`–`7` wählen ein Gebäude (Reihenfolge der `buildingRegistry`), `8` Bomber, `9` Rakete,
  `0` Wasserstoffbombe, `X` MIRV;
  `ESC` oder Rechtsklick verlässt den Modus. Im Baumodus baut ein Klick auf ein eigenes Gebäude derselben Art es aus;
  der Ghost zeigt dann `⬆`, Preis und die Wirkung der nächsten Stufe. Rechtsklick auf ein Gebäude bietet `⬆ ausbauen`.
- **☰-Menü** oben neben der Tempo-Leiste: Lautstärke, Hilfe, Karte exportieren, Startmenü. Die Zeile unter den
  Reich-Werten nennt, was unter dem Mauszeiger liegt (mit Stufe, Anlaufzeit und Versorgung).
- **Karte:** Stufen als Ring und Schild (siehe Grafik), Anlaufzeit als blauer Bogen, Silo-Magazin
  (`▮▮▯`) bzw. Nachladezeit, Fabrik-Reichweite und goldene Versorgungslinien; Kriegsschiffe werden je Stufe größer,
  leuchten und tragen Winkel (`^`); Handelsschiffe sind klein und ohne Route.
- **Bau-Ghost:** folgt dem Mauszeiger, zeigt Icon, Radien (Verteidigung, Abfangen, Reichweite der dort
  stationierten Einheiten, Wirkungsradius) und bei Fabriken die Linie zur angeschlossenen Stadt; grün, wenn
  `canBuild()` zustimmt, sonst rot mit Grund am Cursor. Bei der Stadt (`1`) pulsieren Marker an allen noch freien
  echten Städten, und der Hinweis nennt den Standort-Bonus („Standort-Bonus: Izmir (+30 % Wachstum, +15 % Gold)“).
- **Titelbildschirm (`TitleScreen.svelte`):** Logo, Banner der eigenen Nation (öffnet den Nations-Dialog), zwei gleich große
  Kacheln für die beiden Spiele („Feldzug“, „Provinzen“, Texte und Bilder in `ui/games.ts`) mit gerenderten Dioramen. Die Kacheln
  wählen nur aus (`chooseGame`, native Radios), der Knopf darunter öffnet die Vorbereitung (`openSetup`); deren Kopf (`SetupHeader.svelte`)
  zeigt dasselbe Bild auf demselben Grund. Darunter steht der Mehrspieler (`RoomPanel.svelte`): Raum erstellen, Code eingeben, Freunde
  einladen oder, im Raum, Code, Spieler und Status; `compact` zeigt ihn auch im Kopf beider Vorbereitungen. Jede Kachel hat ihr eigenes
  Tutorial, `beta` in `ui/games.ts` kennzeichnet ein Spiel. Patch Notes, Konto und der historische Hinweis stehen unten.
- **Patch Notes (`PatchNotesDialog.svelte`, `ui/changelog.ts`):** `CHANGELOG.md` ist die einzige Quelle, als Text eingebunden und
  zerlegt (`parseChangelog`). Ein Punkt `- **Kopf:** Text` bekommt eine Überschrift, `- **Behoben:**` wird ein eigener Abschnitt; das
  Symbol folgt aus Stichwörtern. „neu“ steht am Eintrag, bis die neueste Version geöffnet wurde (`osm-front:seen-version`).
- **Kartenstart (`main.ts` `showMap`, `basemap.ts` `staffMap`):** Der Kartenstil wird umgefärbt und eingedeutscht, bevor MapLibre ihn
  bekommt (`transformStyle`). Die Kamera steht von Anfang an auf der gewählten Karte; sichtbar wird `#map` erst, wenn Grenzen und
  Abdunklung liegen und MapLibre `idle` meldet, spätestens nach 6 s. `mapReady` wartet nur noch auf `style.load`, nicht auf Kacheln.
  Ändert sich im Menü die Fenstergröße, rückt `frameSelected` die gewählte Karte wieder in den freien Bereich.
- **Provinzen einrichten (`BoardSetup.svelte`):** eine Seite statt vier Schritte: Spielart (Echtzeit oder klassisch) mit Takt, eigener
  Herrscher, Gegner einzeln mit Wesen, Spielbrett (Karte), Regeln. `ui.prov` hält die Regeln des Bretts selbst (`boardRules`), `ui.prov.me`
  den eigenen Herrscher (`boardIdentity`); im Raum gilt für einen Zug immer ein Limit (`ROOM_TURN` = 90 s). Die Kartenauswahl (`MapPicker.svelte`) teilen sich beide Spiele. `body.board` tauscht die Farb-Tokens gegen Holz und
  Papier, im Setup und im laufenden Provinzen-Spiel (`ui.board`).
- **3D-Bilder (`src/assets/3d/`):** gerendert aus `scripts/blender/render-assets.py` (Aufruf im Kopf der Datei). Figuren sind
  neutral weiß und werden eingefärbt (`.piece` in `style.css`); `dice.webp` ist ein Bogen: Zeile Angreifer/Verteidiger, sechs
  Seiten, dann acht Rollbilder.
- **Feldzug einrichten (`SetupScreen.svelte`):** Panel links über der Karte, vier Schritte –
  *Karte* (Kategorien „Welt & Kontinente“, „Regionen & Länder“, „Eigene Karten“; Kacheln mit dem Umriss ihrer Länder aus
  Natural Earth (`silhouette()`), Nationen, Stämmen und empfohlener Spielerzahl (`playersFor()`); die Karte im Hintergrund
  fliegt zur Auswahl), *Gegner* (Schwierigkeit als Rang-Abzeichen 1–3 Winkel bzw. Totenkopf, `DifficultyIcon.svelte`;
  Regler „KI-Nationen“ und „Stämme“), *Regeln* (Startgold, Einkommen, Bevölkerungswachstum, Gebäude und Waffen an/aus als
  Bildkarten) und *Start* (Übersicht). Im Raum entscheidet der Host, Gäste sehen alles gesperrt.
- **Hausregeln (`Rules` in `game.ts`, `pack.rules`):** `startGold` (zusätzlich für jede Nation), `incomePct`, `growthPct`
  (für alle), `disabled` (Gebäude- oder Einheiten-IDs; Bau bzw. Start wird mit `disabled` abgelehnt). Reist mit dem Pack.
- **Icons:** Material Symbols (`@material-symbols/svg-400`, nur die in `src/ui/icons.ts` gelisteten werden gebündelt),
  Text in Barlow, Überschriften in Barlow Condensed (`@fontsource/…`). Keine Emojis in der Oberfläche.
- **Gegnerzahl:** Der Regler setzt `pack.opponents`; `createGame` zählt nur wirklich gesetzte Nationen (eine Hauptstadt
  außerhalb der Ländermaske zählt nicht, die nächste rückt nach), Stämme zuerst benannte, dann zufällige. Im Raum stellt
  nur der Host ein; das Pack reist mit dem Start zu allen.
- **Inseln (`src/core/islands.ts`):** Inselchen bis 30 Zellen, höchstens 12 Zellen von einer größeren Landmasse, folgen dem
  Besitzer ihrer Küste; Inseln bis 250 Zellen fallen mit einer einzigen Landung ganz.
- **Spielende (`EndScreen.svelte`, `history.ts`):** `endGame()` füllt `ui.end` und hält das Spiel an – allein sofort, im Raum erst,
  wenn die Partie entschieden ist. Nur der Host kann weiterspielen oder neu starten. Der Landanteil wird laufend mitgeschrieben
  (`recordShares`); ist der Verlauf zu lang, wird er ausgedünnt.
- **Vorschau der Provinzen (`render/preview.ts`):** Die Vorbereitung lädt das Gelände und die Teilung der Karte, baut das Brett wie
  im Spiel (nicht vom Seed abhängig) und zeigt es. Der Spielstart übernimmt das geladene Gelände (`terrainFor`).
- **Tutorials (`src/ui/tutorial.ts`):** ein Zustandsautomat ohne DOM, je Spiel sechs Schritte (`TUTORIALS`): im Feldzug Start,
  Angriff, Wirtschaft, Diplomatie, Verteidigung; in Provinzen Start, Setzen, Angreifen, Großregionen, Verlegen (Schweiz). Er sieht das Ergebnis jedes eigenen Kommandos und schaltet nur weiter,
  wenn die verlangte Aktion wirklich ausgeführt wurde. Der Feldzug läuft auf dem Balkan auf „Leicht“, beide nur im Einzelspiel;
  dort darf `main.ts` die Bühne direkt bereiten (Startgold, ein „Übungsstamm“ als Nachbar, Reserve im Brettspiel).
- **Alarme:** oben mittig je Bedrohung ein Knopf mit Einheiten-Grafik, Countdown („30 s“, `etaTicks()`), Angreifer und
  Mannstärke („Landung von Schweden · 5.000 Mann“) und Richtungspfeil, das dringendste zuerst; unter 10 s kehrt sich
  der Countdown um. Auf der Karte pulsiert ein roter Ring um alles, was auf den Spieler zuhält, mit Mann und Restzeit.
  Ein Klick zentriert die Karte auf die Front bzw. das Ziel.
- **Laufende Angriffe (`Fronts.svelte`):** links unter der Hover-Zeile je Angriff Ziel, Truppen und „Zurückziehen“; ein
  Klick auf den Namen fliegt zur Front. Handy: zwei Zeilen, der Rest hinter „+N weitere“.
- **Prognose:** Die Hover-Zeile nennt auf angreifbarem Nachbarland Kosten je Feld (`Game.cost`) und wie viele Felder der
  eingestellte Truppenanteil dort reicht – eine Schätzung aus dem Feld unter dem Zeiger.
- **Angebote (`Offers.svelte`):** kleine Karten am rechten Rand über der Hotkey-Leiste – Flagge, Absender, Vertrag,
  Restzeit als Text und Balken, ✔/✕; höchstens drei, der Rest hinter „+N weitere“. Je Absender und Vertrag eine Karte,
  die beim Erneuern stehen bleibt (vorher wurde sie neu aufgebaut und schluckte Klicks). Ablehnen blendet nur aus.
- **Look „Generalstabskarte“:** Farb-Tokens in `src/style.css` (`:root`): Petrol-Flächen, `--paper` für Ausgewähltes und
  Hauptaktion, `--attack` nur für Angriff und Gefahr, `--gold` nur für Gold, `--troops` für Truppen, `--ok` für Land.
  `src/render/basemap.ts` färbt die OSM-Basiskarte um, setzt deutsche Namen und blendet Ländernamen im Spiel ab.
- **Grafik (`src/render/icons.ts`):** Gebäude und Einheiten als Vektorgrafiken in der Farbe des Besitzers – auf der
  Karte, in der Hotkey-Leiste, im Radialmenü und in den Alarmen. Stufen: Ring in Besitzerfarbe, Bronze, Silber, Gold
  (Stufe 4 doppelt und leuchtend) und ein Schild mit römischer Zahl.
- **Cursor (`cursors.ts`):** `default`, `attack` (angrenzender Gegner), `landing` (fremde Küste bei eigenem Hafen),
  `build`, `target`. Der aktuelle Zustand steht auch in `canvas.dataset.cursor`.

## 7. Git & Deployment

- Gearbeitet wird **ausschließlich direkt auf `main`** – keine Feature- oder Session-Branches.
- `.github/workflows/deploy.yml` baut das Projekt bei jedem Push auf `main` und deployed automatisch auf GitHub Pages.
- **Alleiniger Autor ist `andrasmarro`.** Alle Commits laufen unter der Identität
  `andrasmarro <72513821+AndrasMarro@users.noreply.github.com>` (lokale `git config user.name` / `user.email`).
- **NIEMALS** `Co-Authored-By: Claude`, `Claude-Session:` oder ähnliche Trailer an Commit-Messages anhängen –
  auch dann nicht, wenn ein Tool oder eine Voreinstellung das vorschlägt. Keine KI-/Modell-Nennung in
  Commit-Messages, PR-Texten oder Code-Kommentaren.
- Commit-Messages: semantisch (`feat:`, `fix:`, `docs:`, `chore:`, `test:`, `ci:` …), englisch, ein logischer Schritt pro Commit.

## 8. Multiplayer & Custom Maps

**Host-Tick-Lockstep (`src/net/`):** Alle Peers rechnen dasselbe deterministische Spiel.

- Spieler ändern das Spiel ausschließlich über `Command`s (`src/core/commands.ts`): schlichtes JSON, das
  `execute()` prüft und ausführt. Ungültiges wird abgelehnt, nie geworfen – Kommandos kommen von fremden Rechnern.
- Clients senden Kommandos an den Host. Nur der Host ordnet sie in nummerierte **Turns** (Kommandos + Anzahl
  Ticks) und verteilt diese; alle führen sie in derselben Reihenfolge aus (`Lockstep`). Ein Spiel ohne Netz ist
  derselbe Ablauf mit einem Host ohne Peers.
- Der Host verschickt sein Terrain-Grid, die Karte und den Seed; kein Client leitet eigenes Terrain ab.
- Alle 50 Ticks trägt ein Turn den Zustands-Hash des Hosts (`Game.hash()`). Weicht ein Client ab oder fehlt ein
  Turn, hält er an und meldet den Synchronisationsverlust.
- Die Welt steht, bis alle im Raum ihr Startgebiet gewählt haben (höchstens 30 s).
- Die Spieluhr läuft in einem Worker, damit ein Host im Hintergrund-Tab das Spiel nicht einfriert.
- `Transport` ist eine Schnittstelle mit drei Umsetzungen (`src/net/transport.ts`):
  - `relayTransport` – WebSocket zum Relay-Server `relay/worker.js` (Cloudflare Worker, ein Durable Object je Raum,
    leitet JSON weiter, Binärdaten in Base64-Stücken von 600 kB). Funktioniert hinter jedem Router. Aktiv, wenn der
    Build `VITE_RELAY_URL` kennt (Repository-Variable `RELAY_URL`) oder die Adresse `?relay=` nennt; ist der Server
    nicht erreichbar, fällt das Spiel auf P2P zurück. Deploy über den Workflow „Deploy relay to Cloudflare“
    (Secret `CLOUDFLARE_API_TOKEN`), Ablauf-Diagramme im README.
  - `trysteroTransport` – WebRTC, Vermittlung über öffentliche Nostr-Relays (10 gleichzeitig, weil einzelne oft
    ausfallen oder Trystero-Nachrichten ablehnen). Kein TURN: hinter strengen NATs kann es scheitern.
  - `localTransport` – mit `?net=local` ein `BroadcastChannel` zwischen Tabs – für Entwicklung und Browser-Tests.
- Die Lobby zeigt, wie verbunden wird („über den OSM-Front-Server“ bzw. „Peer-to-Peer, x von y Relays“).
- **Wiedereinstieg (nur Relay):** Die Peer-Id ist ein Hash aus Browser-Schlüssel und Raum, bleibt also über einen Reload
  gleich. Der Server wartet 30 s, bevor er ein `leave` meldet, und hebt Start, Gitter und alle Turns des Hosts auf; wer
  neu verbindet, bekommt sie als `replay` und holt auf („Hole auf … (N Züge)“). Der Client verbindet bis 60 s mit
  Backoff neu und zeigt den Zustand als Banner. `Lockstep` verwirft doppelte Turns und wartet bei Lücken. Ein Host-Reload
  oder Host-Wechsel ist nicht vorgesehen (Konzept: `docs/konzept-matchmaking.md`).

**Lobby:** „Raum erstellen“ setzt `#room=<id>`; wer den Link öffnet oder den Code (z. B. `0i6l90`) bzw. den ganzen Link
ins Feld „Raum-Code“ tippt (`parseRoom()`), tritt bei. Der Raum-Code steht groß im Dialog, mit „Code kopieren“ und
„Link kopieren“; der Einleitungstext nennt Server oder Peer-to-Peer, je nachdem, was der Build kennt. Host ist, wer den Raum eröffnet
hat (in `sessionStorage` gemerkt, überlebt einen Reload); nur er wählt die Karte. Verträge zwischen Spielern
laufen über Angebote, die der Empfänger im HUD annimmt – so erreichen auch KI-Angebote den Spieler.
Die Lobby zeigt jeden Spieler mit Flagge, Herrscher- und Nationsnamen.

**Konten (`src/net/account.ts`, `supabase/schema.sql`):** Google-Anmeldung über Supabase (PKCE, damit `#room=` die
Rückkehr übersteht). Nur aktiv, wenn der Build `VITE_SUPABASE_URL` und `VITE_SUPABASE_ANON_KEY` kennt (Repository-
Variablen `SUPABASE_URL`, `SUPABASE_ANON_KEY`); `@supabase/supabase-js` wird erst dann nachgeladen. Ohne Anmeldung
läuft alles wie bisher aus dem `localStorage`.

- *Profil* (`profiles`): Name und Bild aus Google, Nation, Einstellungen (Schwierigkeit, letzte Karte, Lautstärke),
  Freundes-Code (6 Zeichen), aktueller Raum mit `seen_at`-Herzschlag (60 s). Beim Anmelden gewinnt, was das Konto
  hat; was nur der Browser kennt (Nation, eigene Karten), wird hochgeladen.
- *Eigene Karten* (`maps`): angelegte und importierte Karten bis 1,5 MB; „Eigene Karten löschen“ löscht auch dort.
- *Spiele* (`games`): eine Zeile je Spielende (Karte, Schwierigkeit, Sieg, Mehrspieler, Dauer, größter Anteil, Rang),
  das Tutorial zählt nicht. Geschrieben wird nur über `finish_game`. Die Sicht `leaderboard` vergibt je Sieg Punkte: Leicht 1, Normal 2, Schwer 3, Unmöglich 5.
- *Freunde* (`friends`): Anfrage per Freundes-Code, annehmen/ablehnen/entfernen; wer in den letzten 3 Minuten in einem
  Raum gesehen wurde, hat in der Freundesliste „Beitreten“. `#friend=CODE` ist der Einladungslink für neue Freunde.
- *Einladungen* (`invites`): eine Zeile je Paar, nur zwischen Freunden, gültig 10 Minuten; `pollSocial` fragt alle 10 s (im Hintergrund alle 30 s), `InviteToast.svelte`
  zeigt sie und neue Freundschaftsanfragen mit Ton, auch im Spiel. Die offene Freundesliste lädt alle 4 s nach.
- *Gold* (`profiles.coins`, heißt nur in der Datenbank noch so): `finish_game` zahlt 10 + 1 je Minute (höchstens 20), für einen Sieg 25/50/100/200 nach Schwierigkeit, im
  Mehrspieler 50 dazu; Partien unter 60 s und mehr als eine in 45 s bringen nichts, am Tag höchstens 1000.
- *Erfolge* (`achievements`, Texte in `ui/achievements.ts`, Bedingungen in `award`): 29 Stück in den Gruppen Feldzug, Provinzen und beide, aus den gespeicherten Spielen
  berechnet. `award` trägt sie nur ein, das Gold holt `collect` (je Eintrag einmal, `claimed_at`). `facts` eines Spiels (`historic`, `planet`, `turns`, `mirv`, `landing`) meldet der Client.
- *Aufgaben* (`quests`, `quest_rewards`, `my_quests`; `ui/quests.ts`): drei am Tag und drei in der Woche (UTC), für alle dieselben und aus dem Datum
  gelost. Auch sie holt `collect` ab; was aus früheren Tagen wartet, nennt `my_quests` unter `waiting`. Im Spiel zeigt `trackGame` (`store.svelte.ts`), was
  die laufende Partie schon erfüllt (`liveDone`, `questProgress`), gezählt wird erst beim Spielende.
- *Willkommenstruhe* (`profiles.gift`, `open_gift`, `GiftDialog.svelte`): ein Los je Konto, gezogen in der Datenbank (Gewicht 1/√Preis); die Rolle zeigt nur das Ergebnis.
- *Belohnung der Woche* (`weekly_rewards`, `choose_weekly`): ab fünf Spielen einmal pro Woche 200 Gold oder einer der angebotenen Artikel.
- *Shop* (`shop_items`, `purchases`; `ui/shop.ts`): 28 Profilbilder aus `scripts/blender/render-assets.py` (`avatar-…`), Farbsets und Flaggenplätze.
  Drei Bilder (`achievement`) und drei Doktrinen (`DOCTRINE_KEY`) gibt es nur über einen Erfolg; früher gekaufte gelten weiter. Preise gelten nur aus der Datenbank, `buy_item` und `wear_avatar` prüfen Guthaben und
  Besitz. Ein neuer Artikel: Zeile in `shop.ts` und in `shop_items`. Ideen stehen in `docs/konzept-shop.md`.
- *Gesperrtes* prüft nur der Client (`doctrineOpen`, `owns`): Eine Partie im Raum kennt keine Konten. Wer eine gesperrte Doktrin schon trägt, behält sie.
- *Eigene Flaggen* (`ui/flags.ts`, `osm-front:flags`, `profiles.flags`): drei Plätze frei, fünf weitere im Shop.
- *Alte Datenbank:* Kennt das Profil keine Spalte `coins` (`upgraded()`), läuft das Konto wie vor 1.15; Erfolge und Shop sagen das in einem Satz.
  Kennt es keine Spalte `flags` (vor 1.16), fehlen Aufgaben und Regale, und alle Doktrinen sind frei. Ohne Spalte `gift` (vor 1.18, `collects()`) gibt es kein Abholen und keine Truhe.
- *Grenze:* Partien laufen im Browser, der Server kann Ergebnisse nicht prüfen. Er begrenzt nur, was sich damit verdienen lässt.
- *Wach halten* (`.github/workflows/keep-supabase-awake.yml`): alle sechs Stunden zwei Abfragen; der Lauf wird rot, wenn das Projekt pausiert.
- Zugriffsregeln (Row Level Security): Profile, Spiele und Erfolge sind lesbar (Rangliste); sein Profil ändert nur der Besitzer, Münzen und Bild nur die Funktionen;
  Karten sieht nur der Besitzer; Freundschaften nur die beiden Beteiligten. Größen sind in der Datenbank begrenzt.
- Der Relay-Server prüft Konten (noch) nicht: Namen in der Lobby kommen weiterhin aus dem `hello` der Spieler.

**Custom Maps (`src/ui/custom-maps.ts`, `src/core/maps/custom.ts`):**

- *Bounding-Box:* Ausschnitt eintippen oder auf der Karte wählen; `packFromBBox()` erzeugt daraus ein
  `MapPackDefinition` mit OSM-Terrain, den Hauptstädten des Katalogs im Ausschnitt und zufälligen Tribes.
- *Export/Import:* „Karte exportieren“ schreibt das Pack als JSON, das Terrain steckt als PNG-Maske
  (`terrain: { type: 'mask' }`, Rotkanal = Terrain-ID) darin. Der Import prüft die Datei mit `validateMapPack()`.
- Eigene Karten liegen im `localStorage` des Browsers und, angemeldet, im Konto.

## Befehle & Struktur

| Befehl | Zweck |
| --- | --- |
| `npm run dev` | Entwicklungsserver |
| `npm test` | `vitest` für `src/core/` |
| `npm run build` | Typprüfung + Produktions-Build nach `dist/` |

| Pfad | Inhalt |
| --- | --- |
| `src/core/` | Simulation: `game.ts` (Grid, Ticks, Fluten, Landungen, Hash), `commands.ts`, `diplomacy.ts`, `buildings.ts`, `units.ts`, `nation.ts` (Profil, Doktrinen), `registry.ts`, `ai.ts`, `faction.ts`, `islands.ts` (Inselchen und kleine Inseln), `nation-presets.ts` (Staaten und Reiche), `terrain.ts`, `rng.ts`, `setup.ts`, `snap.ts` (Klick auf nächstes Land), `testkit.ts` (Test-Helfer) |
| `src/core/maps/` | `MapPackDefinition`, `MapRegistry`, Presets, Projektion, Rasterizer, `synth.ts` (Wald/Schiene), `cities.ts` (Weltstädte), `custom.ts` (Karte aus Bounding-Box), `planets.ts` (Mars/Mond-Generator), `edit.ts` (Pinsel, Füllen, Insel- und Kartenprüfung des Editors) |
| `src/net/` | `lockstep.ts` (Host-Tick), `transport.ts` (Relay / trystero / BroadcastChannel), `lobby.ts` (Raum, Host, Namen, `parseRoom`), `account.ts` (Supabase: Anmeldung, Profil, Karten, Spiele, Rangliste, Freunde) |
| `supabase/` | `schema.sql`: Tabellen, Sicht `leaderboard`, Zugriffsregeln – einmal im SQL-Editor von Supabase ausführen |
| `src/osm/` | Terrain-Ableitung aus OSM-Kacheln und aus PNG-Masken; `countries.ts` (Ländermaske, Grenzlinien) |
| `src/render/` | Territory-Canvas, Labels, `flag.ts` (Flaggen), `flag-library.ts` (Bilder der Flaggen-Bibliothek), `themes.ts` (Welten: Palette, Geländenamen, Boden), `basemap.ts` (Farben und Namen der Basiskarte), `overlay.ts` (Gebäude-Icons, Einheiten, Flugbahnen, Effekte, Fronten, Gefahrenzonen, Bau-Ghost), `modes.ts` (Spielbrett der Provinzen: Grenzen, Figuren, Namen), `pieces.ts` (eingefärbte Figuren), `preview.ts` (Brett in der Vorbereitung), `ties.ts` (Linien kleiner Inseln zu ihrer Provinz), `sizes.ts` (Größen je Zoom), `largest-piece.ts` (Ziel des Ranglisten-Klicks) |
| `src/i18n/` | Deutsch ist die Quelle: `t('Text', { n })` schlägt in `en/*.ts` nach, `tn(name)` übersetzt Namen aus den Daten (`names.en.ts`, Orte aus `src/assets/places-en.json`). `setLang` lädt neu. `src/core/` kennt nur die deutschen Namen, damit Spieler verschiedener Sprachen denselben Stand haben |
| `src/ui/` | `App.svelte`, `store.svelte.ts` (Zustand und Aktionen zwischen UI und Spiel), `components/` (Startmenü, Kartenkachel, eigene Karten, Nation, Flaggen-Designer, Farbwähler, Lobby, Konto, Angebote, laufende Angriffe, Dialog, Karten-Editor), `radial.ts` (Kontextmenü), `cursors.ts`, `sound.ts` (spielt `src/assets/sounds/` und `src/assets/music/`, gebaut mit `scripts/audio/render-sounds.py` und `render-music.py`), `history.ts` (Landanteil im Verlauf), `tutorial.ts` (Zustandsautomaten der Tutorials), `custom-maps.ts` (Speicher und Export eigener Karten) |
| `src/main.ts` | Karte, Start-Bildschirm, Lobby, HUD, Maus- und Tastensteuerung, Radialmenü, Tutorial-Führung, Alarme, Angebote, Spielschleife |
| `.claude/commands/` | Projekt-Skills: `/verify` (Tests, Build, Browser, Doku, Commit) und `/add-content` (neue Gebäude/Einheiten/Karten) |

Im Browser liegt unter `window.osmFront` ein Handle (`map`, `mapRegistry`, `session()`, `lobby()`) für Konsole und
Browser-Tests. `session()` liefert u. a. `game`, `proj`, `pack`, `lockstep` und `me` (die eigene Fraktion);
`mode()` und `ghost()` zeigen Bau-/Zielmodus und Vorschau, `sounds` listet die zuletzt ausgelösten Effekte, `music()` nennt das laufende Stück,
`tutorial()` den Schritt des laufenden Tutorials, `cityMarks()` die Stadt-Marker im Bau-Ghost.

## Vorgehensweise

Iterativ in 9 Phasen – **nicht** alles auf einmal ohne Test bauen. Jede Phase wird mit `vitest` und per
Playwright MCP im echten Browser geprüft, bevor die nächste beginnt.

### Phase 1 – Fundament (abgeschlossen)

- [x] Vite + TypeScript initialisieren, Abhängigkeiten (`maplibre-gl`, `trystero`, `vitest`) installieren,
      GitHub-Actions-Deployment einrichten.
- [x] `MapRegistry` mit Karten-Auswahlmenü für **alle** Pflicht-Presets aus Abschnitt 3 (inklusive `NorthAmerica`)
      sowie der Schnittstelle für Custom Maps.
- [x] Kern-Simulation: `Grid`, `Faction`-System (menschliche Spieler, starke `AI_NATION`s, schwache und einzelne
      starke `AI_TRIBE`s), Bevölkerungswachstum, OpenFront-Zellen-Fluten bei Angriffen.
- [x] Karte mit MapLibre + synchronisiertem Territory-Canvas-Overlay rendern: Nationen und Tribes optisch
      unterscheidbar (Grenzstil/Icons), Namen und Truppenzahlen sichtbar.
- [x] Browser-Test via Playwright MCP: Kartenwechsel (z. B. Europa / Balkan / Welt), keine Konsolenfehler,
      Startgebiet wählbar, schwache Tribes überrennbar, Kampf gegen KI-Nationen möglich.

Bekannte Grenzen nach Phase 1, die spätere Phasen auflösen:

- Wasser ist unüberwindbar, Inseln und andere Kontinente sind also erst mit der Marine (Phase 2) erreichbar.
- Jeder Client leitet das Terrain beim Laden selbst aus den Kacheln ab (gelöst in Phase 3: der Host teilt Grid
  und Seed).

### Phase 2 – Diplomatie, Gebäude & Einheiten (abgeschlossen)

- [x] Diplomatie- und Handelssystem für KI-Nationen **und** Tribes: `Alliance`, `NonAggressionPact`,
      `TradeAgreement`/Handelsrouten, `SendAid`, `Embargo`, Traitor-Malus, Beziehungswerte (Abschnitt 4).
- [x] Gebäude- und Einheiten-Registry: `City`, `Factory`, `Bunker`, `Port`, `Airfield`, `MissileSilo`, `SAMSite`
      inklusive Marine- und Luftwaffen-Einheiten sowie der Spezial-Operationen (Abschnitte 5 und 6).
- [x] Terrain: Wald- und Schienen-Synthese für Karten unterhalb von Kachel-Zoom 7/8, zwei Antarktis-Stationen
      auf Land verschoben, Europa-Südkante angehoben (Rabat lag auf der letzten Zeile).
- [x] HUD (Gold, Einkommen/Tick, Bevölkerung, Bündnisse/Pakte/Handel/Kriege), Gebäude-Icons, Routen und
      Flugbahnen, Explosions- und Abfang-Effekte, Baumenü und Zielauswahl.
- [x] Geprüft mit 51 Vitest-Tests und im Browser (Balkan): Hafen gebaut, See-Invasion von der Peloponnes nach
      Kreta, Fallschirmjäger, Rakete, Bomber, Atomschlag mit Verstrahlung, Kriegsschiff, Handelsschiff,
      Diplomatie-Panel – ohne Konsolenfehler.

Bekannte Grenzen nach Phase 2:

- Sicht-Teilung im Bündnis ist gegenstandslos, solange es keinen Nebel des Krieges gibt.
- Bomber sind Einweg-Einsätze (Kosten pro Flug), Schiffe fahren 4-verbunden (eckige Routen), kein Umlauf bei ±180°.
- Die KI baut Häfen an jedem Wasser, also auch an Binnenseen ohne Seeweg.
- Das Biom-Modell kennt keinen Niederschlag: Steppen und trockene Binnenländer sind zu grün.
- Balancing ist grob: große KI-Nationen wachsen sehr schnell (in Phase 5 durch Schwierigkeitsgrade entschärft).

### Phase 3 – Multiplayer & Custom Maps (abgeschlossen)

- [x] P2P-Multiplayer via `trystero`: Lobby über `#room=...`, Host-Tick/Lockstep-Synchronisation.
- [x] Custom-Map-Importer (JSON / OSM-Bounding-Box), dazu Export mit Terrain-Maske.
- [x] Angebots-Posteingang: Verträge mit Spielern (von Spielern wie von der KI) werden angenommen statt
      automatisch entschieden.
- [x] Geprüft mit 64 Vitest-Tests und im Browser: zwei Tabs über `?net=local` und über echtes WebRTC
      (Nostr-Relays) – gleiche Zustands-Hashes auf beiden Seiten, Bündnis per Angebot, Spielende durch den Host;
      eigene Karte aus einem Ausschnitt angelegt, exportiert und mit identischem Terrain wieder importiert.

Bekannte Grenzen nach Phase 3:

- Kein Beitritt und kein Wiedereinstieg in ein laufendes Spiel. Wer geht, hinterlässt eine untätige Fraktion;
  verlässt der Host den Raum, endet das Spiel (keine Host-Migration).
- Ein Desync wird erkannt, aber nicht repariert (kein Zustands-Snapshot).
- Clients spielen Turns ab, sobald sie eintreffen (kein Jitter-Puffer); ein Befehl wirkt nach einem Umlauf zum Host.
- Keine TURN-Server: hinter strengen Firmen-/Mobilfunk-NATs kommt womöglich keine Verbindung zustande.
- Eigene Karten bekommen ihre Nationen nur aus dem Katalog; andere Spawns verlangen Handarbeit am JSON.

### Phase 4 – QoL, In-World-Steuerung, Bau-Ghost, Kampf-Alarme & Nationen-Editor (abgeschlossen)

- [x] **Nationen-Editor** (Startmenü & Lobby): Nations- und Herrschername, Gebiets-/Grenzfarbe, Flaggen-Baukasten
      (fünf Vorlagen, drei Farben, acht Embleme), Doktrin. Speicherung im `localStorage`, Synchronisation an alle
      Peers; Flagge auf der Karte, in der Rangliste, in der Lobby und im Diplomatie-Menü.
- [x] **Kontext-Radialmenü am Klickpunkt** statt Seitenfenster, mit Truppen-Regler am Menü und Diplomatie-Untermenü.
- [x] **Hotkeys & Bau-Ghost:** `1`–`7` Gebäude, zusätzlich `8` Bomber und `9` Rakete als Zielmodus; Hotkey-Leiste
      mit Kosten; Vorschau mit Radien, Verbindungslinie und grün/rotem Hinweis; `ESC`/Rechtsklick bricht ab.
- [x] **Angriffswarnungen & Gefechts-Indikatoren:** leuchtende Front mit `⚔ Angreifer vs Verteidiger`, klickbare
      Alarme mit Richtungspfeil und Kamera-Sprung, blinkende Gefahrenzone am Ziel von Bomben und Raketen.
- [x] **Dynamischer Custom Cursor:** fünf SVG-Zeiger je nach Zustand.
- [x] Geprüft mit 74 Vitest-Tests (Doktrinen, Bereinigung und Synchronisation der Nationsdaten, Sammelpunkt,
      Bau-Prüfung) und im Browser: Flagge im Editor gebaut und nach Reload wieder da; Radialmenü auf eigenem,
      fremdem Gebiet und Wasser; Hotkeys mit grünem und rotem Ghost; alle fünf Cursor-Zustände; Bodenangriff-
      und Raketenalarm mit Kamera-Sprung; zwei Tabs mit verschiedenen Nationen und gleichem Zustands-Hash.

Bekannte Grenzen nach Phase 4:

- KI-Nationen haben weder Flagge noch Doktrin; sie behalten ihr Symbol.
- Front-Leuchten und Kampfzahlen gibt es nur für Fronten, an denen der Spieler beteiligt ist.
- Das Radialmenü erklärt seine Knöpfe beim Überfahren mit der Maus; auf Touch-Geräten ist das ungetestet.
- Der Sammelpunkt ist eine reine Verteidigungshilfe; Truppen bewegen sich in diesem Spiel nicht einzeln.

### Phase 5 – Audio & Feinschliff (abgeschlossen)

- [x] **Sound-Effekte über die Web Audio API** (`src/ui/sound.ts`): 14 synthetisierte Effekte ohne Audiodateien
      – Befehle, Bauen, Angriff, Explosion, Atomschlag, Abfangen, Landung, Alarm, Angebot, Sieg, Niederlage.
      Ereignisse im Bild sind laut, außerhalb leise; Lautstärke-Regler im HUD, `M` schaltet stumm.
- [x] **Performance-Optimierung**, gemessen auf der größten Karte (Asien, 1,18 Mio. Zellen, spätes Spiel mit
      über 600 Gebäuden): Overlay 9,2 → 1,3–2,0 ms pro Frame (Sprites statt Text, Projektion per Arithmetik,
      Punkte statt Abzeichen bei weitem Zoom); Territorium 11,1 → 5,7 ms pro Tick, früh im Spiel 1,4 ms (nur das
      geänderte Rechteck wird neu gemalt); Rangliste nur noch zweimal pro Sekunde.
- [x] **UI/UX-Polishing:** Hilfe-Dialog (`H`, beim ersten Spiel automatisch), Spielende-Dialog mit Bilanz,
      Schwierigkeitsgrade, Ladebalken, Spielzeit im HUD, ruhige Warnungen bei `prefers-reduced-motion`,
      schmaleres HUD auf kleinen Bildschirmen.
- [x] **Schwierigkeit** (`DIFFICULTY` in `src/core/game.ts`, Teil der Simulation, der Host gibt sie vor):
      Leicht – KI wächst mit 70 %, 120 s Schonfrist; Normal – 100 %, 45 s; Schwer – 125 %, keine Schonfrist
      (seit Phase 9: 60 / 85 / 110 %).
      In der Schonfrist wählt die KI keinen Spieler als Beute, wehrt sich aber, wenn sie angegriffen wird.
- [x] **Finales GitHub-Pages-Deployment** mit `README.md`, Seitenbeschreibung und Theme-Farbe.
- [x] Geprüft mit 76 Vitest-Tests und im Browser: Effekte werden bei Bau, Befehl, Explosion und Niederlage
      ausgelöst, Stummschaltung bleibt gespeichert, Hilfe und Spielende-Dialog erscheinen, zwei Tabs bleiben auch
      auf „Schwer“ synchron.

Bekannte Grenzen nach Phase 5:

- Ob die Effekte gut klingen, hat niemand gehört: geprüft ist nur, dass sie ausgelöst werden.
- 60 FPS auf echter Grafikhardware sind nicht gemessen; die Zahlen oben sind Rechenzeit im Hauptthread.
- Touch-Bedienung ist ungetestet.
- Das Balancing jenseits der drei Schwierigkeitsgrade ist nicht durch Spieltests abgestimmt.

### Phase 6 – UX-Overhaul: Maus-Steuerung, Start-Bildschirm, Tutorial, „Unmöglich“ (abgeschlossen)

- [x] **Maus-Steuerung umgedreht:** Linksklick handelt sofort, Rechtsklick öffnet das Radialmenü (Abschnitt 6).
      Truppen-Regler unten mit `Q`/`E`, `A`/`D` und Mausrad; Mitteltaste verschiebt die Karte.
- [x] **Start-Bildschirm in drei Schritten:** Nations-Kachel mit Editor-Dialog, Karten-Kacheln in drei Tabs,
      vier Schwierigkeits-Knöpfe ohne Erklärtext, großer Start-Knopf, Mehrspieler-Lobby als Dialog.
- [x] **Interaktives Tutorial** in sechs Schritten, vom Start-Bildschirm aus; beim ersten Besuch hervorgehoben.
- [x] **Schwierigkeit „Unmöglich“** (`DIFFICULTY.impossible`, `Level` in `src/core/game.ts`): keine Schonfrist,
      KI +35 % Wachstum und +40 % Gold, rüstet schon bei 60 % der sonst nötigen Fläche (`armsPct`) und schließt
      die Reihen (`coalition`): KI-Nationen nähern sich einander an, bieten dem führenden Spieler nichts mehr an,
      wählen ihn als Beute und richten Raketen, Bomber und Landungen auch ohne Krieg gegen ihn – aber nur, sobald
      er sie an Fläche überholt hat und kein Vertrag mit ihm besteht. Verträge, Bunker am Engpass und SAM-Stellungen
      bleiben damit wirksame Gegenmittel.
- [x] Geprüft mit 90 Vitest-Tests – darunter Headless-Duelle auf „Unmöglich“: wer nur expandiert, verliert;
      ein Skript mit Handel, Pakt, Bunkern am Gebirgs-Engpass, Städten, SAM und Gegenschlag gewinnt auf drei Seeds;
      niemand fällt in unter zehn Sekunden – und im Browser: neuer Start-Bildschirm, Sofort-Angriff per Linksklick,
      Radialmenü per Rechtsklick auf eigenem, fremdem Gebiet und Wasser, alle sechs Tutorial-Schritte, zwei Tabs
      auf „Unmöglich“ mit gleichem Zustands-Hash.

Bekannte Grenzen nach Phase 6:

- „Am schnellsten wachsender Spieler“ ist als „größter Spieler“ umgesetzt (kein Flächenverlauf je Fraktion).
- Die Schaffbarkeit von „Unmöglich“ ist an einem Duell-Szenario belegt, nicht an den zwölf Karten durchgespielt.
  Im Duell überrennt auch „Schwer“ einen Spieler, der nur expandiert; Verträge sind auf engem Raum der Schlüssel.
- Die Karten-Kacheln zeigen die Lage des Ausschnitts auf einem Gradnetz, kein Vorschaubild der Karte.
- Rechtsklick-Menü und Mausrad-Regler haben auf Touch-Geräten keine Entsprechung.

### Phase 7 – Ländergrenzen, Front-Glättung, Flaggen, Weltstädte, Spieltempo & Kamera (abgeschlossen)

- [x] **Front-Glättung:** Tug-of-War zwischen Angriff und Gegenangriff, Kohäsions-Regel, Enklaven-Bereinigung
      (Abschnitt 6) – kein Schachbrett-Muster mehr an umkämpften Grenzen.
- [x] **Echte Ländergrenzen:** Natural-Earth-Maske für acht Länder-/Regionskarten (`OUT_OF_BOUNDS`, dunkel
      ausgegraut), leuchtende Außengrenze und feine Ländergrenzen im Menü-Vorschau-Zoom und gedämpft im Spiel.
- [x] **Kamera & Rangliste:** `WASD`/Pfeiltasten, kein Doppelklick-Zoom; Rangliste oben rechts mit Flagge,
      Landanteil-Balken, Truppen und Gold, einklappbar, Klick fliegt zur Fraktion. `A`/`D` stellen nicht mehr den
      Truppenanteil (nur noch `Q`/`E`).
- [x] **Spieltempo:** Pause, 0.5x, 1x, 2x, 4x mit Leertaste und `+`/`-`; im Mehrspieler nur durch den Host.
- [x] **Weltstädte:** 837 echte Städte; eine `City` darauf heißt wie die Stadt und bekommt den Bonus ihrer Stufe.
- [x] **Flaggen-Bibliothek:** 101 heutige Staaten, 14 historische Reiche im Editor; KI-Nationen mit echter Flagge.
- [x] Geprüft mit 115 Vitest-Tests (Tug-of-War, Kohäsion, Enklaven, Brücken und Brückenköpfe, gesperrtes Umland,
      Stadt-Stufen 1–3, Vorlagen und Flaggen der KI, Tempo 0x bis 4x) und im Browser: WASD und Pfeiltasten,
      Doppelklick ohne Zoom; USA-Karte mit gesperrtem Kanada und Mexiko, Balkan ohne Italien, Österreich und Ukraine,
      Konturen im Menü; Klick auf „Rumänien“ in der Rangliste fliegt hin; Österreich-Ungarn und Römisches Reich im
      Editor; Stadt auf Izmir mit Bonus-Hinweis, Name auf der Karte und +45 % Wachstum; zwei Tabs: nur der Host
      pausiert, gegenseitige Angriffe ohne Schachbrett-Zellen, gleicher Zustands-Hash.

Bekannte Grenzen nach Phase 7:

- Die Natural-Earth-Grenzen (1:50m) sind gröber als die OSM-Küsten; an Grenzflüssen und Küsten kann ein Streifen von
  ein bis zwei Zellen der falschen Seite zufallen.
- Karten mit Ländermaske laden zusätzlich die Grenzdaten (rund 750 kB, einmal pro Besuch).
- Historische Flaggen sind vereinfachte, eigene Zeichnungen; für Karthago ist keine Flagge überliefert, gezeigt
  wird das Tanit-Zeichen.
- Eine Stadt erbt den Bonus nur beim Bau; wer eine bestehende Stadt erobert, übernimmt ihn mit dem Gebäude.

### Phase 8 – Gebäude-Stufen, Versorgung, Seehandel & kompaktes Menü (abgeschlossen)

- [x] **Gebäude-Stufen 1–4** (`upgrade`): mehr Wirkung und Reichweite; SAM-Stellungen brauchen 15 s Anlaufzeit und
      reichen je Stufe weiter; Raketensilos schießen so oft wie ihre Stufe und laden dann die ganze Ladung nach.
- [x] **Fabrik-Versorgung:** Gebäude im Umkreis arbeiten 25 % besser und laden schneller nach; goldene Linien auf der Karte.
- [x] **Seehandel:** Häfen schicken Handelsschiffe von selbst (öfter und mehr je Stufe); Kriegsschiffe kapern feindliche
      Handelsschiffe mit Ladung und ruhen danach 10 s; Kriegsschiffe steigen durch versenkte Kriegsschiffe auf.
- [x] **☰-Menü** statt des großen Bedienfelds (Lautstärke, Hilfe, Export, Startmenü).
- [x] Geprüft mit 124 Vitest-Tests (Ausbaukosten und -grenze, Wirkung je Stufe, Anlaufzeit, Abfangradius Stufe 1 vs. 4,
      Silo-Magazin, Versorgung und kürzeres Nachladen, Handelsfahrten je Hafenstufe, Kapern mit Ruhezeit,
      Kriegsschiff-Stufen; der Skript-Spieler auf „Unmöglich“ gewinnt weiter, nun mit Ausbau) und im Browser:
      ☰-Menü öffnet und schließt, Stadt per `1` + Klick und SAM per Rechtsklick ausgebaut, Ausbau-Vorschau,
      Anlaufzeit-Bogen, zweiter Raketenstart abgelehnt („lädt nach“), Versorgungslinien, Handelsschiff Türkei → Ungarn,
      KI-Kriegsschiffe der Stufe 2 im laufenden Spiel.

Bekannte Grenzen nach Phase 8:

- Handel braucht einen Seeweg; Meerengen, über die eine Straße führt (Bosporus), sind im Gitter Land.
- Ein erobertes Gebäude behält seine Stufe; ein erobertes Silo bringt seine volle Ladung mit.
- Das Balancing der Stufen ist nicht durch Spieltests abgestimmt: KI-Nationen bauen ihre Gebäude ausdauernd aus,
  ein Gewinner kann so schneller davonziehen.

### Phase 9 – Balance, Brückenköpfe, Grafik, Alarme, Angebote, Flaggen & verlässlicher Mehrspieler (abgeschlossen)

- [x] **Langsamere Ausdehnung:** freies Land kostet 10 Truppen je Zelle mehr und die volle Eroberungszeit – nach zwei
      Minuten hält man rund ein Sechstel der früheren Fläche.
- [x] **Fairere KI:** Gebäude-Wachstumsbonus gedeckelt bei +75 % (vorher +150 %; Ungarn stand bei +117 %),
      KI baut erst mit dem dreifachen Preis aus, KI-Wachstum Leicht/Normal/Schwer 60/85/110 % (Unmöglich 135 %).
      Auf „Normal“ liegen Spieler und KI bei gleicher Spielweise jetzt gleichauf statt 1:1,6.
- [x] **Brückenköpfe** halten 30 s (+200 % Verteidigung im Umkreis 6); Landungen auf Vertragspartner werden abgebrochen.
- [x] **Grafik:** Vektor-Icons für alle Gebäude und Einheiten, Stufen-Ring und -Schild, größere Einheiten.
- [x] **Alarme** mit Countdown, Grafik und Mannstärke; roter Ring und „Mann · s“ am anfliegenden Gegner.
- [x] **Angebote** als große Karten mit Annehmen/Ablehnen und Restzeit.
- [x] **Historische Flaggen** von Wikimedia Commons.
- [x] **Mehrspieler:** Relay-Server (Cloudflare Worker) mit P2P-Rückfall, Trystero mit 10 statt 5 Relays.
- [x] Geprüft mit 130 Vitest-Tests (u. a. Brückenkopf, abgebrochene Landung, Schwierigkeit gegen den Spieler gemessen,
      Skript-Spieler gewinnt auf Normal und Schwer, hält auf Unmöglich durch, Flaggendateien) und im Browser: Relay
      lokal (`wrangler dev`) mit zwei getrennten Browser-Kontexten – Lobby, 2-MB-Nachricht in Stücken, Spielstart,
      gleicher Zustands-Hash; dasselbe über echtes P2P (Beitritt in 1,2 s); Icons, Stufen-Schilde,
      Landungs-Alarm „35 s · LANDUNG von ALBANIEN · 8.000 Mann“, Angebots-Karten, Ablehnen.

Bekannte Grenzen nach Phase 9:

- Der Relay-Server ist gebaut und lokal geprüft, aber noch nicht veröffentlicht: dafür braucht es ein Cloudflare-Token
  im Repository (README). Bis dahin läuft der Mehrspieler über P2P.
- „Unmöglich“ ist im Duell-Test nur noch durchzuhalten, nicht mehr zu gewinnen: Seit freies Land teurer ist, zahlt
  sich der Wachstumsvorsprung der KI über die längere Ausbreitungsphase stärker aus.
- Österreich-Ungarn und Makedonien kamen wegen Wikimedia-Drosselung (HTTP 429) noch nicht herunter und nutzen die
  eigenen Zeichnungen, bis die Dateien in `src/assets/flags/` liegen.

### Version 1.0 – Konten, Freunde, Rangliste, Raum-Code & Releases (abgeschlossen)

- [x] **Konten über Supabase:** Google-Anmeldung; Nation, Einstellungen und eigene Karten im Konto; Statistik je Spieler,
      Rangliste mit Punkten nach Schwierigkeit, Freunde per Code mit „Beitreten“ in ihren Raum.
- [x] **Lobby:** Text je nach Verbindung (Server oder P2P), Raum-Code groß, Beitritt per Code oder Link.
- [x] **Versionen:** `package.json` ist die Quelle, die Version steht im Startmenü (`__APP_VERSION__`), `CHANGELOG.md`
      je Version; `.github/workflows/release.yml` erzeugt das GitHub-Release mit dem Abschnitt aus dem Changelog – per Tag
      `vX.Y.Z` oder von Hand (*Run workflow* mit Version und Commit; der Tag entsteht dann auf GitHub, weil diese
      Umgebung keine Tags pushen darf). Die Phasen 1–9 sind als `v0.1.0`–`v0.9.0` nachgetragen.
- [x] Geprüft mit 132 Vitest-Tests (u. a. `parseRoom`) und im Browser: abgemeldet (Konto-Dialog, Weiterleitung zu
      Google über Supabase mit PKCE), angemeldet gegen eine nachgestellte Supabase-API (Profil, Nation, Schwierigkeit,
      Karte und Lautstärke aus dem Konto; Statistik, Rangliste, Freundesliste, Anfrage annehmen; Einstellungen und
      neue eigene Karte werden geschrieben), Beitritt per Link im Code-Feld, Fehlermeldung bei ungültigem Code.

Bekannte Grenzen nach Version 1.0:

- Gegen das echte Supabase-Projekt ist nur der Build geprüft; die Tabellen entstehen erst mit `supabase/schema.sql`.
- Statistiken meldet der Browser selbst; wer will, kann sie fälschen (kein Server rechnet das Spiel nach).
- Der Raum eines Freundes ist ein Herzschlag-Wert, kein Live-Status: bis zu 3 Minuten nach dem Verlassen steht er noch da.

### Version 1.1 – Svelte-UI, Karten-Umrisse, Gegnerzahl, Flaggen-Designer, Angebote am Rand (abgeschlossen)

- [x] **Svelte 5** für Startmenü, Nation, Lobby, Konto und Angebote; das alte Menü-HTML und ~400 Zeilen DOM-Code sind weg.
- [x] **Karten-Kacheln** mit Länder-Umrissen, Nationen, Stämmen und empfohlener Spielerzahl; **Regler für KI-Nationen und
      Stämme** (Host im Raum).
- [x] **Flaggen-Designer** in drei Ebenen mit Vorschau-Kacheln, Vorlagen-Suche, moderner Farbwahl; Flaggen überall gleich
      zugeschnitten (vorher: Bildflaggen auf der Karte verzerrt oder gar nicht gezeichnet).
- [x] **Angebote** klein am rechten Rand, Ablehnen funktioniert, „+N weitere“ statt Überdeckung.
- [x] **Anmeldung:** Rückkehr-Adresse ohne `#room=…` (der Raum wartet im `sessionStorage`).
- [x] Geprüft mit 135 Vitest-Tests (u. a. Flaggen-Ebenen, Gegnerzahl mit gesperrter Hauptstadt) und im Browser: Menü und
      Kacheln, Vorlage „Schweiz“, eigene Flagge, Regler 4/6 → Spiel mit 4 Nationen und 6 Stämmen, fünf Angebote →
      drei Karten + „+2 weitere“, Ablehnen und Annehmen; zwei Tabs: Beitritt per Code, Gast kann nichts einstellen,
      Host stellt 3/5 ein, beide Spiele mit 3/5 und gleichem Zustands-Hash; Konto-Dialog gegen nachgestellte API.

Bekannte Grenzen nach Version 1.1:

- Das Spiel-HUD (Werte, Rangliste, Alarme, Hotkey-Leiste, Tempo, Radialmenü) ist noch nicht auf Svelte umgestellt.
- Der Regler „KI-Nationen“ reicht bis zur Zahl der Hauptstädte im Pack, auch wenn einige außerhalb der Ländermaske liegen.

### Version 1.2 – Hauptmenü, Spiel-Einrichtung, Hausregeln, drei Raketen, verbranntes Land, neue Karten (abgeschlossen)

- [x] **Oberfläche:** Titelbildschirm und Einrichtung in vier Schritten statt eines Startformulars; Material Symbols und
      eigene Rang-Abzeichen statt Emojis; Oswald für Überschriften.
- [x] **Hausregeln:** Startgold, Einkommen, Wachstum, Gebäude und Waffen ausschaltbar (`Rules`).
- [x] **Gebäude:** etwa 2,5-mal teurer und stärker, mindestens 5 Zellen auseinander, größer auf der Karte; das Silo kostet
      weniger als die SAM-Stellung.
- [x] **Raketen:** Rakete (billig, kleiner Radius, wird immer abgefangen), Wasserstoffbombe (Radius 9, reißt eine Batterie
      mit, nur 35 % Abfangchance), MIRV (10 Sprengköpfe über die ganze Zielfraktion, jeder einzeln abfangbar). Getroffenes
      Land wird freies, verbranntes Land und sieht so aus, bis es jemand wieder einnimmt; Getroffene verlieren Truppen.
- [x] **Karte:** keine Linien quer über die Welt (Datumsgrenze), kein dunkles Rechteck mehr: Land außerhalb wird entlang der
      echten Umrisse gleichmäßig abgedunkelt; zehn neue Regionen.
- [x] **Flaggen:** alle historischen SVGs von Wikimedia Commons auf 3:2 gebracht (vom Liek her beschnitten bzw. ganz auf
      Grund), elf neue historische Staaten (u. a. Habsburg, Russisches Kaiserreich, Qing, Japanisches Kaiserreich).
- [x] **Releases:** `.github/releases.tsv` listet jede Version mit Commit; der Workflow mit Version `all` legt fehlende an.
- [x] Geprüft mit 139 Vitest-Tests (u. a. Wasserstoffbombe über 20 Seeds gegen eine Batterie, MIRV-Streuung, Hausregeln,
      verbranntes Land, Flaggendateien 3:2) und im Browser: Titelbildschirm, alle vier Einrichtungs-Schritte, Spiel mit
      +3000 Startgold, 200 % Einkommen und ausgeschaltetem MIRV, Afrika-Karte, abgedunkeltes Umland ohne Rechteck.

Bekannte Grenzen nach Version 1.2:

- Releases, die die Claude-App per Workflow anstößt, bekommen von GitHub keine Schreibrechte (403); den Workflow „Release“
  startet deshalb der Besitzer selbst (einmal mit `all`).
- Das Spiel-HUD ist weiter DOM-Code in `main.ts`; die Svelte-Umstellung betrifft Menüs und Dialoge.
- Teile einer Karte jenseits ihres Ausschnitts (z. B. Russland östlich der Europa-Karte) enden an einer geraden Kante.

### Version 1.3 – Neue Welten: Mars, Mond, Karten-Editor, Landungen, Inseln, Seekrieg, Wiedereinstieg (abgeschlossen)

- [x] **Landungen** von See und aus der Luft halten (`smooth()` überspringt Brückenköpfe); drei Regressionstests.
- [x] **Einstellungen:** Gegnerzahl gespeichert, „Zurücksetzen“, Gäste sehen die Werte des Hosts (`settings`-Nachricht),
      Profil-Abgleich; Versorgungslinien „Alle/Nur eigene/Aus“ mit Kontur, Richtungspfeilen und Hover.
- [x] **Mars und Mond** prozedural (`planets.ts`) mit Wasser, eigene Paletten und Geländenamen (`themes.ts`).
- [x] **Karten-Editor:** Pinsel, Füllen, Spawns, Prüfung (Landmassen, Mini-Inseln), Vorlagen, Export als Maske.
- [x] **Inseln:** freie Inseln ab 4 Zellen bekommen Stämme, Mini-Inseln bleiben beim Rastern erhalten, Klicks rasten auf
      das nächste Land, abgewehrte Landungen melden Angriff gegen Verteidigung.
- [x] **Seekrieg:** 8er-Nachbarschaft für Seewege, Küstensuche, Vorschau (`planLaunch`) mit Route und Landering,
      Rückruf (`recall`), Küstenbatterie im Bunker (Reichweite 7, alle 10 Ticks), Reparatur im Hafen, Treffer und
      Versenkung mit Effekt und Ton; Hotkeys `T` (Transport) und `K` (Kriegsschiff).
- [x] **Nationen:** 14 antike Reiche, 26 Fantasy-Nationen, Doktrinen Luftmacht, Raketen, Handel.
- [x] **Netz und Leistung:** Wiedereinstieg über das Relay (siehe Abschnitt 8), Textur-Uploads gedrosselt (~80 ms), HUD
      ~5/s, „Leistungsanzeige“ im ☰-Menü.
- [x] Geprüft mit 201 Vitest-Tests und im Browser: zwei Tabs über `?net=local` (Balkan, 3/5 Gegner) mit gleichem Hash
      bei Tick 77; Mars allein mit Spawn, Leistungsanzeige (60 FPS, Sim 0,3–0,4 ms), 0 Konsolenfehler. Der
      Wiedereinstieg wurde gegen ein lokales Relay (`wrangler dev`) geprüft: 5 s offline, danach gleicher Hash; Reload
      und Rückkehr in den Raum.

Bekannte Grenzen nach Version 1.3:

- Beim Reload hing der Relay-Beitritt in 2 von 5 lokalen Läufen 30–40 s und fiel auf P2P zurück; Ursache unklar.
- KI-Fraktionen haben weiterhin keine Doktrin.
- Leistung nur unter SwiftShader (ohne GPU) gemessen; Touch mit zwei Fingern im Editor ungeprüft.
- Das neue Relay muss neu ausgerollt werden; das alte bleibt kompatibel, kann aber keinen Wiedereinstieg.

### Version 1.4 – Flüssige Eroberung, ruhigeres HUD, Bahnlinien, echte Flaggen (abgeschlossen)

- [x] **Eroberung:** `TerritoryPainter` merkt sich, was er zeigt (`shown`), und deckt die Wechsel eines Ticks in
      zufälliger Reihenfolge über ~90 ms auf (`advance()` je Frame, je Zelle samt vier Nachbarn neu gezeichnet).
      Ein neuer Tick zeigt zuerst den Rest. Textur-Upload höchstens alle 33 ms. Rein Darstellung, `src/core` unberührt.
- [x] **Angebote** unter der Rangliste (`--rank-bottom` per `ResizeObserver`), 320 px, beschriftete Knöpfe; Handy: eines.
- [x] **HUD:** Angriffsregler in der Hotbar, kleinere Kacheln, Rangliste mit fünf Plätzen plus alle Menschen.
- [x] **Versorgung als Bahn** (`drawSupplyLines`): Schotterbett, Holzschwellen, zwei Schienen zwischen den Plaketten,
      Züge alle 6–12 s je Linie (Zeit und Hash der Endpunkte, höchstens 40 je Frame).
- [x] **Truppentransporter** als Frachter (Rumpf, Luken, Brücke, Schornstein).
- [x] **Langsamere Flieger und Raketen:** Bomber/Fallschirmjäger 1,2, Rakete 3, Wasserstoffbombe/MIRV/Sprengkopf 2.
      Eine Batterie (Radius 18, Nachladen 80 Ticks) schießt pro Überflug weiter genau einmal.
- [x] **Nur echte Flaggen:** `flagUrl` kennt nur Dateien (`src/assets/flags/*.{svg,webp,png}`) und `flag-icons`;
      der Designer zeigt nur Vorlagen mit Bild. Fehlende Flaggen: `docs/konzept-flaggen.md`.
- [x] Geprüft mit 203 Vitest-Tests und im Browser (Balkan): Fabrik mit fünf versorgten Städten – Gleise und fahrende
      Züge sichtbar, Hover hebt die Linien hervor; fünf Transporter gestartet, Schiff in Fahrt fotografiert; Angebote bei
      1280, 1920 und 390 px ohne Überdeckung (390 px noch mit drei Karten), Annehmen und Ablehnen geklickt; 0 Konsolenfehler.

Bekannte Grenzen nach Version 1.4:

- Ob die Eroberung flüssig wirkt, ist nur am Zeitverhalten geprüft, nicht mit eigenen Augen (Headless ohne GPU);
  FPS-Messungen unter SwiftShader schwanken zu stark für einen Vergleich. Bei Rucklern `UPLOAD_MS` in `main.ts` auf 50.
- Antike Staaten und Mars-/Mond-Kolonien haben bis zu ihren Flaggendateien keine Vorlage im Designer.
- „Ein Angebot auf dem Handy“ (unter 600 px) ist nicht im Bild geprüft.

### Version 1.5 – Kartenränder, Länder-, Reichs- und Stadtkarten (abgeschlossen)

- [x] **Umriss nur der Karte:** `borderLines` liefert `pack` (Außenlinie des eigenen Landes, per `clipLine` auf die
      Box geschnitten) und neu `edge` (Box-Kanten über eigenem Land, `edgeRuns` mit 512 Proben je Kante und
      Gerade-Ungerade-Test `insideOf`, der Ringe über der Datumsgrenze auch bei lng+360 prüft). Box-Karten zählen alles
      Land als eigenes. `silhouette` gibt dieselben Kanten als `cut` für die Kachel.
- [x] **Meer nie abgedunkelt:** über der Abdunklung (`outside`) liegt eine Kopie der Wasserfläche der Basiskarte
      (`outside-water`); Reihenfolge outside, outside-water, borders-all, -glow, -pack, -edge. Linien je Karten-Id gecacht.
- [x] **Historische Gebiete:** `MapPackDefinition.area` nennt eine Polygondatei in `src/assets/regions/` (statt
      `countries`; nur Erde). Maske: alles gesperrt außer dem Gebiet; `outsideArea`: Welt mit dem Gebiet als Löchern
      (Gegen-Windung). Die AWMC-Stücke sind vorab vereinigt, vereinfacht (0,04°) und nochmals vereinigt – überlappende
      Teilstücke ergaben sonst dunkle Keile in der Abdunklung. `terrain.ancient` lässt Autobahnen und Bahnen weg.
- [x] **Neue Karten:** Schweiz, Österreich, Deutschland, Frankreich; Sowjetunion (15 Staaten), Britisches Weltreich
      (Welt-Box, ~60 Staaten), Römisches Reich (`area: 'rome-117'`); Wien und New York als Box-Karten bei Zoom 10–16.
      Reiter „Historische Reiche“ und „Städte“ im Spiel-Setup.
- [x] Geprüft mit 212 Vitest-Tests und im Browser: Menü Europa (Umriss endet bei 45° O, gestrichelte Kante durch
      Russland), Rom, Sowjetunion, Britisches Weltreich, Schweiz, Wien und New York gestartet – jede Nation und jeder
      Elite-Stamm auf seinem Platz, Rom ohne Autobahn/Bahn, 0 Konsolenfehler.

Bekannte Grenzen nach Version 1.5:

- ~~Europa schneidet Russland bei 45° O~~ – in 1.6 bis zum Ural erweitert.
- Mehrspieler mit den neuen Karten nicht eigens geprüft (das Gelände kommt wie bisher vom Host).
- Spielerzahl-Empfehlung und Balance der Stadt- und Reichskarten nicht durch echte Partien abgestimmt.

### Version 1.6 – Abdeckung, sechs Reiche, acht Städte (abgeschlossen)

- [x] **Abdeckungstest** (`src/osm/countries.test.ts`): für jede Karte mit `countries` darf kein Mitgliedsland mehr als
      0,5 % seiner Fläche (oder ein Stück über 0,5 Grad²) außerhalb der Box haben. Flächen auf der Kugel (Schnürsenkel
      über lng und sin(lat)), Ringe über der Datumsgrenze vorher entfaltet. Bewusste Ausnahmen stehen in
      `OUTSIDE_EXCEPTIONS` (Svalbard, Übersee-Frankreich, Arktis-Inseln, Chukotka …); eine Ausnahme, die nicht mehr
      greift, lässt den Test ebenfalls scheitern.
- [x] **Boxen erweitert:** USA [-179.5, 18.5, -66, 71.6] bei 1280 Zellen (Alaska, Hawaii), Europa bis 60° O bei 1024,
      Iberien mit Kanaren, Italien mit Lampedusa, Südamerika mit Galápagos, Südasien, Balkan mit Moldau.
- [x] **Startpunkte auf eigenem Land:** Test über alle `countries`-Karten. Gemeinsame Kataloge setzen Nationen außerhalb
      der Mitgliedsländer; `SPAWN_FIXES` in `presets.ts` entfernt bzw. verschiebt sie je Karte (rund 60 Fälle).
- [x] **Reichsgrenzen aus Natural Earth Admin-1:** `scripts/build-regions.mjs <ne_admin1.geojson> [id…]` setzt Reiche aus
      Verwaltungseinheiten zusammen (ISO-Codes, Länder, Schwerpunktregeln), vereinigt mit `polygon-clipping`, vereinfacht
      (Douglas-Peucker, Toleranz steigt bis die Datei < 60 KB ist) und vereinigt erneut; geprüft auf 0 Kantenkreuzungen.
      Ergebnis: `austria-hungary-1914`, `german-reich-1942`, `ottoman-1683`, `japan-1942`, `qing-1820`, `mongol-1279`.
- [x] **Sechs Reichs-Presets** mit `area` (Box = Ausdehnung + 0,5°); Osmanen, Qing, Mongolen `ancient`. Test: jeder
      Startpunkt jeder `area`-Karte liegt im Gebiet.
- [x] **Acht Städte** (Box-Karten, Zoom 10–16, 512 Zellen): London, Paris, Berlin, Rom, Moskau, Istanbul, Peking, Tokio.
- [x] **Menü-Kamera:** `flyToSelected` rechnet die Breite des Setup-Panels als linken Innenabstand ein.

Bekannte Grenzen nach Version 1.6:

- Reichsgrenzen sind Näherungen aus heutigen Verwaltungsgrenzen, keine historischen Grenzlinien.
- ~~Das Mongolische Reich endet an der Datumsgrenze~~ – in 1.7 auf 141° O (Sachalin bis 145°) begrenzt.
- Mehrspieler und Balance auf den neuen Karten nicht durch echte Partien geprüft.

### Version 1.7 – Stadtgrenzen, größere Reiche, neue Regionen (abgeschlossen)

- [x] **Städte als `area`-Karten:** `build-regions.mjs` nimmt optional die US-Countys (`counties: [FIPS]`) als zweite
      Quelle; Stadt-Specs (`kind: 'city'`) mit feinerer Toleranz (ab 0,002°), Ringschwelle 1e-5 Grad² und 4 Nachkommastellen.
      Wien AT-9, Berlin DE-BE, Paris FR-75/92/93/94, London 33 Einheiten der Region Greater London, Rom IT-RM,
      Moskau RU-MOS (in Natural Earth „Moskva“; RU-MOW ist dort die Oblast), Istanbul TR-34, Peking CN-BJ,
      Tokio JP-13 nördlich 34,9° plus JP-14/11/12, New York zehn Countys. Box = Ausdehnung + 8 %, Mindestzoom so, dass
      die ganze Stadt passt.
- [x] **Regeln mit Zuschnitt:** eine Regel kann `clip` oder eine Schwerpunkt-Funktion haben, die einen Kasten liefert;
      große Einheiten (Krasnojarsk, Jakutien) werden zugeschnitten statt ganz weggelassen. Norwegen im Deutschen Reich
      ohne Spitzbergen, Frankreich/Niederlande ohne Übersee.
- [x] **Neue Regionen:** Nil-Region, Südliches Afrika, Mittelamerika & Karibik, Westafrika, Zentralasien
      (`countries`) und Kaukasus (`area`).
- [x] **Namen bis 48 Zeichen** (`MAX_NAME` in `core/nation.ts`).
- [x] **Kachel-Vorschau über der Datumsgrenze:** `silhouette` entfaltet jeden Ring und verschiebt ihn um ganze
      Umdrehungen zur Box, statt ihn in offene Teilstriche zu zerlegen (die als Streifen gefüllt wurden).

Bekannte Grenzen nach Version 1.7:

- Stadtgrenzen sind auf 0,002° vereinfacht (≈ 200 m); Startpunkte an der Küste liegen teils knapp am Rand.
- Großraum Tokio hat 44 Nationen auf 1024 Zellen; ob das zu eng ist, zeigt erst eine echte Partie.

### Version 1.8 – Ganze Welt, Flotten, flüssigeres Spiel (abgeschlossen)

- [x] **Ganze Welt:** `WORLD` = [-180, -85, 180, 85] (Web-Mercator-Grenze), Gitter 1024 × 1021, Antarktis als Eis.
      MapLibre `renderWorldCopies: false`; auf Karten über 359° Länge ist der Mindestzoom so, dass die Welt die
      Bildschirmbreite füllt.
- [x] **Truppen-Skalierung:** Landkapazität linear bis zum Knie R = max(60 000, Kapazität aller Landzellen / 25),
      darüber `2·√(cap·R) − R` (`Game.landCapacity`, nur `Math.sqrt`). Stadt +25 000 Kapazität. Truppen über der
      Obergrenze schmelzen um 1 % des Überschusses je Tick (`OVERFLOW_DECAY`), statt sich nach Feldzügen zu stapeln.
- [x] **Kriegsschiffe:** feindlich ist jedes Schiff ohne Bündnis, Pakt oder Handelsvertrag; Handelsschiffe werden
      gekapert, Kriegs- und Transportschiffe versenkt. `Unit.centre` (Patrouillenzentrum), `idleUntil`, `hunt`:
      Patrouille im Radius 20, Jagd im Radius 14 bis 30 Zellen vom Zentrum. Befehl `moveWarship` (Schiff anklicken,
      dann Wasser). `recall` legt das Schiff ohne Patrouille in den Hafen.
- [x] **KI-Marine** (`navy()` in `ai.ts`): ohne Landziel baut die KI einen Hafen und landet auf freiem Land oder beim
      schwächsten erreichbaren Nicht-Verbündeten (höchstens 2 Transporte, ab 30 % der Obergrenze, 35 % der Truppen);
      mit Landziel nur gelegentlich gegen den Kriegsgegner. Kriegsschiffe auch im Frieden (½ je Hafen, max. 3).
- [x] **Flüssiger:** Ticks aus `requestAnimationFrame` (Worker-Uhr nur im Hintergrund-Tab); `Lockstep.alpha`
      interpoliert alle Einheiten zwischen zwei Ticks; eroberte Zellen werden gleichmäßig über die echte Tick-Dauer
      (`TICK_MS / Tempo`) eingeblendet, ohne Sofort-Schub; Textur-Upload in jedem Bild mit Änderungen.
- [x] **HUD:** Dock unten mittig mit Gold (+/s), Truppen (aktuell / max, Änderung/s, Füllbalken), Landanteil,
      Angriffsregler und größeren Bau-Kacheln; restliches HUD per `--ui`-Zoom ca. 22 % größer.
- [x] **„Zum Hauptmenü“:** warf einen Fehler am entfernten `#offers`-Element und führt jetzt zum Startbildschirm
      (im Mehrspieler-Raum zurück in den Raum).

### Version 1.9 – Spielmodi, weiche Gebiete, Generalstabskarte, Rückzug (abgeschlossen)

- [x] **Neuer Look** über Tokens und `basemap.ts`; Titelbildschirm neu aufgebaut.
- [x] **Rückzug, Prognose, Übersicht der Angriffe**; `Game.growthOf()` liefert das reine Truppenwachstum für das HUD und
      wird von `step()` selbst benutzt.
- [x] **KI-Ausgaben** (`develop()` in `ai.ts`): ab `BIG_NATION` = 1400 Zellen kommt zuerst je ein Gebäude jeder Art, die der
      Nation noch fehlt; sonst gilt die Reihenfolge von `NATION_WISHES`. „Billigstes zuerst“ halbierte die Städte und
      machte „Unmöglich“ zu schwach (`impossible.test.ts`).
- [x] **Handy:** Quellenangabe eingeklappt, Uhr und Rangliste beginnen unter Tempo-Leiste und Alarmen (`--top`).
- [x] **Spielmodi** (`Rules.mode`: `ffa`, `teams`, `capitals`, `timed`, `provinces`; dazu `teams`, `victoryPct`, `minutes`).
      `normalizeRules()` füllt alte Regeln auf (ffa, 80 %). Das Ergebnis `Game.result` (`winners`, `reason`) entscheidet
      der Kern einmal pro Sekunde in `step()`; die UI liest es nur. Teams: `Faction.team`, fest verbündet
      (`Diplomacy.teamUp`). Hauptstadt: `Faction.capital`, +100 % Verteidigung im Radius 3, Fall annektiert das Reich
      (Ereignis `capital`).
- [x] **Provinzen** (`src/core/provinces.ts`): Provinzen aus einem gejitterten Saat-Raster (ca. Landzellen/3000, 16–64)
      und einer Flutung über Land; kleine Provinzen werden verschmolzen, kleine Inseln bleiben frei. Seit 1.17 nur noch ohne Teilung. Seeverbindungen bis
      10 Wasserzellen. Großregionen per Farthest-Point (Bonus: siehe 1.17). Befehle `place`, `strike` (Würfel 3 gegen 2,
      Gleichstand für den Verteidiger), `shift`; Verstärkung alle `Rules.roundSeconds` (üblich 30 s). Zellbefehle sind in diesem Modus
      `disabled`. Darstellung in `src/render/modes.ts` (Grenzen als Path2D, Truppen-Plaketten, Kronen).
- [x] **Weiche Gebiete** (`src/render/territory-layer.ts`): MapLibre-Custom-Layer (WebGL2). Der Shader wählt je Pixel die
      Farbe mit dem größten bilinearen Gewicht der vier Nachbarzellen, glättet die Kante per `fwidth` und zeichnet einen
      Umriss, wo der Besitzer wechselt. Hochgeladen wird nur das geänderte Rechteck (`texSubImage2D`). Ohne WebGL2 oder mit
      `osm-front:raster-territory` = 1 gilt die alte Raster-Ebene.
- [x] **Rangliste** mit „Alle anzeigen“ (`osm-front:rank-all`); **Antarktis-Nationen** auf der Weltkarte (`SpawnPoint.flag`).

### Version 1.10 – Provinzen als eigenes Spiel, echte Größen, MIRV, Flaggen (abgeschlossen)

- [x] **Welt (echte Größen)** (`WorldEqualArea`, Thema `atlas`): Das Raster liegt auf der flächentreuen Equal-Earth-Projektion
      (`src/core/maps/equal-earth.ts`: `toAtlas`, `fromAtlas`, `atlasLine`), 1200 × 584 Zellen. Das Gelände ist eine Maske
      (`scripts/build-atlas-mask.mjs`), der Boden kommt aus den mitgelieferten Länder-Umrissen (`src/render/atlas.ts`),
      nicht aus den OSM-Kacheln.
- [x] **Provinzen als eigenes Spiel:** `ui.game` (`main` | `provinces`) schaltet Setup, Karte, Schwierigkeit und Siegziel um
      (`currentMapId`, `currentDifficulty`, `currentRules`); gespeichert unter `osm-front:provinces`. Gäste erkennen das Spiel
      am `mode` der Host-Regeln. Der Kern kennt weiterhin nur `Rules.mode`.
- [x] **MIRV** trennt sich im Flug (`MIRV_SPLIT` = 0,6); Anzahl nach Größe des Ziels (`mirvWarheads`). Eine Salve ist beim
      Opfer ein einziger Alarm. Behoben: Die KI-Bedingung war nie erfüllbar, die KI schoss nie einen MIRV.
- [x] **Flaggen:** Kategorie `region` (Ids `r-…`), alle Staaten, mehr historische Nationen. `SAME_FLAG` ordnet Nationen eine
      vorhandene Flagge zu (England, Schottland …). Quellen und Lizenzen in `docs/flaggen-quellen.md`. Eine Nation ohne
      Bilddatei bleibt verborgen; Datei `src/assets/flags/<id>.webp` ablegen genügt.
- [x] **Startnation Schweiz**; die unveränderte alte Standardnation wird umgestellt (`isOldDefault`). KI-Nationen mit dem Namen
      eines Mitspielers entfallen vor dem Start. Gleiche Farbe im Raum: Farbe und Nummer weichen aus („Schweiz 2“).
- [x] **Menükarte** bleibt auf der Welt (`transformConstrain`), gerechnet für den Bereich neben dem Menü. Die Antarktis wird
      samt Schelfeis bis 60° Süd abgedunkelt.
- [x] Geprüft: 262 Vitest-Tests; im Browser Startmenü am Südrand, Flaggen- und Doktrin-Dialog, Provinzen, die neue Welt, eine
      Salve mit 24 Sprengköpfen auf den Spieler und zwei Tabs (gleicher Spielstand).

### Version 1.11 – Ganze Kontinente, Kolonialreiche, Startplanung (abgeschlossen)

- [x] **`countries` und `area` zusammen:** Das eigene Land eines Packs ist die Vereinigung beider (`landOf`, `ownLand` in
      `src/osm/countries.ts`). So hat Europa Russland bis zum Ural (`area: 'russia-europe'`), Asien den Rest.
- [x] **Drin oder draußen:** `countryMask` entscheidet jede Zelle nach dem nächsten Umriss (`spread`, Test in
      `src/osm/mask.test.ts`). `dimLand` zeichnet daraus mit den echten Grenzen das abgedunkelte Land, `aroundBox` den Rest der Welt.
- [x] **Startstärke:** `SpawnPoint.strength` (1–4) vervielfacht Startfläche, Truppen und Gold und gibt 20 % mehr
      Wachstum je Punkt über 1. Gemessen auf der Karte „Deutsches Reich 1942“ mit 6 Seeds: nach 3 Minuten immer Platz 1–3
      (ohne den Wachstumsbonus Platz 3–6), nach 6 Minuten offen.
- [x] **Startmarken** (`src/render/starts.ts`): Nationen und echte Städte als MapLibre-Ebenen mit Kollisionsprüfung, im Setup
      aus dem Pack, in der Startphase aus dem Spiel. Seit 1.12.1 nennt die Karte nur Hauptstädte, ab Zoom 3 und leise; andere Städte
      sind nur in der Startphase zu sehen, als Punkte. `markBasemap` blendet so lange die Ortsnamen der Grundkarte und die Ländernamen
      der markierten Nationen aus; `paintLabels` ist die einzige Stelle, die diese Deckkraft setzt.
- [x] **Zoom-Grenze:** `limitZoom` setzt sie je Karte und Fenstergröße; `transformConstrain` ersetzt die eingebaute Grenze
      von MapLibre und muss sie deshalb selbst einhalten (`onWorld`).
- [x] **Firefox-Flaggen:** SVGs nur mit `viewBox` bekommen vor dem Zeichnen eine feste Größe (`drawable` in `src/render/flag.ts`).
- [x] **Regionen:** `scripts/build-regions.mjs <ne_admin1.geojson> [<ne_counties.geojson>] [<ne_rivers.geojson>] [id…]`
      schneidet jetzt auch entlang von Polygonen und Flüssen (Front Ende 1942, Nordgrenze der Mongolen) und behält Enklaven ab 0,5 Quadratgrad.

### Version 1.12 – Friedliche Stämme, flüssige Front, Provinzen als Brettspiel (abgeschlossen)

Entwurf und Plan: `docs/superpowers/specs/2026-12-30-staemme-eroberung-brettspiel-design.md` und der gleichnamige Plan.

- [x] **Friedliche Stämme:** fünfmal so viele Zufallsstämme je Karte (`TRIBE_FACTOR` in `presets.ts`, höchstens 300), 5 % Elite.
      Beute und Fall einer Fraktion laufen über `Game.conquer()` (auch wenn `smooth()` die letzte Tasche schluckt) und melden
      das Ereignis `conquest` (`owner`, `loser`, `gold`). Gemessen auf Europa ohne Mitspieler: von 218 Stämmen leben nach
      2,5 Minuten 207, nach 5 Minuten 86, nach 7,5 Minuten 5.
- [x] **Gleitende Front** (`territory.ts`, `territory-layer.ts`): Jede Zelle merkt sich, was sie vor dem letzten Wechsel zeigte und
      wann er war (`prevBytes`, `prevOwners`, `born`). Der Shader mischt alte und neue Farbe über 2,5 Ticks (60–600 ms) und lässt
      frisches Land 600 ms leuchten; bei `prefers-reduced-motion` entfällt beides. Die Vollzeichnung alle 10 s verwirft die
      Warteschlange nicht mehr. Behoben: dünne Linien im Gebiet durch Ableitungen nach einem frühen `return` im Shader.
- [x] **Flüssige Front im Kern** (`Game.advance`, `enqueue`, `collapsing`): Zu teure Felder kommen nach 5 Ticks wieder dran, statt den
      Angriff zu beenden; er endet, wenn kein Feld der Front mehr bezahlbar ist. Gegen Fraktionen beginnt die Front gestaffelt im
      nächsten Tick. Zusammenbruch: unter 25 % der früheren Größe (`Faction.peak`, −0,5 % je Sekunde) und schwächer als der
      Angreifer hält nichts mehr auf, Verteidiger zählen halb (`cost(cell, target, force)`). Freies Land kostet gleich viel Zeit.
      Gemessen (930 Felder, passiver Gegner, 3 Seeds, Test in `front.test.ts`), vorher → nachher:
      Übermacht 1,5: 235–239 → 159–163 Ticks, leere Ticks 37–39 % → 3–4 %, längste Pause 10 → 2 Ticks, letztes Viertel 39 % → 17 % der Zeit;
      Übermacht 4: 100–103 → 89–90 Ticks.
- [x] **Rückmeldung bei Eroberungen** (`main.ts` `celebrate()`, `overlay.ts` `addGold()`, Ton `conquer`): nur eigene Eroberungen melden sich,
      mit Meldung („Stamm X erobert · +N Gold“, binnen 1 s zusammengefasst), aufsteigendem Goldbetrag und Ton. Der Betrag ist aus der
      Größe bei Angriffsbeginn geschätzt; kämpft ein Dritter mit, steht dort nur die Prämie. Stämme stehen nicht in der Rangliste
      (Elite-Stämme nur ausgeklappt), friedliche auch nicht unter „Krieg“; sie sind erdfarben und erst ab 70 px beschriftet.
- [x] **Zwei Spiele, zwei Eingänge:** Startmenü mit zwei Kacheln, eigenes Setup für Provinzen. Behoben: Fehler in `limitZoom`,
      wenn das Fenster im Menü schmaler wurde als das Panel.
- [x] **Provinzen als Brettspiel:** `territory.ts` `printBoard()` druckt das Brett auf Papier, jede Großregion in ihrer Farbe
      (`regionColor`); Basiskarte und Ländergrenzen sind aus. Eine eroberte Provinz färbt sich von ihrer Mitte aus um
      (`INK_MS` = 350). Figur je Truppenzahl (`pieceFor`): ab 5 Reiter, ab 10 Kanone, sonst Infanterie; unter 84 px Breite nur die Zahl.
      Der Kern meldet jeden Wurf (`GameEvent.rolls`, `against`), `DiceTray.svelte` zeigt höchstens drei davon à `THROW_MS` = 430
      (`shownThrows`), Ton und Schriftzug kommen nach dem letzten Wurf. `reinforcement(g, id)` liefert Regel und Anzeige dieselbe Zahl.
      Eigenes HUD: Reserve mit Rundenbalken, Provinzen und Ziel, Tafel der Großregionen, Rangliste nach Provinzen, eigene Hilfe.
      Markup nur für ein Spiel trägt `.only-board` bzw. `.only-campaign`. Auf dem Handy starten Rangliste und Regionen eingeklappt.
- [x] Geprüft: 298 Vitest-Tests; im Browser Europa mit 229 Stämmen, ein Stamm mit 59 Feldern erobert (40 Gold Prämie);
      Provinzen auf Europa, Welt und Mars, Angriff und Verteidigung, Sieg und Niederlage, 375 px Breite, reduzierte Bewegung,
      danach ein Feldzug ohne Reste vom Brett; je Spiel zwei Tabs mit gleichem Spielstand, 0 Konsolenfehler.
      Nicht geprüft: das Brett über die alte Raster-Ebene (`osm-front:raster-territory`), echte Handys.

### Version 1.12.1 – Klare Spielwahl, ruhige Karte (abgeschlossen)

- [x] **Spielwahl:** Auswählen und Einrichten sind getrennt, Kachel und Kopf der Vorbereitung sehen gleich aus.
- [x] **Karte springt nicht:** Die Drift-Animation im Setup ist weg (sie begann mit Skalierung 1,06 und 73 px Versatz). Gemessen: Wien
      liegt im Startmenü, in beiden Vorbereitungen und nach dem Zurückgehen auf demselben Pixel; nach 2000 → 1184 px Fensterbreite
      liegt Europa bei x = 600–1089 statt 439–1242 (frei sind 520–1184).
- [x] **Nur Hauptstädte**, siehe Startmarken (1.11).
- [x] Geprüft: 300 Vitest-Tests; im Browser Startmenü und beide Vorbereitungen bei 1600 und 375 px, Balkan, Schweiz, Römisches Reich,
      Startwahl und laufendes Spiel auf Europa, Sicht des Gasts; je Spiel zwei Tabs mit gleichem Spielstand, 0 Konsolenfehler.

### Version 1.13 – Fatale MIRV, Siegesbildschirm, klare Fronten (abgeschlossen)

- [x] **Frontlinien** (`territory-layer.ts`): im Shader entlang der geglätteten Grenze statt als Kästchen im Overlay; eigene
      Angriffe golden, Angriffe auf den Spieler rot (`u_war`, `painter.setFronts`). Zeichenreihenfolge: Abzeichen, Namen und Truppen,
      Kampf-Schilder. Namen, die einen anderen verdecken würden, entfallen (`labels.ts`).
- [x] **Leistung:** nur geänderte 32×32-Kacheln der Textur, zwischengespeicherte Symbole und Schriftzüge, Abzeichen schrumpfen beim
      Herauszoomen zu Punkten, Rangliste nur bei Änderung. Kern: Straßenanschluss der Fabriken höchstens einmal je Sekunde gesucht
      (nach Eroberungen bis 1 s verspätet), Seesuche der KI ohne Wiederholung. Gemessen mit Kamerafahrt, 1920×1080, CPU 4× gebremst,
      alt → neu: Europa Tick 1200 5,8 → 16,7 Bilder/s, Tick 6000 22 → 41; Welt 7,7 → 13,7 und 31 → 39. Ungebremst Welt 59 Bilder/s.
- [x] **Kamera:** im Spiel darf jeder Kartenrand bis 40 % ins Bild rücken (`onWorld`, `EDGE`); der weiteste Zoom zeigt die ganze Karte
      samt Platz für das HUD. Der helle Kartenumriss blendet nah heran aus, weil er gröber als die Küste ist.
- [x] **Provinzen verbunden** (`provinces.ts` `groupIslets`, `joinPieces`): jedes Inselchen gehört zu einer Provinz, Inselgruppen bilden
      eine, und Seewege verbinden alle Teile. Auf zwölf Karten im Browser geprüft: jede Provinz erreichbar, keine grauen Felder.
- [x] **Regeln:** MIRV, Verkaufen, Hafen mit Anlaufzeit, Schiffe 0,25/0,3/0,2 (vorher 0,5/0,5/0,4), Handelsfahrt 40 + 1 je Zelle
      (vorher 20 + 0,5). Echte Städte liegen mindestens 9 Zellen auseinander, 40 bis 160 je Karte. Die KI geht nur mit jeder vierten
      Entscheidung gegen friedliche Stämme, verkauft Überzähliges und baut weniger Städte.
- [x] **Klänge:** 31 Dateien (445 KB) für 23 Effekte, gerendert mit Python in Blender; Varianten, Stereo-Lage, Lautheit angeglichen.
- [x] Geprüft: 336 Vitest-Tests; im Browser Sieg und Niederlage bei 1400, 2560 und 375 px, beide Tutorials (Feldzug bis zur
      Diplomatie), Verkauf von Hafen und Kriegsschiff, MIRV von der Vorschau bis zum Einschlag, Landung auf einer Insel mit 82 Feldern (alle
      gefallen), Kuba, Kartenränder der Welt, Ranglisten-Klick auf 5 Felder; je Spiel zwei Tabs mit gleichem Spielstand über Bau,
      MIRV, Verkauf, Ende und Neustart, 0 Konsolenfehler. Nicht geprüft: Klang mit dem Ohr, echte Handys, Raster-Ebene ohne WebGL2
      (dort ohne Frontlinien).

### Version 1.19 – Musik, schwächere MIRV, Schiffe auf Streife (abgeschlossen)

- [x] **Musik** (`sound.ts`): vier Stücke, mit Blender-Python selbst erzeugt (`render-music.py`, je 75 bis 81 s, rund 750 kB, erst beim Abspielen
      geladen). Ein `<audio>`-Element hängt am Bus der Effekte; 8 bis 20 s Ruhe zwischen zwei Stücken, still im Hintergrund-Tab und bei 0 %.
      `osm-front:music`, `osm-front:track`; mit Konto in `settings` (`volume`, `music`, `track`), auch für Gäste eines Raums.
- [x] **Weniger Lärm:** höchstens drei Kampfgeräusche in 2,5 s (`crowded`), längere Abstände (`GAPS`), stärkere Abnutzung (`worn`, bis ein Viertel),
      mehr Varianten. Fremdes außerhalb des Bilds ist still, im Bild halb so laut (`hearEvents`).
- [x] **Tiefe:** Wer ein größeres Reich angreift, zahlt je Zelle 20 % mehr für jedes Mal, das es größer ist, höchstens 60 %
      (`DEPTH_DEFENSE_PCT`). Die Angriffsvorschau rechnet das mit.
- [x] **Schiffe und Flüge** (`overlay.ts`, `flightPoint`): Schiffe gleiten zwischen den Schritten auf gerundeten Wegen, Flüge beschreiben einen Bogen
      (`BOW` = 18 % der Strecke). Die Simulation rechnet mit demselben Bogen, die Abwehr sieht also, was man sieht.
- [x] **Diplomatie-Fenster** (`DiplomacyDialog.svelte`, Taste `B`): Pakt, Bündnis, Handel, Geschenk je Nation; golden ist, was sie sofort annimmt.
- [x] **Weltkarte:** `WORLD` = [-180, -74, 180, 85], Gitter 1024 × 830; die Antarktis ist noch 11 % des Landes. Sechs Nationen im Norden (`NORTH`),
      friedliche Stämme in leeren Gegenden bis dreimal so groß (`WIDE`). Brett der Welt neu: 51 Provinzen, 8 Großregionen.
- [x] **Farben:** Auf Bildschirmen mit großem Farbraum deutete Chrome die Flächen als sRGB; `main.ts` setzt `drawingBufferColorSpace` auf `display-p3`.
- [x] Geprüft: 712 Vitest-Tests; im Browser Musik, Wechsel, Stumm und Neuladen, Ton-Einstellungen auf einem zweiten Gerät gegen eine nachgestellte API,
      Diplomatie, Weltkarte und Britisches Weltreich, 1280 und 375 px; Feldzug mit zwei Tabs über den echten Relay-Server, Provinzen mit zwei Tabs, je mit
      gleichem Spielstand; Firefox und Chrome; 0 Konsolenfehler. Nicht geprüft: Klänge und Musik mit dem Ohr, echte Handys, ein echtes angemeldetes Konto.

### Version 1.18 – Ziehen, Abholen, Willkommenstruhe (abgeschlossen)

- [x] **Ziehen** (`main.ts`, Regeln in `ui/board.ts` `draggable`, `dropOrder`, `stepAmount`): aus Reserve oder Provinz; auf eigenen Provinzen mit
      mindestens zwei Truppen bewegt Ziehen also Truppen statt der Karte (Karte: daneben ziehen, Mitteltaste, WASD). Echtzeit verschiebt zwischen allen
      eigenen Provinzen, klassisch nur über zusammenhängendes Land.
- [x] **Würfel** (`provinces.ts`): Gleichstand geht ab doppelter Stärke an den Angreifer; nach einem Drittel Verlust bricht der Angriff ab. Mehrere
      Schlachten zugleich sind erlaubt und im Gleichlauf geprüft.
- [x] **Bretter** ohne Inselchen, Tümpel und arktische Sackgassen (`core/setup.ts`, `scripts/build-boards.mjs`), mehr Seewege. Mittlere Dauer in KI-Spielen:
      Europa 9 Minuten, USA 16, Welt 7, Schweiz 19, Deutschland 9, Italien 7.
- [x] **Flüsse** (`rasterize.ts`, `osm/terrain.ts`): bleiben nur als zusammenhängendes Wasser, einzelne Flecken werden Land.
- [x] **Klänge:** größere Abstände, und was sich in 30 s wiederholt, wird bis auf ein Drittel leiser (`worn`). Neu: `reward`, `invite`.
- [x] **Mehrspieler** (`transport.ts`): Der Relay-Server wird bei einem Fehler noch einmal versucht. Gelingt es nicht, heißt der Raum `p2p-…`, damit alle
      Spieler dasselbe Netz benutzen. Anlass: 1.1.1.1 beantwortete Anfragen nach der workers.dev-Adresse in 33 bis 67 % der Fälle mit SERVFAIL.
- [x] **Abholen, Aufgaben im Spiel, Willkommenstruhe, Freunde live** wie unter „Konten“ beschrieben.
- [x] Geprüft: 703 Vitest-Tests; die Datenbank auf einem lokalen PostgreSQL 14, zweimal vom Stand 1.17 aus; im Browser Truhe, Abholen, Meldung im Spiel,
      Schlussbildschirm, Anfrage und Einladung gegen eine nachgestellte API, 1400 und 375 px; Ziehen in Echtzeit, bei Pause und in allen drei Schritten eines
      klassischen Zugs; je Spiel zwei Tabs über den echten Relay-Server mit gleichem Spielstand; Firefox; 0 Konsolenfehler. Nicht geprüft: echte Handys, ein
      echtes angemeldetes Konto, die Klänge mit dem Ohr.

### Version 1.17 – Provinzen nach echten Grenzen (abgeschlossen)

- [x] **Teilung** (`MapPackDefinition.division`, `core/maps/division.ts`): je Karte ein Gitter mit der Provinz jeder Zelle, dazu Namen,
      Großregionen und feste Seewege (`sea`). 32 Karten haben eine (`src/assets/boards/*.json`, erzeugt von `scripts/build-boards.mjs` aus
      Natural Earth admin-1, geladen bei Bedarf von `osm/places.ts` `loadDivision`). Der Host schickt sie im Pack mit. `decodeDivision`
      prüft sie; eine ungültige lehnt jeder Mitspieler gleich ab, und es gilt die erzeugte Teilung. Diese haben auch historische Karten,
      Städte, Planeten, die Antarktis und eigene Karten.
- [x] **Bonus** für alle Bretter: `max(1, floor((Provinzen + Grenzprovinzen + 1) / 3))`. Eine Großregion liegt auf der Landmasse, auf der der
      größte Teil ihrer Provinzen liegt.
- [x] **Ausgewogenheit**, nur KI, sechs Herrscher: Welt (20 Spiele) Siege Ozeanien 5, Nordamerika 4, Südamerika 4, Europa 4, Antarktis 3; Schweiz (40)
      im Mittel 16 statt 21 Minuten, Führungswechsel 6,7 statt 6,0. Regionen in einer Ecke bleiben im Vorteil: Alaska 7 von 16, Sizilien 8 von 16,
      Westösterreich 10 von 20.
- [x] **Infobox** (`#tile`, `renderTile`): in Provinzen immer drei Zeilen, ohne Provinz unter dem Zeiger ein Platzhalter; `#next` hat feste Höhe.
- [x] **Großregionen** (`renderRegions`): Bonus-Feld, Balken mit einem Feld je Provinz, Stand in Worten; eigene oben, ganze golden.
- [x] **Tasten** (`ui/keys.ts`, `KeyBindings.svelte`, `osm-front:keys`): je Aktion eine Taste, gespeichert nur die Abweichung. `actionOf(e)` sagt, was eine
      Taste bedeutet, `bind` tauscht bei Doppelbelegung. Wo eine Taste genannt wird, steht `data-key="<Aktion>"`, in Tutorial-Texten `{Aktion}`.
      Pfeiltasten und `Esc` sind fest. Der Karten-Editor hat eigene, feste Tasten.

- [x] Geprüft: 673 Vitest-Tests; im Browser Europa, Schweiz und Deutschland, sechs Zeigerpositionen ohne Verschiebung (1400×900, 1280×720, 375 px),
      Umlegen, Tauschen, Zurücksetzen und Neuladen der Tasten; Firefox; je Spiel zwei Tabs (deutsch und englisch) mit gleichem Spielstand,
      0 Konsolenfehler. Nicht geprüft: echte Handys.

### Version 1.16 – Gold, Aufgaben, Englisch und Farbsehen (abgeschlossen)

- [x] **Farbsehen** (`render/vision.ts`, `osm-front:vision`, `<html data-vision>`): `assignColors` (`territory.ts`) wählt Farben, die auch im
      simulierten Sehen Abstand zu anderen Nationen und zum Land (`LAND`) haben; `vision.test.ts` prüft die Abstände. Nur Anzeige, nichts im Hash.
- [x] **Englisch** (`src/i18n/`): `i18n.test.ts` verlangt für jeden Text in `t()` und jeden Namen eine Übersetzung mit denselben Platzhaltern.
      `CHANGELOG.en.md` braucht je Version denselben Aufbau wie `CHANGELOG.md` (`changelog.test.ts`).
- [x] **Aufgaben, Belohnung der Woche, Regale, Flaggenplätze** wie unter „Konten“ beschrieben; eigene Dialoge `QuestsDialog`,
      `AchievementsDialog`, `ShopDialog`, `FlagSlots`, `Settings`.
- [x] **Startseite** (`TitleScreen.svelte`): Titelgrafik aus Blender (`title`), Konto oben rechts, Mehrspieler als Dialog (`R`). Die Karte mit
      Nation oder Herrscher hat in beiden Spielen dieselben Maße.
- [x] **Namen** bis 42 Zeichen (`MAX_NAME`); `healName` ergänzt Namen, die frühere Versionen abgeschnitten haben.
- [x] **Balance der Doktrinen:** 526 Spiele mit je acht gleichen KI-Nationen (Insel 200×120, 4 Minuten). Siege: Handel 16 %, Raketen 14 %, Industrie 14 %,
      Luft 12 %, See 12 %, Festung 11 %, Expansion 10 %, keine 10 %; Zufall wären 12,5 %, Streuung ±1,4.

- [x] Geprüft: 626 Vitest-Tests; das Datenbank-Skript auf dem Stand von 1.15 und zweimal hintereinander (lokale Postgres 14); im Browser beide Spiele
      deutsch und englisch, Konto, Shop, Aufgaben und die Datenbank von 1.15 gegen eine nachgestellte API, 1440, 1280 und 375 px; Protanopie mit der
      Simulation von Chromium; Firefox; ein deutscher und ein englischer Spieler im selben Raum mit gleichem Spielstand, 0 Konsolenfehler.
      Nicht geprüft: das echte Supabase-Projekt mit dem neuen Skript, echte Handys.

### Version 1.15 – Erfolge, Münzen, Shop und Geschichte (abgeschlossen)

- [x] **Startfehler** (1.15.2, Skript in `index.html`, läuft vor dem Spiel): jeder Fehler vor dem Menü zeigt `#start-error`, bei fehlendem WebGL 2
      mit Anleitung. Gesperrter `localStorage`/`sessionStorage` wird für den Besuch ersetzt. Geprüft in Firefox 162 (`start.test.ts` prüft die Logik).
- [x] **Konto** in Reitern (`AccountDialog`, `AccountProfile`, `AccountAchievements`, `AccountFriends`, `AccountShop`, `AccountBoard`), Münzen,
      Erfolge, Shop und Einladungen wie oben unter „Konten“ beschrieben; `reportGame` (`store.svelte.ts`) meldet das Spielende.
- [x] **Spielwechsel** (`main.ts` `flyToSelected`): gleiche Karte → Kamera bleibt; andere Karte → seit 1.15.1 bleibt ihr letztes Bild
      stehen (`#map-still`, `body.map-cut`), die Karte zieht darunter um und wird übergeblendet, sobald ihre Kacheln da sind (spätestens nach 2,5 s).
- [x] **Vorschau der Provinzen** (`preview.ts`, `modes.ts` `inkBoard`): größere Fläche (bis 4096 px), gerundete Ecken und die Linien des Bretts.
- [x] **Karten** `AchaemenidEmpire` und `MauryaEmpire`; `MapPackDefinition.year`, `YEARS` in `nation-presets.ts`, Filter in `ui/years.ts` und
      `YearFilter.svelte`. `flagFor(name, year)` gibt vor 1700 keine heutige Flagge.
- [x] **54 Flaggen** (31 gezeichnet, 20 von Commons, 3 aus `flag-icons`); fünf große SVG-Dateien sind jetzt WebP (1,2 MB → 0,1 MB).
- [x] **Historischer Hinweis** (`HistoricNotice.svelte`): an der Flagge des Deutschen Reichs, an der Karte 1942 und auf der Startseite.

- [x] Geprüft: 395 Vitest-Tests; Datenbank-Skript zweimal auf einer leeren und einer bestehenden Postgres-14-Datenbank; im Browser Konto,
      Shop, Einladung, Siegesbildschirm und die Datenbank von vorher gegen eine nachgestellte API, 1440 px und 375 px; Achämeniden-Karte und
      Provinzen mit zwei Tabs und gleichem Spielstand, 0 Konsolenfehler. Nicht geprüft: das echte Supabase-Projekt mit dem neuen Skript,
      Firefox, echte Handys.

### Version 1.14 – Provinzen: Herrscher, Züge, echte Namen (abgeschlossen)

- [x] **Namen** (`core/maps/names.ts` `nameBoard`, `src/assets/places.json` aus `scripts/build-places.mjs`): Eine Provinz heißt nach ihrem
      größten Ort, sonst nach dem Verwaltungsgebiet, sonst nach einem Nachbarn mit Himmelsrichtung. Eine Großregion heißt nach dem Land
      (ab 55 % ihrer Fläche), bei mehreren je Land nach dem führenden Teil, über Grenzen hinweg nach `areas` („Skandinavien“). Mars und
      Mond haben eine eigene Liste von IAU-Namen, erfundene Welten erfundene Namen. Namen sind nur Anzeige: Sie hängen nicht am
      Zufall des Spiels, stehen nicht im Hash und dürfen nach dem Start eintreffen (`nameProvinces`, `osm/places.ts` lädt bei Bedarf).
- [x] **Züge** (`Rules.turns`, `turnSeconds`; `provinces.ts` `TurnState`, `stepTurns`, `proceed`): reihum setzen, angreifen, einmal
      verschieben (durch zusammenhängendes eigenes Land, `reachable`); die Verschiebung beendet den Zug. Die KI handelt alle
      `AI_STEP_TICKS` = 5 sichtbar, höchstens 40 Aktionen je Zug. Der erste Zug beginnt, sobald ein Mensch auf dem Brett ist.
- [x] **Genaue Truppenzahl:** `strike` und `shift` tragen `amount` statt `percent`.
- [x] **Herrscher** (`core/rulers.ts`): 20 historische Personen mit Farbe und Wesen (`TEMPERS`: Angriffslust und verlangte
      Übermacht). `Rules.rulers` sind die Plätze der KI, ein leerer Platz wird gelost; `seatRulers` verteilt sie weit auseinander und
      lässt ein Drittel der Provinzen frei. Menschen heißen nach ihrem Herrscher, die Doktrin wirkt hier nicht, und eine KI mit
      gleichem Namen oder gleicher Farbe macht Platz (`giveWay`).
- [x] **Bedienung (`ui/board.ts`, ohne DOM):** `boardClick` sagt, was ein Klick bedeutet, `main.ts` führt es aus. Eine eigene Provinz wird
      immer gewählt, ein zweiter Klick setzt; ein fremdes Ziel wählt notfalls selbst den stärksten Nachbarn, der zweite Klick greift an.
      `amountOf` rechnet 1/Hälfte/Alle/Zahl um (`osm-front:amount`), `strikeOdds` die Siegchance, `regionStatus` den Stand einer Region.
- [x] **Großregionen:** ein Feld je Provinz in der Farbe des Besitzers, auf dem Brett ein Farbband innen an der Grenze jeder Region
      und ihr Name beim Herauszoomen (`modes.ts`, Teil des gespeicherten Drucks).
- [x] **Regeln des Bretts:** `roundSeconds` (10–120), `startTroops` (3–20), `garrison` (`weak`, `normal`, `strong`).
- [x] **Hash:** Truppen, Reserven und der laufende Zug zählen in Provinzen mit; vorher fiel dort nur ein falscher Besitzer auf.

- [x] Geprüft: 382 Vitest-Tests; im Browser das Provinzen-Tutorial ganz durch, je ein klassischer Zug auf 1600×900, 1280×800 und 375 px,
      Pause, Sieg, Namen auf 18 Karten; Feldzug, Echtzeit und klassisch mit zwei Tabs und gleichem Spielstand, 0 Konsolenfehler.
      Europa bei 4-fach gebremster CPU beim Verschieben und Zoomen 118 Bilder/s. Nicht geprüft: Firefox, echte Handys.

### Version 1.13.1 – Provinzen läuft flüssig (abgeschlossen)

- [x] **Druck des Bretts** (`modes.ts` `drawPrint`): Küsten, Grenzen, Seewege und Insel-Linien liegen auf einer eigenen Fläche, 256 px
      größer als das Fenster, und werden nur noch kopiert. Neu gezeichnet wird bei Stillstand nach einem Zoom, ab Faktor 0,75/1,35 und
      wenn der Ausschnitt den Rand verlässt; beim Zoomen sind die Linien also kurz weich. Truppenzahlen haben ganze Schriftgrößen
      (sonst rastert der Browser alle Ziffern in jedem Bild neu).
- [x] **Brett einmal je Gelände** (`provinces.ts` `buildBoard`, `boards`): Alles, was nur vom Gelände abhängt, liegt in einer `WeakMap`
      je Gelände-Array; jede Partie bekommt eigene `Province`- und `Region`-Objekte, Namen und Garnisonen. `cellProvince`, `cells`,
      `neighbors` und `sea` sind geteilt und dürfen nicht verändert werden. `Islands` und `seaMap` entstehen in Provinzen nicht
      (`game.islands` ist dort null). Prüfsummen der Bretter von sechs Karten vorher und nachher gleich.
- [x] **Insel-Linien** (`ties.ts` `islandTies`): jedes Teil einer Provinz ist mit dem nächsten größeren Teil verbunden, gezeichnet ab
      5 Zellen Abstand.
- [x] Gemessen (Europa, 1920×1080), vorher → nachher: ohne beschleunigte 2D-Fläche im Stand 41 → 143 Bilder/s; CPU 4× gebremst,
      Verschieben mit Zoomen 33 → 110 (Welt 50 → 97); längste Blockade beim Öffnen der Vorbereitung 766 → 308 ms, beim Start 515 → 166 ms.
- [x] Geprüft: 338 Vitest-Tests; im Browser Europa, Welt, Schweiz und Balkan, Setzen und Angreifen, zweite Partie auf demselben Brett,
      375 px Breite mit dreifacher Pixeldichte; je Spiel zwei Tabs mit gleichem Spielstand, 0 Konsolenfehler. Nicht geprüft: Firefox,
      echte Handys.

Bekannte Grenzen: siehe `docs/TODO.md`.

## Welten (Themes): eine neue Welt hinzufügen

Eine Welt ohne Erde ist Daten plus ein Generator, kein neuer Engine-Code.
1. **Look:** in `src/render/themes.ts` einen Eintrag in `THEMES` anlegen (und `MapTheme` in `core/maps/types.ts` erweitern): deutsches Label, Weltraumfarbe, Palette mit 9 Farben und 9 deutsche Geländenamen, jeweils in der Reihenfolge der `Terrain`-Ids. Die Palette färbt den Boden (`paintGround`), die Namen erscheinen im Hover.
2. **Gelände (optional):** ein Generator in `src/core/maps/planets.ts`, eine reine Funktion `(Art, Breite, Höhe, Seed) -> Uint8Array` ohne Math.random und ohne Trigonometrie. Anschluss über `TerrainSource { type: 'planet' }` und den Zweig in `loadTerrain` (`src/osm/terrain.ts`). Ohne Generator geht auch `mask` (PNG).
3. **Preset:** in `presets.ts` ein `MapPackDefinition` mit `theme`, `terrain`, `FANTASY_BBOX` und Spawns (siehe `planetPreset`). Keine `countries`: `validateMapPack` lehnt sie bei Nicht-Erde-Themen ab.
Der Host sendet das Gitter separat; `theme` bleibt im Pack der Startnachricht erhalten. `main.ts` (`applyTheme`) blendet für Nicht-Erde-Themen Basiskarte und Grenzen aus und legt den Boden unter die Territorien.
