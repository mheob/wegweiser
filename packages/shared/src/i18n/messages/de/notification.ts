/** The e-mails that tell people about changes. */
export const notification = {
	'notification.mail.daily.footer':
		'Du bekommst diese E-Mail, weil du einmal täglich eine Zusammenfassung erhältst. Einstellen kannst du das hier: {url}',
	'notification.mail.daily.intro': 'Das ist neu in WEGweiser:',
	'notification.mail.daily.subject': 'WEGweiser: Zusammenfassung vom {date}',
	'notification.mail.farewell': 'Viele Grüße',
	'notification.mail.greeting': 'Hallo {name},',
	'notification.mail.immediate.footer':
		'Du bekommst diese E-Mail, weil du Benachrichtigungen sofort erhältst. Einstellen kannst du das hier: {url}',
	'notification.mail.several.intro':
		'Es gibt {count, plural, one {# Neuigkeit} other {# Neuigkeiten}} in WEGweiser:',
	'notification.mail.several.subject':
		'WEGweiser: {count, plural, one {# Neuigkeit} other {# Neuigkeiten}}',
	'notification.mail.signature': 'WEGweiser',
	'notification.roles.changed.subject': 'Deine Rollen in WEGweiser wurden geändert',
	'notification.roles.changed.text': 'Deine Rollen sind jetzt: {labels}.',
	'notification.task.assigned.subject': 'Du bist verantwortlich: {name}',
	'notification.task.assigned.text': 'Du bist jetzt für die Aufgabe „{name}“ verantwortlich.',
	'notification.task.commented.subject': 'Neuer Kommentar: {name}',
	'notification.task.commented.text': 'Zur Aufgabe „{name}“ gibt es einen neuen Kommentar.',
	'notification.task.due.subject': 'Aufgabe fällig: {name}',
	'notification.task.due.text': 'Die Aufgabe „{name}“ ist am {date} fällig.',
	'notification.test.subject': 'WEGweiser: Testnachricht',
	'notification.test.text':
		'Diese E-Mail prüft den Versand von WEGweiser. Es ist nichts weiter zu tun.',
} as const;
