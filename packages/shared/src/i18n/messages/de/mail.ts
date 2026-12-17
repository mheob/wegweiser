/** The e-mails the app sends. The `form` argument is `du` (Beirat) or `Sie` (everyone else). */
export const mail = {
	'mail.access.expiry': 'Der Link gilt bis zum {date} und funktioniert nur einmal.',
	'mail.access.farewell': 'Viele Grüße',
	'mail.access.invite.greeting': '{form, select, du {Hallo} other {Guten Tag}} {name},',
	'mail.access.invite.intro':
		'{form, select, du {du bist zu WEGweiser eingeladen, der gemeinsamen Arbeitsplattform von Beirat und Hausverwaltung. Über diesen Link richtest du deinen Zugang ein:} other {Sie sind zu WEGweiser eingeladen, der gemeinsamen Arbeitsplattform von Beirat und Hausverwaltung. Über diesen Link richten Sie Ihren Zugang ein:}}',
	'mail.access.invite.subject': 'Einladung zu WEGweiser',
	'mail.access.reset.greeting': '{form, select, du {Hallo} other {Guten Tag}} {name},',
	'mail.access.reset.intro':
		'{form, select, du {für deinen Zugang zu WEGweiser gibt es einen neuen Link. Über ihn richtest du deine Anmeldung neu ein:} other {für Ihren Zugang zu WEGweiser gibt es einen neuen Link. Über ihn richten Sie Ihre Anmeldung neu ein:}}',
	'mail.access.reset.subject': 'Neuer Zugang zu WEGweiser',
	'mail.access.signature': 'WEGweiser',
} as const;
