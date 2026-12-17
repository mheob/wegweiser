import type { Messages } from '#/i18n/translator';

export const settings = {
	'settings.deviceHint': 'This setting applies to this device.',
	'settings.heading': 'Settings',
	'settings.language.failed':
		'The language could not be changed. Check your connection and try again.',
	'settings.language.legend': 'Language',
	'settings.securityLink': 'Sign-in and security',
	'settings.textSize.large': 'Large',
	'settings.textSize.legend': 'Text size',
	'settings.textSize.normal': 'Normal',
	'settings.theme.dark': 'Dark',
	'settings.theme.legend': 'Appearance',
	'settings.theme.light': 'Light',
	'settings.theme.system': 'Like the system',
} satisfies Partial<Messages>;
