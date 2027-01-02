import { germanTranslator, registerMaintenanceTexts } from '@wegweiser/shared';
import { beforeEach, describe, expect, it } from 'vite-plus/test';

import { intervalText, performerText } from '#/maintenance/interval-text';
import { exampleEntry } from '#/maintenance/testing/example-maintenance';

describe(intervalText, () => {
	beforeEach(() => {
		registerMaintenanceTexts();
	});

	it.each([
		{ interval: { unit: 'once' }, text: 'einmalig' },
		{ interval: { count: 1, unit: 'week' }, text: 'jede Woche' },
		{ interval: { count: 2, unit: 'week' }, text: 'alle 2 Wochen' },
		{ interval: { count: 1, unit: 'month' }, text: 'jeden Monat' },
		{ interval: { count: 6, unit: 'month' }, text: 'alle 6 Monate' },
		{ interval: { count: 1, unit: 'year' }, text: 'jedes Jahr' },
		{ interval: { count: 4, unit: 'year' }, text: 'alle 4 Jahre' },
	] as const)('says "$text"', ({ interval, text }) => {
		expect(intervalText(interval, germanTranslator)).toBe(text);
	});

	it('names the provider, else who carries it out', () => {
		const provider = { archived: false, company: 'Beispiel GmbH', id: 'x' };

		expect(
			performerText(exampleEntry(1, { performer: 'provider', provider }), germanTranslator),
		).toBe('Beispiel GmbH');
		expect(performerText(exampleEntry(1, { performer: 'lift_attendants' }), germanTranslator)).toBe(
			'Aufzugswärter',
		);
	});
});
