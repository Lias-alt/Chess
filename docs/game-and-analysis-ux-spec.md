# Karo – UX- und Designspezifikation: Live-Schach & Partieanalyse

> **Status**: Spezifikation / Konzept (noch **keine** Implementierung)  
> **Stand**: 2026-12-28  
> **Grundlage**: Bildschirmaufnahme `public/assets/aistudio/Video_Project_4__1__4abf1ca1.mp4` + vollständige Prüfung des Karo-Quellcodes (`src/*`, `index.html`, `docs/design-system.md`, `verification/*`)  
> **Verbindliches Barrierefreiheitsziel**: WCAG 2.2 AA gemäß `docs/design-system.md`  
> **Designprinzip**: Eigenständige Karo-Identität (`#101714` / `#19231e` / `#c8ed83` / `#d7ddc6` & `#66836b`) – keine Übernahme von Chess.com-Branding, Logos, Werbeformaten, geschützten Symbolen oder exakten Formulierungen.

---

## Wichtiger Hinweis zur Medienlage (Video 1 & Video 2)

Vor der Auswertung wurde der Medienordner geprüft (`public/assets/aistudio/`):

| Zuordnung | Datei / MD5 | Befund |
|---|---|---|
| **Video 1 – Live-Schachpartie** | `Video_Project_4__1__4abf1ca1.mp4` (`d007369349b3adee45397b98cb2be624`, ca. 2:50 Min., Hochformat Smartphone) | **Vollständig ausgewertet.** Zeigt Startseite, Spielen-Hub, Zeitauswahl, ein Werbe-Interstitial (wird bewusst **nicht** übernommen), Match-Suche, VS-Intro und eine laufende 5-Minuten-Live-Partie inkl. Zugband-Navigation (`Zurück`/`Vor`). |
| **Video 2 – Partieanalyse / Game Review** | *(identische Datei `Video_Project_4__1__4abf1ca1.mp4`)* | **Nicht separat vorhanden.** Beide Anhänge der Anfrage verweisen auf exakt dieselbe MP4-Datei. In dieser Aufnahme ist **kein** Game-Review- oder Analyse-Bildschirm enthalten (lediglich bei `00:01` auf der Startseite erscheint im Spielverlauf ein kleiner Genauigkeitswert wie `84,0`). |
| **Desktop-Aufnahme** | *(nicht enthalten)* | Beide Anhänge sind Smartphone-Aufnahmen. Desktop-Vorgaben in diesem Dokument werden daher als eigenständige, responsive Erweiterung des bestehenden Karo-Shell-Layouts (`--sidebar-width: 232px`, `main-content` max. `1500px`) spezifiziert. |

**Konsequenz**: Abschnitt 1 basiert direkt auf den konkreten Beobachtungen aus Video 1. Abschnitt 2 basiert auf dem aktuellen Karo-Analysemodul (`src/analysis-*.mjs`) und bewährten UX-Prinzipien moderner Schachanalysen – **ohne** vorzugeben, ein nicht übermitteltes Video 2 gesehen zu haben. Sobald Video 2 separat bereitgestellt wird, lässt sich Abschnitt 2 gezielt nachschärfen.

---

## 1. Analyse des Live-Spielinterfaces (Video 1: `00:00`–`02:50`)

### 1.1 Zeitlicher Ablauf und Zustandswechsel

| Zeitmarke | Ansicht / Ereignis | UX-Beobachtung | Relevanz für Karo |
|---|---|---|---|
| `00:00–00:01` | Startseite (Mobil) | Profil-Header oben; Karten für Aufgaben, empfohlenen Freund (mit Schnell-Herausfordern-Aktion), Bewertungs-Kacheln (Blitz/Bullet/Rapid), Online-Freunde (horizontal scrollbar), Spielverlauf (mit Ergebnis-Indikator und Wert), großer primärer `Spielen`-CTA über der unteren Navigationsleiste. | **Übernehmen (Prinzip)**: Klare Einstiegskarte „Spielen“, schnelle Freundes-Herausforderung, kompakte Rating-Übersicht. **Weglassen**: Rabatt-/Premium-Banner. |
| `00:02–00:03` | Spielen-Hub | Zentrierter Fokus auf einen primären Zeitkontroll-Wähler (`5 min`), großen Start-Button und klare Listenpunkte (Turniere, Gegen einen Freund, Bots, Training/Lokal über `More`). | **Übernehmen (Prinzip)**: Im Spielraum zuerst Modus + Zeitkontrolle klar bündeln, statt alle Formulare gleichzeitig auszuklappen. |
| `00:04` | Zeitauswahl-Sheet | Modale Overlay-Ansicht gruppiert in `Bullet` (`1 min`, `1+1`, `2+1`), `Blitz` (`3 min`, `3+2`, `5 min`), `Schnellschach` (`10 min`, `10+5`, `15+10`), `Täglich` (`1/3/7 Tage`) + `Mehr Bedenkzeiten`. Aktive Wahl deutlich gerahmt. | **Übernehmen**: Exakt passend zu Karos `timePresets` + `custom` in `src/local-matches.mjs` und `src/online-protocol.mjs`. |
| `00:05–00:08` | Zurück im Hub, `More` aufklappen | Sekundäre Spielmodi werden progressiv aufgedeckt, die Primäraktion bleibt ruhig oben stehen. | **Übernehmen**: Progressive Disclosure für Lokal/Daily/Turnier/Eigene Zeitkontrolle. |
| `00:09–00:24` | Vollbild-Werbeunterbrechung | Blockiert den Spielfluss um ~15 s. | **Strikt ausschließen**: Karo ist eine werbefreie, private Plattform. |
| `00:25–00:27` | Suche / Warte-Zustand | Ruhige Brett-Vorschau, klare Statusanzeige (`Suche..`), eigener Name/Rating/Zeit unten fixiert, Abbrechen-Button (`×`) unten. | **Anpassen für Karo**: Keine anonyme Matchmaking-Queue nötig – stattdessen **„Warte auf Annahme durch [Freund]“** bzw. **„Warte auf Gegner im Spielraum“** mit Abbrechen-/Zurückziehen-Button. |
| `00:28` | Spielstart / VS-Overlay | Kurze Einblendung beider Spieler (Avatar, Name, Farbe, Rating) mittig über dem Brett (~1 s), danach nahtloser Übergang in die Partie. | **Dezent übernehmen**: Kurze, nicht-blockierende Begrüßungszeile/Einblendung (≤ 900 ms, bei `reduced-motion` aus). |
| `00:29–00:38` | Erster Zug & Auto-Abbruch-Countdown | Unmittelbar über der eigenen Spielerzeile erscheint ein Timer („Automatischer Abbruch in 0:14…“). Nach Berührung von `e2` werden Zielfelder als dezente Punkte/Ringe gezeigt; nach `e2–e4` wechselt die Uhr sofort auf Schwarz. | **Wichtiges UX-Muster**: Vor dem ersten Zug eine klare Statusinfo „Warte auf ersten Zug · Abbruch möglich“ (optional serverseitig später mit Timeout). Sofortiges visuelles Feedback beim Antippen einer Figur. |
| `00:38–02:04` | Laufende Partie (Züge 1–12) | **Dauerhaft sichtbar**: Schmaler Top-Header (Marke + Verbindungsbalken-Icon), horizontales einzeiliges Zugband direkt über der Gegnerzeile, Gegnerzeile (Avatar, Name, Rating, Flagge, Materialvorteil z. B. `♙+9`, Uhr rechts), vollbreites quadratisches Brett, eigene Spielerzeile (identischer Aufbau, Uhr rechts), 4-Button-Bottom-Bar (`Optionen`, `Chat`, `Zurück`, `Vor`). | **Kern-Referenz** für Karos mobiles Live-Layout! |
| `02:05–02:20` | Rückwärts- & Vorwärts-Navigation im Live-Spiel | Mit `Zurück`/`Vor` lässt sich während der laufenden Partie durch bereits gespielte Züge blättern (Start- und Zielfelder gelb hervorgehoben). Die Live-Uhr läuft im Hintergrund sichtbar weiter. Eigene Eingabe auf dem Brett erfordert den Rücksprung zur Live-Stellung. | **Sehr wertvoll für Karo**: Lokaler „Stellungs-Rückblick“ (View-Cursor) unabhängig vom autoritativen Server-`sequence`-Stand. Mit klarem Hinweis-Banner + Button „Zur aktuellen Stellung“. |
| `02:30–02:49` | Weiteres Spiel inkl. Rochade & Schlagen | Kurze Figurengleitbewegung, Markierung von Start- und Zielfeld, sofortiges Update von Materialvorteil (`+12`) und Uhren. Kurze Rot-Markierung bei unzulässigem/abgebrochenem Versuch (`02:31`, `02:34`, `02:38`) als sofortiges Feedback. | **Übernehmen**: Dezente Fehler-Markierung bei unzulässigem Zug + kurze, sanfte Zughervorhebung statt Voll-Re-Render des Bretts. |

### 1.2 Was in Video 1 gut gelöst ist – und was wir für Karo verbessern

| Aspekt | Beobachtung in Video 1 | Verbesserung / Anpassung für Karo |
|---|---|---|
| **Brett-Dominanz (Mobil)** | Brett nimmt ~100 % der Viewport-Breite ein; keine überladene Textwüste. | Beibehalten. Auf Mobilgeräten innerhalb von `#view-play` (bei aktiver Online-Partie) **ein dedizierter Fokusmodus**, der die globale Karo-`mobile-nav` und die Hero-Überschrift vorübergehend reduziert/einklappbar macht. |
| **Uhren-Lesbarkeit** | Großes, ruhiges Kontrastfeld rechts neben dem Spielernamen; aktive Uhr invertiert/aufgehellt + kleines Uhr-Icon. | Übernehmen mit Karo-Tokens (`--accent` Rahmen / heller Surface-Wechsel + `tabular-nums` + zusätzliches Icon/Text `Am Zug` wegen WCAG 2.2 AA – nicht nur Farbe!). Bei < 20 s dezenter Warnzustand (`--warm` + Pulsen nur ohne `reduced-motion`). |
| **Materialvorteil** | Direkt unter dem Namen des führenden Spielers (kleine Figuren-Silhouetten + `+9`). | Rein clientseitig aus der aktuellen FEN berechenbar (geschlagene Figuren + Differenz in Bauernwerten `P=1, N=3, B=3, R=5, Q=9`). Null Server-Änderung nötig. |
| **Zugband (Mobil)** | Horizontales Band scrollt automatisch zum aktuellen Halbzug. | Sehr gut! In Karo als semantische Liste mit horizontalem Snap-Scroll und `aria-current="step"` auf dem betrachteten Halbzug. |
| **Verbindungsanzeige** | Kleines Signal-Icon oben rechts. | In Karo **expliziter**: Bei guter Verbindung nur ein ruhiger, kaum sichtbarer Indikator; bei Problemen (`reconnecting`, `error`, `4001`, `4003`, `4009`) ein klares, zugängliches Banner mit Text und Reconnect-/Anmelde-Aktion. |
| **Aktionen in der Bottom-Bar** | `Optionen` (öffnet Menü für Aufgabe/Remis/Einstellungen), `Chat`, `Zurück`, `Vor`. | In Karo **ohne Chat im MVP** (kein Chat-Backend vorhanden – keine Attrappe bauen!). Stattdessen: `Optionen`, `Brett drehen`, `Zurück`, `Vor`, `Live` (wenn im Rückblick). Auf Desktop sind Aufgabe/Remis/Abbruch direkt im rechten Panel sichtbar. |
| **Tastatur- & Barrierefreiheit** | Video zeigt reine Touch-Bedienung. | Karo behält **vollständige Tastaturbedienung** (einklappbares `Zug per Tastatur`-Panel, Pfeiltasten `←`/`→` für Rückblick, sichtbarer Fokusring, `aria-live` für Züge/Schach/Zeitwarnungen ohne Screenreader-Flut). |
| **Werbefreiheit & Datenschutz** | Video enthält Vollbildwerbung, Diamanten, Länderflaggen. | Karo bleibt 100 % werbefrei, ohne Flaggenzwang, mit bestehenden Datenschutzregeln (`show_presence`, `visibility = 'hidden'`). |

---

## 2. Analyse des Analyseinterfaces (Bestandsprüfung & Zielkonzept)

> **Transparenz-Hinweis**: Da kein separates Video 2 übermittelt wurde, beschreibt dieser Abschnitt die **Analyse des bestehenden Karo-Analysemoduls** sowie das **eigenständige Zielkonzept für Karo** auf Basis bewährter Analyse-UX-Muster.

### 2.1 Stärken und Schwächen des aktuellen Karo-Analysemoduls (`src/analysis-ui.mjs`)

| Bereich | Aktueller Stand im Code | UX-Problem |
|---|---|---|
| **Layout & Brettgröße** | `.learning-workspace` (`480px` + `1fr`) oben; darunter vertikal gestapelt: FEN-Karte, Varianten-Karte, Bewertungsverlauf-SVG, PGN-Import/Export-Karte (`max-width: 900px`). | Bei Desktop wird das Brett auf `480px` gedeckelt; wichtige Werkzeuge (Variantenbaum, Bewertungsverlauf, PGN) liegen weit unterhalb des Viewports, sodass Brett und Varianten **nicht gleichzeitig sichtbar** sind. |
| **Bewertungsbalken & Pfeile** | **Nicht vorhanden.** Es gibt nur Textzeilen (`Bewertung: +0.34 aus Sicht Weiß`) und einfache Feld-`Markers`. `Arrows` ist in `cm-chessboard` bereits installiert, wird aber nicht genutzt. | Stellungstendenz und bester Kandidatenzug lassen sich nicht auf einen Blick erfassen. |
| **Brett-Re-Rendering** | `render()` zerstört bei **jeder** Aktion (`move`, `go`, Engine-Ergebnis, `flipped`) das komplette `Chessboard` (`board.destroy()`) und baut den gesamten DOM-Baum neu auf. | Flackern, Verlust von Scrollposition/Fokus, keine flüssige Figurenanimation, teurer DOM-Neuaufbau. |
| **Auto-Analyse** | Zeile 80 startet per `queueMicrotask` automatisch `startAnalysis(2, 700)` bei jedem unbewerteten Knoten. | Gut für einzelne Stellungen, aber beim schnellen Blättern durch eine Partie startet/abbricht es permanent den Worker; fehlender Schalter „Auto-Analyse“. |
| **Zugliste & Varianten** | Flache eingerückte Button-Liste (`.analysis-tree`), zeigt pro Zeile `SAN · Hauptvariante / Nebenvariante`. | Bei 40+ Zügen sehr lang und schwer zu scannen; kein `Anfang`/`Ende`-Sprung, keine `←`/`→`-Tastaturkürzel, keine klassische Paarung (`1. e4 e5`). |
| **Partie-Zusammenfassung & Zugbewertung** | **Nicht vorhanden.** Der Graph zeigt nur manuelle oder einzeln berechnete Knoten (einfaches `<polyline>` ohne Null-Linie, ohne Klick-Navigation). | Es fehlt ein strukturierter Durchlauf („Partie-Rückblick“), der alle Halbzüge nacheinander mit der lokalen Engine bewertet, grobe Veränderungen markiert und auf Klick anspringt. |
| **Stellungs-Editor** | Direkte Bearbeitung über Dropdowns (`K`, `Q`, …) + Klick auf Brett. | Functional, aber nimmt im Normalbetrieb Platz ein – gehört in einen eigenen **Tab/Drawer** („Stellung bearbeiten“). |
| **Übergang Partie → Analyse** | `queueAnalysisPgn(pgn)` + `takeAnalysisPgn()` existiert bereits in `src/profile-history.mjs` und wird aus `online-ui.mjs` und `profile-history-ui.mjs` genutzt. | Guter vorhandener Vertrag! Es fehlt jedoch der Rückweg („Zurück zur Partie“ bei Übergang aus einer Online-/Lokalpartie) und eine sofortige Zusammenfassung nach dem Öffnen. |
| **Engine-Kennzeichnung** | `localSearchInfo.name` = `"Karo Suchengine (Zwischenlösung)"`; Hinweis „nicht kalibriert“ ist vorhanden. | **Unbedingt beibehalten und noch klarer in die UI-Komponenten einbetten** (Symbol `≈`, Tooltip/Hinweistext, keine unhaltbaren Genauigkeits-%). |

### 2.2 Technische Grenze der aktuellen Engine (`src/analysis-search.mjs`)

Die aktuelle Such-Engine ist eine reine JavaScript-Negamax-/Alpha-Beta-Suche mit:
- Materialwerten (`p=100, n=320, b=335, r=500, q=900`),
- einfacher Zentralisierungs-Heuristik (`center()`),
- Sortierung nur nach Schlagzügen und Figurenwert,
- keiner Transpositionstabelle, keiner Ruhesuche (Quiescence Search), keiner Bauernstruktur-, Königsicherheits- oder Endspielbewertung,
- begrenzter Tiefe `1..5` und Zeitlimit `50..5000 ms`.

**Verbindliche Produkt- und UX-Regeln daraus:**
1. **Keine Profi-Anmutung**: Bewertungen werden **immer** mit Näherungskennzeichnung dargestellt (z. B. `≈ +0.40` bzw. `Näherung · Tiefe 3`).
2. **Keine „Genauigkeit 94,2 %“-Fiktion**: Statt einer scheinexakten Prozentzahl zeigt die Zusammenfassung **zählbare Such-Hinweise** (z. B. „3 deutliche Schwankungen laut lokaler Suche · Tiefe 2“) und listet den jeweils größten Verlust (`Δ`) auf.
3. **Nüchterne, ehrliche Zug-Kategorien** (statt Marketing-Begriffen wie „Brillant“ oder „Buchzug“, sofern keine Eröffnungsdatenbank abgeglichen wird):
   - **`Bester Suchzug`** (`★`, `Δ ≈ 0` / entspricht bestem Suchkandidat)
   - **`Solide`** (`✓`, `Δ ≤ 0,35` Bauernwerte)
   - **`Ungenau`** (`?!`, `0,35 < Δ ≤ 1,00`)
   - **`Fehler`** (`?`, `1,00 < Δ ≤ 2,50`)
   - **`Patzer`** (`??`, `Δ > 2,50` oder übersehenes Matt)
   - Optional separat (nur bei exaktem Abgleich mit `src/openings-data.mjs`): **`Bekannter Theoriezug`** (`📖`).
   *(Schwellenwerte gelten für Weiß-/Schwarz-Perspektive des Ziehenden und werden als heuristische Richtwerte dokumentiert, nicht als objektive Wahrheit.)*
4. **Austauschbarer Engine-Vertrag (`AnalysisEngine`)**: Alle UI-Komponenten beziehen Daten ausschließlich über ein klares, engine-agnostisches Result-Objekt:
   ```ts
   // Bereits kompatibel zu src/analysis-engine.mjs, nur um optionale Metadaten ergänzt:
   interface EngineMeta {
     id: string;                 // z. B. "karo-alphabeta-v1" | später "stockfish-wasm"
     label: string;              // z. B. "Karo Suchengine (Zwischenlösung)"
     calibrated: boolean;        // false für lokale Suche, true für spätere Profi-Engine
     supportsMultiPv: boolean;   // true (bis zu 5 Kandidaten)
     maxDepth: number;           // 5 lokal, später konfigurierbar
   }
   ```
   Dadurch muss beim späteren Austausch gegen Stockfish-WASM (oder eine andere Engine) **keine** UI-Komponente umgebaut werden – `calibrated: true` entfernt automatisch den „Zwischenlösung“-Hinweis und erlaubt feinere Kategorien/Texte.

---

## 3. Konkreter Zielaufbau für Karo (Desktop & Smartphone)

Beide Ansichten nutzen die bestehenden Karo-Tokens (`--page`, `--sidebar`, `--surface`, `--surface-raised`, `--line`, `--text`, `--muted`, `--accent`, `--accent-ink`, `--warm`, `--radius-card`, `--radius-control`) und die bestehende Brett-Farbgebung (`.cm-chessboard.karo`: hell `#d7ddc6`, dunkel `#66836b`).

### 3.1 Neue gemeinsame Workspace-Breite

In `src/style.css` begrenzt `.route-view` aktuell auf `max-width: 960px` (Zeile 103). Für Desktop-Schach und -Analyse wird eine Modifikator-Klasse eingeführt:

- `.route-view-wide { max-width: 1280px; }` (nur für `#view-play` und `#view-analysis`, alle übrigen Routen bleiben unverändert bei `960px`).

### 3.2 Live-Schach – Desktop (`≥ 961px`)

Innerhalb von `#view-play`: Wenn **keine** Online-Partie aktiv ist, zeigt der Bereich den kompakten **Spielen-Hub** (Modus-Umschalter `Online` / `Lokal` / `Bot` / `Daily`, offene Herausforderungen, aktive/letzte Partien). Sobald eine Online-Partie geöffnet ist, wechselt `#online-play-module` in den **Fokus-Spiel-Workspace** (und blendet die doppelte lokale Sektions-Leiste automatisch per `hidden` oder kompaktem Einklapp-Header aus, sofern keine lokale Partie parallel läuft).

```text
+----------------------------------------------------------------------------------+
| Sidebar (232px) | Topbar (72px): [Spielen · Online-Partie]        [Verbindung][P]|
|                 +----------------------------------------------------------------+
|  Startseite     |  [Verbindungs-Banner – nur bei reconnecting/error/4001/4003]   |
|  Spielen (akt.) |                                                                |
|  Rätsel         |  +------------------------------+  +-------------------------+ |
|  Lernen         |  | [Av] Gegner (Rating)   [04:12]| | Status-Pill / Modus     | |
|  Eröffnungen    |  |      ♙♙ +2 · Verbunden       | | „Gegner am Zug“         | |
|  Analyse        |  +------------------------------+  +-------------------------+ |
|  Profil         |  |                              |  | Zughistorie (2-spaltig) | |
|  Freunde        |  |                              |  |  1. e4       d6         | |
|                 |  |      cm-chessboard (1:1)     |  |  2. Dh5      g6         | |
|                 |  |   clamp(360px, 68vh, 640px)  |  |  ...  [|◄] [◄] [►] [►|] | |
|                 |  |                              |  +-------------------------+ |
|                 |  |                              |  | [Live] (nur im Rückbl.) | |
|                 |  +------------------------------+  +-------------------------+ |
|                 |  | [Av] Du (Rating)       [04:38]| | Aktionen:               | |
|                 |  |      Am Zug · Verbunden      |  | [Remis] [Aufgeben]      | |
|                 |  +------------------------------+  | [Brett drehen][Optionen]| |
|                 |                                    | ▸ Zug per Tastatur      | |
|                 |                                    | ▸ PGN / Analyse         | |
|                 |                                    +-------------------------+ |
+----------------------------------------------------------------------------------+
```

**Exakte Grid-Spezifikation (Desktop `≥ 961px`):**
- `.live-workspace`: `display: grid; grid-template-columns: minmax(360px, min(68vh, 640px)) minmax(280px, 380px); gap: 20px; align-items: start; justify-content: center;`
- Rechte Spalte (`.live-side`): `display: grid; grid-template-rows: auto minmax(200px, 1fr) auto; gap: 12px; max-height: calc(68vh + 124px);` (Brett + beide Spielerzeilen ≈ `board + 2 × 56px + 2 × 6px`).
- **Tablet (`761px – 960px`)**: `grid-template-columns: minmax(0, 1fr);` (Brett max. `min(100%, 560px)` zentriert; Zugliste & Aktionen darunter in 2-Spalten-Raster).

### 3.3 Live-Schach – Smartphone (`≤ 760px`)

Während einer **aktiven Online-Partie** aktiviert `online-ui.mjs` eine Klasse `data-live-focus="true"` auf `#view-play` (mit explizitem `← Lobby`-Link oben links, sodass der Nutzer jederzeit sofort zur Lobby/Navigation zurückkehrt):
- Topbar wird schlank (`height: 48px`): `[← Lobby]  Karo  [Verbindungs-Punkt/Icon]  [P]`.
- `#play-page-title` und `.page-lead` sind im Fokusmodus `hidden` (das `h1` bleibt für Screenreader via `.sr-only` erreichbar!).
- Die globale `.mobile-nav` bleibt erreichbar **oder** wird im Fokusmodus durch die schlanke 5-Button-Spiel-Aktionsleiste überlagert (beim Verlassen über `← Lobby` sofort wieder normal).

```text
+--------------------------------------+  390px Breite
| [← Lobby]      Karo       [●]   [P]  |  48px
+--------------------------------------+
| [Banner nur bei Reconnect / Fehler]  |  (0px wenn stabil)
+--------------------------------------+
| 1. e4  d6  2. Dh5  g6  3. De5  dxe5  |  36px  (horizontal scroll, snap)
+--------------------------------------+
| [Av] Gegner (Rating) ♙+2     [04:12] |  48px  (Spielerzeile kompakt)
+--------------------------------------+
|                                      |
|                                      |
|       cm-chessboard (100% - 8px)     |  382×382px (aspect-ratio: 1)
|           (touch-action: none)       |
|                                      |
+--------------------------------------+
| [Av] Du (Rating) · Am Zug    [04:38] |  48px  (aktive Uhr betont)
+--------------------------------------+
| [Rückblick-Banner + „Zur Live-Pos.“] |  (nur wenn nicht live)
+--------------------------------------+
| [Optionen] [Drehen] [◄] [►] [Live/≡] |  56px + env(safe-area-inset-bottom)
+--------------------------------------+
```

**Höhenbudget auf `390×844` (iPhone-Referenz) & `360×640` (kompakt):**
- `390×844`: `48 + 36 + 48 + 382 + 48 + 56 = 618px` → passt **vollständig ohne Scrollen** über den Fold, selbst mit Browser-Adressleiste und `safe-area-inset-bottom`!
- `360×640`: Brett wird über `width: min(100%, calc(100dvh - 250px))` zentriert verkleinert, sodass Uhren und Bottom-Bar **immer** sichtbar bleiben.

### 3.4 Partieanalyse – Desktop (`≥ 961px`)

```text
+----------------------------------------------------------------------------------+
| Sidebar (232px) | Topbar (72px): [Analyse]           [← Zur Partie*] [P]         |
|                 +----------------------------------------------------------------+
|  ...            |  [Kompakte Info-Leiste: Weiß vs. Schwarz · Ergebnis · Engine-  |
|  Analyse (akt.) |   Hinweis „≈ Lokale Suche (Zwischenlösung)“]                   |
|                 |                                                                |
|                 |  +----+-------------------------+  +-------------------------+ |
|                 |  |    | [Weiß / Schwarz oben]   |  | Tabs:                   | |
|                 |  | E  |                         |  | [Züge][Engine][Überbl.] | |
|                 |  | v  |   cm-chessboard (1:1)   |  | [Editor][PGN/FEN]       | |
|                 |  | a  |   + Arrows + Markers    |  +-------------------------+ |
|                 |  | l  |  clamp(340px,64vh,600px)|  | Aktiver Zug / Erklärung | |
|                 |  |    |                         |  | [≈ -1.20 | ?! Ungenau]  | |
|                 |  |    | [Brett drehen · Pfeile] |  | „Bester Suchzug: Nf3“   | |
|                 |  +----+-------------------------+  +-------------------------+ |
|                 |                                    | Zughistorie + Varianten | |
|                 |  +------------------------------+  |  1. e4       e5         | |
|                 |  | [|◄] [◄] [►] [►|] [Auto ■/▶] |  |  2. Nf3  Nc6 (2...d6)   | |
|                 |  +------------------------------+  |  ...                    | |
|                 |  | SVG-Bewertungsgraph (klickb.)|  | ▸ Notizen & Markierung  | |
|                 |  +------------------------------+  +-------------------------+ |
+----------------------------------------------------------------------------------+
(* „← Zur Partie“ nur sichtbar, wenn Analyse direkt aus einer Live-/Lokalpartie geöffnet wurde)
```

**Exakte Grid-Spezifikation (Desktop `≥ 961px`):**
- `.analysis-workspace`: `display: grid; grid-template-columns: minmax(368px, calc(min(64vh, 600px) + 34px)) minmax(320px, 420px); gap: 20px; align-items: start; justify-content: center;`
- Linke Spalte (`.analysis-board-col`):
  - Obere Zeile `.analysis-board-row`: `display: grid; grid-template-columns: 26px minmax(0, 1fr); gap: 8px; align-items: stretch;` (26px vertikaler `EvalBar` exakt in Brett-Höhe!).
  - Darunter Transportleiste (`|◄`, `◄`, `►`, `►|`, `Brett drehen`, `Pfeile an/aus`, `Auto-Analyse`) und kompakter, klickbarer `EvalGraph` (`height: 76px`).
- Rechte Spalte (`.analysis-side`): Tabbed Panel mit maximal **einem** sichtbaren Arbeitskontext gleichzeitig – verhindert endloses vertikales Scrollen!

### 3.5 Partieanalyse – Smartphone (`≤ 760px`)

```text
+--------------------------------------+  390px Breite
| [← Zur Partie*] Analyse     [Drehen] |  48px
+--------------------------------------+
| ≈ +0.40  ███████████░░░░░░░  Tiefe 3 |  26px  (horizontaler EvalBar!)
+--------------------------------------+
|                                      |
|       cm-chessboard (100% - 8px)     |  382×382px (+ Pfeile/Marker)
|                                      |
+--------------------------------------+
| [|◄]  [◄]  [►]  [►|]  [Pfeile] [≈]   |  46px  (Transportleiste)
+--------------------------------------+
| [Züge] [Engine] [Überbl.] [Mehr ▾]   |  42px  (Sticky Tab-Leiste)
+--------------------------------------+
| Aktive Tab-Karte (scrollt innerhalb) |
|  · Erklärungskarte für aktuellen Zug |
|  · Zugliste / Varianten / Graph / IO |
+--------------------------------------+
```

**Besonderheit Mobil**: Der vertikale `EvalBar` wechselt ab `≤ 760px` automatisch auf einen **26px hohen horizontalen Balken direkt über dem Brett** (mit Text `≈ +0.40` links und `Tiefe 3` rechts) – so bleibt die volle Brettbreite von `382px` erhalten!

---

## 4. Beschreibung der einzelnen UI-Komponenten

Alle Komponenten werden als schlanke Vanilla-ES-Modul-Funktionen/Renderer im Stil von `src/online-ui.mjs` und `src/analysis-ui.mjs` umgesetzt – **ohne Framework, ohne Build-Änderung außer ggf. neuer Datei in `scripts/build-web.mjs`**.

### 4.1 Live-Schach-Komponenten

#### A. `Spielen-Hub` (wenn keine Online-Partie im Fokus)
- **Zweck**: Aufgeräumter Einstieg in `#view-play`, ersetzt das jetzige Untereinander aus langem Online-Block + langem Lokal-Block.
- **Aufbau**:
  - Segmentierte Modus-Auswahl: `Online` (Standard, wenn angemeldet) · `Lokal` · `Bot` · `Daily` · `Turnier`.
  - Bei `Online`:
    - Primärkarte **„Freund herausfordern“** mit: Freund-Auswahl (zeigt Präsenz-Status `Online` / `Im Spiel` / `Offline` aus `GET /api/v1/social`), **Zeitkontroll-Grid** (gleiche Struktur wie im Video: Bullet `1+0 / 1+1 / 2+1`, Blitz `3+0 / 3+2 / 5+0`, Rapid `10+0 / 10+5 / 15+10`, `Eigene`), Farbwahl (`Zufällig / Weiß / Schwarz`), CTA `Herausforderung senden`.
    - **Eingehende Herausforderungen** (prominent, oben, `Annehmen` primär / `Ablehnen` sekundär).
    - **Ausgehende Herausforderungen** (`Warte auf Annahme · läuft ab in MM:SS`, Button `Zurückziehen`).
    - **Laufende & letzte Online-Partien** (kompakte Karten: Gegner, Farbe, Zeitkontrolle, Status, `Fortsetzen` bzw. `Ansehen` + `Analyse`).
  - Bei nicht angemeldetem Nutzer: Ruhige Hinweiskarte mit `Zum Profil / Anmelden` und direktem Wechsel auf `Lokal` / `Bot`.

#### B. `PlayerBar` (Gegner oben, eigener Spieler unten)
- **Datenquelle**: `snapshot.white` / `snapshot.black`, `snapshot.connected`, `snapshot.remaining`, `snapshot.turn`, `snapshot.fen`, optional `rating` (Fallback: nichts anzeigen, **keine** erfundenen Zahlen!).
- **Aufbau** (einzeilig/kompakt, `min-height: 48px`, `padding: 6px 10px`):
  - Links: Avatar-Quadrat (`32×32`, zeigt `avatarKey` oder Initiale, **niemals** Flagge erzwingen) + kleiner Verbindungs-Punkt (`connected[color]`, mit Screenreader-Text `verbunden` / `getrennt`).
  - Mitte: Anzeigename (einzeilig mit `ellipsis`) + optional Rating `(1520)` + Unterzeile: Materialvorteil (z. B. geschlagene Figuren als Unicode/Mini-Icons + `+3`) **oder** Textstatus (`Am Zug`, `Im Schach`, `Getrennt`).
  - Rechts: **Uhr-Box** (`min-width: 78px`, `font-variant-numeric: tabular-nums`, `font-weight: 700`).
    - Inaktiv: `--surface-soft`, `--muted`.
    - Aktiv: `--surface-raised`, `1px solid var(--accent)`, `--text`, kleines Uhr-Icon.
    - Zeitnot (`< 20 s`): Rahmen/Text `--warm` + `aria-live="polite"` einmalig bei Unterschreiten von `20 s` und `10 s` (nicht jede Sekunde!).
    - Format: `M:SS` (ab `< 10 s` optional `0:09.4` in 100-ms-Schritten nur im eigenen lokalen Display-Intervall; serverautoritativ bleibt `ms`).

#### C. `MoveStrip` (Mobil) & `MoveListPanel` (Desktop)
- **Funktion**: Zeigt die gespielten Züge aus `snapshot.events.filter(e => e.type === "move")`.
- **View-Cursor (`viewPly`)**:
  - Standard `viewPly = null` (= folgt automatisch dem Live-Zug `moves.length`).
  - Klick auf einen Zug oder `Zurück`/`Vor` setzt `viewPly` lokal auf einen früheren Halbzug (`0 .. moves.length`). Das Brett zeigt dann **nur lesend** diese historische Stellung (Zugeingabe gesperrt!).
  - Ein ruhiges Inline-Banner unter dem Brett (bzw. im rechten Panel) meldet: `Rückblick: Zug 5 von 12 · Live-Partie läuft weiter` + Button **`Zur Live-Stellung`**.
  - Trifft ein neuer Gegnerzug ein, während `viewPly !== null`, springt die Anzeige **nicht** abrupt weg; stattdessen zeigt der Button `Zur Live-Stellung (neu)`.
- **Mobil (`MoveStrip`)**: Einzeilig, `overflow-x: auto`, `scroll-snap-type: x proximity`, aktueller Halbzug zentriert via `scrollIntoView({ block: "nearest", inline: "center" })`.
- **Desktop (`MoveListPanel`)**: Zweispaltige Tabelle (`Zugnr. | Weiß | Schwarz`), `overflow-y: auto`, sticky Header, kompakte Transportleiste unten (`|◄`, `◄`, `►`, `►|`).

#### D. `GameActionBar` & `GameOptionsDialog`
- **Desktop**: Direkte Buttons unter der Zugliste: `Remis anbieten` / (`Remis annehmen` + `Ablehnen` bei eingehendem Angebot), `Remis reklamieren` (nur wenn `rules.status().claimable`), `Abbruch` (nur bei `moves.length === 0`), `Aufgeben`, `Brett drehen`, plus aufklappbar `Zug per Tastatur` und `PGN / Analyse`.
- **Mobil**: Schlanke 5-Slot-Leiste unten (`min-height: 56px`):
  1. `Optionen` (öffnet `<dialog id="online-options-dialog">` als Bottom-Sheet mit: Remis anbieten/reklamieren, Abbrechen, Aufgeben, Zug per Tastatur öffnen, Ton an/aus, Koordinaten an/aus, PGN kopieren, Neu synchronisieren)
  2. `Drehen` (Brett drehen)
  3. `◄` (einen Halbzug zurück)
  4. `►` (einen Halbzug vor)
  5. `Live` (nur sichtbar wenn `viewPly !== null`, sonst dezent `Züge` zum Öffnen eines kompakten Zughistorie-Sheets)
- **Wichtige Verbesserung**: `window.confirm(...)` in `src/online-ui.mjs` (Zeilen 601 & 614) durch ein eigenes, tastaturbedienbares In-App-`<dialog id="online-confirm-dialog">` ersetzen (funktioniert auch in strengen iFrames und passt optisch zu Karo).

#### E. `ConnectionBanner`
Fünf klar unterschiedene Zustände (Farbe + Icon + Text):
| Zustand | Auslöser | UI |
|---|---|---|
| `open` | WS offen | Kein Banner. Nur ruhiger grüner/akzentuierter Indikator-Punkt in Topbar/PlayerBar. |
| `connecting` | Initialer Aufbau | Dezenter Hinweis in Statuszeile: `Verbinde mit Spielraum …` |
| `reconnecting` | Abbruch mit Backoff (1 s → 15 s) | Kompaktes Warn-Banner (`--warm`-Rand): `Verbindung unterbrochen · Neuer Versuch …` + Button `Sofort neu verbinden`. Brett-Interaktion gesperrt (kein Scheinzug!). |
| `error` (`4001`/`4003`/`4009`) | Session abgelaufen / kein Zugriff / zu viele Tabs | Klares Banner mit Handlungslink (`Erneut anmelden` / `Zur Lobby` / `Erneut öffnen`). **Kein** Auto-Reconnect (wie im letzten Review bereits gefixt). |
| `opponent_offline` | `snapshot.connected[opp] === false` | Kein Fehler-Banner, nur ruhiger Hinweis in Gegner-`PlayerBar`: `Getrennt · Uhr läuft weiter`. |

#### F. `PostGameCard` (Partieende & Übergang zur Analyse)
Erscheint als ruhige, nicht-verdeckende Karte im Seitenpanel (Desktop) bzw. als kompaktes Bottom-Overlay/Karte unter dem Brett (Mobil), **sodass das Schlussbrett sichtbar bleibt**:
- Überschrift: Ergebnis (`Weiß gewinnt` / `Schwarz gewinnt` / `Unentschieden` / `Abgebrochen`) + Grund (`Schachmatt`, `Aufgabe`, `Zeitüberschreitung`, `Remis vereinbart`, …).
- **Primäraktion**: **`Partie analysieren`** → ruft `queueAnalysisPgn(snapshot.pgn)` + merkt Rücksprung-Route (`#play`, `gameId`) und navigiert zu `#analysis`.
- **Sekundäraktionen**: `Rematch anfragen`, `PGN exportieren`, `Zur Lobby`.

#### G. Chat & soziale Funktionen (bewusste Einordnung)
- **Aktueller Befund**: In den P14-Backend-Modulen (`src/online-api.mjs`, `src/game-room-core.mjs`, `migrations/0011_online_challenges.sql`) existiert **kein** Chat-Endpunkt und keine Chat-Tabelle.
- **Spezifikation**: **Kein Chat-Button oder Mock-Chat** im MVP ausliefern! Stattdessen in den Freunden-/Herausforderungs-Karten (`src/social-ui.mjs`) die vorhandenen Funktionen (Präsenz-Badge `Online` / `Im Spiel` / `Offline` und `Herausfordern`-Direktlink) optisch schärfen. Falls Chat später gewünscht wird, gehört er als separates, moderiertes P14+/P5-Arbeitspaket mit D1-Retention, Block-Schutz und Rate-Limit.

---

### 4.2 Analyse-Komponenten

#### A. `EvalBar` (Bewertungsbalken)
- **Desktop**: `26px` breit, volle Brett-Höhe, links neben dem Brett.
- **Mobil**: `26px` hoch, volle Brett-Breite, direkt über dem Brett.
- **Darstellung**:
  - Zweifarbiger Balken: Weiß-Anteil `#eef2ec` (unten bei Weiß-Orientierung, dreht sich mit `flipped`), Schwarz-Anteil `#202c25` mit `1px solid var(--line)`.
  - **Sigmoid-Mapping** (sanft, nie extrem abgeschnitten): `whitePct = 50 + 50 * Math.tanh(cp / 450)` (geclampt auf `4%..96%`; bei Matt `0%` bzw. `100%`).
  - **Pflicht-Textlabel** (WCAG: nicht nur Farbe/Höhe!): `≈ +0.4`, `≈ -1.8`, `M3` (Matt in 3) oder `—` (noch nicht analysiert).
  - Tooltip / `aria-label`: z. B. `"Näherungsbewertung: +0,40 Bauernwerte für Weiß (Karo Suchengine, Tiefe 3, nicht kalibriert)"`.

#### B. `AnalysisBoard` mit `Arrows` & `Markers`
- **Bestehende Abhängigkeit nutzen**: `cm-chessboard/src/extensions/arrows/Arrows.js` + `assets/extensions/arrows/arrows.css` (bereits in `node_modules/` und `dist/vendor/`!).
- **CSS-Ergänzung** in `index.html`: `<link rel="stylesheet" href="/vendor/cm-chessboard/assets/extensions/arrows/arrows.css" />` + eigene Karo-Farbwerte unter `.cm-chessboard.karo` (mit hoher Lesbarkeit auf `#d7ddc6` und `#66836b`):
  - **Bester Suchzug** (`ARROW_TYPE.success`): `#2f8a4e` (leicht transparent, mit Karo-Akzent-Kontrast)
  - **Zweiter Kandidat** (`ARROW_TYPE.info`): `#4c7ca8`
  - **Letzter gespielter Zug / Bedrohung** (`ARROW_TYPE.warning`): `#d99a38`
  - **Grobe Gefahr / Patzer-Kontext** (`ARROW_TYPE.danger`): `#c85a4a`
- **Karten-/Schalterkontrolle**: Toggle `Pfeile` (`an/aus`, Standard: `an`), damit das Brett auf Wunsch komplett ruhig bleibt.
- **Persistent Instance**: Brett **einmal** pro Mount erstellen und bei Zugwechsel `board.setPosition(fen, animate)` + `removeMarkers()`/`removeArrows()` aufrufen statt `board.destroy()`. Nur bei Orientierungswechsel `board.setOrientation(...)` nutzen.

#### C. `EngineControlCard` (Tab „Engine“)
- Kopfzeile: Engine-Name (`localSearchInfo.name` bzw. künftiges `meta.label`) + Badge **`Näherung · nicht kalibriert`** (sobald `meta.calibrated === false`).
- Steuerung:
  - Suchtiefe (`1..5`), Zeitlimit (`300 ms / 700 ms / 1,5 s / 3 s`).
  - Buttons: `Jetzt analysieren` / `Abbrechen`.
  - Schalter: **`Auto-Analyse beim Blättern`** (Standard: `aus` bei Vollpartie-Durchlauf, `an` bei Einzelstellung – behebt das ständige Worker-Abbrechen aus Zeile 80 von `src/analysis-ui.mjs`).
  - Button **`Ganze Partie durchsuchen (lokal)`** → sequentieller Worker-Lauf über alle Halbzüge der Hauptvariante mit Fortschrittsbalken (`Zug 12 / 48 · Abbrechen`). Nutzt **dieselbe** `AnalysisEngine.analyze()`-Methode und schreibt pro Knoten `engineEvaluation` + `engineCandidates` in `AnalysisTree`.
- **Kandidatenzüge-Liste** (`Multi-PV`, bis zu 5 Züge):
  - Jede Zeile: `#1  Nf3  ≈ +0.45` (klickbar → spielt Zug im `AnalysisTree` aus; Hover auf Desktop → temporärer Sekundärpfeil auf dem Brett!).

#### D. `MoveClassificationBadge` & `MoveExplanationCard`
- **Berechnung** (rein deterministisch in einer neuen kleinen Hilfsfunktion, z. B. `src/analysis-review.mjs` – ohne KI, ohne LLM, ohne Halluzinationen):
  - Vergleicht `evalBefore` (bester Suchzug aus Ausgangsknoten) und `evalAfter` (Bewertung nach gespieltem Zug), jeweils aus Sicht des ziehenden Spielers.
  - Liefert `{ tier, symbol, label, deltaCp, bestSan }`:
    - `best`: `★` · `Bester Suchzug` (gespielter Zug === `bestMove.san` oder `Δ ≤ 0.05`)
    - `solid`: `✓` · `Solide` (`Δ ≤ 0.35`)
    - `inaccuracy`: `?!` · `Ungenau` (`0.35 < Δ ≤ 1.00`)
    - `mistake`: `?` · `Fehler` (`1.00 < Δ ≤ 2.50`)
    - `blunder`: `??` · `Patzer` (`Δ > 2.50` oder Wechsel zu Matt gegen dich)
    - `unscored`: `·` · `Noch nicht bewertet`
  - **Farbe + Form/Zeichen + Text**: Jedes Badge kombiniert ein eigenes Symbol, ein kurzes Label und einen dezenten Farbton (`--accent`, `--muted`, `#d9b44a`, `--warm`, `#e07060`) – WCAG-2.2-AA-konform.
- **Erklärungskarte** über der Zugliste (immer für den aktuellen Knoten sichtbar):
  - Zeile 1: Zug (z. B. `3. De5`) + Badge (`?? Patzer`) + `Δ ≈ -8,40`
  - Zeile 2 (regelbasierte Kurzbegründung):
    - *Wenn bester Suchzug*: `Entspricht dem besten Vorschlag der lokalen Suche.`
    - *Wenn Abweichung*: `Die lokale Suche (Tiefe 2) bevorzugte stattdessen 3. Nf3 (≈ +0,35).` + Button **`Alternative ansehen`** (fügt den Zug als Nebenvariante im `AnalysisTree` ein oder springt dorthin!).
    - *Zusätzliche Schachfakten (aus `chess.js`)*: z. B. `„Schlägt Dame (+9 Material)“`, `„Gibt Schach“`, `„Rochade“`, `„Endet in Schachmatt“`.
  - Fußzeile (klein, `--quiet`): `Hinweis: Lokale Alpha-Beta-Suche – keine kalibrierte Engine-Analyse.`

#### E. `VariantTreePanel` (Tab „Züge“)
- **Hauptvariante**: Klassisch zweispaltig (`Zugnr. | Weiß | Schwarz`), pro Halbzug kompaktes Mini-Badge (`?!`, `?`, `??` – erst nach Bewertung).
- **Nebenvarianten**: Direkt unter dem Abzweig als eingerückte, abgrenzbare Chips/Zeilen (`(2... d6 · Nebenvariante)`), mit optionalem `name`.
- **Aktionen für den aktiven Knoten**: `Zur Hauptvariante machen` (`tree.promote`), `Variante löschen` (`tree.remove`).
- **Aufklappbarer Block „Anmerkungen & Feldmarkierungen“**: Bestehende Felder `name`, `comment`, `marks` (`[%csl Ge4,Rd5]`), `evaluation` (manuell `-20..20`), Button `Anmerkungen speichern`. *(Bestehendes Regex- und PGN-Format bleibt 100 % erhalten!)*

#### F. `EvalGraph` & `SummaryPanel` (Tab „Überblick“)
- **Klickbarer `EvalGraph`** (SVG, `viewBox="0 0 600 96"`):
  - Horizontale Null-Linie (`0.00`), dezente Hilfslinien (`±2`, `±5`), gefüllte Fläche (Weiß oberhalb, Schwarz unterhalb) + Linie.
  - Markierte Punkte für `??` / `?`-Schwankungen.
  - Vertikaler Cursor zeigt den aktuellen Halbzug (`tree.cursor`).
  - **Klickbar** (Pointer & Tastatur-Range-Slider-Alternative direkt darunter/im Kontext), springt per `tree.go(nodeId)` direkt zur Stellung!
- **Zusammenfassungs-Karte** (Tab „Überblick“):
  - Header: `Weiß` vs. `Schwarz` · Ergebnis · Zuganzahl · Eröffnung (falls aus `tree.headers.Opening` oder exaktem `openings-data.mjs`-Präfix matchbar).
  - **Zähler-Tabelle** (ohne erfundene Genauigkeits-%!):
    - Spalten: `Kategorie` | `Weiß` | `Schwarz`
    - Zeilen: `Bester Suchzug`, `Solide`, `Ungenau`, `Fehler`, `Patzer`, `Bewertete Züge`.
  - **„Größte Wendepunkte“**: Top-3-Züge mit größtem `Δ` (klickbar → springt direkt zum Zug).
  - Klarer Hinweis-Satz: `Auswertung basiert auf der lokalen Karo-Suchengine (Tiefe X, Näherungswerte).`

#### G. `PositionEditorDrawer` & `PgnIoDrawer` (Tabs „Editor“ & „PGN/FEN“)
- Vollständige Wiederverwendung der bestehenden Funktionen (`fenEditor`, `editorFen`, `importPgn`, `exportPgn`, Multi-Game-Auswahl, Datei-Upload ≤ 1 MB, Kopierfunktion).
- **Wichtige Test-Kompatibilität**: Siehe Abschnitt 8.1 – alle bestehenden Button-Texte (`PGN laden`, `PGN exportieren`, `Leeres Brett`, `Stellung übernehmen`, `Bearbeitung abbrechen`) und `textarea[placeholder]` beibehalten!

---

## 5. Interaktionen, Tastatursteuerung und Animationen

### 5.1 Tastaturbedienung (durchgängig, WCAG 2.2 AA)
| Kontext | Taste | Aktion |
|---|---|---|
| Live-Partie & Analyse | `ArrowLeft` / `ArrowRight` | Ein Halbzug zurück / vor (in Live-Partie: lokaler Rückblick) |
| Live-Partie & Analyse | `Home` / `End` | Ausgangsstellung / letzter Zug (Live-Stellung) |
| Analyse | `f` | Brett drehen (`flipped`) |
| Analyse | `a` | Pfeile ein-/ausblenden |
| Dialoge | `Escape` | Schließt Promotion-/Options-/Bestätigungs-Dialog und gibt Fokus an auslösenden Button zurück |
| Brett-Zugauswahl | Bestehendes Formular (`Von` / `Nach` / `Umwandlung`) | Bleibt in beiden Modi erhalten (im Live-Modus innerhalb `▸ Zug per Tastatur`) |

*Hinweis*: Tastaturkürzel greifen **nicht**, wenn der Fokus in `input`, `textarea` oder `select` liegt.

### 5.2 Animationen & Mikro-Interaktionen (dezent, `prefers-reduced-motion`-respektierend)
In `src/style.css` existiert bereits die Unterstützung für `@media (prefers-reduced-motion: reduce)` und `:root[data-reduced-motion="true"]`. Alle neuen Effekte richten sich strikt danach:

| Interaktion | Standard | Bei `reduced-motion` |
|---|---|---|
| Figurenzug auf dem Brett | `cm-chessboard` `animationDuration: 180` ms (Live-Gegnerzug & Analyse-Blättern), `0` ms bei Drag-Drop | `0` ms |
| Letzter Zug (Start + Ziel) | `MARKER_TYPE.square` (warmer Goldton `#e8bd54`, bereits in `style.css` Z. 164) | identisch |
| Unzulässiger Zug / Rückmeldung | Kurzer `frameDanger`-Aufblitz (`280 ms`) auf dem Zielfeld + Status-Text | statische Textmeldung |
| Schach-Warnung | `MARKER_TYPE.circleDangerFilled` hinter dem bedrohten König + Status-Text `Schach` | identisch |
| `EvalBar`-Änderung | `transition: flex-basis 260ms ease-out` / `width 260ms ease-out` | `0ms` |
| VS-Einblendung beim Spielstart | Optional, `700 ms` Fade-out, `pointer-events: none` | übersprungen |
| Uhr unter `20 s` | `--warm` Text/Rahmen + ruhiges Pulsieren (`1s`) | nur Farbe + Icon, kein Puls |
| Sound (`preferences.sound`) | Bestehender Web-Audio-Generator (Zug, Schlagen, Schach, Partieende) als wiederverwendbare kleine Helper-Funktion | nur wenn `preferences.sound === true` |

### 5.3 Live-Regions (`aria-live`) ohne Screenreader-Flut
- **Züge**: Ein einziger `role="status" aria-live="polite"`-Knoten kündigt den letzten Zug knapp an (z. B. `„Schwarz zieht e5. Du bist am Zug.“`).
- **Schach / Spielende**: `role="alert"` bzw. `role="status"` einmalig bei Ereignis.
- **Laufende Uhr**: **Kein** `aria-live` im Sekundentakt! Nur diskrete Meilensteine (`1 Minute`, `20 Sekunden`, `10 Sekunden`, `Zeit abgelaufen`).
- **Engine-Fortschritt**: `aria-live="polite"` gedrosselt (max. 1× pro Sekunde bzw. pro abgeschlossener Tiefe).

---

## 6. Bestandsanalyse & Wiederverwendungsmatrix

| Vorhandene Datei / Ressource | Status | Entscheidung für die Umsetzung |
|---|---|---|
| `src/online-game-state.mjs` | Sauber, autoritativ, getestet | **Unverändert wiederverwenden.** |
| `src/online-protocol.mjs` | Sauber, getestet | **Unverändert wiederverwenden.** (Optional später um `rating`-Felder in `buildSnapshotMessage` ergänzen, falls API Ratings liefert.) |
| `src/online-api.mjs` | Sauber, inkl. Review-Fix (`try/catch` bei Raum-Init) | **Beibehalten.** Optionales kleines Follow-up: Ratings aus `rating_pools` in `GET /api/v1/online/games/:id` ergänzen (Fallback `null`, UI zeigt dann einfach kein Rating). |
| `src/online-ui.mjs` | Funktioniert, aber überladenes Formular + `board.destroy()` auf jedem Snapshot + `window.confirm` | **Gezielt umbauen** (gleiche Modul-Exports `initOnlinePlay` / `pauseOnlinePlay`, gleiches `#online-play-module` und gleiche Events `karo-auth-state` / `karo-challenge-friend`): Fokus-Workspace, persistente `Chessboard`-Instanz, `PlayerBar`, `MoveStrip`, `viewPly`-Rückblick, In-App-Dialoge, `PostGameCard`. |
| `src/analysis-engine.mjs` | Sauberer Worker-Contract | **Erweitern (abwärtskompatibel)**: `meta`-Objekt (`id`, `label`, `calibrated`, `supportsMultiPv`, `maxDepth`) hinzufügen, `AnalysisEngine`-API nicht brechen. |
| `src/analysis-search.mjs` | Alpha-Beta Tiefe 1–5 | **Unverändert lassen.** |
| `src/analysis-worker.mjs` | Schlanker Worker-Wrapper | **Unverändert lassen** (optional später zweiter Worker-Provider registrierbar). |
| `src/analysis-tree.mjs` | Baum, FEN-Editor, getestet | **Unverändert lassen** (Knoten speichern bereits `engineEvaluation`, `engineCandidates`, `engineTerminal`, `comment`, `marks`, `name`, `evaluation`). Optional ein Feld `review: null` (nicht-persistiert) bzw. direkt aus `engineEvaluation` ableiten. |
| `src/analysis-pgn.mjs` | Vollständiger Import/Export inkl. `[%eval]`, `[%csl]`, `[%name]` | **Unverändert wiederverwenden.** |
| `src/analysis-ui.mjs` | Alles untereinander, zerstört Brett bei jedem Render | **Gezielt umbauen** (gleicher Export `initAnalysis` / `stopAnalysis`, gleiches `#analysis-module` und Event `karo-analysis-import`): 2-Spalten-Layout mit `EvalBar`, persistenter `Chessboard`-Instanz + `Arrows`, Tab-Panel, `MoveExplanationCard`, klickbarem `EvalGraph`, Vollpartie-Durchlauf mit Abbruch. |
| `src/profile-history.mjs` & `src/profile-history-ui.mjs` | Funktioniert (`queueAnalysisPgn`/`takeAnalysisPgn`) | **Wiederverwenden.** Optional in `queueAnalysisPgn(pgn, meta?)` ein optionales `returnTo` (`{ route: "#play", gameId }`) übergeben, damit „← Zur Partie“ funktioniert. |
| `src/social-ui.mjs` | Präsenz-Badge + `Herausfordern`-Button vorhanden | **Minimal verfeinern**: Dezente visuelle Präsenz-Klassen (`online` / `in_game` / `offline`) statt reinem Fließtext-Trenner; keine API-Änderung nötig. |
| `src/local-matches.mjs` | `timePresets` (Bullet/Blitz/Rapid/Classical) | **Wiederverwenden** für die Zeitauswahl-Kacheln im Online-Hub. |
| `src/preferences.mjs` | `sound`, `boardCoordinates`, `reducedMotion`, `contrast`, `fontScale` | **Wiederverwenden** (Brettkoordinaten und Sound direkt in `online-ui.mjs` und `analysis-ui.mjs` beachten). |
| `src/style.css` | Starkes Token-System & Layer-Struktur | **Erweitern** (neue Klassen für `.live-workspace`, `.player-bar`, `.move-strip`, `.eval-bar`, `.analysis-tabs`, `.review-badge`, `.karo`-Arrow-Farben, `.route-view-wide`). Keine bestehenden Tokens umbenennen! |
| `index.html` | Vollständiges Shell-Markup | **Minimal anpassen**: (1) `arrows.css`-Stylesheet ergänzen, (2) optional `route-view-wide` an `#view-play` und `#view-analysis`, (3) veralteten Hinweis auf Zeile 52 (`Onlinepartien sind derzeit nicht verfügbar.`) aktualisieren, sobald gewünscht. |
| `node_modules/cm-chessboard` | Enthält `Arrows`, `Markers`, `Accessibility`, `PromotionDialog` | **Wiederverwenden – keine neuen npm-Pakete nötig.** |
| `scripts/build-web.mjs` | Explizite Dateiliste für `dist/src/` | **Ergänzen**, falls neue Hilfsmodule entstehen (z. B. `analysis-review.mjs` oder `board-helpers.mjs`). |

**Keine neuen Abhängigkeiten erforderlich.**

---

## 7. Konkrete Implementierungsreihenfolge (Arbeitspakete für Codex)

Jedes Paket ist einzeln prüfbar und hält alle bestehenden Tests grün:

1. **WP-0 – Gemeinsame UI-Grundbausteine & CSS-Tokens**
   - Dateien: `index.html` (`arrows.css` + `route-view-wide`), `src/style.css` (Tokens/Klassen für PlayerBar, MoveStrip, EvalBar, Tabs, Badges, Karo-Pfeilfarben, High-Contrast), optional `src/board-helpers.mjs` (Materialberechnung aus FEN, Uhrformatierung, Sound-Helper, `In-App-Confirm-Dialog`).
   - *Build-Pflege*: Neue `.mjs`-Datei in `scripts/build-web.mjs` eintragen.
   - *Abnahme*: Build + Lint grün, bestehende Ansichten optisch unverändert, Kontrast ≥ 4.5:1 geprüft.

2. **WP-1 – Live-Schach: Fokus-Workspace, `PlayerBar` & persistentes Brett**
   - Dateien: `src/online-ui.mjs`, `src/style.css`.
   - Änderungen: Trennung `Spielen-Hub` ↔ `Fokus-Workspace` (`data-live-focus`), einmalige `Chessboard`-Mount + `setPosition(fen, animate)`, `PlayerBar` (Avatar, Name, optional Rating, Materialvorteil, Präsenz, Uhr mit `tabular-nums` + 20-s-Warnung), `preferences.boardCoordinates` & `preferences.sound`.
   - *Abnahme*: Auf Desktop (`1280×900`) und Smartphone (`390×844`) sind Gegnerzeile, Brett, eigene Zeile und Aktionen ohne Scrollen sichtbar.

3. **WP-2 – Live-Schach: `MoveStrip`, Rückblick (`viewPly`), Aktionen & Dialoge**
   - Dateien: `src/online-ui.mjs`, `src/style.css`.
   - Änderungen: Zweispaltige Zugliste (Desktop) + horizontales `MoveStrip` (Mobil), lokaler Rückblick-Cursor inkl. `Zur Live-Stellung`-Banner, 5-Slot-Bottom-Bar (Mobil), `<dialog id="online-options-dialog">` + In-App-Bestätigungsdialog statt `window.confirm`, `ConnectionBanner` für alle 5 Zustände, `PostGameCard` mit `Partie analysieren` + `Rematch`, Tastaturkürzel (`←`/`→`/`Home`/`End`).
   - *Abnahme*: Zugabgabe im Rückblick gesperrt; eingehender Zug überschreibt Rückblick nicht; `4001`/`4003`/`4009` zeigen klares Banner ohne Reconnect-Schleife; alle `verification/online/*.test.mjs` bleiben grün.

4. **WP-3 – Spielen-Hub & Zeitauswahl + Übergang Partie ↔ Analyse**
   - Dateien: `src/online-ui.mjs`, `src/profile-history.mjs` (optional `returnTo`-Metadaten), `src/social-ui.mjs` (optische Präsenz-Indikatoren).
   - Änderungen: Kompakte Modus-Umschaltung im `#view-play`, Zeitkontroll-Grid (`Bullet`/`Blitz`/`Rapid`/`Eigene`), klares `Warte auf Annahme`-Overlay statt langem Listenformular.
   - *Abnahme*: Bestehende Events (`karo-auth-state`, `karo-challenge-friend`, `karo-analysis-import`) funktionieren unverändert.

5. **WP-4 – Analyse-Grundgerüst: 2-Spalten-Layout, `EvalBar` & `Arrows`**
   - Dateien: `src/analysis-engine.mjs` (`meta`-Objekt abwärtskompatibel), `src/analysis-ui.mjs`, `src/style.css`.
   - Änderungen: Persistente `Chessboard`-Instanz, `Arrows`-Extension (Bester Suchzug + Hover-Kandidat + Toggle), vertikaler/horizontaler `EvalBar` (immer mit `≈`-Textwert!), Transportleiste (`|◄`, `◄`, `►`, `►|`, `Drehen`, `Pfeile`, `Auto-Analyse`), Tab-Container (`Züge`, `Engine`, `Überblick`, `Editor`, `PGN/FEN`).
   - *Abnahme*: `verification/analysis/analysis.test.mjs`, `engine.test.mjs` und `browser.mjs`-Checks bleiben grün (insbes. exakte Button-Labels & `textarea[placeholder]`).

6. **WP-5 – Reine Logik für Zugklassifikation & Erklärungen (`src/analysis-review.mjs`)**
   - Dateien: neu `src/analysis-review.mjs`, `scripts/build-web.mjs`, neu `verification/analysis/review.test.mjs`.
   - Inhalt: Reine Funktionen ohne DOM/Engine-Kopplung: `classifyMove(beforeEval, afterEval, playedSan, color)`, `summarizeGame(tree)`, `explainMove(node, prevNode, candidates)`, `evalToPercent(evalObj)`.
   - *Abnahme*: Unit-Tests decken alle 5 Kategorien, Matt-Übergänge, fehlende Bewertungen und beide Spielerfarben ab.

7. **WP-6 – Vollpartie-Durchlauf, klickbarer `EvalGraph`, Erklärungskarte & Zusammenfassung**
   - Dateien: `src/analysis-ui.mjs`, `src/style.css`.
   - Änderungen: Sequentieller `Ganze Partie durchsuchen`-Lauf über `AnalysisEngine` mit Fortschritt und Abbruch, `MoveExplanationCard` mit Button `Alternative ansehen` (fügt Nebenvariante im Baum ein), Tab `Überblick` mit Zähler-Tabelle + Top-3-Wendepunkten, klickbarer `EvalGraph` (SVG + Tastatur-Slider-Alternative), optionaler `← Zur Partie`-Button.
   - *Abnahme*: Alle `verification/analysis/*.test.mjs` bestehen; Browser-Test auf `1280×900` und `390×844` ohne horizontalen Überlauf (`scrollWidth <= innerWidth + 1`).

8. **WP-7 – Finale Verifikation & Barrierefreiheits-Durchgang**
   - Tastatur-only-Navigation (`Tab`, `←`/`→`, `Escape`, Tastatur-Zugformular), `data-contrast="high"`, `data-reduced-motion="true"`, `200 %` Schriftgröße (`fontScale`), Screenreader-Labels.
   - Aktualisierung von `docs/final-project-status.md` und `docs/accessibility-test-matrix.md`.

---

## 8. Risiken, technische Einschränkungen und Konfliktschutz

### 8.1 Bestehende Tests & Verträge, die **nicht** beschädigt werden dürfen
- **`verification/analysis/browser.mjs`** prüft exakt:
  - `.analysis-workspace .learning-board` (Breite > 200 px, kein horizontaler Überlauf auf `1280×900` und `390×844`),
  - `#analysis-module textarea[placeholder]` (muss im DOM sein oder vor dem Klick auf `PGN laden` bzw. im PGN-Tab erreichbar sein – **Achtung**: bei Tab-Umschaltung darf der Browser-Test nicht an einem `hidden`-Textarea scheitern, daher entweder Test in WP-6 bewusst mit Tab-Klick aktualisieren oder PGN-Textfeld sauber im DOM belassen),
  - exakte Button-Texte: `PGN laden`, `PGN exportieren`, `Leeres Brett`, `Stellung übernehmen`, `Bearbeitung abbrechen`,
  - Fehlermeldung-Substring: `Ungültige Stellung` und Erfolgsmeldung `1 Partien geladen`.
- **`verification/analysis/analysis.test.mjs`**: Testet `AnalysisTree`, `fenEditor`, `editorFen`, `importPgn`, `exportPgn`, `MAX_PGN_BYTES`. Darf nicht brechen.
- **`verification/analysis/engine.test.mjs`**: Testet `searchPosition` (`depth <= 5`), `AnalysisEngine`, Worker-Abbrüche, `[%eval]`-Roundtrip, `LocalBotEngine`. Das neue `meta`-Objekt muss **zusätzlich** sein, bestehende Rückgabefelder bleiben exakt gleich.
- **`verification/online/*.test.mjs`** (23 Tests): Bleiben unberührt grün, solange `online-game-state.mjs`, `online-protocol.mjs`, `game-room-core.mjs`, `online-api.mjs` ihre Verträge behalten.
- **Bestehende UI-Events**: `karo-auth-state`, `karo-challenge-friend`, `karo-analysis-import`, `karo-preferences-changed` müssen erhalten bleiben.
- **Globale Navigation**: `#local-board` und `#online-play-module` koexistieren in `#view-play`. Ein aktiver Online-Fokusmodus muss beim Wechsel auf `Lokal` / `Bot` / `Daily` / `Turnier` oder beim Routenwechsel zuverlässig zurückgesetzt werden (`pauseOnlinePlay()`).

### 8.2 Technische Risiken & Gegenmaßnahmen

| Risiko | Auswirkung | Gegenmaßnahme |
|---|---|---|
| **Unkalibrierte Alpha-Beta-Suche** | Falsche Sicherheitsillusion („95 % genau“ / „Brillant“). | Konsequentes `≈`-Präfix, sichtbarer Badge `Näherung · nicht kalibriert`, keine Prozent-Genauigkeit, rein faktenbasierte Kurztexte. |
| **Performance beim Vollpartie-Durchlauf** | Eine 50-Züge-Partie × `1,5 s` dauert > 75 s oder blockiert Akkus auf Smartphones. | Für den automatischen Vollpartie-Durchlauf Standard `depth: 2, timeMs: 350` verwenden (ca. 10–25 s für eine Normalpartie), klaren Fortschritt + sofortigen `Abbrechen`-Button bieten, und `stopAnalysis()` beim Routenwechsel auslösen. |
| **Snapshot-Überschreibung beim Live-Rückblick** | Ein Zug des Gegners reißt den Nutzer abrupt aus dem Rückblick. | Strikte Trennung: `snapshot` (autoritativer Server-Zustand) ≠ `viewPly` (lokaler Lesekursor). Brett erlaubt Eingabe nur, wenn `viewPly === null`. |
| **Memory-Leaks / Flackern durch `board.destroy()`** | Schlechte UX, fehlgeschlagene Touch-Drags. | Brett-Instanz pro Container genau einmal erstellen; nur bei tatsächlichem Container-Abbau zerstören (`destroy()`), sonst `setPosition()`, `setOrientation()`, `removeMarkers()`, `removeArrows()`. |
| **Fehlende Ratings in `snapshot`** | Leere oder falsche Zahlen in `PlayerBar`. | UI rendert Rating nur, wenn der Server einen echten Wert liefert (`rating != null`). Keine Platzhalter-Zahlen erfinden. |
| **D1-Fallback bei DO-Ausfall** | `GET /api/v1/online/games/:id` liefert dann leere `moves`/`events` und `baseMs` als Uhrstand. | In `online-ui.mjs` anhand von `connectionState !== "open"` bzw. fehlender Move-Historie erkennbar machen (`„Archivansicht – Züge aus PGN laden“`). |
| **Express-Vorschau (`server.mjs`) & `workerd`-`SIGILL`** | Online-APIs antworten in der lokalen Express-Vorschau ehrlich mit `503`. | Keine Mock-Multiplayer-Daten in `server.mjs` einführen; die `503`-Fehlerkarte im neuen `Spielen-Hub` ruhig und verständlich gestalten. |
| **Mobile-Safaris `100vh` & Tastatur/Adressleiste** | Abschneiden der Bottom-Bar. | Konsequent `100dvh` mit `100vh`-Fallback und `env(safe-area-inset-bottom)` verwenden. |
| **`cm-chessboard` `Arrows`-Styling auf `#66836b`** | Standard-`arrows.css` (knallgrün/rot/blau) hat zu geringen Kontrast auf Karos Salbeigrün. | Eigene Farbregeln unter `.cm-chessboard.karo .arrow-*` definieren und auf `normal` + `data-contrast="high"` prüfen. |
| **Fehlendes Video 2** | Bestimmte Mikro-Details einer externen Game-Review-Aufnahme könnten noch nicht eingeflossen sein. | Diese Spezifikation nutzt nur belegte Beobachtungen aus Video 1 und Karos eigenem Analysecode; bei späterer Lieferung von Video 2 kann Abschnitt 2 gezielt ergänzt werden. |

---

## Zusammenfassung für den Start der Implementierung

Mit dieser Spezifikation sind alle wesentlichen Design-, Layout-, Komponenten-, Barrierefreiheits- und Integrationsentscheidungen getroffen. Codex kann unmittelbar mit **WP-0** starten und die Arbeitspakete sequenziell umsetzen – vollständig im bestehenden Karo-Stack, ohne neue Abhängigkeiten und ohne bestehende Verträge zu gefährden.
