/* oxlint-disable typescript/prefer-readonly-parameter-types -- the schema type is mutable */
import { formatBerlinDate, type Person } from '@wegweiser/shared';

import type { StatusMeta } from '#/ui/status';

/**
 * How the state of a person is shown: always icon and word, never color alone.
 *
 * @param person - The person.
 * @returns Icon, text and color variant.
 */
export function personStatus(person: Readonly<Person>): StatusMeta {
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
