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
		{
			// The week of the turn of the year belongs to 2026.
			changes: { kind: 'weeks_confirmed', weeks: ['2026-12-28', '2027-01-04'] },
			text: 'Wochen bestätigt (KW 53/2026, KW 1/2027)',
		},
		{
			changes: {
				kind: 'weeks_confirmed',
				// Weeks 52 and 53 of 2026, then 2 to 4 and 12 of 2027.
				weeks: ['2026-12-21', '2026-12-28', '2027-01-11', '2027-01-18', '2027-01-25', '2027-03-22'],
			},
			text: 'Wochen bestätigt (KW 52–53/2026, KW 2–4, 12/2027)',
		},
		{
			changes: { kind: 'weeks_dropped', weeks: ['2027-03-01'] },
			text: 'Woche als entfallen eingetragen (KW 9/2027)',
		},
		{
			changes: { kind: 'weeks_reset', weeks: ['2027-03-01'] },
			text: 'Woche zurückgenommen (KW 9/2027)',
		},
	])('says "$text"', ({ changes, text }) => {
		const event: MaintenanceEvent = { ...EVENT, ...changes };

		expect(eventText(event, germanTranslator, 'de')).toBe(text);
	});
});
