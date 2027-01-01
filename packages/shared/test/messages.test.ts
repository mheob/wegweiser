/* oxlint-disable typescript/prefer-readonly-parameter-types -- the parser's syntax tree and `Object.entries` tuples are mutable types */
import { parse, TYPE, type MessageFormatElement } from '@formatjs/icu-messageformat-parser';
import { IntlMessageFormat } from 'intl-messageformat';
import { describe, expect, it } from 'vite-plus/test';

import { DEFAULT_LOCALE, intlTag, LOCALES, loadMessages, type Locale } from '#/index';

type Kind = 'argument' | 'number' | 'date' | 'time' | 'plural' | 'select' | 'tag';
type Catalog = Readonly<Record<string, string>>;
type Values = Record<string, string | number | Date | ((chunks: readonly string[]) => string)>;

const KINDS: Readonly<Partial<Record<number, Kind>>> = {
	[TYPE.argument]: 'argument',
	[TYPE.number]: 'number',
	[TYPE.date]: 'date',
	[TYPE.time]: 'time',
	[TYPE.plural]: 'plural',
	[TYPE.select]: 'select',
	[TYPE.tag]: 'tag',
};

const TRANSLATIONS = LOCALES.filter((locale) => locale !== DEFAULT_LOCALE);

/**
 * Walks a parsed message, nested options and tag contents included.
 *
 * @param elements - The parsed message.
 * @param visit - Called with every argument and tag, with its name and kind.
 */
function walk(
	elements: readonly MessageFormatElement[],
	visit: (name: string, kind: Kind, element: MessageFormatElement) => void,
): void {
	for (const element of elements) {
		const kind = KINDS[element.type];
		if (kind && 'value' in element && typeof element.value === 'string') {
			visit(element.value, kind, element);
		}
		if (element.type === TYPE.select || element.type === TYPE.plural) {
			for (const option of Object.values(element.options)) {
				walk(option.value, visit);
			}
		} else if (element.type === TYPE.tag) {
			walk(element.children, visit);
		}
	}
}

/**
 * @param text - A message in ICU syntax.
 * @returns Its arguments, each by name with the sorted kinds it is used as (a name may be a
 *   `plural` and, inside, a `number`).
 */
function argumentsOf(text: string): ReadonlyMap<string, string> {
	const kinds = new Map<string, Set<Kind>>();
	walk(parse(text), (name, kind) => {
		const known = kinds.get(name) ?? new Set<Kind>();
		known.add(kind);
		kinds.set(name, known);
	});
	return new Map(
		[...kinds].map(([name, set]) => [
			name,
			[...set].toSorted((a, b) => a.localeCompare(b)).join('+'),
		]),
	);
}

function describeArguments(args: ReadonlyMap<string, string>): string {
	return [...args]
		.toSorted(([a], [b]) => a.localeCompare(b))
		.map(([name, kind]) => `${name}:${kind}`)
		.join(', ');
}

/** A count that picks each plural category in a language that has it. */
const CATEGORY_COUNTS: Readonly<Record<string, number>> = {
	few: 3,
	many: 5,
	one: 1,
	other: 2,
	two: 2,
	zero: 0,
};

/**
 * @param option - The key of a plural option: `=N` or a category.
 * @returns A count that picks the option.
 */
function countFor(option: string): number {
	return option.startsWith('=') ? Number(option.slice(1)) : (CATEGORY_COUNTS[option] ?? 2);
}

/**
 * @param text - A message in ICU syntax.
 * @returns Value sets that between them take every option of every `select` and every `plural`, in
 *   every combination, so the real formatter walks every branch of the message: it only evaluates
 *   the branch it picks, and a branch can be broken while the rest of the message is fine.
 */
function samplesOf(text: string): readonly Values[] {
	const base: Values = {};
	const choices = new Map<string, Set<string | number>>();
	walk(parse(text), (name, kind, element) => {
		if (kind === 'argument') {
			base[name] ??= 'x';
		} else if (kind === 'number') {
			base[name] = 2;
		} else if (kind === 'date' || kind === 'time') {
			base[name] = new Date(Date.UTC(2027, 0, 8, 12));
		} else if (kind === 'tag') {
			base[name] = (chunks) => chunks.join('');
		} else if (element.type === TYPE.select || element.type === TYPE.plural) {
			const options = Object.keys(element.options);
			const values = options.map((option) =>
				element.type === TYPE.select ? option : countFor(option),
			);
			const known = choices.get(name) ?? new Set<string | number>();
			for (const value of values) {
				known.add(value);
			}
			choices.set(name, known);
		}
	});
	let samples: Values[] = [base];
	for (const [name, values] of choices) {
		const next: Values[] = [];
		for (const sample of samples) {
			for (const value of values) {
				next.push({ ...sample, [name]: value });
			}
		}
		samples = next;
	}
	return samples;
}

/**
 * @param messages - A language's catalog.
 * @returns Every message of the catalog with its key.
 */
function entries(messages: Catalog): [key: string, text: string][] {
	return Object.entries(messages);
}

/**
 * @param own - A language's catalog.
 * @param source - The German catalog.
 * @returns The keys the language lacks and the keys it has too many, against German.
 */
function keyDifferences(own: Catalog, source: Catalog): string[] {
	return [
		...Object.keys(source)
			.filter((key) => !(key in own))
			.map((key) => `missing ${key}`),
		...Object.keys(own)
			.filter((key) => !(key in source))
			.map((key) => `unknown ${key}`),
	];
}

/**
 * @param messages - A language's catalog.
 * @returns The keys of the messages that do not parse, each with the parser's reason.
 */
function parseErrors(messages: Catalog): string[] {
	const errors: string[] = [];
	for (const [key, text] of entries(messages)) {
		try {
			parse(text);
		} catch (error) {
			errors.push(`${key}: ${String(error)}`);
		}
	}
	return errors;
}

/**
 * @param locale - The language of the catalog.
 * @param messages - A language's catalog.
 * @returns The keys of the messages that fail in the real formatter, each with the reason.
 */
function formatErrors(locale: Locale, messages: Catalog): string[] {
	const errors: string[] = [];
	for (const [key, text] of entries(messages)) {
		for (const values of samplesOf(text)) {
			try {
				new IntlMessageFormat(text, intlTag(locale)).format(values);
			} catch (error) {
				errors.push(`${key} with ${JSON.stringify(values)}: ${String(error)}`);
			}
		}
	}
	return errors;
}

/**
 * @param own - A language's catalog.
 * @param source - The German catalog.
 * @returns The keys whose arguments differ from German, each with both lists.
 */
function argumentDifferences(own: Catalog, source: Catalog): string[] {
	const differences: string[] = [];
	for (const [key, text] of entries(own)) {
		const actual = argumentsOf(text);
		const expected = argumentsOf(source[key] ?? '');
		if (describeArguments(actual) !== describeArguments(expected)) {
			differences.push(
				`${key}: (${describeArguments(actual)}) but German has (${describeArguments(expected)})`,
			);
		}
	}
	return differences;
}

/** The formal address in German: `Sie`, `Ihnen`, `Ihr`, `Ihre`, `Ihrem`, `Ihren`, `Ihrer`, `Ihres`. */
const FORMAL_ADDRESS = /\b(?:Sie|Ihnen|Ihre[mnrs]?|Ihr)\b/gu;

/**
 * The capitalized words count as the formal address only because the catalog is German and has no
 * other use for them: a sentence about a thing does not start with "Sie", and a sentence to several
 * people does not start with "Ihr" (it says "Bitte plant …"). Lower-case `sie`, `ihr` and `ihre`
 * are ordinary German and pass.
 *
 * @param messages - The German catalog.
 * @returns In catalog order, `<key>: form` for a message with a `form` argument, then
 *   `<key>: <word>` for each match of the formal address, in reading order.
 */
function addressFindings(messages: Catalog): string[] {
	return entries(messages).flatMap(([key, text]) => {
		const findings = argumentsOf(text).has('form') ? [`${key}: form`] : [];
		for (const [word] of text.matchAll(FORMAL_ADDRESS)) {
			findings.push(`${key}: ${word}`);
		}
		return findings;
	});
}

/**
 * @param messages - A language's catalog.
 * @returns The keys of the messages that are empty or only white space.
 */
function emptyKeys(messages: Catalog): string[] {
	return entries(messages)
		.filter(([, text]) => text.trim() === '')
		.map(([key]) => key);
}

/** Lazy files that hold a part of a namespace, so their name is not the first segment of their keys. */
const PARTS: Readonly<Record<string, string>> = { 'lazy/project-settings': 'projects' };

/**
 * @param files - The modules of the German catalog by path, each exporting one namespace.
 * @returns The keys that do not start with the name of the file they live in, or for a file of
 *   `PARTS` with its namespace.
 */
function misplacedKeys(
	files: Readonly<Record<string, Readonly<Record<string, Catalog>>>>,
): string[] {
	return Object.entries(files).flatMap(([path, module]) => {
		const basename = (path.split('/').pop() ?? '').replace(/\.ts$/u, '');
		const file = path.replace(/^.*\/de\//u, '').replace(/\.ts$/u, '');
		const namespace = PARTS[file] ?? basename;
		return Object.values(module)
			.flatMap((exported) => Object.keys(exported))
			.filter((key) => !key.startsWith(`${namespace}.`))
			.map((key) => `${key} in ${basename}.ts`);
	});
}

describe('the message catalog', () => {
	it.each(TRANSLATIONS)('%s has exactly the keys of German', async (locale) => {
		expect(
			keyDifferences(await loadMessages(locale), await loadMessages(DEFAULT_LOCALE)),
		).toStrictEqual([]);
	});

	it.each(LOCALES)('every %s message parses', async (locale) => {
		expect(parseErrors(await loadMessages(locale))).toStrictEqual([]);
	});

	it.each(LOCALES)('every %s message formats with the values of its arguments', async (locale) => {
		expect(formatErrors(locale, await loadMessages(locale))).toStrictEqual([]);
	});

	it.each(TRANSLATIONS)('%s uses the arguments of German, with the same types', async (locale) => {
		expect(
			argumentDifferences(await loadMessages(locale), await loadMessages(DEFAULT_LOCALE)),
		).toStrictEqual([]);
	});

	it.each(LOCALES)('no %s message is empty', async (locale) => {
		expect(emptyKeys(await loadMessages(locale))).toStrictEqual([]);
	});

	it('no German message addresses anyone with Sie', async () => {
		expect(addressFindings(await loadMessages(DEFAULT_LOCALE))).toStrictEqual([]);
	});

	it('keys start with their file name', () => {
		const files = import.meta.glob<Readonly<Record<string, Catalog>>>(
			['../src/i18n/messages/de/**/*.ts', '!../src/i18n/messages/de/index.ts'],
			{ eager: true },
		);

		expect(Object.keys(files)).toContain('../src/i18n/messages/de/lazy/project-settings.ts');
		expect(misplacedKeys(files)).toStrictEqual([]);
	});
});

describe('the catalog guard itself', () => {
	it('reads arguments from nested options and tags', () => {
		const text =
			'{n, plural, one {<b>{name}</b>} other {{form, select, a {{when, date} x} other {y}}}}';

		expect(describeArguments(argumentsOf(text))).toBe(
			'b:tag, form:select, n:plural, name:argument, when:date',
		);
	});

	it.each(['{unclosed', '<b>unclosed', 'a <b', '</b>', '{n, plural, one {x}}', '{x, bogus}'])(
		'finds the damaged message %j',
		(text) => {
			expect(parseErrors({ 'x.y': text })).toHaveLength(1);
		},
	);

	it('finds a message that parses but fails when formatted', () => {
		const text = '{n, number, ::currency}';

		expect(parseErrors({ 'x.y': text })).toStrictEqual([]);
		expect(formatErrors('en', { 'x.y': text })).toHaveLength(1);
		expect(formatErrors('en', { 'x.y': '{n, number, ::currency/EUR}' })).toStrictEqual([]);
	});

	it('finds a message that is broken in one branch of a plural only', () => {
		const text = '{n, plural, one {{d, number, ::currency}} other {#}}';

		expect(parseErrors({ 'x.y': text })).toStrictEqual([]);
		expect(formatErrors('en', { 'x.y': text })).toHaveLength(1);
		expect(
			formatErrors('en', { 'x.y': '{n, plural, =0 {{d, number, ::currency}} other {#}}' }),
		).toHaveLength(1);
		expect(
			formatErrors('en', { 'x.y': '{n, plural, one {{d, number, ::currency/EUR}} other {#}}' }),
		).toStrictEqual([]);
	});

	it('flags an argument that differs in name or type', () => {
		expect(argumentDifferences({ 'x.y': '{count}' }, { 'x.y': '{n}' })).toHaveLength(1);
		expect(argumentDifferences({ 'x.y': '{n}' }, { 'x.y': '{n, number}' })).toHaveLength(1);
		expect(argumentDifferences({ 'x.y': '{n}' }, { 'x.y': '{n}' })).toStrictEqual([]);
	});

	it('flags a language that leaves out a select', () => {
		expect(
			argumentDifferences({ 'x.y': 'c' }, { 'x.y': '{form, select, du {a} other {b}}' }),
		).toHaveLength(1);
	});

	it('finds a key in the wrong file, also in a file that holds a part of a namespace', () => {
		const area = { 'project-settings.a': 'x', 'projects.a': 'x', 'tasks.a': 'x' };

		expect(
			misplacedKeys({
				'../src/i18n/messages/de/lazy/project-settings.ts': { area },
				'../src/i18n/messages/de/tasks.ts': { area },
			}),
		).toStrictEqual([
			'project-settings.a in project-settings.ts',
			'tasks.a in project-settings.ts',
			'project-settings.a in tasks.ts',
			'projects.a in tasks.ts',
		]);
	});

	it('finds the formal address and a form argument', () => {
		expect(
			addressFindings({
				'x.a': 'Wie möchten Sie sich anmelden?',
				'x.b': 'Ihr Zugang ist eingerichtet.',
				'x.c': 'Wir schicken Ihnen einen Link für Ihre Anmeldung.',
				'x.d': '{form, select, du {dein} other {dein}} Zugang',
			}),
		).toStrictEqual(['x.a: Sie', 'x.b: Ihr', 'x.c: Ihnen', 'x.c: Ihre', 'x.d: form']);
	});

	it('passes du, ihr and words that only begin like the formal address', () => {
		expect(
			addressFindings({
				'x.a': 'Wie möchtest du dich anmelden?',
				'x.b': 'Der Vorgang wartet auf eure Rückmeldungen.',
				'x.c': 'Bitte plant die Termine, ihr findet sie im Plan.',
				'x.d': 'Siedlung und Ihringen',
			}),
		).toStrictEqual([]);
	});
});
