import { enum as zodEnum } from 'zod/mini';

export const ROLES = [
	'board',
	'property_management',
	'owner',
	'resident',
	'house_staff',
	'admin',
] as const;
export type Role = (typeof ROLES)[number];

export const roleSchema = zodEnum(ROLES);

export const ROLE_LABELS: Readonly<Record<Role, string>> = {
	admin: 'Admin',
	board: 'Beirat',
	house_staff: 'Hauspersonal',
	owner: 'Eigentümer',
	property_management: 'Hausverwaltung',
	resident: 'Bewohner',
};
