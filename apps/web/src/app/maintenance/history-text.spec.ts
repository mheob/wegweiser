import {
	germanTranslator,
	type MaintenanceEvent,
	registerMaintenanceTexts,
} from '@wegweiser/shared';
import { beforeAll, describe, expect, it } from 'vite-plus/test';

import { eventText } from '#/maintenance/history-text';

const EVENT: MaintenanceEvent = {
	actor: { active: true, id: '0b1f6c1e-3f3a-4f43-9a58-6f2f1d0a1a11', name: 'Erika Beispiel' },
	date: null,
	fields: [],
	id: '1',
	kind: 'created',
	occurredAt: '2027-01-02T09:00:00.000Z',
};

describe(eventText, () => {
	beforeAll(() => {
		registerMaintenanceTexts();
	});

	it.each<{ changes: Partial<MaintenanceEvent>; text: string }>([
		{ changes: {}, text: 'Eintrag angelegt' },
		{
			changes: { fields: ['name', 'interval'], kind: 'updated' },
			text: 'Eintrag geändert (Name, Wiederholung)',
		},
		{
			changes: { date: '2027-03-31', fields: ['result'], kind: 'record' },
			text: 'Durchführung korrigiert (Ergebnis), fällig bis 31.03.2027',
		},
		{
			changes: { file: 'Bericht.pdf', kind: 'file_added' },
			text: 'Datei „Bericht.pdf“ hinzugefügt',
		},
		{ changes: { file: null, kind: 'file_added' }, text: 'Datei hinzugefügt, inzwischen entfernt' },
		{ changes: { file: null, kind: 'file_removed' }, text: 'Datei entfernt' },
	])('says "$text"', ({ changes, text }) => {
		const event: MaintenanceEvent = { ...EVENT, ...changes };

		expect(eventText(event, germanTranslator, 'de')).toBe(text);
	});
});
