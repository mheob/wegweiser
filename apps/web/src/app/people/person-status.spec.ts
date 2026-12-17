import type { Person } from '@wegweiser/shared';
import { describe, expect, it } from 'vite-plus/test';

import { personStatus } from '#/people/person-status';

const PERSON: Person = {
	email: 'max@example.org',
	id: '5d2f6a0c-8a3e-4b6e-8f0a-2b1c9d7e4f22',
	invitationExpiresAt: '2027-01-08T10:00:00.000Z',
	locale: 'de',
	name: 'Max Muster',
	roles: ['property_management'],
	state: 'setup_open',
};

describe(personStatus, () => {
	it('names an active and a deactivated person with icon, message and color', () => {
		expect(personStatus({ ...PERSON, state: 'active' }, 'de')).toStrictEqual({
			icon: 'check-circle',
			labelKey: 'people.status.active',
			variant: 'success',
		});
		expect(personStatus({ ...PERSON, state: 'deactivated' }, 'de')).toStrictEqual({
			icon: 'x-circle',
			labelKey: 'people.status.deactivated',
			variant: 'neutral',
		});
	});

	it('says the setup is open when there is no invitation to wait for', () => {
		expect(personStatus({ ...PERSON, invitationExpiresAt: null }, 'de')).toStrictEqual({
			icon: 'circle-dashed',
			labelKey: 'people.status.setupOpen',
			variant: 'neutral',
		});
	});

	it('writes the last day of an invitation in the language shown', () => {
		expect(personStatus(PERSON, 'de')).toStrictEqual({
			icon: 'hourglass',
			labelKey: 'people.status.invitationOpen',
			params: { date: '08.01.2027' },
			variant: 'warning',
		});
		expect(personStatus(PERSON, 'en').params).toStrictEqual({ date: '8 January 2027' });
	});

	it('takes the Berlin day, not the UTC day, around midnight', () => {
		const lateEvening = { ...PERSON, invitationExpiresAt: '2027-01-08T23:30:00.000Z' };

		expect(personStatus(lateEvening, 'de').params).toStrictEqual({ date: '09.01.2027' });
	});
});
