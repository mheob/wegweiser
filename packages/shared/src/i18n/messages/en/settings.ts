import type { Messages } from '#/i18n/translator';

export const settings = {
	'settings.deviceHint': 'Appearance and text size apply to this device only.',
	'settings.heading': 'Settings',
	'settings.language.failed':
		'The language could not be changed. Check your connection and try again.',
	'settings.language.legend': 'Language',
	'settings.language.notShown':
		'The language has been saved, but it could not be loaded. Check your connection and reload the page.',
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
