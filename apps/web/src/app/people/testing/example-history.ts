import type { AuditEntry } from '@wegweiser/shared';
import { AUTO_ANONYMIZE_REASON } from '@wegweiser/shared';

const ERIKA = { id: '0b1f6c1e-3f3a-4f43-9a58-6f2f1d0a1a11', name: 'Erika Beispiel' };
const MAX = { id: '5d2f6a0c-8a3e-4b6e-8f0a-2b1c9d7e4f22', name: 'Max Muster', type: 'user' };
const DELETED = { id: '7c9e6679-7425-40de-944b-e07fc1f90ae7', name: null, type: 'user' };

/** An admin invites a person. */
const INVITED: AuditEntry = {
	action: 'user.invited',
	actor: ERIKA,
	correctsId: null,
	data: { roles: ['property_management'] },
	id: '1',
	occurredAt: '2027-01-08T10:05:00.000Z',
	reason: null,
	subject: MAX,
};

/** An admin changes the roles of a person whose data was deleted later. */
const ROLES_CHANGED: AuditEntry = {
	action: 'user.roles_changed',
	actor: ERIKA,
	correctsId: null,
	data: { after: ['board', 'admin'], before: ['property_management'] },
	id: '2',
	occurredAt: '2027-02-03T08:00:00.000Z',
	reason: null,
	subject: DELETED,
};

/** The retention job deletes the data of a person. */
const ANONYMIZED: AuditEntry = {
	action: 'user.anonymized',
	actor: null,
	correctsId: null,
	data: {},
	id: '3',
	occurredAt: '2027-07-01T22:30:00.000Z',
	reason: AUTO_ANONYMIZE_REASON,
	subject: DELETED,
};

export { ANONYMIZED, INVITED, ROLES_CHANGED };
