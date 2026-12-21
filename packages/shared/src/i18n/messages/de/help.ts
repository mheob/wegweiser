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
	'help.glossary.passkey.term': 'Passkey',
	'help.glossary.passkey.text':
		'Eine Anmeldung ohne Passwort. Du bestätigst auf deinem Gerät mit Fingerabdruck, Gesicht oder der PIN des Geräts.',
	'help.glossary.propertyManagement.term': 'Hausverwaltung (HV)',
	'help.glossary.propertyManagement.text':
		'Die Firma, die das Haus für die Eigentümergemeinschaft verwaltet, zum Beispiel Rechnungen bezahlt und Versammlungen vorbereitet.',
	'help.glossary.weg.term': 'WEG',
	'help.glossary.weg.text':
		'Die Wohnungseigentümergemeinschaft: alle, denen eine Wohnung im Haus gehört.',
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
		'Gib den Link nur der eingeladenen Person, auf einem Weg, den nur sie liest. Solange WEGweiser keine E-Mails verschickt, steht auf der Seite, dass du den Link selbst weitergeben musst.',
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
	'help.hint.passkey.label': 'Was ist ein Passkey?',
	'help.hint.passkey.text':
		'Ein Passkey ersetzt das Passwort. Du bestätigst die Anmeldung auf deinem Gerät mit Fingerabdruck, Gesicht oder der PIN des Geräts.',
	'help.hint.peopleInvite.label': 'Wie lade ich eine Person ein?',
	'help.hint.peopleInvite.text':
		'Du lädst eine Person mit Namen, E-Mail-Adresse und Rolle ein. Die Person bekommt einen Link, der nur einmal funktioniert und 7 Tage gültig ist. Gib ihn nur der Person selbst.',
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
	'help.topic.settings': 'Einstellungen',
	'help.topic.signIn': 'Anmelden',
} as const;
