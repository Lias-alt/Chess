# Karo – Design- und UX-Spezifikation (Vorlage: Chess.com-Aufnahmen)

> **Status**: Verbindliche Design-Spezifikation (in diesem Schritt **keine** Implementierung, **keine** Codeänderungen)  
> **Stand**: 2026-12-29  
> **Grundlage**: Bildschirmaufnahmen in `public/assets/aistudio/` + vollständige Bestandsprüfung des aktuellen Karo-Quellcodes (`src/*`, `index.html`, `src/style.css`, `scripts/build-web.mjs`)  
> **Verbindliche Leitlinie**: Die Gestaltung, visuelle Hierarchie, Proportionen, Bedienlogik, Spiel- und Analyseoberfläche sowie die mobile Navigation orientieren sich **sehr nah an den gezeigten Chess.com-Aufnahmen**. Eigenständig bleiben ausschließlich Karos Markenidentität (Name `Karo`, Logo-Kachel `K`, eigene deutsche Texte, eigene Bildassets, Werbefreiheit, privater Kreis, Barrierefreiheit WCAG 2.2 AA).  
> **Keine Übernahme**: Geschützte Logos, Markennamen, Diamanten-/Paywall-Banner, Werbe-Interstitials, fremde Fotos/Illustrationen oder Fake-Chat/Fake-TV.

---

## 1. Analyse der drei Videos

### 1.1 Medienbestand in `public/assets/aistudio/` (Transparenz-Check)

Vor der Auswertung wurde der Medienordner geprüft:

| Zuordnung | Vorliegende Datei | Status & Umfang |
|---|---|---|
| **Video 1 – Live-Schachpartie** | `Video_Project_4__1__4abf1ca1.mp4` (`~02:50`, Smartphone Hochformat) | **Vollständig ausgewertet.** Zeigt Startseite, Spielen-Hub, Zeitauswahl, Werbe-Interstitial (ausgeschlossen), Match-Suche, VS-Intro und eine laufende 5-Minuten-Live-Partie mit Zugband und Rückblick-Navigation. |
| **Video 2 – Partieanalyse / Game Review** | *(keine separate Video-Datei im Ordner `public/assets/aistudio/` vorhanden)* | **Ehrlicher Befund**: Es liegt aktuell keine eigenständige Game-Review-MP4 vor. Abschnitt 4 kombiniert daher die belegten Analyse-Elemente aus Video 1/3 (u. a. Genauigkeitsanzeige im Spielverlauf, Coach-Avatar + Sprechblase, brillante Zug-Markierungen `!!` im Feed) mit dem **bereits implementierten Karo-Analyse-/Coach-Flow** (`src/analysis-ui.mjs`, `src/coach-voice.mjs`, `src/ai-core.mjs`). Es werden keine ungesehenen Video-Szenen erfunden. Sobald eine separate Game-Review-Aufnahme ergänzt wird, kann Abschnitt 4 gezielt nachgeschärft werden. |
| **Video 3 – Mobile Navigation & weitere Oberflächen** | `WhatsApp_Video_2026-12-28_at_22.24.09_bf5b86b9.mp4` (`00:00–01:53`, Smartphone Hochformat) | **Vollständig ausgewertet.** Zeigt Splash, Startseite inkl. Bewertungen/Freunde/Spielverlauf/Aktivitätsfeed, Taktik-/Lernpfade, Zusehen-Tab, gruppiertes `Mehr`-Menü, Spielen-Hub, `Zeit wählen`-Bottom-Sheet, Turniere, `Gegen einen Freund spielen`, `Spiel gegen Bots` und `Play Coach`-Setup. |

*(Hinweis: Im Ordner liegt außerdem eine einzelne Bilddatei `image_453b46ea.png`. Eine separate Desktop-Bildschirmaufnahme liegt nicht vor; Desktop-Ansichten übertragen exakt dieselbe Hierarchie, Farbgebung und Komponentenlogik auf Karos Sidebar-Shell.)*

---

### 1.2 Detailanalyse Video 1 – Live-Schachpartie (`00:00–02:50`)

| Zeitmarke | Ansicht / Zustand | Beobachtete UX- & Design-Details |
|---|---|---|
| `00:00–00:01` | Startseite (Mobil) | Dunkler, warmer Anthrazit-Hintergrund (`~#262421`/`#302e2b`), Profilkopf oben, Aufgaben-Karte, empfohlener Gegner, Bewertungs-Kacheln, Online-Freunde, Spielverlauf mit Ergebnis-Quadrat und Genauigkeitswert (`84,0`), großer grüner CTA `Spielen` über der unteren Tab-Leiste. |
| `00:02–00:08` | Spielen-Hub & Zeitauswahl | Zentrierter Zeitwähler (`5 min`), dominanter grüner Start-Button, gestapelte dunkle Modus-Karten (`Turniere`, `Gegen einen Freund spielen`, `Spiel gegen Bots`, `Play Coach`, `More v`). Das `Zeit wählen`-Sheet gruppiert `Bullet`, `Blitz`, `Schnellschach`, `Täglich` und markiert die aktive Wahl deutlich grün. |
| `00:09–00:24` | Vollbild-Werbung | Unterbricht den Spielfluss für ca. 15 Sekunden. → **In Karo strikt weglassen.** |
| `00:25–00:27` | Suche / Warteansicht | Ruhige Brett-Vorschau, mittiger Status (`Suche..`), eigener Name/Rating/Zeit unten fixiert, klares `×`/Abbrechen unten. |
| `00:28` | VS-Startoverlay | Beide Spieler (Avatar, Name, Rating, Farbe) erscheinen kurz zentriert über dem Brett (`~1 s`), danach sofortiger Übergang in die aktive Partie. |
| `00:29–00:38` | Erster Zug & Auto-Abbruch | Über der eigenen Spielerzeile läuft ein klarer Hinweis-Countdown bis zum ersten Zug. Beim Antippen einer Figur (`e2`) erscheinen ruhige Zielfeld-Punkte/Ringe; nach `e2–e4` wechselt die Uhr sofort auf Schwarz. |
| `00:38–02:04` | Aktive Live-Partie | **Dauerhaft sichtbar**: (1) kompakter Top-Header (Marke + Verbindungsicon), (2) einzeiliges horizontales **Zugband** direkt über der Gegnerzeile, (3) **Gegner-Spielerleiste** (Avatar, Name, Rating, geschlagene Figuren + Materialvorteil `♙+9`, Uhr rechts im Kontrastkasten), (4) **vollbreites quadratisches Brett**, (5) **eigene Spielerleiste** (gleicher Aufbau), (6) **untere Aktionsleiste** (`Optionen`, `Chat`, `Zurück`, `Vor`). |
| `02:05–02:20` | Stellungs-Rückblick während der Partie | `Zurück`/`Vor` blättern durch bereits gespielte Züge, Start- und Zielfeld sind klar hervorgehoben. **Die Live-Uhr läuft im Hintergrund sichtbar weiter.** Ein eigener Zug erfordert den Rücksprung zur Live-Stellung. |
| `02:30–02:49` | Rochade, Schlagen & Fehlerfeedback | Sanfte Figurengleitbewegung, sofortiges Update von Materialvorteil (`+12`) und Uhren. Unzulässiger Zugversuch löst eine kurze, eindeutige Rot-Markierung aus. |

---

### 1.3 Detailanalyse Video 3 – Mobile Navigation & weitere Oberflächen (`00:00–01:53`)

| Zeitmarke | Oberfläche | Beobachtete Gestaltung, Anordnung & Interaktion |
|---|---|---|
| `00:00–00:03` | Splash & App-Shell | Warmer dunkelgrauer Hintergrund, zentrierte grüne Figur über dezenter Brett-Silhouette; danach sofortige Shell mit Ladeindikator, dauerhaftem grünem CTA (`Spielen`) und **5-Tab-Navigation** (`Startseite`, `Taktikaufgaben`, `Lernen`, `Zusehen`, `Mehr` mit rotem Zähler-Badge `7`). |
| `00:04–00:05` | Startseite (oberer Bereich) | Top-Bar: Avatar + Streak-Badge (`5`) links, Wortmarke mittig, Diamant/Einstellungen/Nachrichten rechts (Diamant entfällt in Karo). Darunter: horizontal scrollbares Aufgaben-Karussell (`Taktikaufgaben` mit goldener Fortschrittsleiste + grünem `Solve!`, rechts angeschnitten `Tägliche`), `Empfohlener Gegner`-Karte (Avatar, Name, Rating + `3 Tage`, grüner quadratischer Herausfordern-Button), horizontal scrollbare `Bewertungen`-Kacheln (`Schnellschach`, `Bullet`, `Blitz`, `Täglich`, `Taktikaufgaben`, `Vollständige Statistiken`) mit farbigem Icon + fetter Zahl (`tabular-nums`). Über der Tab-Leiste klebt die **geteilte CTA-Leiste**: links Zeitpill (`5 min`), rechts breiter grüner **`Spielen`**-Button mit dezenter dunkler 3D-Unterkante. |
| `00:06–00:29` | Taktikaufgaben- & Lernpfade | Vertikaler illustrierter Stufenpfad mit nummerierten Knoten (aktiver Knoten grün mit `Nächste`-Badge darüber), **Coach-Porträt + weiße Sprechblase** (`„Lerne, wie man Figuren schlägt.“`), farblich abgesetzte Kapitel-Header (Teal `Lerne zu spielen`, Orange `Intermediate`, Blau/Violett `Eröffnungen`/`Strategie`/`Fortgeschrittene Taktik`/`Fortgeschrittene Endspiele`/`Fortgeschrittene Strategie`). Unten fixe Aktionsleiste: links quadratisches Listen-Icon, rechts breiter grüner Primär-Button (`Solve Puzzles` / `Nächste Lektion`). *(iOS-Batteriewarnung bei `00:08` ignoriert.)* |
| `00:30–00:35` | Zusehen (Watch) | Events, News, Streamer-Avatare, laufende GM/IM-Partien, Zeitplan-Leiste. → **Für Karos privaten Kreis nicht erforderlich** (siehe 1.4). |
| `00:36–00:43` | **`Mehr`-Menü (Drawer/Sheet)** | Sehr saubere, gruppierte Icon+Label-Listen: **Konto** (Jahresrückblick, Profil, Statistiken, Design, Auszeichnungen, Freunde, Nachrichten mit rotem Kreis-Badge `7` synchron zum `Mehr`-Tab, Einstellungen, Support; *Mitgliedschaft entfällt*), **Lernen** (**Analyse**, Explorer, Tiefe Einblicke, Vision, Videos, Solo-Schach, Training), **Verbinden** (Events, Bestenlisten, Clubs, Neuigkeiten etc.). **Haupt-Vorbild für Karos mobile Navigation!** |
| `00:44–00:59` | Startseite (gescrollt) | `Freunde`-Karussell (`Alle ansehen`, Avatar, `Online vor 1 Stunde`, dunkler `Herausford...`-Button), `Spielverlauf 85` (rechts `Genauigkeit`-Link, einzeilige Zeilen mit Modus-Icon, Gegner + `(Rating)`, Ergebnis-Quadrat `+` grün / `-` rot / `=` grau, rechts grüner Stern-Button **oder** numerische Genauigkeit wie `84,0`), `Aktivitätsfeed` (`+ Beitrag erstellen` + Zahnrad, Karten mit Rating-Meilensteinen, Streaks, Mini-Brettern inkl. `!! d4` / `!! xf6`, Gefällt-mir/Kommentar/Teilen). |
| `01:00–01:05` | Spielen-Hub & **`Zeit wählen`**-Sheet | Header mit Zurück-Pfeil + zentriertem `Spielen`, Illustration oben, breite Zeit-Schaltfläche (`5 min` / `1 min` / `3 Tage` mit Chevron `▾`), massiver grüner **`Partie starten`**-Button mit dunklerer Unterkante. Darunter dunkle Karten (`Turniere`, `Gegen einen Freund spielen`, `Spiel gegen Bots`, `Play Coach`, `More v`). Das modale Bottom-Sheet **`Zeit wählen`** (`×` links, zentrierter Titel) gruppiert `Bullet` (`1 min`, `1+1`, `2+1`), `Blitz` (`3 min`, `3+2`, `5 min` mit **grünem 2px-Aktivrahmen**), `Schnellschach` (`10 min`, `10+5`, `15+10`), `Täglich` (`1 Tag`, `3 Tage`, `7 Tage`), `Mehr Bedenkzeiten v`. |
| `01:06–01:14` | Turniere & Gegen einen Freund | `Turniere`: 2 Unterstrich-Tabs (`Jetzt` mit grüner Linie / `Täglich`), kompakte Zeilen mit Modus-Icon, Titel (`5 + 0 Blitz Arena`), Spielerzahl, Countdown (`Endet in 1:10`) + Chevron `>`. `Gegen einen Freund spielen`: Schnell-Aktionen (Kontakte, Einladen, QR, Herausforderungslink; *Facebook entfällt in Karo*), Suchfeld, Freundesliste (`Freunde 9` + `Bestenlisten`) mit Avatar, Rating, `···`-Menü und quadratischem Brett-Herausfordern-Icon. |
| `01:15–01:28` | Bots-Auswahl & Play Coach Setup | `Spiel gegen Bots`: oben gewählter Bot-Avatar + Name/Rating + **weiße Sprechblase** (`Hi, I'm Zach! Let's play!`), kategorisiertes **5-Spalten-Raster** aus Bot-Karten (gewählte Karte mit grünem Rahmen), **2-zeilige sticky Bottom-Bar**: Zeile 1 = `Optionen ▾` links + **3-fach Farbwahl-Segment (`Weiß | ? | Schwarz`)** mit weißem Aktivrahmen; Zeile 2 = vollbreiter grüner **`Spielen`**-Button. `Play Coach`: oben Coach-Avatar + **weiße Sprechblase**, Zahnrad rechts, darunter **vollbreite Brett-Vorschau (`#eeeed2` / `#769656`)**, gleiche 2-zeilige sticky Bottom-Bar (`Neu im Schach ▾` + `Weiß | ? | Schwarz` / **`Spielen`**). |
| `01:36–01:53` | Paywall & Rücknavigation | Kurz gezeigter Abo-/Paywall-Screen (`01:42–01:43`) → **in Karo strikt weglassen**. Rücksprung über `Mehr`, Lernpfad und Startseite bestätigt die schnelle, konsistente Tab-Struktur. |

---

### 1.4 Übernahme-Entscheidung für Karo

| Bereich | Direkt übernehmen (nah an der Vorlage) | Für Karo anpassen | Bewusst weglassen |
|---|---|---|---|
| **Farb- & Kontrastsystem** | Warmer dunkler Anthrazit-Aufbau (`#262421` / `#302e2b` / `#21201d`), starker grüner Primär-CTA (`#81b64c`), hohe Kontraste, abgerundete dunkle Karten, fette `tabular-nums`-Zahlen. | Karo-Wortmarke & `K`-Zeichen; alle Text-/Button-Kombinationen auf **WCAG 2.2 AA (≥ 4,5:1)** prüfen; High-Contrast-Modus beibehalten. | Chess.com-Grün-Bauernlogo, fremdes Wordmark, Diamant-Akzente. |
| **Mobile Navigation** | **5-Tab-Bottom-Bar** + gruppiertes **`Mehr`**-Sheet mit rotem/klarem Benachrichtigungs-Badge; auf Startseite **geteilte Sticky-CTA-Leiste** (`5 min | Spielen`). | 5 Tabs passend zu Karo: **`Start`**, **`Spielen`**, **`Rätsel`**, **`Lernen`**, **`Mehr`** (öffnet `Analyse`, `Eröffnungen`, `Profil`, `Freunde`, `Einstellungen`, `Turniere`). | `Zusehen / Watch`-Tab (kein Live-TV im privaten Kreis). |
| **Spielen-Hub & Zeitwahl** | Zentrierter Hub mit `Zeit-Button`, großem grünem **`Partie starten`**, gestapelten Modus-Karten, modalem **`Zeit wählen`**-Bottom-Sheet mit grünem Aktivrahmen. | Kartentexte auf Karo abgestimmt (`Online-Partie`, `Gegen Freund`, `Gegen KI-Bots`, `Mit Karo-Coach`, `Turniere`, `Lokal / Mehr`). | Vollbild-Werbung, Paywall-Hinweise, anonyme Matchmaking-Queue. |
| **Bot- & Coach-Setup** | Top-Avatar + Sprechblase, Kategoriekarten (Bots) bzw. Brettvorschau (Coach), sticky Bottom-Bar mit Farbwahl **`Weiß | ? | Schwarz`** und grünem **`Spielen`**-Button. | Nutzt Karos bestehende Bots (`LocalBotEngine` & KI-Bots in `src/ai-core.mjs`) und den **vorhandenen Karo-Coach-Avatar** (`/src/assets/images/karo_coach_avatar_1798491945103.jpg`). | Externe Marken-Bot-Namen/Porträts. |
| **Live-Partie** | Vollbreites Brett, horizontales **Zugband**, Gegner-/Eigen-**PlayerBar** mit eingebettetem **Uhrkasten rechts** & Materialvorteil, `Optionen`/`Zurück`/`Vor` unten, laufende Uhr beim Rückblick, kurzes VS-Overlay. | **Kein Attrappen-Chat** im MVP (stattdessen `Brett drehen` / `Live`-Sprung); explizites Verbindungsbanner bei `reconnecting`/`4001`/`4003`/`4009`; Tastatur-Zugpanel aufklappbar. | Werbe-Popups, Diamanten, Länderflaggen-Zwang. |
| **Analyse / Game Review** | Coach-Porträt + Sprechblase als zentraler Begleiter, **Bewertungsbalken**, kompakte 2-spaltige Zugliste, farbige Zug-Badges, Ergebnis-/Genauigkeits-Übersicht, Klick-Kurve. | Karos bereits laufender **Zug-1-Coach-Walkthrough** mit **automatischer Sprachausgabe (ohne `Vorlesen`-Button)**; klare **`≈`-Kennzeichnung** bei der lokalen Alpha-Beta-Suche; austauschbarer Engine-Vertrag. | Bezahl-Badges („Freischalten“), irreführende Profi-Engine-Versprechen. |
| **Startseite** | `Taktikaufgaben`-Fortschrittskarte, `Freund herausfordern`-Karte, `Bewertungen`-Kacheln, `Freunde`-Reihe, kompakter `Spielverlauf` (`+`/`-`/`=` Quadrat). | Ratings nur anzeigen, wenn echte Werte existieren (keine Fake-Zahlen!); private Gruppen-Aktivität statt öffentlichem Welt-Feed. | Promo-Banner, Affiliate-/Shop-Karten, öffentliche Streamer-Kacheln. |

---

## 2. Konkrete Designvorgaben für Karo

### 2.1 Visuelle Identität & Farbwechsel

Der bisherige Karo-Stand nutzt ein dunkelgrünes Wald-Theme (`--page: #101714`, `--surface: #19231e`, `--accent: #c8ed83`). Um die **gewünschte Nähe zu Chess.com** klar und konsistent umzusetzen, wird die Palette auf ein **warmes dunkles Anthrazit-System mit kräftigem Schach-Grün** umgestellt. Alle bestehenden CSS-Variablennamen bleiben erhalten, damit keine vorhandene Ansicht bricht:

| Token | Bisher (Karo Waldgrün) | Neu (Vorlage-nah Anthrazit + Grün) | Verwendung | Kontrast zu `--text` / Ink |
|---|---|---|---|---|
| `--page` | `#101714` | **`#262421`** | App-Hintergrund | `13,8 : 1` mit `#f0efec` |
| `--sidebar` | `#141d19` | **`#21201d`** | Desktop-Sidebar & mobile Tab-Bar | `14,6 : 1` |
| `--surface` | `#19231e` | **`#302e2b`** | Karten, Panels, Bottom-Sheets | `11,6 : 1` |
| `--surface-raised` | `#202c25` | **`#3c3934`** | Hover, aktive Zeilen, Eingabefelder, Modals | `9,6 : 1` |
| `--surface-soft` | `#1b2721` | **`#2a2825`** | PlayerBar, Zugband, ruhige Unterflächen | `12,8 : 1` |
| `--line` | `#2a3730` | **`#45423d`** | Trennlinien & dezente Kartenrahmen | — |
| `--line-strong` | *(neu)* | **`#5c5851`** | Sekundärbutton-Rahmen, Sheet-Trenner | — |
| `--text` | `#eef2ec` | **`#f0efec`** | Primärtext | — |
| `--muted` | `#a4b0a7` | **`#bdb8b0`** | Sekundärtext, Labels | `6,8 : 1` auf `--surface` |
| `--quiet` | `#7f8d83` | **`#9c968d`** | Zugnummern, dezente Zeitstempel | `4,7 : 1` auf `--surface` |
| `--accent` | `#c8ed83` | **`#81b64c`** | Primärer CTA (`Spielen`, `Partie starten`), Aktivrahmen, Fokus-Highlight | `>= 4,5 : 1` prüfen! |
| `--accent-hover` | *(neu)* | **`#96c860`** | Hover/Press auf Primär-Buttons | — |
| `--accent-shadow` | *(neu)* | **`#4f7827`** | 3D-Unterkante bei Haupt-CTA (dezenter Chess.com-Stil: `border-bottom: 3px solid`) | — |
| `--accent-ink` | `#172116` | **`#111c08`** | Text auf `--accent`-Buttons (weißer Text hätte auf `#81b64c` nur `2,5:1` → **für WCAG 2.2 AA dunkler Ink `#111c08` = `7,6:1`!**) | **`7,6 : 1`** |
| `--danger` | *(neu)* | **`#ca3431`** | Verlust-Quadrat `-`, Aufgabe-Bestätigung, Fehler, ungelesen-Badge | `5,1 : 1` mit `#ffffff` |
| `--warm` / `--warning` | `#e7ae89` | **`#e6a64c`** | Zeitwarnung (< 20 s), Ungenau/Fehler-Akzente, Hinweise | `7,4 : 1` auf `--surface` |
| `--win` | *(neu)* | **`#81b64c`** | Gewinn-Quadrat `+` | — |
| `--draw` | *(neu)* | **`#7d7973`** | Remis-Quadrat `=` | — |

> **Wichtige Kontrast-Entscheidung (WCAG 2.2 AA)**: Auf den grünen Hauptbuttons (`#81b64c`) wird **kein** weißer Text verwendet (zu geringer Kontrast). Entweder dunkler Text `#111c08` (`7,6:1`) **oder** dunkleres sattes Grün `#4d7c27` mit weißem Text `#ffffff` (`5,1:1`). Empfehlung: **`#81b64c` mit `#111c08`** für hohe Leuchtkraft und maximale Lesbarkeit (alternativ optionales dunkleres Button-Grün `#53852a` + `#ffffff` im High-Contrast-Modus testen).

### 2.2 Schachbrett-Farben (`.cm-chessboard.karo`)

Vorlage-nah an das klassische grüne Chess.com-Brett, mit sehr guter Figurenerkennbarkeit:
- Helle Felder (`.square.white`): **`#eeeed2`** (bisher `#d7ddc6` – optional per Design-Voreinstellung `Salbei` beibehalten).
- Dunkle Felder (`.square.black`): **`#769656`** (bisher `#66836b`).
- Letzter Zug (`.marker-square`): **`#f6f669`** mit `opacity: 0.55` (überdeckt Hell und Dunkel gleich gut sichtbar).
- Ausgewählte Figur (`.marker-frame-primary`): **`#f6f669`** mit `opacity: 0.95`.
- Mögliche Zielfelder (`.marker-dot`): **`#141a0d`** mit `opacity: 0.28` (ruhige Punkte wie im Video).
- Unzulässiger Zug / Schach: **`#e04a3f`** (kurzer Blitz/Rahmen).
- Pfeile (`Arrows`): Bester Zug **`#81b64c`** (`0.88`), Alternative **`#5a9cf0`** (`0.78`), Drohung/Fehler **`#e04a3f`** (`0.82`), Hinweis **`#e6a64c`** (`0.80`).

### 2.3 Kategorie-Farben (Bewertungs-Kacheln & Navigation)

| Kategorie | Akzentfarbe (nur Icon/Akzentlinie) |
|---|---|
| Schnellschach / Rapid | `#81b64c` (Grün) |
| Bullet | `#e6a64c` (Bernstein/Gold) |
| Blitz | `#f0c419` (Gelb-Gold) |
| Täglich / Daily | `#d6a46b` (Warmes Holz) |
| Taktikaufgaben / Rätsel | `#e8944f` (Orange) |
| Lernen / Coach | `#5a9cf0` (Blau) |
| Analyse | `#26b8a8` (Teal) |

### 2.4 Typografie, Radien, Schatten & Button-Hierarchie

- **Schriftfamilie**: `Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif` (keine kostenpflichtigen Webfonts nötig!).
- **Zahlen**: Überall bei Uhren, Ratings, Genauigkeit, Zughistorie und Differenzen zwingend **`font-variant-numeric: tabular-nums`**.
- **Hierarchie**:
  - Haupt-Überschrift (`h1`): `clamp(24px, 2.8vw, 34px)`, `750`, `letter-spacing: -0.03em`.
  - Abschnitts-Titel (`h2`): `18–20px`, `750`.
  - Karten-Titel (`h3`): `15px`, `700`.
  - Body: `14–15px`, `line-height: 1.5`.
  - Uhren (PlayerBar): `clamp(18px, 4.5vw, 22px)`, `800`, `tabular-nums`.
  - Meta/Badges: `11–12px`, `700`.
- **Radien**:
  - Karten / Bottom-Sheets: `14px` (kompakter & dichter als bisher `18px`, näher an Video 1/3).
  - Buttons / Eingabefelder / Uhrenkasten: `10px`.
  - Kleine Chips / Ergebnis-Quadrate (`+`/`-`/`=`): `6px`.
  - Avatare: `8px` abgerundetes Quadrat (Spieler) bzw. `999px` Kreis (Karo-Coach-Avatar).
- **Button-Stufen**:
  1. **Hero-CTA** (`.button-cta`): `--accent`, `border-bottom: 3px solid var(--accent-shadow)`, `min-height: 52px`, `font-size: 16px`, `font-weight: 800`. Nur 1× pro Viewport (z. B. `Spielen`, `Partie starten`, `Nächster Zug`).
  2. **Primär** (`.button-primary`): `--accent`, `min-height: 44px`, `font-weight: 750`.
  3. **Sekundär** (`.button-secondary`): `--surface-raised`, `1px solid var(--line-strong)`, `min-height: 44px`.
  4. **Ghost / Icon** (`.icon-button`, `.nav-bar-btn`): transparent oder `--surface-soft`, `min-height: 44px`, `min-width: 44px`.
  5. **Gefahr** (`.button-danger`): `--danger` (nur in Bestätigungsdialogen wie `Partie aufgeben`).

---

## 3. Aufbau der Live-Spieloberfläche

### 3.1 Spielen-Hub (vor dem Spielstart)

Ersetzt innerhalb von `#view-play` das gleichzeitige Untereinander-Stapeln von Online-Lobby, lokalem Match-Formular und Brett (nur sichtbar, wenn **keine** aktive Partie im Fokus ist):

1. **Kompakter Header**: Zurück-Link (auf Mobilgeräten) + zentrierter Titel `Spielen`.
2. **Primärblock (wie Video 3 `01:00–01:02`)**:
   - Große Zeitkontroll-Schaltfläche (`Blitz · 5 min` mit Kategorie-Icon und Chevron `v`) → öffnet **`<dialog>` / Bottom-Sheet `Zeit wählen`**.
   - Darunter voller Breite **`Partie starten`** (Hero-CTA `.button-cta`).
3. **Modus-Karten (vertikale Stack-Liste auf Mobil, 2-Spalten-Grid auf Desktop)**:
   - `Gegen einen Freund spielen` (öffnet kompakte Freundes-/Einladungsliste inkl. Suche & Direkt-Herausfordern)
   - `Gegen Bots spielen` (öffnet Bot-Auswahl)
   - `Mit Karo-Coach spielen` (öffnet Coach-Setup)
   - `Turniere` (führt zu Turnier-Übersicht `Jetzt` / `Täglich` / Lokal)
   - `Mehr v` (klappt progressiv `Lokal am Gerät`, `Korrespondenz / Daily`, `Eigene Bedenkzeit` auf)
4. **Aktive & offene Partien** (nur wenn vorhanden): kompakte Zeilen mit direktem `Weiter spielen`-Button.

### 3.2 `Zeit wählen`-Bottom-Sheet (`<dialog id="time-control-dialog">`)

Direkt nach Vorlage Video 3 (`01:03–01:05`):
- **Header**: Titel `Zeit wählen` + `×`-Schließenbutton.
- **Kategorien** (jeweils 3-Spalten-Grid gleich großer Tasten, `min-height: 46px`, aktive Wahl mit **2px `--accent`-Rahmen** und leicht aufgehelltem Hintergrund):
  - `Bullet`: `1 min`, `1+1`, `2+1`
  - `Blitz`: `3 min`, `3+2`, `5 min` *(Standard aktiv)*
  - `Schnellschach`: `10 min`, `10+5`, `15+10`
  - `Täglich`: `1 Tag`, `3 Tage`, `7 Tage`
- **Akkordeon `Mehr Bedenkzeiten v`**: `5+3`, `15 min`, `30 min`, plus Formular für **Eigene Zeit** (`Grundzeit + Inkrement`).
- **Footer**: `Übernehmen` (schließt Sheet und aktualisiert Hub- & Home-CTA-Zeitpill).

### 3.3 Bot- & Coach-Setup (wie Video 3 `01:15–01:28`)

- **`Spiel gegen Bots`**:
  - Oben: gewählter Bot (Avatar, Name, Spielstärke-Stufe, **helle Sprechblase mit dunklem Text** bzw. kontraststarkem Bubble-Rand).
  - Mitte: scrollbares **5-Spalten-Kartenraster** (Mobil; Desktop entsprechend breiter), kategorisiert nach Spielstärke; ausgewählte Karte mit **2px `--accent`-Rahmen**.
  - Unten (**2-zeilige sticky Bottom-Bar**, exakt nach Video 3 `01:16–01:19`):
    - Zeile 1: `Optionen ▾` links + **3-fach Farbwahl-Segment (`Weiß | ? | Schwarz`)** mit deutlichem Aktivrahmen.
    - Zeile 2: vollbreiter grüner Hero-CTA **`Spielen`**.
- **`Mit Karo-Coach spielen`**:
  - Oben: **Karo-Coach-Avatar** (`karo_coach_avatar_1798491945103.jpg`) + Sprechblase (nutzt bestehende `createCoachBubble`).
  - Mitte: quadratische Live-Brettvorschau (`#eeeed2` / `#769656`) mit allen Startfiguren.
  - Unten (**2-zeilige sticky Bottom-Bar**, exakt nach Video 3 `01:27`):
    - Zeile 1: Stufen-Dropdown (`Einsteiger` / `Geübt` / `Fortgeschritten`) + **3-fach Farbwahl-Segment (`Weiß | ? | Schwarz`)**.
    - Zeile 2: vollbreiter grüner Hero-CTA **`Spielen`**.
  - Respektiert Einstellung `liveMoveBadges` (Standard: nur gegen Bots).

### 3.4 Suche / Warte-Overlay & VS-Startintro

- **Warte-Zustand**: Brett bleibt im Hintergrund sichtbar; dezente Karte darüber zeigt „Warte auf Annahme durch [Name]“ bzw. „Spielraum offen – warte auf Gegner“, gewählte Zeitkontrolle und `Abbrechen`-Button (kein Fake-Matchmaking).
- **VS-Overlay** (`≤ 900 ms`, bei `prefers-reduced-motion` / `data-reduced-motion="true"` **deaktiviert**): Zeigt beide Avatare, Namen, echte Ratings (nur falls vorhanden) und Farbe zentriert über dem Brett, danach nahtloser Übergang.
- **Vor dem 1. Zug**: Kompakte Statuszeile über der eigenen Spielerleiste („Warte auf ersten Zug · Abbruch möglich“).

### 3.5 Aktive Live-Partie (Fokus-Workspace)

Wenn eine Online-Partie aktiv ist, setzt `online-ui.mjs` `data-live-focus="true"` auf `#view-play`:

1. **Verbindungs-Banner** (nur bei Problemen sichtbar):
   - `open`: nur ruhiger, dezenter Punkt im Header (keine Textzeile, keine Unruhe).
   - `reconnecting`: Banner „Verbindung unterbrochen – verbinde neu…“ + manueller `Neu verbinden`-Button.
   - `4001` / `4003`: Banner „Sitzung abgelaufen / kein Zugriff“ + `Zur Anmeldung`.
   - `4009`: Banner „Partie ist in einem anderen Tab/Gerät geöffnet“ + `Hier übernehmen`.
   - `503` (Express-Vorschau ohne DO): ruhige Hinweiskarte „Live-Server im Vorschau-Modus nicht aktiv“ (keine Mock-Daten).
2. **Horizontales Zugband (`MoveStrip`, Mobil)** bzw. **2-spaltige Zugliste (Desktop)**:
   - Mobil direkt über der Gegner-`PlayerBar`, einzeilig scrollbar mit Snap, aktueller Halbzug hervorgehoben (`aria-current="step"`).
   - Desktop als 2-spaltige Tabelle (`1. | e4 | d5`) mit Scroll-Lock auf den neuesten Zug (pausiert während Rückblick).
3. **Spielerleisten (`PlayerBar` oben = Gegner, unten = eigener Spieler)**:
   - Links: `Avatar` (36×36px, `border-radius: 8px`), Name (`700`), darunter Rating (nur falls echt vorhanden) + geschlagene Figuren + Materialvorteil (`+3`, rein clientseitig aus FEN berechnet).
   - Rechts: eingebetteter **Uhrkasten** (`min-width: 82px`, `min-height: 40px`, `tabular-nums`).
     - Inaktiv: `--surface-soft`, gedimmter Text.
     - **Am Zug**: heller Kontrast (`#f0efec` mit `#111c08` Text **oder** `--accent`-Rahmen + kleines Uhr-Icon + Screenreader-Label `Am Zug`).
     - **< 20 s**: `--danger`-Akzentrahmen + warnendes Icon (Pulsieren nur ohne `reduced-motion`).
4. **Persistentes Schachbrett (`cm-chessboard`)**:
   - **Wird genau einmal pro Container gemountet** – kein `destroyBoard()` mehr bei jedem `render()`!
   - Updates laufen ausschließlich über `setPosition(fen, animate)`, `setOrientation(color)`, `removeMarkers()` / `addMarker()`, `removeArrows()` / `addArrow()`.
   - Optional (wenn `liveMoveBadges === "always"` bzw. Bot-Partie): bestehende `board-overlays.mjs`-Abzeichen direkt am Zielfeld.
5. **Rückblick-Navigation (`viewPly`)**:
   - Lokaler Lesekursor getrennt vom autoritativen Server-`snapshot`.
   - `Zurück` (`◄`) / `Vor` (`►`) / `Anfang` (`|◄`) / `Ende` (`►|`) blättern durch die gespielten Züge.
   - Die Live-Uhr läuft sichtbar weiter; ein eingehender Gegnerzug aktualisiert `snapshot`, **reißt den Nutzer aber nicht aus dem Rückblick**.
   - Im Rückblick erscheint ein klarer Hinweis-Button **`Zur Live-Stellung`**; Brett-Zugeingabe ist erst wieder bei `viewPly === null` erlaubt.
6. **Spielaktionen**:
   - **Mobil** (5-Slot-Bottom-Bar über dem unteren Rand, `height: 58px + safe-area`): `Optionen`, `Brett drehen`, `Zurück`, `Vor`, `Live` (deaktiviert, wenn bereits live).
   - `Optionen` öffnet `<dialog id="online-options-dialog">` mit `Remis anbieten`, `Aufgeben`, `Abbruch` (nur vor Zug 1), `Koordinaten`, `Sound`, `Zug per Tastatur`, `PGN kopieren`.
   - **Desktop**: `Remis anbieten`, `Aufgeben`, `Brett drehen`, `Optionen` direkt im rechten Panel sichtbar.
   - **Kein `window.confirm()` mehr!** Aufgabe und Remis-Angebot nutzen ein eigenes In-App-`<dialog>` mit klarem Text und `Abbrechen`-Defaultfokus.
7. **Partieende-Karte (`PostGameCard`)**:
   - Kompaktes Ergebnis-Header (`Gewonnen` / `Verloren` / `Remis` + Grund: Matt, Zeit, Aufgabe, Einigung).
   - Zwei klare Hauptaktionen: **`Partie analysieren`** (ruft `queueAnalysisPgn(pgn, { autoReview: true, playerColor, source: "online", returnTo })` auf) und **`Rematch`**.
   - Sekundär: `Neue Partie`, `Zur Lobby`.

---

## 4. Aufbau der Partieanalyse

> **Wichtiger Bestandshinweis**: Karo verfügt bereits über einen funktionierenden Game-Review-Flow ab **Zug 1** mit **Coach-Avatar**, **Sprechblase**, **automatischer Sprachausgabe (`gemini-3.8-flash-lite-tts` + `de-DE`-Fallback, bewusst ohne `Vorlesen`-Button)** und **schnellen, ehrlichen Verbesserungskommentaren (`gemini-3.5-flash-lite`)**. Dieses Design baut direkt darauf auf und ordnet die Oberfläche nach dem Vorbild einer klaren, ruhigen Chess.com-Analyse neu an.

### 4.1 Kern-Ablauf (Game Review ab Zug 1)

1. **Einstieg**: Klick auf `Partie analysieren` (nach Online-/Bot-/Lokalpartie) oder PGN-Import im Analyse-Tab öffnet `#view-analysis`.
2. **Startzustand (`Start · 0 / N`)**:
   - Das Brett zeigt die Startstellung, der Coach begrüßt mit Avatar + Sprechblase + kurzem Einstiegs-Hinweis und den Buttons `Review starten` / `Nächster Zug >`.
3. **Zug-für-Zug-Durchlauf (`Zug X / N`)**:
   - Startet gezielt bei **Zug 1** (`reviewOrdered[0].nodeId`).
   - Im rechten Panel (Desktop) bzw. direkt unter dem Brett (Mobil) steht die **Coach-Sprechblase** prominent ganz oben:
     - Runder Coach-Avatar (`52px` Desktop / `44px` Mobil) mit sanftem Sprech-Ring (bei `reduced-motion` statisch).
     - Sprechblasen-Kopf: **Zug-Badge** (Symbol + Farbe + Kategorie) + **Überschrift** (`e4 · Bester Zug` / `Dh5 · Fehler`) + dezenter **Live-Sprech-Punkt** (`.karo-coach-live-dot` `Spricht …`, **kein `Vorlesen`-Button!**).
     - **Ehrlicher, konkreter KI-Text**: benennt präzise, was am Zug gut oder problematisch war und was besser gewesen wäre (ausschließlich belegte Züge aus `Besser:` / `Alternativen:`, keine erfundenen Notationen).
     - **Tipp-Leiste** (`.karo-coach-tip`): konkrete Alternative als anklickbarer Button **`Alternative ansehen`** (fügt Nebenvariante im `AnalysisTree` ein).
     - **Step-Steuerung direkt in der Blase**: `Zug X / N` + `< Zurück` + grüner **`Nächster Zug >`**-Button.
   - Die Sprachausgabe (`sharedCoachSpeaker`) spricht den Kommentar automatisch, sofern `preferences.coachAutoSpeak` aktiv ist (Standard: `true`). Bei manuellem Weiterklicken wird laufendes Audio sauber abgebrochen und sofort der neue Zug gesprochen.
4. **Brett-Visualisierung pro Zug**:
   - **Bewertungsbalken (`EvalBar`)**:
     - Desktop (`≥ 961px`): vertikal links neben dem Brett (`28px` breit), Weiß unten (bzw. invertiert bei `flipped`), klarer Textwert `≈ +1.2` / `≈ M3`.
     - Mobil (`≤ 760px`): **horizontal über dem Brett** (`20px` hoch) – spart kostbare Breite, sodass das Brett nahezu vollbreit bleibt!
   - **Pfeile (`Arrows`)**: zeigt den besten Suchzug (grün) und bei Fehlern/Patzern optional den gespielten Zug (rot) bzw. die Hauptalternative (blau). Umschaltbar über den Toggle `Pfeile`.
   - **Zielfeld-Badge** (`.karo-board-badge`): rundes Abzeichen in der oberen rechten Ecke des Zielfelds (Farbe + Symbol, identisch zur Zugliste).
5. **Zusammenfassung & Bericht**:
   - **Bewertungskurve (`EvalGraph`)**: anklickbares SVG mit Null-Linie, gefüllter Vorteilsfläche, farbig markierten Wendepunkt-Punkten (`Blunder`/`Miss`/`Brilliant`) und hervorgehobenem aktuellem Zug; Tastatur-Slider-Alternative für Barrierefreiheit.
   - **Genauigkeits- & Zählübersicht**: Weiß vs. Schwarz nebeneinander (2-Spalten-Karte), darunter kompakte Häufigkeitszeilen pro Klassifikation. **Wichtig**: Wenn `engine.meta.calibrated === false`, wird die Anzeige explizit als **`Näherung · lokale Suche`** gekennzeichnet!
   - **Schlüsselmomente**: anklickbare Chips für die größten Wendepunkte und verpassten Chancen.
   - **Zurück zur Herkunftspartie**: Bei Übergang aus einer Partie erscheint oben links **`← Zur Partie`**.

### 4.2 Tab-Struktur der rechten Spalte (verhindert langes Scrollen)

Statt alle Karten (Review, Zugliste, Engine, Variantenbaum, Stellungs-Editor, PGN-Import/Export) untereinander zu stapeln, nutzt die Analyse-Spalte **4 kompakte Tabs** (WAI-ARIA `role="tablist"`):

| Tab | Inhalt |
|---|---|
| **`Bericht`** *(Standard nach `autoReview`)* | Coach-Sprechblase + `Zug X / N`-Steuerung, Genauigkeit/Zähler (mit Näherungs-Hinweis), klickbare `EvalGraph`-Kurve, Schlüsselmomente, Gesamtfazit. |
| **`Züge`** | Kompakte 2-spaltige Zugliste (`1. e4 e5`) mit Zug-Badges, Nebenvarianten eingerückt, direkte Klick-Navigation, Sprungbuttons `|◄`, `◄`, `►`, `►|`. |
| **`Engine`** | Engine-Status & Meta-Info (`Karo Suchengine (Zwischenlösung)` / austauschbar), Tieflauf-/Auto-Analyse-Toggle, Top-3–5-Kandidatenzeilen mit Hover-Pfeilvorschau & Klick zum Einsetzen, `Ganze Partie prüfen` inkl. Fortschritt + `Abbrechen`. |
| **`Editor & PGN`** | Stellung bearbeiten (`Leeres Brett`, `Stellung übernehmen`, `Bearbeitung abbrechen`), FEN-Anzeige/-Import, `PGN laden`, `PGN exportieren`. *(Hinweis: `textarea[placeholder]` und bestehende Button-Labels exakt erhalten, siehe Abschnitt 8!)* |

### 4.3 Engine-Ehrlichkeit & Austauschbarkeit (`EngineMeta`)

Die lokale Engine (`src/analysis-search.mjs`) ist eine reine JavaScript-Alpha-Beta-Suche (Tiefe `1..5`, einfache Material- & Zentralisierungs-Heuristik, keine Transpositionstabelle, keine Ruhesuche).

Verbindliche Regeln für alle Analyse-Ansichten:
1. **Präfix `≈` bei unkalibrierter Suche**: Alle Scores der lokalen Suche erscheinen als `≈ +0.40`, `≈ -1.80`, niemals als vermeintlich exakte Stockfish-Bewertung.
2. **Sichtbares Engine-Badge**: `Näherung · lokale Suche (Tiefe N)` – verschwindet erst automatisch, sobald eine kalibrierte Engine (`calibrated: true`, z. B. Stockfish-WASM) angebunden ist.
3. **Klare Trennung**: Taktische Suchzahlen kommen aus `AnalysisEngine` (`src/analysis-engine.mjs`); verständliche Erklärungen & Tipps kommen aus dem KI-Coach (`src/ai-core.mjs`, `POST /api/ai/review-moves`) und dürfen **nur belegte Züge** nennen.
4. **Austauschbarer Vertrag** (abwärtskompatibel ergänzen in `src/analysis-engine.mjs`):
   ```ts
   export interface EngineMeta {
     id: string;                // "karo-alphabeta-v1" | später "stockfish-wasm"
     label: string;             // "Karo Suchengine (Zwischenlösung)"
     calibrated: boolean;       // false lokal, true für kalibrierte Engine
     supportsMultiPv: boolean;  // true
     maxDepth: number;          // 5 lokal
   }
   ```

---

## 5. Mobile und Desktop-Layouts

### 5.1 Breakpoints & Navigationsmodell

| Breakpoint | Breite | Globale Navigation | Workspace-Raster |
|---|---|---|---|
| **Desktop** | `≥ 961px` | Feste linke Sidebar (`232px`, `≤ 1100px`: `205px`) mit allen Routen (`Startseite`, `Spielen`, `Rätsel`, `Lernen`, `Eröffnungen`, `Analyse`, `Profil`, `Freunde`, unten `Einstellungen`). | `.route-view-wide { max-width: 1280px }`, **2-Spalten-Layout** (Brett links, Panel rechts). |
| **Tablet** | `761–960px` | Kompakte Sidebar oder Top-Wechsel. | **1-Spalten-Layout** mit zentriertem Brett (max. `560px`), darunter 2-spaltige Steuerpanels. |
| **Smartphone** | `≤ 760px` | **5-Tab-Bottom-Bar** (ersetzt die überladene 9-Item-Leiste!): **`Start`**, **`Spielen`**, **`Rätsel`**, **`Lernen`**, **`Mehr`**. Auf `Start` direkt darüber: geteilte **Sticky-CTA-Leiste** (`5 min | Spielen`). | **1-Spalten-Layout** mit vollbreitem Brett (`100vw` abzgl. min. `0–8px`), `100dvh` + `env(safe-area-inset-bottom)`. |
| **Schmal** | `≤ 380px` | Identische 5-Tab-Bar (`min-height: 56px`, lesbare Labels). | Kompakteres Padding (`8px`), PlayerBar-Uhren `min-width: 72px`. |

### 5.2 Smartphone-Startseite & `Mehr`-Sheet (`390×844`)

```text
+--------------------------------------+
| [Av] 5      K Karo        [Bell] [⚙] |  Topbar (52px)
+--------------------------------------+
| [Taktikaufgaben]   [Fortschr.] [Lös.]|  Kompakte Aufgaben-Karte
|                                      |
| Bewertungen                          |
| [⚡Blitz] [⏱Schnell] [•Bullet] [☀Tag]|  Horizontal scrollbare Kacheln
|                                      |
| Freunde online                       |
| [Av Mia] [Av Jonas] [Av ...]  [Forder]| Horizontal scrollbare Avatare
|                                      |
| Spielverlauf (24)           Genauig. |
| [⚡] Mia (1420)      [+]  84,0       |  Einzeilige kompakte Zeilen
| [⏱] Jonas (1380)    [-]  71,5       |
| [⚡] Lea (1505)      [=]  79,2       |
+--------------------------------------+
| [ ⚡ 5 min ▾ ]  [      Spielen     ] |  Sticky Split-CTA-Bar (54px)
+--------------------------------------+
| Start | Spielen | Rätsel | Lernen|Mehr|  5-Tab-Nav (60px + safe-area)
+--------------------------------------+
```

**`Mehr`-Sheet (`<dialog>` Bottom-Sheet bzw. Vollflächen-Drawer auf Mobil)**:
- **Konto**: `Profil`, `Freunde`, `Benachrichtigungen` (mit Zähler-Badge), `Einstellungen`
- **Lernen & Werkzeuge**: `Analyse`, `Eröffnungen`, `Turniere`, `Lokal am Gerät`
- Aktive Route ist klar markiert (`aria-current="page"`).

### 5.3 Live-Partie – Smartphone (`390×844`, `data-live-focus="true"`)

```text
+--------------------------------------+
| [← Lobby]    K Karo         [•] [Av] |  44px (schlank)
+--------------------------------------+
| 1. e4 e5  2. Sf3 Sc6  3. Lb5 ...     |  34px MoveStrip (Snap-Scroll)
+--------------------------------------+
| [Av] Gegner (1420) ♙+1     [ 04:12 ] |  52px PlayerBar (oben)
+--------------------------------------+
|                                      |
|         cm-chessboard (1:1)          |  390px (100% Breite!)
|         Hell #eeeed2 / #769656       |
|                                      |
+--------------------------------------+
| [Av] Du (1450)  Am Zug     [ 04:38 ] |  52px PlayerBar (unten)
+--------------------------------------+
| [☰Opt] [↻Dreh] [◄] [►] [Live]        |  58px 5-Slot-Bar (+ safe-area)
+--------------------------------------+
Summe: 44 + 34 + 52 + 390 + 52 + 58 = 630px  → passt selbst auf 360×640 / 390×844 komplett ohne Scrollen!
```

*(Auf sehr kleinen Displays `≤ 680px` Höhe reduziert sich die PlayerBar auf `46px`, MoveStrip auf `30px` und das Brett skaliert über `min(100vw, calc(100dvh - 210px))`.)*

### 5.4 Live-Partie – Desktop (`≥ 961px`, z. B. `1280×900`)

```text
+------------------------------------------------------------------------------+
| Sidebar  | Topbar (60px): [← Lobby] Spielen · Online-Partie        [•] [Av]  |
| (232px)  +-------------------------------------------------------------------+
|          | [Optional: Verbindungs-Banner nur bei Problem]                    |
| Start    |                                                                   |
| Spielen* |  +----------------------------+   +----------------------------+  |
| Rätsel   |  | [Av] Gegner (1420) [04:12] |   | Blitz 5 min · Gegner am Zug|  |
| Lernen   |  |      ♙+1                   |   +----------------------------+  |
| Eröffn.  |  +----------------------------+   |  1. e4       e5            |  |
| Analyse  |  |                            |   |  2. Sf3      Sc6           |  |
| Profil   |  |     cm-chessboard (1:1)    |   |  3. Lb5      a6            |  |
| Freunde  |  | clamp(380px, 70vh, 660px)  |   |  ...                       |  |
|          |  |                            |   |  [|◄] [◄] [►] [►|] [Live]  |  |
|          |  +----------------------------+   +----------------------------+  |
|          |  | [Av] Du (1450)     [04:38] |   | [Remis]   [Aufgeben]       |  |
|          |  |      Am Zug                |   | [Brett drehen] [Optionen]  |  |
|          |  +----------------------------+   | ▸ Zug per Tastatur         |  |
| Einst.   |                                   +----------------------------+  |
+------------------------------------------------------------------------------+
```

**CSS-Grid-Formel**:
- `.live-workspace`: `display: grid; grid-template-columns: minmax(380px, min(70vh, 660px)) minmax(300px, 380px); gap: 20px; align-items: start; justify-content: center;`
- Rechte Spalte: `display: grid; grid-template-rows: auto minmax(220px, 1fr) auto; gap: 12px; max-height: calc(70vh + 124px);`

### 5.5 Partieanalyse – Smartphone (`390×844`) & Desktop (`≥ 961px`)

**Smartphone (`≤ 760px`)**:
```text
+--------------------------------------+
| [← Zur Partie]  Analyse      [↻] [→] |  44px
+--------------------------------------+
| [█████████████░░░░░░░░░░░]  ≈ +1.4   |  20px horizontaler EvalBar
+--------------------------------------+
|         cm-chessboard (1:1)          |  382px (inkl. Arrows + Badge)
+--------------------------------------+
| [Avatar] (● Spricht…)                |  Kompakte Coach-Sprechblase
| (!!) 14. Txe6!  Brillanter Zug       |  immer direkt unter dem Brett!
| Ehrliche Erklärung + Besser-Tipp...  |
| Zug 27 / 64   [< Zurück] [Nächster >]|
+--------------------------------------+
| [Bericht*] [Züge] [Engine] [Ed./PGN] |  Tab-Leiste (44px)
| → Aktiver Tab-Inhalt (scrollt frei)  |
+--------------------------------------+
```

**Desktop (`≥ 961px`)**:
```text
+------------------------------------------------------------------------------+
| Sidebar  | Topbar: [← Zur Partie]  Partieanalyse   [Näherung · lokale Suche] |
| (232px)  +-------------------------------------------------------------------+
|          |  +---+------------------------+   +----------------------------+  |
|          |  |   |                        |   | [Bericht*][Züge][Eng][PGN] |  |
|          |  | E |                        |   +----------------------------+  |
|          |  | v |                        |   | [Av] Coach-Sprechblase     |  |
|          |  | a |   cm-chessboard (1:1)  |   | Zug 27/64 [<] [Nächster >] |  |
|          |  | l | clamp(380px,70vh,660px)|   +----------------------------+  |
|          |  | B |  (Arrows + Badge)      |   | Weiß 78% | Schwarz 65% ≈   |  |
|          |  | a |                        |   | EvalGraph (klickbar)       |  |
|          |  | r |                        |   | Schlüsselmomente / Zähler  |  |
|          |  +---+------------------------+   +----------------------------+  |
|          |  | [|◄] [◄] [►] [►|] [↻] [↗] |                                   |
+----------+-------------------------------------------------------------------+
```

**CSS-Grid-Formel (Desktop)**:
- `.analysis-workspace`: `display: grid; grid-template-columns: minmax(400px, calc(min(70vh, 660px) + 38px)) minmax(320px, 420px); gap: 20px; align-items: start; justify-content: center;`
- `.karo-analysis-stage`: `display: flex; gap: 10px; align-items: stretch;` (Desktop: vertikal `28px` EvalBar; Mobil `≤ 760px`: `flex-direction: column;` → horizontal `20px` EvalBar über dem Brett).

---

## 6. Komponenten, Farben, Abstände und Interaktionen

### 6.1 Abstands- & Größenraster

| Kategorie | Wert | Anwendung |
|---|---|---|
| Basis-Einheit | `4px` | Raster für alle Abstände (`4`, `8`, `12`, `16`, `20`, `24`, `32`) |
| Karten-Padding | `16px` Desktop / `14px` Mobil | Panels, Review-Karten, Sheets |
| Touch-Ziel Minimum | **`44×44px`** (primäre Nav/Bar: `48–56px`) | Alle Buttons, Tabs, Zugzellen (Mobil), Dialog-Schließen |
| Brett-Spaltenabstand | `20px` Desktop / `0–8px` Mobil | Maximiert die Brettfläche auf Smartphones |
| Sidebar-Breite | `232px` (≤ 1100px: `205px`) | Desktop-Shell |
| Split-CTA-Bar | `54px` + `8px` Innenabstand | Home-Screen über der 5-Tab-Nav |
| Mobile Tab-Bar | `60px` + `env(safe-area-inset-bottom)` | 5 gleich breite Tabs (`grid-template-columns: repeat(5, 1fr)`) |

### 6.2 Die 10 Zug-Klassifikations-Badges (Farbe + Symbol + Text)

Bereits in `src/style.css` (Zeilen 345–354) und `src/move-classification.mjs` angelegt – **100 % wiederverwenden** und immer mit Symbol + Label kombinieren (nie nur Farbe, WCAG 2.2 AA!):

| Klasse | Symbol | Deutsches Label | Hintergrund | Textfarbe |
|---|---|---|---|---|
| `is-brilliant` | `!!` | Brillant | `#26b8a8` | `#091d1a` |
| `is-great` | `!` | Großartig | `#5a9cf0` | `#0b1628` |
| `is-best` | `★` | Bester Zug | `#9bd65e` | `#12200a` |
| `is-excellent` | `✓` | Exzellent | `#77b86e` | `#0e1e0c` |
| `is-good` | `●` | Gut | `#8da68d` | `#101a11` |
| `is-book` | `📖` | Buchzug | `#c9a87a` | `#24190d` |
| `is-inaccuracy` | `?!` | Ungenauigkeit | `#e6c656` | `#241d06` |
| `is-mistake` | `?` | Fehler | `#e8944f` | `#261406` |
| `is-miss` | `×` | Verpasste Chance | `#db6979` | `#260b10` |
| `is-blunder` | `??` | Patzer | `#dc524d` | `#ffffff` |

### 6.3 Tastaturkürzel, Animationen & Barrierefreiheit

- **Tastaturkürzel** (in Live-Fokus & Analyse, deaktiviert während Fokus in `<input>`/`<textarea>`/`<select>`):
  - `ArrowLeft` / `ArrowRight`: einen Halbzug zurück / vor (in Live-Partie: `viewPly`, in Analyse: `AnalysisTree`).
  - `Home` / `End`: Startstellung / letzter Zug (in Live-Partie: Rückkehr zur Live-Stellung).
  - `f`: Brett drehen (`flipped`).
  - `a`: Pfeile ein-/ausblenden (Analyse).
  - `Escape`: aktives `<dialog>` / `Mehr`-Sheet schließen.
- **Reduzierte Animationen** (`@media (prefers-reduced-motion: reduce)` **und** `:root[data-reduced-motion="true"]`):
  - VS-Intro wird übersprungen.
  - Coach-Sprechring bleibt statisch.
  - Figurengleiten (`animationDuration: 0`), Zeitwarnung ohne Pulsieren, EvalBar ohne Transition.
- **Fokus & Screenreader**:
  - Klarer Fokusring (`outline: 3px solid var(--accent); outline-offset: 2px`).
  - `aria-live="polite"` sparsam nur für: eigenen/gegnerischen Zug, Schach/Matt, Verbindungsstatuswechsel, aktiven Coach-Zugwechsel (keine Sekunden-Ansagen für laufende Uhren!).
  - Alle `dialog`-Elemente geben den Fokus beim Schließen sauber an den auslösenden Button zurück.

### 6.4 Zustände & Interaktionsfeedback

- **Zeitauswahl**: Antippen öffnet sofort das Bottom-Sheet; Klick auf Zeitfeld hebt den Rahmen grün hervor; `Übernehmen` aktualisiert den Button im Spielen-Hub und auf der Startseite synchron.
- **Zugabgabe (Live)**: Drag & Drop sowie Tap-to-Move (`Quelle` → `Ziel` mit ruhigen Zielfeld-Punkten). Unzulässiger Zug zeigt kurzes rotes Feld-Feedback ohne Alert-Popup.
- **Coach-Sprachausgabe**: Startet automatisch beim Zugwechsel im Review (`coachAutoSpeak: true`). Keine `Vorlesen`-Taste; laufende Wiedergabe ist dezent über den pulsierenden Avatar-Ring + `.karo-coach-live-dot` (`Spricht …`) erkennbar.

---

## 7. Wiederverwendbare vorhandene Komponenten

| Datei | Vorhandener Nutzen | Wiederverwendung / Rolle |
|---|---|---|
| `src/online-game-state.mjs` | Reine autoritative Spielzustand-Logik (`createGameState`, `restoreRules`, `clockAt`, `applyGameAction`) | **Unverändert weiterverwenden.** |
| `src/online-protocol.mjs` | Zeitvorgaben, Protokoll-/Fehlercodes (`4001`, `4003`, `4009`) | **Unverändert weiterverwenden** (Basis für `Zeit wählen`-Sheet & `ConnectionBanner`). |
| `src/online-ui.mjs` | Online-Lobby, WebSocket-Reconnection, Zugabgabe, `liveMoveBadges`, `Partie analysieren`-Übergang | **Gezielt umbauen** (kein Neubau): persistentes Brett, `PlayerBar`, `MoveStrip`, `viewPly`, `<dialog>` statt `window.confirm`, Fokusmodus. |
| `src/chess-ui.mjs` | Bereits persistentes Brett, `PlayerBar`, Coach-Strip für Lokal/Bot | **Referenz & Baustein** für persistente `cm-chessboard`-Handhabung und `PlayerBar`. |
| `src/analysis-ui.mjs` | Persistentes Brett, `Arrows`, `Markers`, `EvalBar`, `EvalGraph`, Game Review ab **Zug 1**, Coach-Bubble mit automatischer Sprache, Tastatur `←`/`→` | **Weiterverwenden & verfeinern**: mobiles horizontales `EvalBar`, 4-Tab-Panel, `← Zur Partie`, `Home`/`End`/`f`/`a`. |
| `src/analysis-engine.mjs` | Worker-Client (`AnalysisEngine`, `localSearchInfo`) | **Beibehalten**; nur abwärtskompatibel um `meta: EngineMeta` ergänzen. |
| `src/analysis-search.mjs` | Lokale Alpha-Beta-Suche (Tiefe `1..5`) | **Unverändert** (weiterhin ehrlich als Näherung markiert). |
| `src/analysis-tree.mjs` | Variantenbaum & Navigation | **Unverändert weiterverwenden.** |
| `src/analysis-pgn.mjs` | PGN-Import/-Export inkl. `[%eval]` & `MAX_PGN_BYTES` | **Unverändert weiterverwenden.** |
| `src/ai-core.mjs` | Schneller KI-Coach (`gemini-3.5-flash-lite`, ~1,5–1,7 s/Batch), `createMoveBatchComments`, `POST /api/ai/tts` (`gemini-3.8-flash-lite-tts`), KI-Bot-Kommentare | **Unverändert weiterverwenden.** |
| `src/coach-voice.mjs` | `CoachSpeaker`, `sharedCoachSpeaker`, `createCoachBubble`, `syncCoachBubbleSpeaking` (bereits ohne `Vorlesen`-Button!) | **Direkt im Play-Coach-Setup, Live-Bot-Spiel und in der Analyse wiederverwenden.** |
| `src/move-classification.mjs` | Alle 10 Zug-Klassifikationen inkl. Schwellenwerte | **Unverändert weiterverwenden.** |
| `src/board-overlays.mjs` | Zielfeld-Badges (`.karo-board-badge`) & Overlay-Positionierung | **Unverändert weiterverwenden.** |
| `src/profile-history.mjs` & `src/profile-history-ui.mjs` | `queueAnalysisPgn()` / `takeAnalysisPgn()`, PGN-Verlauf | **Erweitern** (optional `returnTo`-Metadaten + kompaktes `Spielverlauf`-Zeilenlayout mit `+`/`-`/`=` Quadrat). |
| `src/preferences.mjs` | `coachAutoSpeak` (Default `true`), `liveMoveBadges`, `boardCoordinates`, `sound`, `reducedMotion`, `contrast`, `fontScale` | **Unverändert weiterverwenden.** |
| `src/social-ui.mjs` | Freunde, Einladungen, Herausforderungen (`karo-challenge-friend`) | **Optisch an `Freunde`-Reihe & `Gegen einen Freund`-Liste anpassen.** |
| `src/local-matches.mjs` | `timePresets` & lokale Match-Logik | **Datenquelle für `Zeit wählen`-Sheet wiederverwenden.** |
| `src/dashboard-ui.mjs` | Startseiten-Inhalte | **Auf kompakte Karten (`Taktikaufgaben`, `Bewertungen`, `Freunde`, `Spielverlauf`) ausrichten.** |
| `cm-chessboard` (bereits installiert) | `Arrows`, `Markers`, `Accessibility`, `PromotionDialog` | **Keine neuen npm-Abhängigkeiten nötig.** |

---

## 8. Notwendige Änderungen am bestehenden Projekt

Die Änderungen greifen minimalinvasiv in den bestehenden Stack ein. **Auth, WebSockets, Durable Objects, D1-Tabellen, PGN-Formate, Server-Routen (`/api/*`) und bestehende Custom-Events (`karo-auth-state`, `karo-challenge-friend`, `karo-analysis-import`, `karo-preferences-changed`) bleiben vollständig erhalten.**

| Datei | Geplante Änderung | Nicht antasten / Test-Verträge |
|---|---|---|
| `src/style.css` | 1. Neue Anthrazit+Grün-Tokens in `@layer tokens` (inkl. High-Contrast-Gegenwerte).<br>2. `.cm-chessboard.karo` auf `#eeeed2` / `#769656` + neue Pfeil-/Marker-Kontraste.<br>3. `.route-view-wide`, `.button-cta` (mit 3D-Unterkante), `.live-workspace`, `.player-bar` (mit Uhrkasten rechts), `.move-strip`, `.time-sheet`, `.color-segment`.<br>4. Mobile 5-Tab-`.mobile-nav` + `.home-sticky-cta` + `.more-drawer`.<br>5. Horizontales `.karo-eval-bar` für `≤ 760px` + `.analysis-tabs`. | Keine bestehenden Token-Namen löschen; `@layer`-Reihenfolge erhalten; `data-reduced-motion` & `prefers-reduced-motion` respektieren. |
| `index.html` | 1. `.mobile-nav` von 9 Links auf **5 Tabs** (`Start`, `Spielen`, `Rätsel`, `Lernen`, `Mehr`) umstellen.<br>2. `<dialog id="more-nav-dialog">` für die ausgelagerten Routen (`Analyse`, `Eröffnungen`, `Profil`, `Freunde`, `Einstellungen`, `Turniere`) ergänzen.<br>3. `.route-view-wide` an `#view-play` und `#view-analysis`.<br>4. Sticky `.home-sticky-cta`-Leiste innerhalb von `#view-home` (nur mobil sichtbar). | Bestehende Section-IDs (`#view-play`, `#view-analysis`, `#online-play-module`, `#analysis-module`), `arrows.css`, `markers.css`, `chessboard.css` & Desktop-Sidebar beibehalten. |
| `src/app.mjs` | Kleiner Handler für den `Mehr`-Tab (`open`/`close` `<dialog id="more-nav-dialog">`), Sync des `aria-current="page"`-Zustands auf `Mehr` für ausgelagerte Routen, optional `← Zur Partie`-Kontext. | Routing-Vertrag und Auth-Guards unverändert lassen. |
| `src/dashboard-ui.mjs` | Umstrukturierung der Startseite nach Vorlage Video 3: `Taktikaufgaben`-Karte, `Bewertungen`-Zeile (nur echte Daten!), `Freunde`-Karussell, kompakter `Spielverlauf` (`+`/`-`/`=` Quadrat), Kopplung der Zeitpill in `.home-sticky-cta`. | Keine Promo-/Paywall-Banner, keine erfundenen Ratings. |
| `src/online-ui.mjs` | 1. **`destroyBoard()` auf jedem `render()` entfernen** → persistente `Chessboard`-Instanz + `setPosition()`.<br>2. **Beide `window.confirm()`** (Aufgabe/Remis) durch eigenes In-App-`<dialog>` ersetzen.<br>3. Spielen-Hub + `<dialog id="time-control-dialog">` + Bot-/Coach-Setup mit `Weiß \| ? \| Schwarz`-Segment.<br>4. Fokusmodus `data-live-focus="true"` mit `← Lobby`, `PlayerBar` (Uhr rechts + Materialvorteil), `MoveStrip` (Mobil) / 2-spaltige Zugliste (Desktop), `viewPly`-Rückblick + `Zur Live-Stellung`.<br>5. 5-Slot-Mobile-Bar + `<dialog id="online-options-dialog">` + klares `ConnectionBanner` + `PostGameCard`. | `online-game-state.mjs`, `online-protocol.mjs`, WebSocket-Sequenzprüfung, `queueAnalysisPgn()`-Aufruf und alle `verification/online/*.test.mjs`-Verträge erhalten. |
| `src/analysis-engine.mjs` | Abwärtskompatibles `meta: EngineMeta`-Feld ergänzen (`id`, `label`, `calibrated`, `supportsMultiPv`, `maxDepth`). | Bestehende Rückgabefelder & `AbortError`-Verhalten exakt beibehalten. |
| `src/analysis-ui.mjs` | 1. Desktop-Brett auf `clamp(380px, 70vh, 660px)` vergrößern.<br>2. Horizontales `EvalBar` über dem Brett für `≤ 760px`.<br>3. Rechte Spalte in **4 Tabs** (`Bericht`, `Züge`, `Engine`, `Editor & PGN`) gliedern.<br>4. `← Zur Partie`-Link (falls `returnTo` gesetzt).<br>5. Tastaturkürzel `Home`, `End`, `f`, `a` ergänzen. | Bestehenden Zug-1-Review-Flow, **automatisches Sprechen ohne `Vorlesen`-Button**, `textarea[placeholder]` sowie exakte Button-Texte (`PGN laden`, `PGN exportieren`, `Leeres Brett`, `Stellung übernehmen`, `Bearbeitung abbrechen`) und Fehlermeldungen (`Ungültige Stellung`, `1 Partien geladen`) für `verification/analysis/browser.mjs` erhalten! |
| `src/profile-history.mjs` & `src/profile-history-ui.mjs` | Optional `returnTo`-Metadaten beim `queueAnalysisPgn()`-Übergang speichern; kompakte `Spielverlauf`-Zeilen mit `+`/`-`/`=` Quadrat. | Abwärtskompatibilität zu bisherigen PGN-Einträgen behalten. |
| `src/social-ui.mjs` | Kompaktes Herausfordern-Kartenlayout (`Gegen einen Freund spielen`). | `karo-challenge-friend`-Event unverändert lassen. |
| `scripts/build-web.mjs` | Falls ein kleines reines Hilfsmodul entsteht (z. B. `src/board-helpers.mjs` für Materialberechnung & Uhrformatierung), dort eintragen. | Bestehende Asset-Kopie (inkl. Coach-Avatar!) beibehalten. |

---

## 9. Klare Implementierungsreihenfolge

Jede Phase baut sauber auf der vorherigen auf, ist einzeln prüfbar und hält alle bestehenden Tests grün:

1. **Phase 1 – Farb-/Design-Tokens & Mobile 5-Tab-Navigation**
   - `src/style.css` (Anthrazit+Grün-Tokens, `.button-cta`, `.cm-chessboard.karo` `#eeeed2`/`#769656`, High-Contrast-Prüfung, 5-Tab-`.mobile-nav`).
   - `index.html` + `src/app.mjs` (`Start`, `Spielen`, `Rätsel`, `Lernen`, `Mehr` + `<dialog id="more-nav-dialog">`, `.route-view-wide`).
   - *Abnahme*: Kein horizontaler Überlauf auf `390×844` und `1280×900`; alle 9 Routen weiterhin erreichbar; Kontrast `≥ 4,5:1`.

2. **Phase 2 – Startseite, Spielen-Hub, `Zeit wählen`-Sheet & Bot-/Coach-Setup**
   - `src/dashboard-ui.mjs` (`Taktikaufgaben`, `Bewertungen`, `Freunde`, `Spielverlauf`, Sticky Split-CTA `5 min | Spielen`).
   - `src/online-ui.mjs` + `src/social-ui.mjs` (Spielen-Hub, `<dialog id="time-control-dialog">`, `Gegen einen Freund spielen`, Bot- & Coach-Setup mit `Weiß | ? | Schwarz`-Segment und Coach-Sprechblase).
   - *Abnahme*: Zeitwahl synchron zwischen Home-CTA und Spielen-Hub; `karo-challenge-friend` und Bot-Start funktionieren; keine Promo-/Paywall-Elemente.

3. **Phase 3 – Live-Spieloberfläche (persistentes Brett, `PlayerBar`, `MoveStrip`, `viewPly`, Dialoge)**
   - `src/online-ui.mjs` + `src/style.css` (optional `src/board-helpers.mjs` in `scripts/build-web.mjs`):
     - persistentes `cm-chessboard` (kein `destroyBoard()` pro `render()`),
     - `data-live-focus="true"` mit `← Lobby`,
     - `PlayerBar` mit rechtem Uhrkasten & Materialvorteil,
     - `MoveStrip` (Mobil) / 2-spaltige Zugliste (Desktop),
     - `viewPly`-Rückblick ohne Uhrstopp/Snapshot-Überschreibung + `Zur Live-Stellung`,
     - 5-Slot-Bottom-Bar, `<dialog id="online-options-dialog">`, In-App-Bestätigungsdialog statt `window.confirm()`,
     - `ConnectionBanner` für `reconnecting`/`4001`/`4003`/`4009`/`503`,
     - `PostGameCard` mit `Partie analysieren` & `Rematch`.
   - *Abnahme*: Gegner, Brett, eigene Zeile & Aktionen auf `390×844` und `1280×900` vollständig ohne Scrollen sichtbar; alle `verification/online/*.test.mjs` grün.

4. **Phase 4 – Partieanalyse-Layout & Engine-Metadaten-Vertrag**
   - `src/analysis-engine.mjs` (`meta: EngineMeta` abwärtskompatibel ergänzen).
   - `src/profile-history.mjs` (`returnTo`-Kontext).
   - `src/analysis-ui.mjs` + `src/style.css`:
     - Desktop-Brettgröße `clamp(380px, 70vh, 660px)`,
     - mobiles horizontales `EvalBar` über dem Brett (`≤ 760px`),
     - 4-Tab-Panel (`Bericht`, `Züge`, `Engine`, `Editor & PGN`),
     - `← Zur Partie`-Link,
     - Erhalt des bestehenden Zug-1-Coach-Walkthroughs inkl. automatischer Sprache (ohne `Vorlesen`-Button) & ehrlicher `≈`-Kennzeichnung.
   - *Abnahme*: `verification/analysis/*.test.mjs` (inkl. Button-Labels & `textarea[placeholder]`) grün; Analyse-Start, Coach-Sprachausgabe und `Alternative ansehen` funktionieren sauber.

5. **Phase 5 – Tastatur, Barrierefreiheit, Tests & Browser-Abnahme**
   - Tastaturkürzel (`←`, `→`, `Home`, `End`, `f`, `a`, `Escape`), Fokus-Rückkehr bei allen `<dialog>`-Overlays.
   - Prüfung mit `data-contrast="high"`, `data-reduced-motion="true"`, `200 %` Schriftgröße (`fontScale`).
   - Automatisierte Tests (`verification/*`), Build + Lint sowie visuelle Prüfung im Browser auf `390×844`, `360×640`, `768×1024` und `1280×900`.
