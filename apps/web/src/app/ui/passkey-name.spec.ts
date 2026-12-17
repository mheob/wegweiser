import { createTranslator, germanTranslator, loadMessages } from '@wegweiser/shared';
import { describe, expect, it } from 'vite-plus/test';

import { passkeyName } from '#/ui/passkey-name';

// 23:30 UTC on 15 December is 00:30 on 16 December in Berlin: the name follows the Berlin day.
const CREATED = new Date('2026-12-15T23:30:00Z');

describe(passkeyName, () => {
	it('names a passkey by its day in Berlin, in German', () => {
		expect(passkeyName(CREATED, germanTranslator, 'de')).toBe('Passkey vom 16.12.2026');
	});

	it('writes the day out in English', async () => {
		const english = createTranslator('en', await loadMessages('en'));

		expect(passkeyName(CREATED, english, 'en')).toBe('Passkey from 16 December 2026');
	});
});
