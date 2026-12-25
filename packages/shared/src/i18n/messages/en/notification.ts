import type { Messages } from '#/i18n/translator';

/** The e-mails that tell people about changes. A literal apostrophe is written `''` (ICU quoting). */
export const notification = {
	'notification.mail.daily.footer':
		'You receive this e-mail because you get a summary once a day. You can change that here: {url}',
	'notification.mail.daily.intro': 'This is new in WEGweiser:',
	'notification.mail.daily.subject': 'WEGweiser: Summary of {date}',
	'notification.mail.farewell': 'Kind regards',
	'notification.mail.greeting': 'Hello {name},',
	'notification.mail.immediate.footer':
		'You receive this e-mail because you get notifications at once. You can change that here: {url}',
	'notification.mail.several.intro':
		'There {count, plural, one {is # update} other {are # updates}} in WEGweiser:',
	'notification.mail.several.subject':
		'WEGweiser: {count, plural, one {# update} other {# updates}}',
	'notification.mail.signature': 'WEGweiser',
	'notification.roles.changed.subject': 'Your roles in WEGweiser have changed',
	'notification.roles.changed.text': 'Your roles are now: {labels}.',
	'notification.test.subject': 'WEGweiser: Test message',
	'notification.test.text':
		'This e-mail checks that WEGweiser can send mail. There is nothing you need to do.',
} satisfies Partial<Messages>;
