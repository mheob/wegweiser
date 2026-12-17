import { enum as zodEnum } from 'zod/mini';

import type { MessageKey } from '#/i18n/translator';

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

/**
 * @param role - A role.
 * @returns The key of the message that names the role (`roles.board`); every role has one in every
 *   language, which the type of the key and the catalog check enforce.
 */
export function roleLabelKey(role: Role): MessageKey {
	return `roles.${role}`;
}
