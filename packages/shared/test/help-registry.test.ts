import { beforeAll, describe, expect, it } from 'vite-plus/test';

import {
	APP_PERMISSIONS,
	findGuide,
	GLOSSARY,
	GLOSSARY_IDS,
	GUIDE_IDS,
	GUIDES,
	glossaryKeys,
	guideKeys,
	loadMessages,
	registerHelpTexts,
	TOPICS,
	topicKey,
	type Guide,
	type Locale,
} from '#/index';

const LOCALES_UNDER_TEST: readonly Locale[] = ['de', 'en'];

const isPublicGlossary = (id: string): boolean =>
	GLOSSARY.some((entry) => entry.id === id && entry.public);

const derivedKeys = (): Set<string> =>
	new Set<string>([
		...GUIDES.flatMap((guide) => guideKeys(guide)),
		...GLOSSARY.flatMap((entry) => glossaryKeys(entry)),
		...TOPICS.map((topic) => topicKey(topic)),
	]);

/**
 * @param guide - A guide.
 * @returns Its link problems, each as `guide -> target`.
 */
const linkProblems = (guide: Guide): string[] => [
	...guide.related
		.filter((id) => findGuide(id) === undefined || id === guide.id)
		.map((id) => `${guide.id} -> ${id}`),
	...guide.glossary.filter((id) => !GLOSSARY_IDS.includes(id)).map((id) => `${guide.id} -> ${id}`),
];

/**
 * @param guide - A public guide.
 * @returns What it may not have: another topic, a permission, a target that is not public.
 */
const publicProblems = (guide: Guide): string[] => [
	...TOPICS.filter(() => guide.topic !== 'signIn').map(() => `${guide.id}: topic`),
	...APP_PERMISSIONS.filter((permission) => permission === guide.permission).map(
		() => `${guide.id}: permission`,
	),
	...guide.related
		.filter((id) => findGuide(id)?.public !== true)
		.map((id) => `${guide.id} -> ${id}`),
	...guide.glossary.filter((id) => !isPublicGlossary(id)).map((id) => `${guide.id} -> ${id}`),
];

const isIncomplete = (guide: Guide): boolean =>
	guide.steps.length === 0 || !TOPICS.includes(guide.topic);
const permissionsOf = (guides: readonly Guide[]): string[] =>
	guides.flatMap((guide) => (guide.permission === undefined ? [] : [guide.permission]));

/**
 * @param guide - A guide.
 * @returns The screenshots whose file name is not `<guide id>-<step number>.png` of their own step.
 */
const misnamedShots = (guide: Guide): string[] =>
	guide.steps.flatMap((step, index) =>
		step.screenshot === undefined || step.screenshot === `${guide.id}-${index + 1}.png`
			? []
			: [`${guide.id} step ${index + 1}: ${step.screenshot}`],
	);

describe('the help registry', () => {
	beforeAll(() => {
		registerHelpTexts();
	});

	it('names every screenshot after its guide and step', () => {
		expect(GUIDES.flatMap((guide) => misnamedShots(guide))).toStrictEqual([]);
	});

	it('lists every guide and glossary entry once', () => {
		expect(GUIDES.map((guide) => guide.id).toSorted()).toStrictEqual([...GUIDE_IDS].toSorted());
		expect(GLOSSARY.map((entry) => entry.id).toSorted()).toStrictEqual(
			[...GLOSSARY_IDS].toSorted(),
		);
	});

	it('gives every guide a topic and at least one step', () => {
		expect(GUIDES.filter((guide) => isIncomplete(guide))).toStrictEqual([]);
	});

	it('links only to guides and glossary entries that exist', () => {
		expect(GUIDES.flatMap((guide) => linkProblems(guide))).toStrictEqual([]);
	});

	it('keeps public guides to the sign-in topic and to public targets', () => {
		const publicGuides = GUIDES.filter((guide) => guide.public);

		expect(publicGuides.length).toBeGreaterThan(0);
		expect(publicGuides.flatMap((guide) => publicProblems(guide))).toStrictEqual([]);
	});

	it('names only permissions that exist', () => {
		const named = permissionsOf(GUIDES);

		expect(
			named.filter((permission) => !(APP_PERMISSIONS as readonly string[]).includes(permission)),
		).toStrictEqual([]);
	});

	it.each(LOCALES_UNDER_TEST)('has every derived key in %s', async (locale) => {
		const catalog = await loadMessages(locale);

		expect([...derivedKeys()].filter((key) => !(key in catalog))).toStrictEqual([]);
	});

	it.each(LOCALES_UNDER_TEST)(
		'has no unused guide, glossary or topic key in %s',
		async (locale) => {
			const catalog = await loadMessages(locale);
			const derived = derivedKeys();
			const registered = Object.keys(catalog).filter((key) =>
				/^help\.(?:guide|glossary|topic)\./u.test(key),
			);

			expect(registered.filter((key) => !derived.has(key))).toStrictEqual([]);
		},
	);
});
