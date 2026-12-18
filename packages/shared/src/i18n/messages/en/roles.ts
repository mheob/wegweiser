import type { Messages } from '#/i18n/translator';

export const roles = {
	'roles.admin': 'Admin',
	'roles.board': 'Advisory board',
	'roles.house_staff': 'Building staff',
	'roles.owner': 'Owner',
	'roles.property_management': 'Property management',
	'roles.resident': 'Resident',
} satisfies Partial<Messages>;
