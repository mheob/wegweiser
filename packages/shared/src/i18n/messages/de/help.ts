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
	'help.hint.amountField.label': 'Welcher Typ passt für Kosten?',
	'help.hint.amountField.text':
		'Beträge in Euro gehören in den Typ »Betrag«: Nur Beirat und Hausverwaltung sehen sie. Ein Feld vom Typ »Text« oder »Zahl« sehen alle im Projekt.',
	'help.hint.authenticatorCode.label': 'Was ist der Code mit sechs Ziffern?',
	'help.hint.authenticatorCode.text':
		'Den Code mit sechs Ziffern zeigt die Authenticator-App auf deinem Handy. Er wechselt alle 30 Sekunden. Gib den Code ein, der gerade angezeigt wird.',
	'help.hint.close': 'Hinweis schließen',
	'help.hint.guideLink': 'Mehr in der Hilfe',
	'help.hint.history.label': 'Warum lassen sich Einträge nicht ändern?',
	'help.hint.history.text':
		'Der Verlauf soll auch später noch zeigen, wer was geändert hat. Deshalb kann ihn niemand ändern oder löschen, auch kein Admin.',
	'help.hint.hvDone.label': 'Was heißt „Erledigt laut HV“?',
	'help.hint.hvDone.text':
		'Die Durchführung ist eingetragen, aber noch hat niemand aus dem Beirat den Bericht gesehen. Erst mit »Bericht gesehen« ist das nachgeprüft. Wird kein Bericht erwartet, steht dort nur »Erledigt«.',
	'help.hint.notifications.label': 'Worüber benachrichtigt mich WEGweiser?',
	'help.hint.notifications.text':
		'Du bekommst eine Benachrichtigung, wenn dich jemand für eine Aufgabe verantwortlich macht, auch über eine deiner Rollen, wenn eine offene Aufgabe, für die du verantwortlich bist, heute fällig ist, wenn es einen neuen Kommentar zu einer Aufgabe gibt, für die du verantwortlich bist, an der du beteiligt bist oder die du kommentiert hast, und wenn jemand deine Rollen ändert. Der Beirat bekommt auch Erinnerungen an die Wartung.',
	'help.hint.passkey.label': 'Was ist ein Passkey?',
	'help.hint.passkey.text':
		'Ein Passkey ersetzt das Passwort. Du bestätigst die Anmeldung auf deinem Gerät mit Fingerabdruck, Gesicht oder der PIN des Geräts.',
	'help.hint.peopleInvite.label': 'Wie lade ich eine Person ein?',
	'help.hint.peopleInvite.text':
		'Du lädst eine Person mit Namen, E-Mail-Adresse und Rolle ein. Die Person bekommt einen Link, der nur einmal funktioniert und 7 Tage gültig ist. Gib ihn nur der Person selbst.',
	'help.hint.projectRights.label': 'Was bedeuten die Rechte?',
	'help.hint.projectRights.text':
		'»Lesen« heißt ansehen, »Kommentieren« auch Kommentare schreiben, »Bearbeiten« Aufgaben anlegen und ändern, »Löschen« auch Aufgaben löschen und Abschnitte verwalten, »Verwalten« auch Name, eigene Felder, Rechte und Archiv. Wer mehrere Rollen hat, bekommt das höchste Recht.',
	'help.hint.reportSeen.label': 'Was bedeutet „Bericht gesehen“?',
	'help.hint.reportSeen.text':
		'Jemand aus dem Beirat hat den Bericht zu einer Durchführung gesehen. Hochladen musst du ihn dafür nicht, das Original bleibt bei der Hausverwaltung.',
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
	'help.topic.maintenance': 'Wartung',
	'help.topic.projects': 'Projekte und Aufgaben',
	'help.topic.settings': 'Einstellungen',
	'help.topic.signIn': 'Anmelden',
} as const;
