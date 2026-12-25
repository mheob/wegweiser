# WEGweiser – Design

Stand: 01.12.2026. Verfasst im Brainstorming mit Alex (Vorsitzender des Verwaltungsbeirats, Betreiber der App). Alles, was nicht als *Annahme* markiert ist, hat Alex so entschieden oder gesagt. Am 12.12.2026 hat Alex Hosting und Backend geändert (Abschnitt 5). Am 12. und 16.12.2026 hat Alex Anmeldung und Rechte für Stufe 1 festgelegt (Abschnitte 6 und 12). Am 16.12.2026 hat Alex verlangt, Sicherheit von Anfang an mitzudenken, auch bei den HTTP-Headern auf Vercel (Abschnitt 13).

## 1. Zweck und Warum

Der Verwaltungsbeirat der WEG arbeitet heute mit vielen getrennten Werkzeugen: Asana (kostenlose Version) für Aufgaben und teils Rechnungen und Angebote, Google Drive für Dokumente, E-Mail für alles von Hausverwaltung und Dienstleistern, Google Calendar nur beiratsintern, Word-Vorlagen für Einladungen und Protokolle. Das Teilen und gemeinsame Arbeiten mit der Hausverwaltung (HV) ist dadurch mühsam. Typisches Beispiel: Terminabsprachen laufen per Mail hin und her (Alex schlägt drei, vier Termine vor, 6 Beiratskollegen und die HV antworten), danach trägt der Beirat den Termin von Hand in den eigenen Kalender ein.

WEGweiser ist eine gemeinsame, geschützte Web-App für Beirat und HV, die Aufgaben, Termine, Sitzungen und langfristige Planung an einem Ort zusammenführt und Asana ablöst. Sie ist erreichbar unter `beirat.weg-ths.de`. Die öffentliche Seite unter `weg-ths.de` ist ein eigenes, späteres Thema und nicht Teil dieses Projekts.

## 2. Nutzer und Rollen

- Rollen (Zielbild): Beirat, Hausverwaltung (HV), Eigentümer, Bewohner (Mieter), Hauspersonal (z. B. Hausmeister), Admin.
- Eine Person kann mehrere Rollen haben. Das Rollenmodell muss von Anfang an alle sechs Rollen tragen.
- Zum Start nutzen nur Beirat (7 Personen), HV und Admin die App. Hauspersonal kommt als Rolle mit Zugang hinzu, sobald es gebraucht wird. Eigentümer und Bewohner folgen in einer Ausbaustufe und sehen dann nur freigegebene Teile.
- Zugriffsrechte gelten pro Projekt, vergeben nach Rolle und zusätzlich nach Einzelperson (Ausnahmen).
- Beträge (Kosten, Rücklage) sehen nur Beirat und HV, auch später nicht Eigentümer oder Bewohner.
- Anmeldung nur auf Einladung eines Admins, keine Selbstregistrierung.
- Technikfitness der Nutzer ist durchwachsen; viele sind ältere Eigentümer. Die Verwaltung arbeitet überwiegend am Desktop, der Beirat etwa 60/40 pro Desktop, Eigentümer und Bewohner später eher 70/30 mobil.

## 3. Ziele, Nicht-Ziele, Anti-Ziele

**Ziele**
- Asana ablösen; Beirat und HV arbeiten im selben System zusammen.
- Termine werden in der App abgestimmt und landen automatisch in den Kalendern der Nutzer.
- Sitzungen, Protokolle, Beschlüsse und die daraus entstehenden Aufgaben hängen zusammen.
- Langfristige Vorhaben (Großprojekte) mit Zeitplan, Kostenentwicklung und Rücklagenprognose.
- Die HV nutzt die App wirklich. Mindestens braucht sie dafür Aufgaben und Terminabstimmung (Alex); daran werden Bedienung und Standardrechte der HV zuerst ausgerichtet.
- Einfach bedienbar, lesbar, barrierearm (siehe Rahmenbedingungen).

**Nicht-Ziele (Version 1)**
- Eigentümer- und Bewohnerzugang, Mängelmeldung, Dokumentenablage mit Ordnerstruktur, E-Mail-Eingang und Antworten per Mail, Push-Benachrichtigungen, Erzeugung von Einladung und Protokoll als PDF/Word, eigene Chat-Funktion.
- Ersatz der offiziellen Beschluss-Sammlung der HV (das Beschlussbuch der App ist ein Zusatz).
- Übernahme von Asana-Daten per Import (die wichtigsten Aufgaben werden von Hand übernommen).
- Die öffentliche Seite unter `weg-ths.de`.

**Anti-Ziele (wäre ein Misserfolg, auch wenn es technisch läuft)**
- Die HV nutzt die App nicht, weil sie zu kompliziert ist.
- Daten gelangen an Personen ohne Recht (z. B. interne TOPs, Beträge, personenbezogene Daten zu Eigentümern).
- Zu viele Benachrichtigungen verärgern Nutzer.
- Monatliche Kosten sprengen das Budget.

## 4. Rahmenbedingungen

- **Design-System** (verbindlich): `design/` im Projektordner, Quelle https://claude.ai/artifact/KcwzrdPQhbBCYGKfdABPyu. Farben, Größen, Abstände aus Tokens als CSS-Variablen, Komponenten `wg-*`, Themes hell/dunkel, Textgröße normal/groß, selbst gehostete Schriften (EB Garamond, Lato). Barrierefreiheit (Kontrast 4,5:1, 44-px-Ziele, Tastaturbedienung, Status mit Icon und Wort) ist Pflicht. Der Ordner `design/` hilft nur bei der Einrichtung und wird **nicht** Teil des Repositories (in `.gitignore`).
- **Sprache:** Code, Kommentare, Commits, `AGENTS.md` auf Englisch. Die App ist mehrsprachig (Alex, 17.12.2026, Details in `2026-12-17-multilingual-design.md`): Jede Person hat eine Sprache, jeder sichtbare Text ist ein Schlüssel im Katalog, Deutsch ist Quell- und Rückfallsprache. Weitere Sprachen nennt Alex; bis dahin ist Englisch nur Testsprache. Alle werden geduzt (Beirat, HV, Eigentümer, Gäste), mehrere Personen mit „ihr“; ein Sie gibt es nicht (Corporate Design, 13.12.2026), siehe design/30-Tonalitaet.md.
- **Datenschutz:** DSGVO. Daten und Speicher in der EU: Funktionen in der Vercel-Region Frankfurt (`fra1`), Datenbank und Dateien ebenfalls in Frankfurt (*Annahme: wird vor dem Bau geprüft*, siehe Abschnitt 12, Punkt 10). Auftragsverarbeitungsverträge mit Vercel und Neon. Löschfristen je Dokumenttyp, automatische Löschung nach Ablauf.
- **Budget:** Betrieb unter 25 € im Monat. Vercel Pro kostet etwa 20 $ im Monat (Alex, 12.12.2026); Datenbank und Dateispeicher sollen im kostenlosen oder sehr günstigen Rahmen bleiben. Geringer Wartungsaufwand für Alex.
- **Geräte:** responsive Web-App, installierbar (PWA). Später Push-Benachrichtigungen (auch iOS, dort nur als installierte App).
- **Domain und Mail:** `weg-ths.de` liegt bei INWX (DNS), E-Mail läuft über Google Workspace. Absenderdomain für Benachrichtigungen mit SPF und DKIM wird eingerichtet.

## 5. Ansätze (Betrieb und Hosting)

1. **Vercel mit Datenbank in der EU:** wartungsarm, Pro-Plan etwa 20 $ im Monat, Datenbank und Speicher über den Vercel Marketplace, US-Anbieter.
2. **Cloudflare (Workers, D1, R2):** etwa 5 $ im Monat, wartungsarm, US-Anbieter, App muss für die Workers-Umgebung gebaut werden.
3. **Managed Hosting in der EU (Docker-Container):** wartungsarm, Datenschutz einfach, aber etwa 10–25 € im Monat.

**Gewählt: Ansatz 1 (Vercel, Pro-Plan von Anfang an)**, entschieden von Alex am 12.12.2026. Am 02.12.2026 war zunächst Ansatz 2 mit Hono gewählt; das ist damit ersetzt. Ansatz 3 bleibt als vorbereitete Alternative: Die App wird zusätzlich als Docker-Image gebaut und in der CI mit den Smoke-Tests geprüft (Alex, 12.12.2026), damit ein Umzug zu einem EU-Hoster jederzeit möglich ist.

Folgen (von Alex am 12.12.2026 entschieden, soweit nicht als *Annahme* markiert):
- **Datenbank:** Postgres bei Neon in Frankfurt, angelegt über den Vercel Marketplace. Schema und Zugriff liegen hinter einer dünnen Schicht, damit dieselbe App im Docker-Betrieb mit jedem Postgres läuft. Drizzle als Werkzeug für Schema und Migrationen (*Annahme*).
- **Dateien:** Vercel Blob in Frankfurt. Der Zugriff läuft über eine eigene Schnittstelle, damit im Docker-Betrieb ein S3-kompatibler EU-Speicher dahinter stehen kann (*Annahme*).
- **Zeitsteuerung:** Vercel Cron Jobs rufen geschützte Endpunkte der API auf (Löschfristen, Erinnerungen, Zusammenfassungs-Mails). Im Docker-Betrieb startet ein Scheduler in der App dieselben Aufgaben (entschieden am 16.12.2026).
- **E-Mail-Versand** über Scaleway Transactional Email (Region Paris) mit eigener Absenderdomain (entschieden am 16.12.2026).
- Ob Neon und Vercel Blob Frankfurt anbieten, ist noch nicht bestätigt und wird beim Anlegen geprüft. Gibt es Frankfurt nicht, entscheidet Alex über einen EU-Anbieter.

**Technik** (von Alex am 12.12.2026 entschieden): Angular als reine Single-Page-App ohne Server-Rendering, NestJS als Backend. Die Angular-App spricht die API über einen typisierten Client; wie die Typen geteilt werden, legt der Plan fest. **Tests** von Anfang an (Wunsch von Alex): Vitest für API und Logik, Storybook mit Komponententests und Barrierefreiheitsprüfung in hell und dunkel, Playwright für Abläufe im Browser. Stufe 1 wird in drei Pläne geteilt: 1a Gerüst und Tests, 1b Anmeldung, Einladung und Rollen, 1c Verlauf, Benachrichtigungen und Zeitsteuerung. Kommentare und Anhänge mit Löschfristen wandern in Stufe 2, wo sie mit den Aufgaben zum ersten Mal gebraucht werden.

**Aufteilung in Stufen** (Reihenfolge von Alex bestätigt, jede Stufe bekommt eine eigene Planung und ist einzeln nutzbar):
1. Fundament
2. Projekte und Aufgaben
3. Termine
4. Sitzungen, Protokolle, Beschlussbuch
5. Abläufe mit Freigabe
6. Langfristige Planung

Danach Ausbaustufen (siehe Abschnitt 8).

## 6. Funktionale Entscheidungen

### Stufe 1: Fundament
- **Anmeldung** mit drei wählbaren Wegen (Alex, 12. und 16.12.2026):
  - (a) Passkey allein. Ein Link per E-Mail dient nur zum Annehmen einer Einladung und nach dem Zurücksetzen eines Zugangs, nie zum Anmelden.
  - (b) E-Mail und Passwort mit einem Code aus einer Authenticator-App als Pflicht-2FA. Ein Passkey ist hier kein zweiter Faktor; wer einen Passkey hat, meldet sich direkt damit an.
  - (c) SSO über Google und Microsoft 365. Ein solches Konto wird erst nach dem Einladungslink aus der eigenen Sitzung heraus verknüpft. Eine Anmeldung oder Verknüpfung nur über eine passende E-Mail-Adresse gibt es nicht.

  2FA ist generell Pflicht. Bei SSO akzeptiert Alex das Risiko, dass die 2FA vom Anbieter kommt und nicht erzwungen werden kann. Einen zweiten Zugang (zweiter Passkey oder Authenticator-App) empfiehlt die App, verlangt ihn aber nicht.
- **Einladungslinks bis zum Mailversand:** Bis der Versanddienst angebunden ist (Stufe 1c), zeigt die App dem Admin den Link mit Ablaufdatum zum Kopieren, und der Admin gibt ihn selbst weiter (Alex, 12.12.2026). Danach verschickt die App ihn zusätzlich per E-Mail.
- **Rollen und Rechte** wie in Abschnitt 2, inklusive Mehrfachrollen und Rechten pro Projekt nach Rolle und Person. Die Rechte sind Stufen, und jede Stufe schließt die darunter ein: Lesen, Kommentieren, Bearbeiten, Löschen, Verwalten (Alex, 12.12.2026, #47). Standard in einem neuen Projekt:
  - Beirat: Löschen (alles außer Einstellungen und Rechten des Projekts).
  - HV: Bearbeiten (Aufgaben anlegen und bearbeiten, kommentieren, abstimmen).
  - Admin: Verwalten (auch Extra-Spalten und Rechte des Projekts).
  - Hauspersonal: kein Zugriff; Rechte werden pro Projekt vergeben.
  - Eigentümer und Bewohner: kein Zugriff (spätere Ausbaustufe).

  Personen einladen, Rollen vergeben und Projekte anlegen darf nur ein Admin. Die Regeln entstehen mit dem Fundament; gespeichert werden die Rechte je Projekt ab Stufe 2, und jedes neue Projekt bekommt eine Kopie der Standardwerte (Alex, 16.12.2026).
- **Verlauf:** Bei Kosten, Beschlüssen, Freigaben, Rechten und Rücklagenkorrekturen zwingend und unveränderlich (Korrektur nur durch neuen Eintrag). Bei normalen Aufgaben genügt ein einfacher Verlauf.
- **Benachrichtigungen:** per E-Mail, später Push, auf gemeinsamer Grundlage. Jeder Nutzer stellt selbst ein: sofort, täglich gesammelt oder aus. Antworten per Mail sind später.
- **Ansicht, Sortierung und Filter** sind immer nutzerbezogen.
- **Kommentare** an Aufgaben, Sitzungen und Terminen ersetzen eine eigene Nachrichtenfunktion.
- **Anhänge:** Aufgaben, Protokolle und Termine können Dateien tragen (wenige GB pro Jahr). Jeder Dokumenttyp hat eine Löschfrist mit automatischer Löschung. Löschen darf, wer auch bearbeiten darf. Dass gelöscht wurde, bleibt im Verlauf, der Inhalt nicht.

### Stufe 2: Projekte und Aufgaben
- Admins legen beliebig viele **Projekte** an (heute in Asana: Abwesenheiten, Beirat, Handwerker, Investitionen, Meetings, Verwaltung, Wartung). Jedes Projekt hat eigene Zugriffsrechte nach Rolle und Person.
- **Standardfelder** in jedem Projekt: Name, Verantwortlich, Fälligkeit, Beteiligte, Priorität, Erledigt am. Dazu Unteraufgaben, Kommentare, Anhänge.
- **Extra-Spalten:** Admin legt pro Projekt beliebig viele an und weist jeder eine Feldart zu (Text, Zahl, Datum, Auswahl, Person, Dienstleister u. a.). Sie ersetzen die Tag-Behelfe aus Asana (Gewerk und Firma).
- **Dienstleister-Stammdaten** gehören ab Version 1 dazu und werden mit Aufgaben verknüpft (Firma, Gewerk, Ansprechpartner; weitere Felder liegen beim Builder).
- **Ansichten:** Liste und Board. Fristen sind immer konkrete Daten.
- Die wichtigsten offenen Aufgaben werden von Hand aus Asana übernommen.

### Stufe 3: Termine
- Ein Termin hat mehrere Terminvorschläge. Teilnehmer antworten je Vorschlag mit ja, vielleicht oder nein. Wer festlegen darf, regelt die Rolle. Nach dem Festlegen gibt es eine Benachrichtigung, und der Termin steht im gemeinsamen Kalender (*Annahme*, die Antwortstufen und die Festlegungsrolle sind meine Vorschläge, Alex hat sie nicht widersprochen).
- **Kalenderansicht** in der App (Monat, Woche, Liste), mit allen Terminen, Sitzungen und Fristen, die der Nutzer sehen darf (von Alex gefordert; Umfang der Ansichten *Annahme*).
- **Kalenderanbindung:** persönlicher iCal-Feed pro Nutzer zum Abonnieren plus `.ics`-Anhang in der Termin-Mail. Keine Zwei-Wege-Synchronisation. Einfachheit hat Vorrang (Alex: "es soll einfach bleiben"). Ein geteilter Google Calendar wurde als Alternative erwähnt, aber nicht gewählt.
- Die Rückmeldung zu Sitzungen (Zu- oder Absage bis zu einer Frist) nutzt dieselbe Abstimmung.

### Stufe 4: Sitzungen, Protokolle, Beschlussbuch
- Es gibt **Beiratssitzungen** (intern und gemeinsam mit der HV) und **Eigentümerversammlungen (ETV)**.
- **Sitzung:** Nummer (x/Jahr), Datum, Beginn, Ende, Ort (Raum oder Videolink), Form (Präsenz, Online, Hybrid), Leitung, Protokollführung, Teilnehmende nach Gruppe (Beirat, HV, Gäste, Entschuldigte).
- **Tagesordnung** aus TOPs mit Thema, Unterzeile und Berichterstattung, TOPs können Unterlagen tragen.
- **Protokoll** je TOP: Sachstand, Diskussion, Ergebnis/Empfehlung, Abstimmung (Ja, Nein, Enthaltung oder einvernehmlich). TOP 1 hält Formalien fest (Tagesordnung angenommen oder geändert, Protokoll der letzten Sitzung genehmigt), TOP 2 zeigt automatisch die offenen Aufgaben aus der letzten Sitzung. Am Ende stehen die Aufgabenliste (Nr., Aufgabe, Verantwortlich, Frist als konkretes Datum), Kommunikation (an die HV, Information der Eigentümer: nicht erforderlich/Aushang/E-Mail, Themen für die ETV) und der nächste Termin.
- **Aufgaben aus Protokollen** sind echte Aufgaben und bleiben mit dem Protokoll verknüpft. Verantwortlich kann eine Person, mehrere Personen oder eine Gruppe/Rolle sein ("Hausverwaltung mit Beirat").
- **Themenspeicher für die ETV:** Themen, die für die Eigentümerversammlung gedacht sind, sammeln sich für deren Tagesordnung (*Annahme*, Vorschlag aus dem Protokoll-Feld "Für die Eigentümerversammlung").
- **Sichtbarkeit:** "ohne Hausverwaltung" gilt für ganze Sitzungen oder einzelne TOPs und wirkt auch auf daraus entstehende Aufgaben und Beschlüsse. Beiratsprotokolle bleiben intern (nur Beirat und HV, soweit nicht "ohne HV"). ETV-Beschlüsse dürfen später die Eigentümer lesen.
- **Beschlussbuch:** durchsuchbare Liste der Beschlüsse mit Nummer, Datum, Abstimmungsergebnis und Umsetzungsstand, getrennt nach ETV und Beiratssitzung. Es ist ein Zusatz neben der offiziellen Beschluss-Sammlung der HV, kein Ersatz.
- **Einladung und Protokoll** werden in Version 1 in der App erfasst, aber nicht als PDF erzeugt. Dateiausgabe im Layout der Vorlagen (`Vorlage_Einladung_Beiratssitzung.docx`, `Vorlage_Protokoll_Beiratssitzung.dotx`, Beispiele vom 11.11. und 02.12.2026) und Versand per E-Mail folgen in Version 2. Die Vorlagen und Beispiele liegen beim Beirat und gehören nicht ins Repository. Die Dateien übernehmen das gedämpfte Grau und das neue Vektor- bzw. PNG-Logo (Alex, 13.12.2026; PDF bestätigt am 19.12.2026).

### Stufe 5: Abläufe mit Freigabe
- **Vorlagen** sind konfigurierbare Abläufe aus Schritten mit Zuständigem (Rolle oder Person), automatischer Zuordnung und Benachrichtigung des nächsten Schritts. Beispiel aus Asana "Handwerker": Angebot einholen, Angebote abstimmen und genehmigen, Auftrag erteilen, Auftragsbestätigung an Hausmeister und Beirat, Termin vereinbaren und bekanntgeben, Abarbeitung begleiten.
- Ein Schritt kann eine **Freigabe** sein ("Angebote abstimmen, genehmigen" ist damit gemeint). Der Ablauf der Freigabe folgt `design/40-Freigabe-Workflow.md` (Zustände, Dialog zur Bestätigung, Begründung bei Rückfrage und Ablehnung, Verlauf nur ergänzen, Sperre nach Entscheidung, Frist sichtbar, Benachrichtigung). **Offen:** Richtung der Freigabe und Zahl der nötigen Rückmeldungen (siehe Abschnitt 9).
- Dieselbe Grundlage trägt die Phasen eines Großprojekts in Stufe 6 (*Annahme*, Vorschlag, von Alex nicht widersprochen).

### Stufe 6: Langfristige Planung
- Ein **Vorhaben** ist ein Großprojekt mit Phasen, z. B. Klingelanlage: Bestandsaufnahme, Anforderungen sammeln und abstimmen, Angebote einholen und auswerten, Vorschlag von Verwaltung und Beirat zu Zeit, Kosten und Finanzierung, Beschluss durch die Eigentümerversammlung, Bau begleiten (Zeitplan und Budget, Status aktuell halten), Abnahme, Retrospektive. Phasen tragen Aufgaben, Termine, Dokumente und Status. Der Beschluss-Schritt wird mit dem Beschlussbuch verknüpft, das Ergebnis (angenommen/abgelehnt, Datum) bestimmt den nächsten Schritt.
- **Mehrjahresplan** (etwa fünf Jahre) aus mehreren Vorhaben auf einer Zeitachse mit **Gantt-Darstellung**. Abhängigkeiten sind sichtbar und verschieben bei Verzug folgende Vorhaben. Zwischen Vorhaben wird eine Ansparzeit eingerechnet.
- **Kosten:** nur Gesamtbeträge, keine Positionen. Die Kostenentwicklung wird festgehalten (erster Schätzwert, Angebote, tatsächliche Kosten, jeweils mit Datum). Finanzierung ist immer aus der **Rücklage**; die ETV kann zusätzlich eine **Sonderumlage** beschließen.
- **Rücklagenprognose:** Die App rechnet die Rücklage über die Jahre voraus (Startstand, jährliche Zuführung, Kosten der Vorhaben, Sonderumlagen) und warnt, wenn das Geld zum geplanten Zeitpunkt nicht reicht. Korrekturen sind jederzeit möglich, z. B. wenn Reparaturen aus der Rücklage bezahlt werden. Die Prognose rechnet ab dem zuletzt eingetragenen Ist-Stand; jede Korrektur wird mit Datum und Grund im Verlauf festgehalten (*Annahme*).
- **Sichtbarkeit:** Eigentümer sehen später nur den Überblick der Vorhaben, keine Beträge. Beträge sehen nur Beirat und HV.
- Vorhaben lassen sich mit Aufgaben verknüpfen (z. B. über Vorlagen aus Stufe 5).

## 7. Querschnitt

- **Fristen** sind überall konkrete Daten, keine Zeiträume.
- **Status** wird immer mit Icon und Wort gezeigt (siehe Design-System).
- **Texte** gibt es in einer Fassung, per Du, nach der Tonalität des Design-Systems; wo eine Rolle etwas anderes sieht oder tut, hat der Text einen eigenen Schlüssel. Sie kommen aus dem Katalog der Sprache der Person. Was Menschen selbst schreiben (Aufgaben, Kommentare, Protokolle, Beschlüsse), bleibt unübersetzt.
- **Verlauf und Löschfristen** wie in Stufe 1.

## 8. Ausbaustufen (nach Version 1)

Dienstleister- und Kontaktverwaltung in voller Breite, Mängel und Schäden (mit Foto, Status, Zuständigkeit) mit Eigentümer- und Bewohnerzugang, Dokumentenablage mit Ordnern, E-Mail-Eingang (Weiterleitung an eine App-Adresse), Push-Benachrichtigungen, Antworten auf Benachrichtigungs-Mails, Erzeugung von Einladung und Protokoll als PDF/Word und Versand per E-Mail, Verwaltung des Hauspersonals mit eigenem Zugang.

## 9. Offene Entscheidungen

- Richtung der Freigabe (legt die HV vor und der Beirat entscheidet, oder umgekehrt, oder beides) und Zahl der Rückmeldungen, die eine Freigabe auslösen.

## 10. Dem Builder überlassen

- Wahl der Bibliotheken und Aufbau der Angular-App und der NestJS-API, auch wie beide auf Vercel und im Docker-Image ausgeliefert werden. Hosting, Framework und Testaufbau hat Alex festgelegt (siehe Abschnitt 5).
- Datenmodell, Schema, Migrationen.
- Auswahl von Versanddienst für E-Mail (EU-Anbieter bevorzugt), Passkey- und SSO-Bibliotheken.
- Genaue Felder der Dienstleister-Stammdaten.
- Prüfung, was Vercel und Neon zu Datenstandort EU und Auftragsverarbeitungsvertrag hergeben.

## 11. Einrichtung des Repositories

- `git init` im Projektordner, `design/` in `.gitignore`.
- Öffentliches Repository auf GitHub mit GitHub Actions für Prüfungen und Auslieferung (Alex, 02.12.2026). Storybook läuft als eigenes Vercel-Projekt hinter Vercel Authentication und ist nur für Alex sichtbar (Alex, 12.12.2026; vorher Cloudflare Access). Weil der Code öffentlich ist, enthalten Stories, Tests und Testdaten trotzdem nur erfundene Beispieldaten. Die App selbst bleibt hinter der Anmeldung.
- `AGENTS.md` (`CLAUDE.md` importiert sie nur) wird vor dem ersten Commit auf Englisch neu geschrieben und mit diesem Dokument abgeglichen. Sie nennt den Zweck, die Pflicht zum Design-System (Verweis auf die lokale Kopie unter `design/`, nicht im Repo), die Sprachregeln (Code Englisch, Oberfläche Deutsch), Barrierefreiheit, Tonalität (Du für alle) und die offenen Entscheidungen.

## 12. Festlegungen des Autors nach der Prüfung (Annahmen, nicht von Alex entschieden)

Diese Punkte hat der Autor selbst festgelegt, damit ein Builder planen kann. Alex prüft sie beim Lesen.

1. **Anmeldung:** Alle drei Wege gehören zu Version 1. SSO wird zuletzt gebaut, weil es am aufwendigsten ist. Verlorene Zugänge setzt ein Admin zurück (neuer, einmaliger Einladungslink, 7 Tage gültig). Jede Person registriert nach Möglichkeit zwei Passkeys oder einen Passkey plus Authenticator. *Stand 16.12.2026:* Alex hat SSO mit Google und Microsoft für Version 1 bestätigt und festgelegt, dass ein zweiter Zugang empfohlen wird, aber keine Pflicht ist (Abschnitt 6, Stufe 1). Das Zurücksetzen durch einen Admin bleibt Annahme; Plan 1b setzt es so um.
2. **Rechtemodell:** Berechtigungen sind lesen, schreiben, kommentieren, löschen, verwalten. Vergeben werden nur Erlaubnisse, nach Rolle und als Ausnahme je Person. Bei mehreren Rollen gilt die Summe. "Ohne Hausverwaltung" (von Alex bestätigt) bedeutet: Nur die Rolle Beirat darf Sitzung oder TOP sehen, alle anderen Rollen sind ausgeschlossen. Ein Admin ohne Beirat-Rolle sieht solche Inhalte nicht (*Annahme*, folgt aus der Regel). *Stand 12.12.2026:* Alex hat die Berechtigungen als Stufen festgelegt (#47, Abschnitt 6, Stufe 1). Statt der Summe gilt deshalb bei mehreren Rollen die höchste Stufe, und eine Ausnahme je Person kann die Stufe nur anheben.
3. **Verlauf und Datenschutz:** Der Verlauf ist nur anhängend (keine Änderungs- oder Löschwege in der Anwendung). Personen stehen als Verweis darin und werden bei einer DSGVO-Löschung anonymisiert. Konkrete Löschfristen je Dokumenttyp schlägt der Builder vor, Alex klärt sie vor dem Produktivstart (z. B. gesetzliche Aufbewahrung von Rechnungen).
4. **Termine:** Ein Termin ist eine Einheit mit einem oder mehreren Vorschlägen (ein Vorschlag = fester Termin mit Zu- und Absage). Der Teilnehmerkreis wird beim Anlegen gewählt, eine Antwortfrist ist optional. Festlegen, Verschieben und Absagen lösen Benachrichtigungen aus. Bei Gleichstand entscheidet, wer festlegt.
5. **Abstimmung in Protokollen:** Es werden nur Zahlen (Ja, Nein, Enthaltung) oder "einvernehmlich" gespeichert, keine Namen. Aufgaben können schon ab Stufe 2 mehrere Verantwortliche oder eine Rolle haben. Bei einer Gruppe werden alle benachrichtigt, und jede Person der Gruppe darf die Aufgabe erledigen.
6. **Auslieferung:** Stufe 1 und 2 gehen zusammen als erste Version für den Beirat in Betrieb. Ab dann wird Asana abgelöst und die wichtigsten Aufgaben werden von Hand übernommen. Die HV braucht Aufgaben und Terminabstimmung (Alex) und wird deshalb eingeladen, sobald Stufe 3 fertig ist, damit ihr erster Eindruck beides zeigt. Die Stufen 4 bis 6 folgen einzeln.
7. **Freigabe-Engine:** Richtung (HV legt vor, Beirat entscheidet, oder umgekehrt) und Zahl der nötigen Zustimmungen (einer, N von M, alle) sind je Schritt einer Vorlage konfigurierbar. Die Standardwerte bleiben offen (Abschnitt 9).
8. **Rücklagenprognose:** Einfache Rechnung mit einem Topf, ohne Zins und Inflation. Die Warnung erscheint, wenn der prognostizierte Stand in einem Jahr unter null (oder unter einer einstellbaren Schwelle) fällt. Eine beschlossene Sonderumlage zählt als Einnahme zum Beschlussdatum.
9. **Umfang:** Wenige Nutzer und wenige Mails (grob unter 100 am Tag). Ein kostenloser oder sehr günstiger EU-Versanddienst genügt (Annahme).
10. **Prüfung von Vercel und Neon als Tor:** Vor dem Bau von Stufe 1 wird geprüft, ob Funktionen, Datenbank und Dateien in Frankfurt laufen und ob die Auftragsverarbeitungsverträge von Vercel und Neon reichen. Wenn nicht, wechselt das Projekt zu Ansatz 3 (Docker-Container bei einem EU-Hoster, etwa 10–25 € im Monat); das hat Alex als Ausweichlösung bestimmt. Deshalb bleibt die Anwendung portabel (Schema, Datenzugriff und Dateispeicher hinter eigenen Schnittstellen, keine Vercel-eigenen Laufzeit-APIs in der Fachlogik), und das Docker-Image wird in der CI ständig mitgebaut.

## 13. Sicherheit

Alex hat am 16.12.2026 verlangt, Sicherheit von Anfang an mitzudenken, auch bei den HTTP-Headern auf Vercel. Dieser Abschnitt ist der Entwurf des Autors dazu (*Annahme*, Alex prüft ihn beim Lesen). Er sammelt, was schon an anderer Stelle entschieden ist (Verweise), und ergänzt, was bisher fehlte. Die Umsetzung steht in den Plänen; die verbindlichen Regeln für Agenten stehen in `docs/agents/security.md`.

**Was geschützt wird**
- Personenbezogene Daten von Eigentümern, Bewohnern, Personal und Dienstleistern.
- Beträge und Rücklage (nur Beirat und HV, Abschnitt 2).
- Interne Inhalte: Beiratsprotokolle und alles mit „ohne Hausverwaltung“ (Abschnitt 6, Stufe 4).
- Zugänge: Passkeys, Passwort-Hashes, Sitzungen, Einladungslinks.
- Der Verlauf, der sich nicht ändern lassen darf (Abschnitt 12, Punkt 3).

**Wovor**
- Außenstehende im Netz: Scans, Passwortraten, Angriffe über fremde Webseiten (CSRF, Einbetten in fremde Seiten).
- Ein abgefangener oder von Mailprogrammen vorab geöffneter Einladungslink.
- Eine Person mit Konto, die mehr sieht oder ändert, als ihre Rolle erlaubt (zum Beispiel die HV bei Beirats-internem).
- Ein kompromittiertes Betreiberkonto (GitHub, Vercel, Neon, INWX, Google Workspace) oder eine kompromittierte Abhängigkeit.
- Fehlbedienung, etwa durch einen Admin.

**Grundregeln und wo sie gebaut werden**

| Bereich | Regel | Stufe |
| --- | --- | --- |
| Transport und Header | Nur HTTPS. `Strict-Transport-Security` mit `max-age=63072000`, ohne `includeSubDomains` und ohne `preload`, weil die öffentliche Seite unter `weg-ths.de` später folgt. Content-Security-Policy ohne Inline-Skripte, mit Trusted Types. `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `frame-ancestors 'none'`, `Permissions-Policy`, `Cross-Origin-Opener-Policy` und `Cross-Origin-Resource-Policy` auf `same-origin`. `Cache-Control: no-store` für alle API-Antworten. `X-Robots-Tag: noindex` und `robots.txt`, weil die App nicht öffentlich ist. Die App (Docker und Vercel Function) und das CDN senden dieselben Werte aus einer einzigen Quelle. | 1a (Teil), 1b |
| Anfragen | Alles ist Same-Origin, es gibt kein CORS. Schreibende Routen prüfen `Origin` und `Sec-Fetch-Site`. Jede Route validiert ihre Eingaben. Es gibt eine Obergrenze für die Größe von Anfragen. Rate-Limits liegen in der Datenbank. Die Client-IP kommt aus `X-Forwarded-For`, den Vercel überschreibt; im Docker-Betrieb muss ein vorgeschalteter Proxy das tun. | 1a, 1b |
| Anmeldung und Sitzung | Wie in Abschnitt 6 und 12. Dazu Cookies mit `HttpOnly`, `Secure` (außer auf `http://localhost`) und `SameSite=Lax`. Deaktivieren und Zurücksetzen beenden Sitzungen sofort. | 1b |
| Rechte | Verweigern ist der Standard, geprüft wird serverseitig an jeder Route, nie nur in der Oberfläche. Beträge nur mit dem Recht dazu. „Ohne Hausverwaltung“ wird serverseitig gefiltert, auch in Suche, Kalender-Feed und Benachrichtigungen. | 1b, 2 bis 4 |
| Geheimnisse | Nicht im Repository, nicht in Logs, nicht in Fehlermeldungen. Als sensible Variablen in Vercel, mit eigenen Werten für Production und Preview. Tokens nur als Hash gespeichert. Die Cron-Endpunkte nehmen nur Anfragen mit dem `CRON_SECRET`. | 1b, 1c |
| Dateien | Keine öffentlichen Blob-URLs. Der Download läuft über die API nach der Rechteprüfung, mit `Content-Disposition: attachment` und `nosniff`. Erlaubt sind nur eine Liste von Dateitypen und eine Höchstgröße; der Dateiname dient nie als Pfad. | 2 |
| Kalender-Feed | Der persönliche iCal-Feed ist eine Adresse ohne Anmeldung und damit selbst ein Geheimnis: langer Zufallswert, jederzeit erneuerbar, nur Inhalte, die die Person sehen darf. | 3 |
| E-Mail | Absenderdomain mit SPF, DKIM und DMARC. Benachrichtigungen nennen keine Beträge und keine internen Inhalte, nur den Anlass und den Link (*Annahme*). | 1c, 3 |
| Verlauf | Der App-Zugang zur Datenbank darf Verlaufstabellen nur ergänzen, nicht ändern oder löschen (eingeschränkte Datenbankrolle in Neon). | 1c |
| Betrieb | Zwei-Faktor-Anmeldung auf allen Betreiberkonten. Previews sind geschützt. Abhängigkeiten und Aktionen sind angeheftet und werden geprüft (docs/operations.md, „Supply-chain security“). Das Docker-Image läuft nicht als root. DNS mit CAA und DMARC. | 0, 1a, Betrieb |

**Prüfen**
- Jede Stufe bekommt Tests für die Sicherheitsfälle ihrer Routen: keine Anmeldung, falsche Rolle, falsche `Origin`.
- Der Deploy prüft nach jeder Auslieferung alle Header auf der echten Domain (Smoke-Test).
- Vor dem Produktivstart und nach Stufe 2 und 4 (Dateien, Sichtbarkeit) steht ein Sicherheits-Review der Stufe.

**Nicht-Ziele**
- Ein externer Penetrationstest ist im Budget nicht vorgesehen (*Annahme*).
- Die Firewall von Vercel ist eine mögliche Zusatzschicht, aber kein Teil der Anwendung: Die App muss ohne sie sicher sein, damit sie unverändert zu einem EU-Hoster umziehen kann.
