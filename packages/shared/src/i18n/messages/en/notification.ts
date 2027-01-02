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
	'notification.maintenance.announce.subject': 'Announcement missing: {name}',
	'notification.maintenance.announce.text': 'An outage for “{name}” has not been announced yet.',
	'notification.maintenance.appointment.subject': 'Appointment missing: {name}',
	'notification.maintenance.appointment.text': 'There is no appointment for “{name}” yet.',
	'notification.maintenance.overdue.subject': 'Overdue: {name}',
	'notification.maintenance.overdue.text': '“{name}” is overdue.',
	'notification.maintenance.report.subject': 'Report missing: {name}',
	'notification.maintenance.report.text': 'The report on “{name}” is not recorded as seen yet.',
	'notification.maintenance.weeks.subject': 'Weeks missing: {name}',
	'notification.maintenance.weeks.text': 'Weeks of last month are not confirmed yet for “{name}”.',
	'notification.roles.changed.subject': 'Your roles in WEGweiser have changed',
	'notification.roles.changed.text': 'Your roles are now: {labels}.',
	'notification.task.assigned.subject': 'You are responsible: {name}',
	'notification.task.assigned.text': 'You are now responsible for the task “{name}”.',
	'notification.task.commented.subject': 'New comment: {name}',
	'notification.task.commented.text': 'There is a new comment on the task “{name}”.',
	'notification.task.due.subject': 'Task due: {name}',
	'notification.task.due.text': 'The task “{name}” is due on {date}.',
	'notification.test.subject': 'WEGweiser: Test message',
	'notification.test.text':
		'This e-mail checks that WEGweiser can send mail. There is nothing you need to do.',
} satisfies Partial<Messages>;
