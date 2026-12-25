import type { Messages } from '#/i18n/translator';

export const settings = {
	'settings.deviceHint': 'Appearance and text size apply to this device only.',
	'settings.heading': 'Settings',
	'settings.language.failed':
		'The language could not be changed. Check your connection and try again.',
	'settings.language.legend': 'Language',
	'settings.language.notShown':
		'The language has been saved, but it could not be loaded. Check your connection and reload the page.',
	'settings.notifications.daily.description':
		'One summary a day, only when there is something new.',
	'settings.notifications.daily.label': 'Once a day at 7 a.m.',
	'settings.notifications.failed': 'That did not work. Please try again.',
	'settings.notifications.hint':
		'Applies on all devices. Invitations and new access links always come by e-mail.',
	'settings.notifications.immediate.description': 'An e-mail as soon as there is something new.',
	'settings.notifications.immediate.label': 'At once',
	'settings.notifications.legend': 'Notifications by e-mail',
	'settings.notifications.loadFailed':
		'The setting could not be loaded. Check your connection and reload the page.',
	'settings.notifications.mailOff':
		'Sending e-mail is not set up yet. Until then, no notifications will arrive.',
	'settings.notifications.off.description': 'No notifications by e-mail.',
	'settings.notifications.off.label': 'Off',
	'settings.notifications.saved': 'Saved.',
	'settings.overline': 'Your account',
	'settings.securityLink': 'Sign-in and security',
	'settings.signedInAs': 'Signed in as {name}',
	'settings.textSize.large': 'Large',
	'settings.textSize.legend': 'Text size',
	'settings.textSize.normal': 'Normal',
	'settings.theme.dark': 'Dark',
	'settings.theme.legend': 'Appearance',
	'settings.theme.light': 'Light',
	'settings.theme.system': 'Same as system',
} satisfies Partial<Messages>;
