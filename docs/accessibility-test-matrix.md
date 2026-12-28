# Barrierefreiheits-Prüfmatrix

Stand: 2026-12-28. Ziel ist WCAG 2.2 AA gemäß D15. Diese Matrix zeichnet konkrete lokale Prüfungen auf; sie ist keine Konformitätserklärung.

| Erfolgskriterium | Prüfbereich | Ergebnis | Umgesetzte Korrektur / vorhandener Nachweis | Noch notwendige manuelle Prüfung |
|---|---|---|---|---|
| 1.1.1 Nicht-Text-Inhalt | Navigation, Brett und dekorative Symbole | Teilweise geprüft | Dekorative Navigationszeichen sind verborgen; lokales Brett ist als Gruppe mit Statusbeschreibung benannt. | Screenreader-Namen und Brett-/Figurenansage in NVDA oder VoiceOver prüfen. |
| 1.3.1 Informationen und Beziehungen | Überschriften, Navigation, Einstellungen, Hinweise | Teilweise geprüft | Semantische Hauptnavigation, mobile Navigation, Überschriften und beschriftete Einstellungsfelder vorhanden. | Überschriften- und Landmarkenlisten in einem echten Screenreader kontrollieren. |
| 1.3.2 Bedeutungstragende Reihenfolge | Desktop- und Mobilansicht | Teilweise geprüft | DOM-Reihenfolge ist linear; mobile Navigation bleibt ein eigener benannter Navigationsbereich. | Tastatur-Reihenfolge auf schmalen und breiten Ansichten manuell durchgehen. |
| 1.4.3 Kontrast (Minimum) | Text, Status und Bedienelemente | Offen | Hochkontrastmodus ergänzt stärkere Text- und Linienfarben. Es liegt noch kein vollständiger automatisierter Kontrastbericht für alle Zustände vor. | Farben in Normal- und Hochkontrastmodus einschließlich Statusfarben numerisch gegen WCAG-Schwellen prüfen. |
| 1.4.4 Textgröße ändern | Einstellungen und alle Ansichten | Teilweise geprüft | Schriftgröße kann bis 200 % gewählt werden. Browserprüfung bestätigte 150 % auf den Einstellungen ohne horizontales Überlaufen. | Alle Ansichten bei 200 % Zoom und 200 % Textvergrößerung prüfen. |
| 1.4.10 Umbruch | Einstellungen und mobile Ansichten | Teilweise geprüft | Edge-Emulation bei 390 × 844 prüfte den Einstellungsbereich ohne horizontales Scrollen. | Weitere Ansichten bei 320 CSS-Pixeln und 400 % Zoom prüfen. |
| 1.4.11 Nicht-Text-Kontrast | Fokus, Eingabefelder und Zustände | Offen | Konsistente 3-px-Fokusumrandung ergänzt; konkrete Kontrastmessung aller Komponenten fehlt. | Fokus-, Kontroll- und Statusfarben gegen angrenzende Farben messen. |
| 1.4.12 Textabstände | Alle Ansichten | Offen | Layout nutzt flexible Abstände; Nachweis bei überschriebenen Textabständen fehlt. | WCAG-Textabstands-Bookmarklet/Test auf repräsentativen Ansichten ausführen und Inhalt prüfen. |
| 2.1.1 Tastatur | Navigation, lokale Partie und Module | Teilweise geprüft | Links und native Formulare sind tastaturbedienbar; zusätzliches Formular erlaubt Züge ohne Drag-and-drop; Seitennavigation fokussiert die neue Überschrift. | Alle Kernabläufe ohne Maus einschließlich Brett, Rätsel, Analyse und Turnieren manuell abschließen. |
| 2.1.2 Keine Tastaturfalle | Dialoge und interaktive Module | Offen | Native Dialoge und Formelemente verwendet; keine vollständige Tastaturprüfung dokumentiert. | Dialog öffnen, bedienen, schließen und Fokuswiederkehr testen. |
| 2.4.1 Blöcke umgehen | Gemeinsames Seitenlayout | Teilweise geprüft | Tastaturfokussierbarer Link „Zum Inhalt springen“ führt direkt zum Hauptbereich. | Skip-Link mit Tastatur und Screenreader verifizieren. |
| 2.4.3 Fokus-Reihenfolge | Navigation und Ansichtswechsel | Teilweise geprüft | Navigation ist semantisch; nach Routenwechsel wird die Seitenüberschrift fokussiert. | Fokuspfad aller Ansichten und nach dynamischen Aktionen manuell prüfen. |
| 2.4.7 Fokus sichtbar | Alle interaktiven Bedienelemente | Teilweise geprüft | Globale `:focus-visible`-Umrandung vorhanden; eine Ausnahme, die die Überschriftenumrandung entfernte, wurde beseitigt. | Sichtbarkeit und Nicht-Verdeckung auf hellen/dunklen Zuständen sowie bei fixierter Mobilnavigation prüfen. |
| 2.4.11 Fokus nicht verdeckt (Minimum) | Mobilnavigation und Inhalte | Offen | Kein vollständiger Nachweis für alle Scroll-/Overlay-Zustände. | Fokus bei 200 % Zoom und überlappender Mobilnavigation prüfen. |
| 2.5.8 Zielgröße (Minimum) | Mobile Navigation, Buttons, Felder | Teilweise geprüft | Mobile Navigation hat mindestens 48 px Höhe; allgemeine Aktionsschaltflächen und Einstellungsfelder mindestens 44 px. | Alle dynamisch erzeugten Bedienelemente und Abstände tatsächlich messen. |
| 3.3.1 Fehlererkennung | Formulare und lokale Einstellungen | Teilweise geprüft | Native Pflichtfeldvalidierung und lesbarer Speicherfehlerstatus vorhanden. | Fehlerzustände bei Anmeldung, Registrierung, FEN/PGN und Modulen manuell mit Screenreader prüfen. |
| 4.1.2 Name, Rolle, Wert | Navigation, Einstellungen, Brett | Teilweise geprüft | Native Links, Buttons, Labels und Auswahlfelder; Schachbrett-Gruppe mit Beschreibung. | Accessibility Tree und dynamische Zustände im echten Screenreader prüfen, insbesondere Brett und Rätsel. |
| 4.1.3 Statusmeldungen | Partie, Speichern und Benachrichtigungen | Teilweise geprüft | Partie- und Einstellungsstatus verwenden `role=status`/`aria-live`; Benachrichtigungsaktionen erhalten Live-Status und setzen Fokus sinnvoll zurück. | Ansagehäufigkeit und Verständlichkeit in NVDA/VoiceOver testen. |

## Automatisierte und visuelle Nachweise

- `npm test`: P0-Routen, Datenbank und echter Wrangler-Worker (lokal) werden geprüft.
- `verification/preferences/preferences.test.mjs`: lokale Einstellungen, Rücksetzung, ungültige Daten und Benachrichtigungszustände.
- `verification/preferences/browser.mjs`: echte Edge-Prüfung aller sieben Ansichten bei 1280 × 900 und 390 × 844; je Ansicht eine sichtbare Ansicht, Überschrift-Fokus, beide aktiven Navigationen und benannte sichtbare Bedienelemente. Zusätzlich Einstellungen, 150%-Schrift, reduzierte Bewegung, temporäre Benachrichtigung, Gelesen-/Löschen-Aktionen, Live-Status, Fokuswiederkehr, Brettdarstellung und Reflow geprüft.
- Die vorherige Edge-Prüfung deckte die Einstellungen ab, nicht alle Ansichten und nicht die vollständige WCAG-Matrix. Ein automatisierter Vollscan mit axe oder gleichwertigem Werkzeug wurde nicht durchgeführt.

## Manuelle Freigabe bleibt erforderlich

Mit NVDA unter Windows/Edge und VoiceOver unter iOS/Safari muss eine Person Navigation, Einstellungen, Benachrichtigungen, Brett und Zughistorie, Rätsel, Analyse sowie Turniere prüfen. Dabei sind Landmarken, Überschriften, Namen/Rollen/Zustände, Ansagen, Fokusreihenfolge, Tastaturabläufe, Vergrößerung, Kontrast und Fehlerbehandlung zu protokollieren. Ohne diese Prüfung wird WCAG 2.2 AA nicht als vollständig erfüllt markiert.
