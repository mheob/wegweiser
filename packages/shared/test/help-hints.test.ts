import { describe, expect, it } from 'vite-plus/test';

import {
	findGuide,
	findHint,
	HINT_IDS,
	HINT_SHARED_KEYS,
	HINTS,
	hintKeys,
	loadMessages,
	type Hint,
	type Locale,
} from '#/index';

const LOCALES_UNDER_TEST: readonly Locale[] = ['de', 'en'];

const missingGuide = (hint: Hint): boolean =>
	hint.guide !== undefined && findGuide(hint.guide) === undefined;

const derivedKeys = (): Set<string> =>
	new Set<string>([...HINTS.flatMap((hint) => hintKeys(hint)), ...HINT_SHARED_KEYS]);

describe('the hint registry', () => {
	it('lists every hint once', () => {
		expect(HINTS.map((hint) => hint.id).toSorted()).toStrictEqual([...HINT_IDS].toSorted());
	});

	it('links only to guides that exist', () => {
		expect(HINTS.filter((hint) => missingGuide(hint))).toStrictEqual([]);
	});

	it('finds a hint by its id and nothing else', () => {
		expect(findHint('passkey')?.id).toBe('passkey');
		expect(findHint('nope')).toBeUndefined();
	});

	it.each(LOCALES_UNDER_TEST)('has every derived key in %s', async (locale) => {
		const catalog = await loadMessages(locale);

		expect([...derivedKeys()].filter((key) => !(key in catalog))).toStrictEqual([]);
	});

	it.each(LOCALES_UNDER_TEST)('has no unused hint key in %s', async (locale) => {
		const catalog = await loadMessages(locale);
		const derived = derivedKeys();

		const registered = Object.keys(catalog).filter((key) => key.startsWith('help.hint.'));

		expect(registered.filter((key) => !derived.has(key))).toStrictEqual([]);
	});
});
