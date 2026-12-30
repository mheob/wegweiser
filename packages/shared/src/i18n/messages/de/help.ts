/**
 * The help area: overview, guides and glossary. The guide, glossary and topic keys are derived from
 * the registry in `help/registry.ts` (a test ties them together). Guides describe what the app does
 * today; a change to a page changes its guide in the same pull request.
 */
export const help = {
	'help.contact.heading': 'Kontakt bei Problemen',
	'help.contact.link': 'E-Mail an {email}',
	'help.contact.text':
		'Wenn du nicht weiterkommst, schreib uns. Nenne die Seite, auf der du bist, und was du schon versucht hast.',
	'help.contact.unavailable':
		'Die Kontaktadresse ließ sich nicht laden. Sprich bitte jemanden aus dem Verwaltungsbeirat an.',
	'help.contact.warning':
		'Gib niemandem dein Passwort, einen Code aus der Authenticator-App oder einen Link aus einer Einladung weiter, auch uns nicht.',
	'help.glossary.authenticator.term': 'Authenticator-App',
	'help.glossary.authenticator.text':
		'Eine App auf dem Handy, die alle 30 Sekunden einen neuen Code mit sechs Ziffern zeigt. Mit dem Code bestätigst du, dass du es bist.',
	'help.glossary.board.term': 'Beirat',
	'help.glossary.board.text':
		'Der Verwaltungsbeirat. Er unterstützt und kontrolliert die Hausverwaltung und vertritt die Eigentümer gegenüber der Verwaltung.',
	'help.glossary.deletedPerson.term': 'Gelöschte Person',
	'help.glossary.deletedPerson.text':
		'So heißt im Verlauf eine Person, deren persönliche Daten gelöscht sind. Wer es war, lässt sich in WEGweiser nicht mehr nachsehen.',
	'help.glossary.history.term': 'Verlauf der Rechte',
	'help.glossary.history.text':
		'Eine Liste aller Einladungen und Änderungen an Rollen und Zugängen. Dort steht, wer wann was geändert hat. Niemand kann die Liste nachträglich ändern.',
	'help.glossary.involved.term': 'Beteiligt',
	'help.glossary.involved.text':
		'Personen, die an einer Aufgabe mitwirken, ohne für sie verantwortlich zu sein.',
	'help.glossary.passkey.term': 'Passkey',
	'help.glossary.passkey.text':
		'Eine Anmeldung ohne Passwort. Du bestätigst auf deinem Gerät mit Fingerabdruck, Gesicht oder der PIN des Geräts.',
	'help.glossary.project.term': 'Projekt',
	'help.glossary.project.text':
		'Ein Vorhaben mit eigenen Aufgaben, zum Beispiel eine Dachsanierung. Jedes Projekt legt fest, wer es sehen und ändern darf.',
	'help.glossary.propertyManagement.term': 'Hausverwaltung (HV)',
	'help.glossary.propertyManagement.text':
		'Die Firma, die das Haus für die Eigentümergemeinschaft verwaltet, zum Beispiel Rechnungen bezahlt und Versammlungen vorbereitet.',
	'help.glossary.responsible.term': 'Verantwortlich',
	'help.glossary.responsible.text':
		'Die Person oder Rolle, die sich um eine Aufgabe kümmert. Mit »Nur meine« und unter »Meine Aufgaben« siehst du die Aufgaben, für die du selbst oder eine deiner Rollen verantwortlich ist.',
	'help.glossary.section.term': 'Abschnitt',
	'help.glossary.section.text':
		'Eine Gruppe von Aufgaben in einem Projekt, zum Beispiel »Zu erledigen« oder »In Arbeit«. Ein neues Projekt hat drei Abschnitte.',
	'help.glossary.weg.term': 'WEG',
	'help.glossary.weg.text':
		'Die Wohnungseigentümergemeinschaft: alle, denen eine Wohnung im Haus gehört.',
	'help.guide.adminDeleteData.lead':
		'Wenn eine Person nicht mehr dabei ist, löschst du ihre persönlichen Daten.',
	'help.guide.adminDeleteData.step1.text':
		'Öffne »Personen«. Ist die Person noch aktiv, wähle zuerst »Deaktivieren«.',
	'help.guide.adminDeleteData.step2.text':
		'Wähle bei der deaktivierten Person »Persönliche Daten löschen«.',
	'help.guide.adminDeleteData.step3.text':
		'Trage den Grund ein, zum Beispiel »Löschantrag vom 03.02.2027«. Er steht danach im Verlauf, schreib deshalb keine Namen hinein.',
	'help.guide.adminDeleteData.step4.text':
		'Wähle »Endgültig löschen«. Das lässt sich nicht rückgängig machen. Wer 3 Jahre deaktiviert ist, wird automatisch gelöscht.',
	'help.guide.adminDeleteData.title': 'Persönliche Daten löschen',
	'help.guide.adminHistory.lead':
		'Im Verlauf siehst du, wer wen eingeladen und wer Rollen oder Zugänge geändert hat.',
	'help.guide.adminHistory.step1.text':
		'Öffne »Personen« in der Navigation und wähle »Verlauf der Rechte«.',
	'help.guide.adminHistory.step2.alt':
		'Die Seite »Verlauf der Rechte« mit einer Tabelle: Zeitpunkt, wer, was, wen es betrifft und die Begründung.',
	'help.guide.adminHistory.step2.text':
		'Der neueste Eintrag steht oben. »WEGweiser (automatisch)« steht dort, wo die App selbst etwas geändert hat.',
	'help.guide.adminHistory.step3.text':
		'Wähle »Ältere Einträge laden«, um weiter zurückzugehen. Ist nichts Älteres da, fehlt die Schaltfläche.',
	'help.guide.adminHistory.title': 'Den Verlauf der Rechte ansehen',
	'help.guide.adminInvite.lead': 'So lädst du eine Person ein und gibst ihr den Link.',
	'help.guide.adminInvite.step1.alt':
		'Die Seite »Personen« mit der Schaltfläche »Person einladen«.',
	'help.guide.adminInvite.step1.text':
		'Öffne »Personen« in der Navigation und wähle »Person einladen«.',
	'help.guide.adminInvite.step2.text':
		'Trage Namen und E-Mail-Adresse ein, wähle mindestens eine Rolle und wähle »Einladen«.',
	'help.guide.adminInvite.step3.text':
		'Es erscheint ein Link für die Person. Er funktioniert nur einmal und ist 7 Tage gültig. Wähle »Link kopieren«.',
	'help.guide.adminInvite.step4.text':
		'Gib den Link nur der eingeladenen Person, auf einem Weg, den nur sie liest. Hat WEGweiser den Link schon per E-Mail verschickt, steht das auf der Seite. Dann musst du nichts weitergeben.',
	'help.guide.adminInvite.title': 'Eine Person einladen',
	'help.guide.adminResetAccess.lead':
		'Wenn jemand nicht mehr hineinkommt, setzt du den Zugang zurück.',
	'help.guide.adminResetAccess.step1.text':
		'Öffne »Personen« und wähle bei der Person »Zugang zurücksetzen«.',
	'help.guide.adminResetAccess.step2.text':
		'Lies den Hinweis und bestätige mit »Zurücksetzen«. Alle Anmeldewege der Person werden entfernt und alle ihre Geräte abgemeldet.',
	'help.guide.adminResetAccess.step3.text':
		'Gib der Person den neuen Link, wie bei einer Einladung nur ihr selbst. Er gilt 7 Tage und funktioniert nur einmal.',
	'help.guide.adminResetAccess.title': 'Einen Zugang zurücksetzen',
	'help.guide.projectsComments.lead': 'Unter einer Aufgabe besprichst du alles, was zu ihr gehört.',
	'help.guide.projectsComments.step1.text':
		'Öffne eine Aufgabe. Unter »Kommentare« stehen alle Kommentare, der älteste zuerst, mit Name, Datum und Uhrzeit. In der Liste und auf der Karte zeigt eine Zahl, wie viele es sind. Schreiben darfst du mit dem Recht »Kommentieren« oder höher. In einem archivierten Projekt kannst du nur lesen.',
	'help.guide.projectsComments.step2.text':
		'Schreib deinen Text in das Feld »Neuer Kommentar« und wähle »Senden«, oder drücke Strg/⌘ + Eingabe. Schließt du die Aufgabe vorher, steht der Text beim nächsten Öffnen noch da. Lädst du die Seite neu oder verlässt du WEGweiser, geht er verloren; der Browser fragt vorher nach.',
	'help.guide.projectsComments.step3.text':
		'Mit der Leiste über dem Feld formatierst du den Text: Im ersten Menü wählst du »Text« oder »Überschrift«, daneben Listen, fett, kursiv, durchgestrichen, Link, Zitat und Code. »Formatierung löschen« entfernt die Formatierung im markierten Text, ohne Markierung im ganzen Feld; Links bleiben erhalten. Was nicht in die Zeile passt, findest du unter den drei Punkten. Mit der Tastatur: Strg/⌘ + B für fett, I für kursiv, K für einen Link, Strg/⌘ + Umschalt + 8 für eine Aufzählung. Unter »Tastenkürzel« stehen alle. Mit Esc verlässt du das Feld.',
	'help.guide.projectsComments.step4.text':
		'Deinen eigenen Kommentar änderst du mit »Bearbeiten« und »Speichern«. Danach steht »bearbeitet« dabei. Fremde Kommentare kann niemand ändern.',
	'help.guide.projectsComments.step5.text':
		'Mit »Löschen« und einer Bestätigung entfernst du deinen Kommentar endgültig. Mit dem Recht »Verwalten« geht das auch bei fremden. Im Verlauf der Aufgabe steht dann, wer wessen Kommentar gelöscht hat, nicht der Text.',
	'help.guide.projectsComments.step6.text':
		'Bei einem neuen Kommentar bekommen die Verantwortlichen, auch über ihre Rollen, die Beteiligten und alle, die dort schon kommentiert haben, eine E-Mail, wenn sie das Projekt sehen dürfen. Du selbst bekommst keine, und Änderungen oder Löschungen melden nichts. Ob und wann du E-Mails bekommst, stellst du unter »Einstellungen« ein.',
	'help.guide.projectsComments.title': 'Kommentare',
	'help.guide.projectsFiles.lead': 'So hängst du Dateien an eine Aufgabe und holst sie wieder.',
	'help.guide.projectsFiles.step1.text':
		'Öffne eine Aufgabe oder Unteraufgabe. Unter »Dateien« stehen ihre Dateien mit Name, Größe, Person und Datum. In der Liste und auf der Karte zeigt eine Zahl, wie viele es sind. Ansehen und herunterladen darfst du sie mit jedem Recht im Projekt.',
	'help.guide.projectsFiles.step2.text':
		'Zum Anhängen brauchst du das Recht »Bearbeiten« oder höher. Wähle »Datei hinzufügen« oder zieh Dateien in diesen Bereich. Erlaubt sind PDF, Bilder (JPEG, PNG, WebP, HEIC), Word, Excel, PowerPoint, OpenDocument, Text und CSV, höchstens 25 MB je Datei.',
	'help.guide.projectsFiles.step3.text':
		'Jede Datei zeigt, wie weit sie ist. Mit »Abbrechen« brichst du sie ab. Hat es nicht geklappt, wähle »Erneut hochladen« oder »Entfernen«. Schließt du die Aufgabe, läuft das Hochladen weiter. Lädst du die Seite neu oder verlässt du WEGweiser, während eine Datei noch hochlädt, fragt der Browser vorher nach.',
	'help.guide.projectsFiles.step4.text':
		'Wähle den Namen einer Datei, um sie herunterzuladen. WEGweiser zeigt keine Vorschau. Dateien werden nicht auf Viren geprüft. Öffne deshalb nur, was du erwartest.',
	'help.guide.projectsFiles.step5.text':
		'Mit »Löschen« und einer Bestätigung entfernst du eine Datei endgültig. Dafür brauchst du das Recht »Bearbeiten«. Wird die Aufgabe gelöscht, werden auch ihre Dateien gelöscht. Im Verlauf der Aufgabe steht, wer wann eine Datei hinzugefügt oder gelöscht hat. In einem archivierten Projekt kannst du Dateien nur herunterladen.',
	'help.guide.projectsFiles.step6.text':
		'Lade nur Kopien hoch. Was verbindlich ist, bleibt bei der Hausverwaltung oder im Google Drive des Beirats. Wer das Projekt sehen darf, sieht auch seine Dateien, auch Angebote und Rechnungen mit Beträgen.',
	'help.guide.projectsFiles.step7.text':
		'WEGweiser löscht eine Datei automatisch zehn Jahre, nachdem ihre Aufgabe erledigt wurde. Bei einer Unteraufgabe, die nie abgehakt wurde, zählt die übergeordnete Aufgabe. Öffnest du die Aufgabe wieder, läuft die Frist nicht weiter. Dateien an Aufgaben, die nie erledigt werden, bleiben.',
	'help.guide.projectsFiles.title': 'Dateien anhängen',
	'help.guide.projectsMyTasks.lead':
		'Hier siehst du auf einen Blick, was du zu tun hast, über alle Projekte hinweg.',
	'help.guide.projectsMyTasks.step1.alt':
		'Die Seite »Meine Aufgaben« mit den Filtern »Auch beteiligt« und »Auch erledigte«.',
	'help.guide.projectsMyTasks.step1.text':
		'Wähle in der Navigation »Meine Aufgaben«. Auf dem Handy öffnest du »Übersicht« und wählst bei »Meine nächsten Aufgaben« den Link »Alle ansehen«.',
	'help.guide.projectsMyTasks.step2.text':
		'Du siehst die offenen Aufgaben und Unteraufgaben, für die du selbst oder eine deiner Rollen verantwortlich ist, geordnet nach »Überfällig«, »Anstehend« und »Ohne Datum«. Aufgaben aus archivierten Projekten fehlen.',
	'help.guide.projectsMyTasks.step3.text':
		'Mit »Auch beteiligt« kommen Aufgaben dazu, an denen du beteiligt bist. Mit »Auch erledigte« siehst du auch, was zuletzt erledigt wurde.',
	'help.guide.projectsMyTasks.step4.text':
		'Setze den Haken vor einer Aufgabe, wenn sie erledigt ist. Dafür brauchst du in ihrem Projekt das Recht »Bearbeiten«.',
	'help.guide.projectsMyTasks.step5.text':
		'Wähle den Namen einer Aufgabe, um sie zu öffnen. Mit »Schließen« kommst du wieder zu »Meine Aufgaben«.',
	'help.guide.projectsMyTasks.step6.text':
		'Die Seite »Übersicht« zeigt dir die nächsten fünf Aufgaben und deine Projekte mit der Zahl der offenen Aufgaben.',
	'help.guide.projectsMyTasks.title': 'Meine Aufgaben',
	'help.guide.projectsRights.lead':
		'Admins legen Projekte an. Wer ein Projekt verwalten darf, bestimmt, wer es sehen und ändern kann.',
	'help.guide.projectsRights.step1.alt':
		'Die Seite »Projekte« mit der Schaltfläche »Projekt anlegen«.',
	'help.guide.projectsRights.step1.text':
		'Öffne »Projekte«. Als Admin wählst du »Projekt anlegen«, gibst einen Namen ein und wählst »Anlegen«.',
	'help.guide.projectsRights.step2.text':
		'Ein neues Projekt sehen zuerst der Beirat mit dem Recht »Löschen« und die Hausverwaltung mit dem Recht »Bearbeiten«. Das Hauspersonal hat keinen Zugriff. Admins dürfen immer »Verwalten«.',
	'help.guide.projectsRights.step3.text':
		'Öffne das Projekt und wähle »Projekteinstellungen«. Den Link siehst du mit dem Recht »Löschen« oder »Verwalten«. Unter »Abschnitte« legst du Abschnitte an, benennst sie um, verschiebst und löschst sie. Aufgaben eines gelöschten Abschnitts ziehen in einen anderen.',
	'help.guide.projectsRights.step4.text':
		'Mit dem Recht »Verwalten« änderst du den Namen und unter »Rechte je Rolle« das Recht jeder Rolle: »Lesen« zum Ansehen, »Kommentieren« zum Ansehen und Kommentieren, »Bearbeiten« für Aufgaben, »Löschen« auch zum Löschen und für Abschnitte, »Verwalten« für alles. Wähle dann »Rechte speichern«.',
	'help.guide.projectsRights.step5.text':
		'Unter »Ausnahmen für Personen« gibst du einer einzelnen Person mehr Recht. Weniger Recht als über ihre Rolle bekommt sie dadurch nicht.',
	'help.guide.projectsRights.step6.text':
		'Ist ein Vorhaben vorbei, wähle mit dem Recht »Verwalten« »Projekt archivieren«. Die Aufgaben lassen sich dann nur ansehen, und in der Liste sehen das Projekt nur Personen mit dem Recht »Verwalten«. Mit »Projekt wiederherstellen« holst du es zurück.',
	'help.guide.projectsRights.step7.text':
		'Unter »Gelöschte Aufgaben« steht, wer wann welche Aufgabe gelöscht hat.',
	'help.guide.projectsRights.title': 'Projekte und Rechte',
	'help.guide.projectsTasks.lead': 'So legst du Aufgaben an, bearbeitest sie und hakst sie ab.',
	'help.guide.projectsTasks.step1.text':
		'Öffne »Projekte« und wähle ein Projekt. Die Aufgaben stehen nach Abschnitten geordnet. Mit »Sortieren nach«, »Anzeigen« und »Nur meine« passt du die Ansicht an.',
	'help.guide.projectsTasks.step2.text':
		'Mit »Liste« und »Board« wechselst du die Ansicht. Im Board ist jeder Abschnitt eine Spalte und jede Aufgabe eine Karte. Auf schmalen Bildschirmen stehen die Spalten untereinander. Deine Wahl bleibt auf diesem Gerät erhalten.',
	'help.guide.projectsTasks.step3.text':
		'Trage in einem Abschnitt bei »Aufgabe hinzufügen« den Namen ein und wähle »Hinzufügen«. Dafür brauchst du das Recht »Bearbeiten«.',
	'help.guide.projectsTasks.step4.text':
		'Wähle den Namen einer Aufgabe, um sie zu öffnen. Dort änderst du Name, Fälligkeit, Priorität und Beschreibung. Die Beschreibung formatierst du mit der Leiste darüber, zum Beispiel mit einer Überschrift, Listen und Links; unter »Tastenkürzel« stehen die Tasten dafür. Einen Link in der Beschreibung öffnest du, indem du hineinklickst, »Link« und dann »Öffnen« wählst. Gespeichert wird ohne Schaltfläche, sobald du etwas auswählst oder das Feld verlässt.',
	'help.guide.projectsTasks.step5.text':
		'Öffne »Verantwortlich« und setze Haken bei Personen oder Rollen. Unter »Beteiligt« wählst du, wer sonst noch mitmacht.',
	'help.guide.projectsTasks.step6.text':
		'Unter »Unteraufgaben« teilst du die Aufgabe mit »Unteraufgabe hinzufügen« in Schritte. Unteraufgaben haben keine eigenen Unteraufgaben.',
	'help.guide.projectsTasks.step7.text':
		'Setze den Haken in der Liste, auf der Karte oder bei »Erledigt« in der Aufgabe. Erledigte Aufgaben siehst du mit »Anzeigen« und »Erledigte« oder »Alle«. Ohne Haken ist die Aufgabe wieder offen.',
	'help.guide.projectsTasks.step8.text':
		'Mit »Verschieben« bringst du eine Aufgabe in einen anderen Abschnitt. Bei »Manuelle Reihenfolge« geht auch »Nach oben« und »Nach unten«. Mit der Maus kannst du die Aufgabe auch ziehen: Fasse sie an den drei Strichen vor dem Namen an und lass sie an der neuen Stelle los. Innerhalb eines Abschnitts geht das nur bei »Manuelle Reihenfolge«, sonst wechselt nur der Abschnitt.',
	'help.guide.projectsTasks.step9.text':
		'Für eine Kopie brauchst du das Recht »Bearbeiten«. Wähle in der Aufgabe »Duplizieren«, dann den Abschnitt und noch einmal »Duplizieren«. Die Kopie übernimmt Beschreibung, Priorität, Personen und Unteraufgaben, aber weder Kommentare noch Dateien. Die Kopie ist offen und hat kein Datum. Eine Unteraufgabe wird sofort kopiert.',
	'help.guide.projectsTasks.step10.text':
		'Mit dem Recht »Löschen« findest du in der Aufgabe »Löschen«. Unteraufgaben und Dateien werden mitgelöscht. Das lässt sich nicht rückgängig machen.',
	'help.guide.projectsTasks.title': 'Aufgaben',
	'help.guide.settingsAppearance.lead': 'Darstellung und Schriftgröße passt du für dein Gerät an.',
	'help.guide.settingsAppearance.step1.text':
		'Öffne »Einstellungen« in der Navigation oder wähle in der Kopfleiste dein Profil.',
	'help.guide.settingsAppearance.step2.alt':
		'Die Einstellungen mit den Auswahlfeldern für Darstellung und Schriftgröße.',
	'help.guide.settingsAppearance.step2.text':
		'Wähle bei »Darstellung« zwischen »Hell«, »Dunkel« und »Wie das System«.',
	'help.guide.settingsAppearance.step3.text':
		'Wähle bei »Schriftgröße« die Einstellung »Groß«, wenn du die Texte größer lesen möchtest. Die Einstellungen gelten nur für dieses Gerät.',
	'help.guide.settingsAppearance.title': 'Darstellung und Schriftgröße ändern',
	'help.guide.settingsLanguage.lead': 'WEGweiser gibt es auf Deutsch und auf Englisch.',
	'help.guide.settingsLanguage.step1.text': 'Öffne »Einstellungen« in der Navigation.',
	'help.guide.settingsLanguage.step2.alt': 'Die Einstellungen mit der Auswahl der Sprache.',
	'help.guide.settingsLanguage.step2.text':
		'Wähle bei »Sprache« die gewünschte Sprache. Das wird in deinem Konto gespeichert und gilt auf jedem Gerät.',
	'help.guide.settingsLanguage.title': 'Die Sprache wechseln',
	'help.guide.settingsNotifications.lead':
		'Du bestimmst, ob und wie oft WEGweiser dir E-Mails über Neues schickt.',
	'help.guide.settingsNotifications.step1.text':
		'Öffne »Einstellungen« und gehe zu »Benachrichtigungen per E-Mail«.',
	'help.guide.settingsNotifications.step2.text':
		'WEGweiser schreibt dir, wenn dich jemand für eine Aufgabe verantwortlich macht und wenn eine deiner offenen Aufgaben heute fällig ist. Das gilt auch, wenn eine deiner Rollen verantwortlich ist. Du erfährst auch von neuen Kommentaren zu Aufgaben, für die du verantwortlich bist, an denen du beteiligt bist oder die du selbst kommentiert hast. Außerdem erfährst du, wenn jemand deine Rollen ändert.',
	'help.guide.settingsNotifications.step3.text':
		'Wähle »Sofort«, »Einmal täglich um 7 Uhr« oder »Aus«. Die Zusammenfassung kommt nur, wenn es etwas Neues gibt.',
	'help.guide.settingsNotifications.step4.text':
		'Steht dort »Gespeichert.«, gilt die Einstellung auf allen deinen Geräten. Einladungen und neue Zugangslinks bekommst du immer per E-Mail.',
	'help.guide.settingsNotifications.title': 'Benachrichtigungen per E-Mail einstellen',
	'help.guide.settingsSecurity.lead':
		'Mit mehr als einem Zugang kommst du auch hinein, wenn ein Gerät verloren geht.',
	'help.guide.settingsSecurity.step1.text':
		'Öffne »Einstellungen« und wähle »Anmeldung und Sicherheit«.',
	'help.guide.settingsSecurity.step2.alt':
		'Die Seite »Anmeldung und Sicherheit« mit dem Abschnitt »Passkeys« und der Schaltfläche »Passkey hinzufügen«.',
	'help.guide.settingsSecurity.step2.text':
		'Wähle bei »Passkeys« die Option »Passkey hinzufügen« und bestätige auf deinem Gerät. Das geht auch auf einem zweiten Gerät.',
	'help.guide.settingsSecurity.step3.text':
		'Bei »Passwort und Authenticator-App« wählst du »Einrichten«, vergibst ein Passwort mit mindestens 12 Zeichen und scannst den QR-Code mit der App.',
	'help.guide.settingsSecurity.step4.text':
		'Bei »Angemeldete Geräte« meldest du alle anderen Geräte ab, zum Beispiel wenn ein Handy verloren gegangen ist.',
	'help.guide.settingsSecurity.title': 'Weitere Zugänge einrichten',
	'help.guide.signInAuthenticator.lead':
		'Du meldest dich mit E-Mail-Adresse, Passwort und einem Code aus der Authenticator-App an.',
	'help.guide.signInAuthenticator.step1.text':
		'Gib auf der Anmeldeseite deine E-Mail-Adresse ein und wähle »Weiter«.',
	'help.guide.signInAuthenticator.step2.text': 'Gib dein Passwort ein und wähle »Anmelden«.',
	'help.guide.signInAuthenticator.step3.text':
		'Öffne die Authenticator-App auf deinem Handy und suche den Eintrag für WEGweiser.',
	'help.guide.signInAuthenticator.step4.text':
		'Gib den aktuellen Code mit sechs Ziffern ein und wähle »Bestätigen«. Ist der Code abgelaufen, warte auf den nächsten.',
	'help.guide.signInAuthenticator.title': 'Mit Passwort und Authenticator-App anmelden',
	'help.guide.signInLockedOut.lead': 'Der Link ist abgelaufen oder du hast kein Gerät mehr?',
	'help.guide.signInLockedOut.step1.text':
		'Ein Einladungslink funktioniert nur einmal und ist 7 Tage gültig. Danach öffnet er keine Einrichtung mehr.',
	'help.guide.signInLockedOut.step2.text':
		'Wenn ein Gerät verloren ist, probiere einen anderen Zugang aus, den du eingerichtet hast: einen Passkey auf einem anderen Gerät oder Passwort und Authenticator-App.',
	'help.guide.signInLockedOut.step3.text':
		'Klappt nichts mehr, bitte den Admin, deinen Zugang zurückzusetzen. Du bekommst dann einen neuen Link.',
	'help.guide.signInLockedOut.step4.text':
		'Schreib dem Verwaltungsbeirat, wenn du den Admin nicht erreichst. Die Adresse steht unten auf dieser Seite.',
	'help.guide.signInLockedOut.title': 'Ich komme nicht mehr hinein',
	'help.guide.signInPasskey.lead': 'Mit einem Passkey brauchst du kein Passwort.',
	'help.guide.signInPasskey.step1.text': 'Öffne die Anmeldeseite von WEGweiser.',
	'help.guide.signInPasskey.step2.alt':
		'Die Anmeldeseite von WEGweiser mit der Schaltfläche »Mit Passkey anmelden«.',
	'help.guide.signInPasskey.step2.text': 'Wähle »Mit Passkey anmelden«.',
	'help.guide.signInPasskey.step3.text':
		'Bestätige auf deinem Gerät mit Fingerabdruck, Gesicht oder PIN. Danach bist du angemeldet.',
	'help.guide.signInPasskey.title': 'Mit Passkey anmelden',
	'help.guide.signInSso.lead':
		'Wenn dein Zugang mit einem Google- oder Microsoft-Konto verknüpft ist, meldest du dich damit an.',
	'help.guide.signInSso.step1.text':
		'Öffne die Anmeldeseite. Du siehst »Mit Google anmelden« oder »Mit Microsoft anmelden«, wenn das für WEGweiser eingerichtet ist.',
	'help.guide.signInSso.step2.text':
		'Wähle den Anbieter, mit dem dein Zugang verknüpft ist, und melde dich dort an.',
	'help.guide.signInSso.step3.text':
		'Meldet WEGweiser, dass das Konto mit keinem Zugang verknüpft ist, richte den Zugang zuerst über den Einladungslink ein und verknüpfe das Konto in den Einstellungen.',
	'help.guide.signInSso.title': 'Mit Google oder Microsoft anmelden',
	'help.hint.authenticatorCode.label': 'Was ist der Code mit sechs Ziffern?',
	'help.hint.authenticatorCode.text':
		'Den Code mit sechs Ziffern zeigt die Authenticator-App auf deinem Handy. Er wechselt alle 30 Sekunden. Gib den Code ein, der gerade angezeigt wird.',
	'help.hint.close': 'Hinweis schließen',
	'help.hint.guideLink': 'Mehr in der Hilfe',
	'help.hint.history.label': 'Warum lassen sich Einträge nicht ändern?',
	'help.hint.history.text':
		'Der Verlauf soll auch später noch zeigen, wer was geändert hat. Deshalb kann ihn niemand ändern oder löschen, auch kein Admin.',
	'help.hint.notifications.label': 'Worüber benachrichtigt mich WEGweiser?',
	'help.hint.notifications.text':
		'Du bekommst eine Benachrichtigung, wenn dich jemand für eine Aufgabe verantwortlich macht, auch über eine deiner Rollen, wenn eine offene Aufgabe, für die du verantwortlich bist, heute fällig ist, wenn es einen neuen Kommentar zu einer Aufgabe gibt, für die du verantwortlich bist, an der du beteiligt bist oder die du kommentiert hast, und wenn jemand deine Rollen ändert.',
	'help.hint.passkey.label': 'Was ist ein Passkey?',
	'help.hint.passkey.text':
		'Ein Passkey ersetzt das Passwort. Du bestätigst die Anmeldung auf deinem Gerät mit Fingerabdruck, Gesicht oder der PIN des Geräts.',
	'help.hint.peopleInvite.label': 'Wie lade ich eine Person ein?',
	'help.hint.peopleInvite.text':
		'Du lädst eine Person mit Namen, E-Mail-Adresse und Rolle ein. Die Person bekommt einen Link, der nur einmal funktioniert und 7 Tage gültig ist. Gib ihn nur der Person selbst.',
	'help.hint.projectRights.label': 'Was bedeuten die Rechte?',
	'help.hint.projectRights.text':
		'»Lesen« heißt ansehen, »Kommentieren« auch Kommentare schreiben, »Bearbeiten« Aufgaben anlegen und ändern, »Löschen« auch Aufgaben löschen und Abschnitte verwalten, »Verwalten« auch Name, Rechte und Archiv. Wer mehrere Rollen hat, bekommt das höchste Recht.',
	'help.hint.securityAccess.label': 'Warum brauche ich einen zweiten Zugang?',
	'help.hint.securityAccess.text':
		'Mit einem zweiten Anmeldeweg kommst du auch dann hinein, wenn du ein Gerät verlierst. Richte dafür zum Beispiel einen weiteren Passkey oder eine Authenticator-App ein.',
	'help.nav.link': 'Hilfe',
	'help.nav.signInLink': 'Hilfe zur Anmeldung',
	'help.overview.glossaryLink': 'Begriffe erklärt',
	'help.overview.guideCount': '{count, plural, one {# Anleitung} other {# Anleitungen}}',
	'help.overview.heading': 'Hilfe',
	'help.overview.lead': 'Anleitungen für alles, was du in WEGweiser tun kannst.',
	'help.overview.leadSignedOut': 'Anleitungen für die Anmeldung, die ohne Anmeldung funktionieren.',
	'help.page.back': 'Zur Hilfe',
	'help.page.glossary': 'Begriffe zu dieser Anleitung',
	'help.page.overline': 'Hilfe',
	'help.page.related': 'Weitere Anleitungen',
	'help.page.steps': 'Schritte',
	'help.page.termsHeading': 'Begriffe',
	'help.page.termsLead': 'Kurz erklärt: Wörter, die in WEGweiser vorkommen.',
	'help.title.glossary': 'Begriffe – WEGweiser',
	'help.title.guide': 'Anleitung – WEGweiser',
	'help.title.overview': 'Hilfe – WEGweiser',
	'help.topic.admin': 'Verwaltung',
	'help.topic.projects': 'Projekte und Aufgaben',
	'help.topic.settings': 'Einstellungen',
	'help.topic.signIn': 'Anmelden',
} as const;
