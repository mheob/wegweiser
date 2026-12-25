/* oxlint-disable typescript/prefer-readonly-parameter-types -- the schema types are mutable */
import type { AuditEntry, Translator } from '@wegweiser/shared';
import { AUTO_ANONYMIZE_REASON, germanTranslator, getTranslator } from '@wegweiser/shared';
import { beforeAll, describe, expect, it } from 'vite-plus/test';

import {
	auditActionText,
	auditActorText,
	auditReasonText,
	auditSubjectText,
} from '#/people/audit-texts';
import { ANONYMIZED, INVITED, ROLES_CHANGED } from '#/people/testing/example-history';

const NO_ROLE_BEFORE: AuditEntry = {
	...ROLES_CHANGED,
	action: 'user.roles_changed',
	data: { after: ['board'], before: [] },
};

/**
 * @param action - An action without data.
 * @returns An entry of it.
 */
function plain(action: 'user.access_reset' | 'user.deactivated' | 'user.reactivated'): AuditEntry {
	return { ...ANONYMIZED, action, data: {} };
}

describe('the texts of the history', () => {
	let english: Translator;

	beforeAll(async () => {
		english = await getTranslator('en');
	});

	it.each([
		[INVITED, 'Eingeladen als Hausverwaltung'],
		[ROLES_CHANGED, 'Rollen geändert von Hausverwaltung auf Beirat, Admin'],
		[NO_ROLE_BEFORE, 'Rollen geändert von keine Rolle auf Beirat'],
		[plain('user.access_reset'), 'Zugang zurückgesetzt'],
		[plain('user.deactivated'), 'Deaktiviert'],
		[plain('user.reactivated'), 'Wieder aktiviert'],
		[ANONYMIZED, 'Persönliche Daten gelöscht'],
	])('names what happened: %#', (entry, text) => {
		expect(auditActionText(entry, germanTranslator)).toBe(text);
	});

	it('lists the roles in the order of the app, whatever order is stored', () => {
		const entry: AuditEntry = {
			...INVITED,
			action: 'user.invited',
			data: { roles: ['admin', 'board'] },
		};

		expect(auditActionText(entry, germanTranslator)).toBe('Eingeladen als Beirat, Admin');
	});

	it('names who acted', () => {
		const deleted: AuditEntry = { ...INVITED, actor: { id: INVITED.subject.id, name: null } };

		expect(auditActorText(INVITED, germanTranslator)).toBe('Erika Beispiel');
		expect(auditActorText(ANONYMIZED, germanTranslator)).toBe('WEGweiser (automatisch)');
		expect(auditActorText(deleted, germanTranslator)).toBe('Gelöschte Person');
	});

	it('names whom it is about', () => {
		expect(auditSubjectText(INVITED, germanTranslator)).toBe('Max Muster');
		expect(auditSubjectText(ANONYMIZED, germanTranslator)).toBe('Gelöschte Person');
	});

	it('speaks English', () => {
		expect(auditActionText(ROLES_CHANGED, english)).toBe(
			'Roles changed from Property management to Advisory board, Admin',
		);
		expect(auditActionText(NO_ROLE_BEFORE, english)).toBe(
			'Roles changed from no role to Advisory board',
		);
		expect(auditActorText(ANONYMIZED, english)).toBe('WEGweiser (automatic)');
		expect(auditSubjectText(ANONYMIZED, english)).toBe('Deleted person');
	});

	it('translates the reason of the app and shows a typed one as stored', () => {
		expect(auditReasonText(AUTO_ANONYMIZE_REASON, germanTranslator)).toBe(
			'Automatisch nach 3 Jahren Deaktivierung',
		);
		expect(auditReasonText('Löschantrag vom 03.02.2027', english)).toBe(
			'Löschantrag vom 03.02.2027',
		);
		expect(auditReasonText(null, germanTranslator)).toBe('–');
	});
});
