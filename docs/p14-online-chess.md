# P14 – Echtes Online-Schach (Architektur, Review & Staging-Vorbereitung)

Stand: 2026-12-28 (technische Abschlussprüfung vor Staging-Verifikation)

## Überblick & Architektur
P14 integriert echte, serverautoritativ koordinierte Online-Schachpartien zwischen zwei angemeldeten Benutzern in die bestehende Cloudflare-Architektur:

`Frontend (src/online-ui.mjs) → Worker (src/worker.mjs + src/online-api.mjs) → Durable Objects (GameRoomObject / PresenceObject) → D1-Projektion (src/game-room-projection.mjs)`

- `src/worker.mjs` exportiert neben `default` (`fetch`) die Durable-Object-Klassen `GameRoomObject` und `PresenceObject`, passend zu `wrangler.toml`.
- Alle schreibenden `/api/v1/*`-Anfragen sowie beide WebSocket-Upgrades (`/api/v1/online/games/:id/ws`, `/api/v1/presence/ws`) prüfen eine exakte `Origin`-Übereinstimmung gegen `AUTH_ALLOWED_ORIGINS`.
- Vor dem WebSocket-Upgrade prüft der Worker `Upgrade: websocket` (`426`), `Origin` (`403`), eine gültige Better-Auth-Sitzung (`401`), Existenz der Partie (`404`) und Teilnehmerzugehörigkeit (`403`) und leitet die Spielerfarbe serverseitig ab.

## Komponenten
- `migrations/0011_online_challenges.sql`: Additive Migration für `online_challenges` (Herausforderungen, Ablaufzeit, Status, Rematch-Verknüpfung, Fremdschlüssel auf `games`). Bestehende Migrationen `0001..0010` sind unverändert.
- `src/online-protocol.mjs`: Gemeinsames Validierungs- und Protokollmodul (Größenlimit 4 KiB, striktes Nachrichten-Parsing, Ignorieren clientseitiger Farb-/Zeit-/Identitätsfelder, Zeitkontroll-Klassifikation, serverseitige Farbverteilung, PGN-Export, bereinigter Snapshot-Aufbau).
- `src/game-room-core.mjs` & `src/game-room-object.mjs`: Autoritatives Raum-Modul ohne `cloudflare:*`-Importe auf Basis von `GameRoomStorage` und `online-game-state.mjs`. `GameRoomObject` ist ein dünner Durable-Object-Wrapper (WebSocket-Hibernation via `ctx.acceptWebSocket(server, tags)`, `ctx.storage`-Delegation, Alarm-Handler, `PRESENCE`-Stub via `new Request(...)`).
- `src/presence-core.mjs` & `src/presence-object.mjs`: Verbindungsbasierte Live-Präsenz mit 45-s-TTL-Leases und sofortigem Entfernen beim Schließen der Verbindung. `PresenceObject` delegiert an `PresenceCore` (In-Memory-WebSocket via `server.accept()`).
- `src/online-api.mjs`: Authentifizierte Endpunkte für Herausforderungen (`/api/v1/online/challenges`, `/:id/respond`), Partien (`/api/v1/online/games`, `/:id`, `/:id/pgn`, `/:id/rematch`, `/:id/ws`) und Live-Präsenz (`/api/v1/presence`, `/api/v1/presence/ws`).
- `src/online-ui.mjs`, `index.html`, `src/app.mjs`, `src/social-ui.mjs`, `src/style.css`: Integration in „Spielen“ und „Freunde“ (`cm-chessboard`, Serveruhren, Remis/Aufgabe/Abbruch/Rematch, PGN-Export, Tastatursteuerung, Reconnect mit Backoff, Präsenzanzeige unter Beachtung von `visibility = 'group'` und `show_presence = 1`).

## Ergebnisse der technischen Prüfung & vorgenommene Fixes

### Behobene Fehler (minimal-invasiv)
1. **`src/online-api.mjs` (Fehlerbehandlung bei Raum-Initialisierung)**: `roomStub.fetch(/internal/initialize)` war zuvor nicht in `try/catch` gekapselt. Bei einer geworfenen Exception blieb die `games`-Zeile als `status = 'active'` mit `room_sequence = -1` hängen. Fix: `try/catch` markiert `games.status = 'invalid'` und liefert `503 room_init_failed`.
2. **`src/online-ui.mjs` (Reconnect-Schleife bei `4009`)**: Bei mehr als 4 gleichzeitigen Tabs schließt der Server den ältesten Socket mit Code `4009`. Der Client plante daraufhin erneut einen Reconnect, was eine Schleife auslöste. Fix: `4009` wird wie `4001`/`4003` als endgültig behandelt.
3. **`src/online-ui.mjs` (alter Socket bei Partiewechsel)**: `openGame(gameId)` schloss den bisherigen Raum-Socket erst nach dem erfolgreichen `fetch`, sodass bei einem Ladefehler der alte Socket weiterlief. Fix: `closeGameSocket(true)` wird vor dem Laden des neuen Snapshots ausgeführt.

### Bekannte Grenzen & offene Risiken (ohne neue Produktfunktionen dokumentiert)
1. **Unterschied zwischen Node.js-Test-Harness und Produktivpfad**: `GameRoomCore` und `PresenceCore` sind zwar identisch mit der Produktionslogik der Durable Objects, jedoch nutzt `verification/online/p14-integration.test.mjs` eine synthetische Test-Session-Map (`karo-test-session`) statt des echten Better-Auth-D1-`getSession()`-Flusses sowie `RawServerWebSocket` statt `workerd`-`WebSocketPair`/Hibernation.
2. **Flüchtiger In-Memory-Speicher bei Hibernation/Eviction**: `GameRoomCore.rateWindows` und `recentMsgIds` liegen im RAM und werden bei Durable-Object-Neustart/Hibernation zurückgesetzt; die persistierte `expectedSequence` in `GameRoomStorage` schützt dennoch vor doppelten Zustandsänderungen und doppeltem Inkrement. `PresenceCore.leases` liegt ebenfalls nur im RAM des globalen `PresenceObject` (nach Eviction kurzzeitig `offline` bis zum nächsten 25-s-Ping; keine falschen „Online“-Geister).
3. **Konkurrierende Herausforderungserstellung**: `createChallengeInternal` prüft per `SELECT` auf offene Herausforderungen und führt dann ein `INSERT` aus. Ohne Datenbank-Unique-Index für offene Paare könnten zwei gleichzeitige Anfragen zwei `pending`-Zeilen anlegen. Die **Annahme** einer Herausforderung ist dagegen durch ein atomares D1-`batch` mit `EXISTS`-Bedingungen gegen Doppelannahme geschützt.
4. **D1-Fallback (`GET /api/v1/online/games/:id`)**: Ist `GAME_ROOMS` nicht erreichbar, liefert der Fallback aus D1 korrekte Archivdaten (`fen`, `pgn`, `status`, `result`), aber nur Ausgangsuhren (`baseMs`) sowie leere Arrays für `moves` und `events`.
5. **Datenschutz-Konsistenz `userLabel()`**: In `src/online-api.mjs` maskiert `userLabel()` `visibility = 'hidden'` innerhalb einer Partie nicht auf `'Privates Profil'` (im Gegensatz zu `GET /api/v1/social` und `GET /api/v1/online/challenges`).
6. **`recordClientMsgId` vor Aktionsprüfung**: Eine verworfene Aktion mit fester `clientMsgId` merkt diese ID bereits vor `apply`; der reguläre Client erzeugt jedoch für jede Aktion eine neue ID.
7. **Native `window.confirm`-Dialoge**: `src/online-ui.mjs` nutzt `confirm()` für Abbruch und Aufgabe (in eigenständigen Browser-Tabs unproblematisch, in stark eingeschränkten iFrames ggf. blockiert).
8. **Lokale Express-Vorschau (`server.mjs`)**: `/api/v1/online/*`, `/api/v1/presence*` und `/api/auth*` liefern bewusst `503` (keine simulierte Multiplayer-Schicht).

## Migrationen, Bindings & Konfigurationsreihenfolge (Vorbereitung – nicht ausgeführt)

**Hinweis**: In dieser Umgebung wurden **keine** Remote-Migrationen, **keine** Deployments und **keine** Produktionsänderungen durchgeführt.

### Bindings in `wrangler.toml`
- `DB` → D1-Datenbank (`migrations_dir = "migrations"`; Platzhalter `00000000-0000-0000-0000-000000000000` **vor** Staging/Produktion nach Eigentümerfreigabe durch echte Staging-/Prod-ID ersetzen)
- `ASSETS` → `./dist` (erzeugt via `npm run build`)
- `GAME_ROOMS` → Durable Object `GameRoomObject` (Migration `v1-game-rooms`, `new_sqlite_classes = ["GameRoomObject"]`)
- `PRESENCE` → Durable Object `PresenceObject` (Migration `v2-presence`, `new_sqlite_classes = ["PresenceObject"]`)

### Erforderliche Umgebungsvariablen & Secrets (nur Namen, keine Werte)
- `APP_ENV` (`local`, `staging` oder `production`; bei `production` sind HTTPS und `cf-connecting-ip`/`request.cf` für Auth erzwungen)
- `AUTH_SECRET` (mind. 32 Zeichen, als Worker-Secret setzen)
- `AUTH_BASE_URL` (exakte Origin; in Produktion zwingend `https://`)
- `AUTH_ALLOWED_ORIGINS` (kommagetrennte exakte Origins ohne Pfad; muss `AUTH_BASE_URL`-Origin enthalten)
- Optional für erstmaliges Admin-Bootstrap: `ADMIN_BOOTSTRAP_TOKEN` (mind. 32 Zeichen, Secret) und `ADMIN_BOOTSTRAP_EXPIRES_AT` (Unix-Timestamp in ms; nach Bootstrap entfernen/ablaufen lassen)

### Reihenfolge für Staging-Einrichtung
1. Frontend bauen: `npm run build` (aktualisiert `./dist` für `ASSETS`).
2. Staging-D1-Datenbank anlegen und `database_id` ausschließlich in der Staging-Konfiguration hinterlegen.
3. Alle D1-Migrationen in Reihenfolge anwenden: `0001_identity_social.sql` bis `0011_online_challenges.sql` (`wrangler d1 migrations apply DB --remote` erst nach expliziter Freigabe für Staging).
4. Secrets & Variablen in Staging setzen (`APP_ENV`, `AUTH_SECRET`, `AUTH_BASE_URL`, `AUTH_ALLOWED_ORIGINS`, ggf. Bootstrap-Variablen).
5. Worker samt Durable-Object-Migrationen (`v1-game-rooms` → `v2-presence`) nach Staging deployen.
6. Verifikation gemäß Testplan unten durchführen; erst danach Produktionsentscheidung treffen.

## Testplan für eine `workerd`-kompatible Umgebung / Staging

| # | Prüfpunkt | Konkreter Ablauf & erwartetes Ergebnis |
|---|---|---|
| 1 | Worker startet erfolgreich | `wrangler dev --local` (oder Staging-URL) aufrufen; `GET /api/v1/health` liefert `200 {"status":"ok"}`, `GET /api/v1/health/database` liefert `200 {"status":"ok","database":"reachable"}`. |
| 2 | Durable Objects registriert | `node verification/online/runtime/check.mjs` ausführen (erwartet Zug, `stale`-Abweisung, D1-Archiv und Neustart-Wiederherstellung) sowie prüfen, dass `GAME_ROOMS` (`GameRoomObject`) und `PRESENCE` (`PresenceObject`) gebunden sind. |
| 3 | Zwei authentifizierte Browser verbinden sich | Zwei getrennte eingeladene Konten (z. B. Browser A + Inkognito/Browser B) melden sich über Better Auth an. A fordert B an, B nimmt an, beide öffnen die Partie unter `#play` und erhalten WebSocket `101` sowie denselben Snapshot mit eigenen Farben (`w`/`b`) und `connected: { w: true, b: true }`. |
| 4 | Zugtausch & Regelprüfung | A zieht legal (z. B. `e2–e4`), B sieht den Zug sofort; B versucht falschen Zug oder Zug außer der Reihe → Server lehnt ab (`illegal_move` / `turn`), Bretter bleiben synchron. |
| 5 | Spieluhren synchronisieren | Vor und nach einem Zug verbleibende Zeit inkl. Inkrement in beiden Browsern vergleichen; Ablauf einer kurzen Zeitkontrolle (z. B. 30 s + 0 s) löst serverseitig `timeout` via DO-Alarm aus. |
| 6 | Verbindungsabbruch & Wiederverbindung | In Browser B Tab schließen/neu laden bzw. kurz offline gehen; A sieht `connected.b: false`, Uhr läuft weiter, nach Reconnect empfängt B denselben Spielstand und aktuelle Uhr. |
| 7 | D1 speichert Ergebnis korrekt | Partie beenden (Aufgabe, Matt, Remis oder Timeout); in D1 `games` prüfen (`status='finished'`, `result`, `termination`, `room_sequence`, `pgn_text`), zugehörige Einträge in `game_events`, sowie `GET /api/v1/online/games/:id/pgn` abrufen. |
| 8 | Fremde Benutzer & ungültige Origins abgewiesen | Drittes Konto C (oder ohne Cookie / falschem `Origin`) versucht `GET /api/v1/online/games/:id`, `GET .../pgn` und WebSocket-Upgrade `.../ws` → `401` (ohne/abgelaufene Session) bzw. `403` (fremder Nutzer oder falsche Origin). |
| 9 | Präsenz wird korrekt aktualisiert | Mit `show_presence = 1`: B ist in Lobby `online`, im Spielraum `in_game`, nach Schließen aller Tabs sofort `offline` (oder spätestens nach 45 s TTL). Konto mit `show_presence = 0` oder `visibility = 'hidden'` bleibt verborgen. |

Zusätzlich in `workerd`: `npm run test:auth` (sofern im Ziel-Repo-Script vorhanden bzw. Auth-D1-Suite direkt ausführen) für das Zusammenspiel aus echtem Better Auth, Einladungspflicht und D1.

## Ausgeführte vs. nur vorbereitete Tests (Stand 2026-12-28)

### Tatsächlich ausgeführt (in dieser Container-Umgebung)
- Syntaxprüfung (`node --check`) für `src/online-api.mjs`, `src/online-ui.mjs`, `src/online-protocol.mjs`, `src/game-room-core.mjs`, `src/game-room-object.mjs`, `src/presence-core.mjs`, `src/presence-object.mjs`, `src/worker.mjs`: **bestanden**.
- `node --test verification/online/*.test.mjs`: **23/23 bestanden** (inkl. Zwei-Spieler-HTTP/RFC-6455-WebSocket-Integrationstest mit `node:sqlite`, allen 11 Migrationen, Auth-/Origin-Abweisung, Manipulationstest, Reconnect, simuliertem DO-Neustart, D1-Archiv, PGN, Rematch, Timeout-Alarm und Präsenz-Trennung; *mit synthetischer Session-Cookie-Map statt Better Auth*).
- Regressionssuite (`chess`, `analysis`, `learning`, `openings`, `preferences`, `profile`, `puzzles`, `tournaments`, `local-play`): **66/66 bestanden**.
- `node --test --test-name-pattern="migrations|constraints|relationships" verification/p0/database.test.mjs`: **3/3 bestanden**.
- `npm run build` / `compile_applet` und `lint_applet`: siehe Abschlussprüfung.

### Nur vorbereitet / hier nicht ausführbar
- `verification/online/runtime/check.mjs` und `wrangler dev --local`: **blockiert** (`@cloudflare/workerd-linux-64` stürzt in dieser Container-CPU mit `SIGILL / Illegal instruction` ab).
- `workerd`-Subtest in `verification/p0/database.test.mjs` sowie echte Better-Auth-D1-Tests über `workerd`: **blockiert** (dieselbe `SIGILL`-Grenze).
- Zwei-Browser-E2E-Test gegen echte Better-Auth-Sitzungen und Staging-D1/DO: **noch offen**.
- `verification/p0/auth-ui.test.mjs` und `verification/p0/navigation.test.mjs`: **nicht ausführbar** (fehlendes `verification/board/node_modules/jsdom`).

## Bewertungsmatrix

| Kriterium | Status | Begründung |
|---|---|---|
| Technisch implementiert | Ja (mit dokumentierten Hinweisen) | Vollständiger P14-Codepfad im Worker, in den DOs, in D1-Migration `0011` und in der UI; 3 konkrete Edge-Case-Fixes durchgeführt. |
| Lokal getestet | Ja (Node.js-Ebene) | 23/23 Online-, 66/66 Regressions- und 3/3 SQLite-Schema-Tests bestanden; echte Better-Auth-Cookie-Strecke im Test-Harness jedoch simuliert, Browser-E2E offen. |
| Cloudflare-Runtime getestet | Nein | `workerd` stürzt in dieser Container-CPU mit `SIGILL` ab. |
| Staging getestet | Nein | Kein Staging-Deployment und keine Remote-D1-Migration ausgeführt. |
| Produktionsbereit | Nein | Erfordert erfolgreiche `workerd`- und Staging-Verifikation inkl. zwei echter Browser-Konten, Sicherheitsprüfung und Remote-Backup-Test. |
