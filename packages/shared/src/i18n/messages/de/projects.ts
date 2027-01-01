/** Projects and their sections. The texts of the settings page are in `lazy/project-settings`. */
export const projects = {
	'projects.archived': 'Archiviert',
	'projects.cancel': 'Abbrechen',
	'projects.card.empty': 'Du hast keine laufenden Projekte.',
	'projects.card.loadError': 'Die Projekte konnten nicht geladen werden.',
	'projects.card.outdated':
		'Die Projekte konnten nicht neu geladen werden. Du siehst den letzten Stand.',
	'projects.create': 'Projekt anlegen',
	'projects.created': 'Das Projekt {name} ist angelegt.',
	'projects.defaultSection.done': 'Erledigt',
	'projects.defaultSection.inProgress': 'In Arbeit',
	'projects.defaultSection.todo': 'Zu erledigen',
	'projects.dialog.action': 'Anlegen',
	'projects.dialog.nameError': 'Bitte einen Namen eingeben.',
	'projects.dialog.nameLabel': 'Name des Projekts',
	'projects.dialog.title': 'Projekt anlegen',
	'projects.empty.creator': 'Noch gibt es keine Projekte. Lege das erste Projekt an.',
	'projects.empty.reader':
		'Noch gibt es keine Projekte für dich. Sobald du Zugriff auf ein Projekt hast, erscheint es hier.',
	'projects.heading': 'Projekte',
	'projects.loading': 'Die Projekte werden geladen.',
	'projects.openTasks':
		'{count, plural, =0 {Keine offene Aufgabe} one {# offene Aufgabe} other {# offene Aufgaben}}',
	'projects.overline': 'Verwaltungsbeirat',
	'projects.page.archived': 'Dieses Projekt ist archiviert. Du kannst die Aufgaben nur ansehen.',
	'projects.page.loading': 'Das Projekt wird geladen.',
	'projects.page.outdated':
		'Das Projekt konnte nicht neu geladen werden. Du siehst den letzten Stand.',
	'projects.page.overline': 'Projekt',
	'projects.page.retry': 'Erneut laden',
	'projects.problem.archived':
		'Das Projekt ist archiviert. Änderungen gehen erst nach dem Wiederherstellen.',
	'projects.problem.forbidden': 'Dafür fehlt dir das Recht.',
	'projects.problem.lastSection': 'Ein Projekt braucht mindestens einen Abschnitt.',
	'projects.problem.limitReached':
		'Mehr geht nicht: Ein Projekt hat höchstens {fields} Felder, ein Feld höchstens {options} Optionen.',
	'projects.problem.nameTaken': 'Diesen Namen gibt es hier schon. Bitte wähle einen anderen.',
	'projects.problem.notFound': 'Das gibt es nicht mehr. Die Ansicht wird neu geladen.',
	'projects.problem.other': 'Das hat nicht geklappt. Bitte noch einmal versuchen.',
	'projects.problem.sectionNotEmpty':
		'Im Abschnitt sind noch Aufgaben. Bitte wähle, wohin sie verschoben werden.',
	'projects.problem.usageChanged':
		'Nicht gelöscht, weil es inzwischen mehr Aufgaben betrifft. Prüfe die neue Zahl und bestätige noch einmal.',
	'projects.settings.open': 'Projekteinstellungen',
} as const;
