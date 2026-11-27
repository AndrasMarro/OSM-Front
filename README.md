# OSM-Front

Echtzeit-Strategie auf echten OpenStreetMap-Daten: Du gründest eine Nation, flutest Zelle für Zelle über echtes
Gelände, baust Städte, Häfen und Raketensilos, schließt Bündnisse – allein gegen die KI oder mit Freunden
direkt von Browser zu Browser, ohne Server.

**Spielen:** <https://andrasmarro.github.io/OSM-Front/>

## Was drin ist

- **Zwölf Karten** von der Welt bis zum Balkan, dazu eigene Karten für jeden Ausschnitt der Erde.
  Gelände kommt aus OSM: Wasser, Städte, Wälder, Gebirge, Autobahnen, Schienen, Eis.
- **Eigene Nation:** Name, Herrscher, Farben, Flagge aus dem Baukasten und eine Doktrin mit kleinem Bonus.
- **Gegner:** KI-Nationen, die Wirtschaft, Marine, Luftwaffe und Raketen einsetzen und verhandeln; dazu
  Stämme und einzelne starke Elite-Stämme. Vier Schwierigkeitsgrade von „Leicht“ bis „Unmöglich“.
- **Sieben Gebäude, acht Einheiten:** Stadt, Fabrik, Bunker, Hafen, Fliegerhorst, Raketensilo, SAM-Stellung;
  Transporter, Kriegs- und Handelsschiffe, Jäger, Bomber, Fallschirmjäger, Raketen, Atomraketen.
- **Diplomatie:** Nichtangriffspakt, Bündnis, Handel, Hilfslieferungen, Embargo – auch mit Stämmen.
- **Gebäude-Stufen:** Ausbau bis Stufe 4, Fabriken versorgen ihr Umland, Silos mit Magazin, SAM mit Anlaufzeit.
- **Seehandel:** Häfen schicken Handelsschiffe von selbst; Kriegsschiffe kapern sie und steigen im Gefecht auf.
- **Echte Grenzen und Städte:** Länderkarten enden an den echten Staatsgrenzen; eine Stadt auf einer echten
  Metropole übernimmt deren Namen und Bonus.
- **Flaggen-Bibliothek:** über hundert heutige Staaten und historische Reiche als Vorlage für die eigene Nation.
- **Tutorial:** ein geführtes erstes Spiel in sechs Schritten, direkt vom Startbildschirm.
- **Mehrspieler:** „Raum erstellen“, Link verschicken, losspielen – über einen kleinen Relay-Server (Cloudflare
  Worker), wenn einer eingerichtet ist, sonst Peer-to-Peer über WebRTC.

## Steuerung

| Eingabe | Wirkung |
| --- | --- |
| Linksklick | Startgebiet wählen; danach Sofort-Angriff auf angrenzendes freies Land oder eine Nachbarfraktion |
| Rechtsklick | Radialmenü am Mauszeiger: bauen, Schiffe, Luftwaffe, Raketen, Diplomatie |
| Regler unten, `Q`/`E`, Umschalt + Mausrad | Truppenanteil für Angriffe |
| `W` `A` `S` `D`, Pfeiltasten | Kamera verschieben |
| Leertaste, `+`/`-` | Pause, Spieltempo 0.5x bis 4x (im Mehrspieler der Host) |
| Ziehen (links oder Mitteltaste) | Karte verschieben |
| `1`–`7` | Gebäude wählen – die Vorschau zeigt Reichweite und ob der Platz taugt; Linksklick baut, auf ein eigenes Gebäude derselben Art baut er es aus |
| `8`, `9` | Bomber und Rakete zielen; Linksklick feuert |
| `Esc`, Rechtsklick | Bau- oder Zielmodus verlassen, Menü schließen |
| `M`, `H` | Ton aus/an, Hilfe |

Gewonnen hat, wer 80 % der Landfläche hält oder als Letzter übrig ist.

## Architektur

Drei Bausteine, alle im Gratis-Tarif:

| Baustein | Aufgabe | Stand |
| --- | --- | --- |
| **GitHub Pages** | liefert das Spiel aus (statische Dateien aus `dist/`) | läuft |
| **Cloudflare Worker + Durable Objects** (`relay/`) | je Spielraum ein Objekt, das die Nachrichten der Spieler weiterreicht | gebaut, wartet auf das Token (unten) |
| **Supabase** | Google-Login, Profile, Statistiken, Rangliste, eigene Karten | geplant |

```mermaid
flowchart LR
  subgraph Browser["Browser jedes Spielers"]
    UI["Oberfläche<br/>MapLibre + Canvas"]
    Core["Simulation src/core/<br/>deterministisch"]
    UI <--> Core
  end
  Pages["GitHub Pages<br/>HTML, JS, Flaggen"]
  Tiles["OpenFreeMap<br/>OSM-Kacheln"]
  subgraph CF["Cloudflare"]
    Worker["Worker /room/&lt;id&gt;"]
    Room["Durable Object<br/>ein Raum"]
    Worker --> Room
  end
  subgraph SB["Supabase (geplant)"]
    Auth["Auth<br/>Google-Login"]
    DB[("Postgres<br/>Profile, Statistiken")]
  end
  Nostr["Nostr-Relays<br/>Rückfall: P2P"]

  Pages -- "lädt einmal" --> Browser
  Tiles -- "Terrain beim Host" --> Browser
  Browser <-- "WebSocket: Kommandos und Turns" --> Worker
  Browser -. "nur ohne Server: WebRTC" .- Nostr
  Browser -- "Login" --> Auth
  Auth -- "JWT" --> Browser
  Browser -- "JWT beim Beitritt" --> Worker
  Browser <--> DB
```

### Wie ein Mehrspieler-Spiel abläuft

Alle Browser rechnen **dasselbe** Spiel (Lockstep). Über das Netz gehen nur Befehle, nie der Spielstand: ein Angriff
ist ein paar Byte JSON, egal wie groß die Karte ist. Der Host ordnet alle Befehle in nummerierte *Turns* und
schickt sie an alle; jeder führt sie in derselben Reihenfolge aus. Ein Zustands-Hash alle 50 Ticks prüft, dass alle
noch gleich rechnen.

```mermaid
sequenceDiagram
  autonumber
  actor A as Spielerin A (Host)
  participant R as Cloudflare-Raum
  actor B as Spieler B
  A->>R: WebSocket /room/xyz öffnen
  R-->>A: welcome (du bist allein)
  B->>R: WebSocket /room/xyz öffnen
  R-->>A: join B
  B->>R: hello (Name, Flagge, Nation)
  R->>A: hello von B
  A->>R: start: Karte, Seed, Terrain-Grid (in 600-kB-Stücken)
  R->>B: start
  loop 10 Ticks pro Sekunde
    B->>R: Kommando "greife Ungarn mit 40 % an"
    R->>A: Kommando von B
    A->>R: Turn 812: Kommandos + Ticks (+ Hash alle 50 Ticks)
    R->>B: Turn 812
    Note over A,B: beide rechnen Turn 812 identisch
  end
```

Der Raum auf Cloudflare kennt keine Spielregeln; er reicht nur weiter. Ist er nicht erreichbar, verbindet sich
das Spiel per WebRTC direkt zwischen den Browsern (Vermittlung über Nostr-Relays).

### Zielbild mit Login (geplant)

```mermaid
sequenceDiagram
  autonumber
  actor S as Spieler
  participant G as Google
  participant SB as Supabase Auth
  participant R as Cloudflare-Raum
  participant DB as Supabase DB
  S->>SB: "Mit Google anmelden"
  SB->>G: OAuth
  G-->>SB: bestätigt
  SB-->>S: JWT (signiert)
  S->>R: Raum betreten + JWT
  R->>R: Signatur prüfen → Spieler-ID sicher
  R-->>S: willkommen
  Note over R: Raum ordnet die Turns selbst:<br/>Host darf gehen, Wiedereinstieg über das Turn-Log
  R->>DB: Spielende: Ergebnis speichern
```

Geplante nächste Schritte: der Cloudflare-Raum übernimmt die Rolle des Hosts (Spiel läuft weiter, wenn der Host
geht; Wiedereinstieg durch Abspielen des Turn-Logs), danach Google-Login und Profile über Supabase.

### Kosten (Gratis-Tarife, Stand 2026 – vor einer Entscheidung auf den Preisseiten prüfen)

- **GitHub Pages:** gratis für öffentliche Repositories.
- **Cloudflare Workers + Durable Objects:** rund 100 000 Anfragen pro Tag; eingehende WebSocket-Nachrichten zählen
  20:1. Reicht für einige Dutzend Partie-Stunden am Tag. Danach 5 $/Monat.
- **Supabase:** zwei aktive Gratis-Projekte je Organisation, 50 000 Login-Nutzer pro Monat, 500 MB Datenbank. Ein
  Gratis-Projekt pausiert nach rund einer Woche ohne Zugriff (ein Klick weckt es wieder). Danach 25 $/Monat.
- Supabase *Realtime* ist für die Turns selbst ungeeignet: 10 Nachrichten pro Sekunde und Spieler sprengen das
  Gratis-Kontingent nach wenigen Dutzend Partien im Monat.

## Installation

### 1. Spiel auf GitHub Pages

Läuft von selbst: jeder Push auf `main` wird getestet, gebaut und veröffentlicht (Workflow *„Deploy to GitHub
Pages“*). Einmalig unter *Settings → Pages* als Quelle **GitHub Actions** wählen.

### 2. Mehrspieler-Server auf Cloudflare

1. Kostenloses Konto auf [dash.cloudflare.com](https://dash.cloudflare.com) anlegen.
2. Unter *My Profile → API Tokens → Create Token* die Vorlage **„Edit Cloudflare Workers“** wählen und das Token
   kopieren.
3. Im GitHub-Repository unter *Settings → Secrets and variables → Actions → Secrets* das Secret
   `CLOUDFLARE_API_TOKEN` anlegen (bei mehreren Cloudflare-Konten zusätzlich `CLOUDFLARE_ACCOUNT_ID`).
4. Unter *Actions* den Workflow **„Deploy relay to Cloudflare“** starten (*Run workflow*). Im Log steht am Ende die
   Adresse `https://osm-front-relay.<dein-subdomain>.workers.dev`.
5. Diese Adresse unter *Secrets and variables → Actions → Variables* als `RELAY_URL` eintragen und
   **„Deploy to GitHub Pages“** neu starten.

Ab dann verbinden sich alle über den Server. In der Lobby steht „über den OSM-Front-Server“; mit `?net=p2p` in der
Adresse lässt sich P2P erzwingen, mit `?relay=<adresse>` ein anderer Server testen.

### 3. Login über Supabase (vorbereiten, Einbau folgt)

1. Auf [supabase.com](https://supabase.com) ein **neues Projekt** anlegen (eigenes Projekt neben anderen; zwei
   Gratis-Projekte sind möglich). Region in der EU wählen, z. B. Frankfurt.
2. *Authentication → Sign In / Providers → Google* einschalten. In der
   [Google Cloud Console](https://console.cloud.google.com/apis/credentials) einen OAuth-Client (Typ *Web
   application*) anlegen oder den bestehenden wiederverwenden und dort die Callback-Adresse aus Supabase
   (`https://<projekt>.supabase.co/auth/v1/callback`) als *Authorized redirect URI* eintragen. Client-ID und
   Secret zurück in Supabase einfügen.
3. *Authentication → URL Configuration:* als *Site URL* die GitHub-Pages-Adresse eintragen
   (`https://andrasmarro.github.io/OSM-Front/`), zusätzlich `http://localhost:5173` für die Entwicklung.
4. Unter *Project Settings → API* die **Project URL** und den **anon/publishable key** notieren. Beide sind
   öffentlich (sie landen im Browser) und kommen später als Repository-Variablen `SUPABASE_URL` und
   `SUPABASE_ANON_KEY` ins Repository. Den *service_role*-Key nie ins Repository oder in den Browser geben.

## Entwickeln

```bash
npm install
```

```bash
npm run dev
```

```bash
npm test
```

```bash
npm run build
```

Den Relay-Server lokal starten (für `?relay=http://localhost:8787`):

```bash
cd relay && npx wrangler dev --port 8787
```

Vite, TypeScript (strict), MapLibre GL JS, `trystero` für WebRTC, `vitest` für die Simulation. Die Spiellogik
in `src/core/` ist deterministisch und frei von DOM und Netzwerk; Architektur, Regeln und der Stand jeder
Phase stehen in [`CLAUDE.md`](CLAUDE.md). Jeder Push auf `main` wird getestet, gebaut und auf GitHub Pages
veröffentlicht.

## Daten und Dank

- Kartendaten © [OpenStreetMap](https://www.openstreetmap.org/copyright)-Mitwirkende (ODbL),
  Kacheln und Basiskarte von [OpenFreeMap](https://openfreemap.org/) im OpenMapTiles-Schema.
- Höhendaten: Terrarium-Kacheln (Mapzen / AWS Open Data).
- Historische Flaggen: [Wikimedia Commons](https://commons.wikimedia.org/wiki/Historical_flags) (gemeinfrei bzw. CC BY-SA,
  siehe die jeweilige Dateiseite); heutige Flaggen: flag-icons.
- Ländergrenzen: [Natural Earth](https://www.naturalearthdata.com/) über `world-atlas`; Städte: [GeoNames](https://www.geonames.org/) (CC BY 4.0);
  Flaggen: [flag-icons](https://github.com/lipis/flag-icons) (MIT).
- [MapLibre GL JS](https://maplibre.org/), [Trystero](https://github.com/dmotz/trystero).
