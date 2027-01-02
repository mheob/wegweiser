import type { Messages } from '#/i18n/translator';

export const maintenance = {
	'maintenance.files.changed':
		'This execution was changed in the meantime. The view is loaded again.',
	'maintenance.files.notRemoved':
		'Removing it did not work. Check whether the file is still attached to the execution.',
	'maintenance.files.unclear':
		'It is unclear whether the file is attached. Please check at the execution.',
} satisfies Partial<Messages>;
