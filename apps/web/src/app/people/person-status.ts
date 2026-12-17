/* oxlint-disable typescript/prefer-readonly-parameter-types -- the schema type is mutable */
import { formatBerlinDate, type Person } from '@wegweiser/shared';

import type { StatusMeta } from '#/ui/status';

/**
 * A person's status as the list shows it: like `StatusMeta`, but with the finished text, because
 * the text of a pending invitation holds a date. Task 13 moves it into the message catalog.
 */
export interface PersonStatus extends Omit<StatusMeta, 'labelKey'> {
	readonly label: string;
}

/**
 * How the state of a person is shown: always icon and word, never color alone.
 *
 * @param person - The person.
 * @returns Icon, text and color variant.
 */
export function personStatus(person: Readonly<Person>): PersonStatus {
	if (person.state === 'active') {
		return { icon: 'check-circle', label: 'Aktiv', variant: 'success' };
	}
	if (person.state === 'deactivated') {
		return { icon: 'x-circle', label: 'Deaktiviert', variant: 'neutral' };
	}
	if (person.invitationExpiresAt === null) {
		return { icon: 'circle-dashed', label: 'Einrichtung offen', variant: 'neutral' };
	}
	return {
		icon: 'hourglass',
		label: `Einladung offen bis ${formatBerlinDate(new Date(person.invitationExpiresAt))}`,
		variant: 'warning',
	};
}
