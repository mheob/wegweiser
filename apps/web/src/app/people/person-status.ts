/* oxlint-disable typescript/prefer-readonly-parameter-types -- the schema type is mutable */
import { formatBerlinDate, type Locale, type Person } from '@wegweiser/shared';

import type { StatusMeta } from '#/ui/status';

/**
 * A person's status as the list shows it: like `StatusMeta`, with the date of a pending invitation
 * as a ready text for the message, because the date is written in the language shown.
 */
export interface PersonStatus extends StatusMeta {
	readonly params?: { readonly date: string };
}

/**
 * How the state of a person is shown: always icon and word, never color alone.
 *
 * @param person - The person.
 * @param locale - The language shown, which the date of a pending invitation is written in.
 * @returns Icon, message and color variant.
 */
export function personStatus(person: Readonly<Person>, locale: Locale): PersonStatus {
	if (person.state === 'active') {
		return { icon: 'check-circle', labelKey: 'people.status.active', variant: 'success' };
	}
	if (person.state === 'deactivated') {
		return { icon: 'x-circle', labelKey: 'people.status.deactivated', variant: 'neutral' };
	}
	if (person.invitationExpiresAt === null) {
		return { icon: 'circle-dashed', labelKey: 'people.status.setupOpen', variant: 'neutral' };
	}
	return {
		icon: 'hourglass',
		labelKey: 'people.status.invitationOpen',
		params: { date: formatBerlinDate(new Date(person.invitationExpiresAt), locale) },
		variant: 'warning',
	};
}
