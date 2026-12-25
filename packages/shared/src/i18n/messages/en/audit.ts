import type { Messages } from '#/i18n/translator';

export const audit = {
	'audit.action.user.access_reset': 'Access reset',
	'audit.action.user.anonymized': 'Personal data deleted',
	'audit.action.user.deactivated': 'Deactivated',
	'audit.action.user.invited': 'Invited as {roles}',
	'audit.action.user.reactivated': 'Reactivated',
	'audit.action.user.roles_changed': 'Roles changed from {before} to {after}',
	'audit.automatic': 'WEGweiser (automatic)',
	'audit.column.action': 'What',
	'audit.column.actor': 'Who',
	'audit.column.reason': 'Reason',
	'audit.column.subject': 'About',
	'audit.column.time': 'Time',
	'audit.deletedPerson': 'Deleted person',
	'audit.empty': 'No entries yet.',
	'audit.heading': 'Rights history',
	'audit.lead':
		'Invitations, roles, reset accesses and deactivations. Entries cannot be changed or deleted.',
	'audit.loadMore': 'Load older entries',
	'audit.loading': 'The history is loading.',
	'audit.noRole': 'no role',
	'audit.overline': 'Administration',
	'audit.problem': 'The history could not be loaded. Please try again.',
	'audit.reason.deactivated3Years': 'Automatically after 3 years of deactivation',
	'audit.toPeople': 'Back to the people',
} satisfies Partial<Messages>;
