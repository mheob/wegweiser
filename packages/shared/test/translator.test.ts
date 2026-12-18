import { describe, expect, it } from 'vite-plus/test';

import {
	createTranslator,
	germanTranslator,
	getTranslator,
	isMessageKey,
	loadMessages,
	peekTranslator,
	type MessageKey,
} from '#/index';

// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the test passes keys the catalog does not have
const key = (name: string): MessageKey => name as MessageKey;

describe(createTranslator, () => {
	it('formats plurals', () => {
		const t = createTranslator('de', {
			'x.n': '{count, plural, one {# Person} other {# Personen}}',
		});

		expect(t(key('x.n'), { count: 1 })).toBe('1 Person');
		expect(t(key('x.n'), { count: 2 })).toBe('2 Personen');
	});

	it('picks the du or Sie variant', () => {
		const t = createTranslator('de', {
			'x.f': '{form, select, du {dein} Sie {Ihr} other {Ihr}} Zugang',
		});

		expect(t(key('x.f'), { form: 'du' })).toBe('dein Zugang');
		expect(t(key('x.f'), { form: 'Sie' })).toBe('Ihr Zugang');
	});

	it('formats numbers for the language', () => {
		expect(createTranslator('de', { 'x.n': '{n, number}' })(key('x.n'), { n: 1234.5 })).toBe(
			'1.234,5',
		);
		expect(createTranslator('en', { 'x.n': '{n, number}' })(key('x.n'), { n: 1234.5 })).toBe(
			'1,234.5',
		);
	});

	it('shows typed text as it is, with ICU characters in it', () => {
		const t = createTranslator('de', { 'x.g': 'Hallo {name},' });

		expect(t(key('x.g'), { name: "O'Neil {x} <b>" })).toBe("Hallo O'Neil {x} <b>,");
	});

	it('falls back to German for a key the language lacks, and to the key for an unknown one', () => {
		const t = createTranslator('en', {});

		expect(t('roles.board')).toBe('Beirat');
		expect(t(key('nope.nothing'))).toBe('nope.nothing');
	});

	it('does not throw on a message that cannot be formatted', () => {
		const t = createTranslator('de', { 'x.bad': 'Hallo {name' });

		expect(t(key('x.bad'))).toBe('x.bad');
	});
});

describe(germanTranslator, () => {
	it('answers from the bundled German catalog', () => {
		expect(germanTranslator('roles.house_staff')).toBe('Hauspersonal');
	});
});

describe(loadMessages, () => {
	it('answers German at once and English by import', async () => {
		const german = await loadMessages('de');
		const english = await loadMessages('en');

		expect(german['roles.owner']).toBe('Eigentümer');
		expect(english['roles.owner']).toBe('Owner');
	});
});

describe(getTranslator, () => {
	it('loads English once and answers roles.board in English', async () => {
		const t = await getTranslator('en');

		expect(t('roles.board')).toBe('Advisory board');
		await expect(getTranslator('en')).resolves.toBe(t);
		expect(peekTranslator('en')).toBe(t);
	});

	it('returns the German translator without loading anything', async () => {
		await expect(getTranslator('de')).resolves.toBe(germanTranslator);
		expect(peekTranslator('de')).toBe(germanTranslator);
	});
});

describe(isMessageKey, () => {
	it('knows the keys of the catalog and nothing else', () => {
		expect(isMessageKey('roles.board')).toBe(true);
		expect(isMessageKey('Anmelden – WEGweiser')).toBe(false);
		expect(isMessageKey('roles.unknown')).toBe(false);
		// Properties every object has are no keys.
		expect(isMessageKey('toString')).toBe(false);
		expect(isMessageKey('__proto__')).toBe(false);
	});
});
