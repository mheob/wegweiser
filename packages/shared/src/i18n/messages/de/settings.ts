/** The settings page. The `form` argument is `du` (Beirat) or `Sie` (everyone else). */
export const settings = {
	'settings.deviceHint': 'Darstellung und Schriftgröße gelten nur für dieses Gerät.',
	'settings.heading': 'Einstellungen',
	'settings.language.failed':
		'{form, select, du {Die Sprache konnte nicht gewechselt werden. Prüfe deine Verbindung und versuche es noch einmal.} other {Die Sprache konnte nicht gewechselt werden. Prüfen Sie Ihre Verbindung und versuchen Sie es noch einmal.}}',
	'settings.language.legend': 'Sprache',
	'settings.language.notShown':
		'{form, select, du {Die Sprache ist gespeichert, ließ sich aber nicht laden. Prüfe deine Verbindung und lade die Seite neu.} other {Die Sprache ist gespeichert, ließ sich aber nicht laden. Prüfen Sie Ihre Verbindung und laden Sie die Seite neu.}}',
	'settings.securityLink': 'Anmeldung und Sicherheit',
	'settings.textSize.large': 'Groß',
	'settings.textSize.legend': 'Schriftgröße',
	'settings.textSize.normal': 'Normal',
	'settings.theme.dark': 'Dunkel',
	'settings.theme.legend': 'Darstellung',
	'settings.theme.light': 'Hell',
	'settings.theme.system': 'Wie das System',
} as const;
