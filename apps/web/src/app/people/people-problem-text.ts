import type { ApiErrorCode, MessageKey, Translator } from '@wegweiser/shared';

const KEYS: Readonly<Partial<Record<ApiErrorCode, MessageKey>>> = {
	email_taken: 'people.problem.emailTaken',
	last_admin: 'people.problem.lastAdmin',
	not_deactivated: 'people.problem.notDeactivated',
	self_deactivation: 'people.problem.selfDeactivation',
};

/**
 * The text for a refused change on the people page. The texts avoid the address.
 *
 * @param code - The code of the refusal.
 * @param t - The translator of the language shown.
 * @returns The text; every code without its own gets the general one.
 */
export function peopleProblemText(code: ApiErrorCode, t: Translator): string {
	return t(KEYS[code] ?? 'people.problem.other');
}
