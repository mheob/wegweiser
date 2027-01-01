import { describe, expect, it } from 'vite-plus/test';

import { de } from '#/i18n/messages/de/index';
import {
	createTranslator,
	germanTranslator,
	getTranslator,
	isMessageKey,
	loadMessages,
	peekTranslator,
	registerHelpTexts,
	registerProjectSettingsTexts,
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

	it('picks a select branch', () => {
		const t = createTranslator('de', {
			'x.f': '{kind, select, task {die Aufgabe} other {den Vorgang}}',
		});

		expect(t(key('x.f'), { kind: 'task' })).toBe('die Aufgabe');
		expect(t(key('x.f'), { kind: 'plan' })).toBe('den Vorgang');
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
	it('answers the whole catalog of a language, the lazy areas included', async () => {
		const german = await loadMessages('de');
		const english = await loadMessages('en');

		expect(german['roles.owner']).toBe('Eigentümer');
		expect(english['roles.owner']).toBe('Owner');
		expect(german['help.glossary.passkey.term']).toBe('Passkey');
		expect(german['projects.settings.archive']).toBe('Projekt archivieren');
		expect(Object.keys(german)).toHaveLength(Object.keys(english).length);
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

describe(registerHelpTexts, () => {
	it('makes the German guides and terms known, which are not loaded with the app', () => {
		const english = createTranslator('en', {});

		expect(isMessageKey('help.glossary.passkey.term')).toBe(false);
		expect(germanTranslator('help.glossary.passkey.term')).toBe('help.glossary.passkey.term');

		registerHelpTexts();

		expect(isMessageKey('help.glossary.passkey.term')).toBe(true);
		expect(germanTranslator('help.glossary.passkey.term')).toBe('Passkey');
		expect(english('help.glossary.passkey.term')).toBe('Passkey');
	});
});

describe(registerProjectSettingsTexts, () => {
	it('makes the German texts of the project settings known, which are not loaded with the app', () => {
		const english = createTranslator('en', {});
		const moved = [
			['projects.settings.archive', 'Projekt archivieren'],
			['projects.fields.heading', 'Eigene Felder'],
			['projects.fieldType.amount', 'Betrag'],
			['projects.options.add', 'Option hinzufügen'],
		] as const;
		const keys = moved.map(([name]) => name);
		const texts = moved.map(([, text]) => text);

		expect(keys.filter((name) => isMessageKey(name))).toStrictEqual([]);
		expect(keys.map((name) => germanTranslator(name))).toStrictEqual(keys);

		registerProjectSettingsTexts();

		expect(keys.filter((name) => isMessageKey(name))).toStrictEqual(keys);
		expect(keys.map((name) => germanTranslator(name))).toStrictEqual(texts);
		expect(keys.map((name) => english(name))).toStrictEqual(texts);
	});

	it('leaves the text the project page shows in the app', () => {
		expect(de).toHaveProperty(['projects.settings.open'], 'Projekteinstellungen');
		expect(de).not.toHaveProperty(['projects.settings.archive']);
	});
});
