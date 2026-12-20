import { describe, expect, it } from 'vite-plus/test';

import {
	createTranslator,
	GUIDES,
	INTRODUCTION_STEPS,
	introductionSteps,
	introStepKeys,
	loadMessages,
	WELCOME_KEYS,
	type AppPermission,
	type IntroStep,
	type Locale,
} from '#/index';

const LOCALES_UNDER_TEST: readonly Locale[] = ['de', 'en'];

/** Every set of permissions a person could hold: the three permissions on or off. */
const PERMISSION_SETS: readonly (readonly AppPermission[])[] = [
	[],
	['users.manage'],
	['projects.create'],
	['amounts.read'],
	['users.manage', 'projects.create'],
	['users.manage', 'amounts.read'],
	['projects.create', 'amounts.read'],
	['users.manage', 'projects.create', 'amounts.read'],
];

/**
 * @param step - A step.
 * @returns Its guide's id, or `undefined`.
 */
const guideOf = (step: IntroStep): string | undefined => step.guide;

/** @returns Every key the introduction derives: the dialog's own and those of every step. */
const derivedKeys = (): Set<string> =>
	new Set<string>([...WELCOME_KEYS, ...INTRODUCTION_STEPS.flatMap((step) => introStepKeys(step))]);

/**
 * @param messages - A catalog.
 * @returns Its `welcome.*` keys that the introduction does not use.
 */
const orphansIn = (messages: Readonly<Record<string, string>>): string[] =>
	Object.keys(messages).filter((key) => key.startsWith('welcome.') && !derivedKeys().has(key));

const ids = (permissions: readonly AppPermission[]): string[] =>
	introductionSteps(permissions).map((step) => step.id);

describe('the introduction steps', () => {
	it('gives a person without the invite right four steps', () => {
		expect(ids([])).toStrictEqual(['purpose', 'navigation', 'help', 'settings']);
		expect(ids(['amounts.read'])).toStrictEqual(['purpose', 'navigation', 'help', 'settings']);
	});

	it('gives a person who may manage people the invite step last', () => {
		expect(ids(['users.manage'])).toStrictEqual([
			'purpose',
			'navigation',
			'help',
			'settings',
			'invite',
		]);
	});

	it('shows three to five steps for every set of permissions', () => {
		const counts = PERMISSION_SETS.map((set) => introductionSteps(set).length);

		expect(Math.min(...counts)).toBeGreaterThanOrEqual(3);
		expect(Math.max(...counts)).toBeLessThanOrEqual(5);
	});

	it('links only to guides that exist', () => {
		const guides = INTRODUCTION_STEPS.map((step) => guideOf(step)).filter((id) => id !== undefined);

		expect(guides.length).toBeGreaterThan(0);
		expect(guides.filter((id) => !GUIDES.some((guide) => guide.id === id))).toStrictEqual([]);
	});

	it('keeps the step of a permission out of the list of everyone else', () => {
		expect(INTRODUCTION_STEPS.filter((step) => step.permission !== undefined)).toHaveLength(1);
		expect(ids([])).not.toContain('invite');
	});
});

describe.each(LOCALES_UNDER_TEST)('the introduction texts in %s', (locale) => {
	it('has every derived key', async () => {
		const messages = await loadMessages(locale);
		const missing = [...derivedKeys()].filter((key) => !Object.hasOwn(messages, key));

		expect(missing).toStrictEqual([]);
	});

	it('has no unused welcome key', async () => {
		const messages = await loadMessages(locale);
		const orphans = orphansIn(messages);

		expect(orphans).toStrictEqual([]);
	});

	it('formats the progress with both numbers', async () => {
		const translate = createTranslator(locale, await loadMessages(locale));
		const text = translate('welcome.progress', { current: 2, total: 4 });

		expect(text).toContain('2');
		expect(text).toContain('4');
	});
});

describe('the German progress text', () => {
	it('reads "Schritt x von y"', async () => {
		const translate = createTranslator('de', await loadMessages('de'));

		expect(translate('welcome.progress', { current: 2, total: 4 })).toBe('Schritt 2 von 4');
	});
});
