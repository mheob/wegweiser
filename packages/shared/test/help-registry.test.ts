import { describe, expect, it } from 'vite-plus/test';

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
	TOPICS,
	topicKey,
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

describe('the help registry', () => {
	it('lists every guide and glossary entry once', () => {
		expect(GUIDES.map((guide) => guide.id).toSorted()).toEqual([...GUIDE_IDS].toSorted());
		expect(GLOSSARY.map((entry) => entry.id).toSorted()).toEqual([...GLOSSARY_IDS].toSorted());
	});

	it('gives every guide a topic and at least one step', () => {
		const problems = GUIDES.filter(
			(guide) => !TOPICS.includes(guide.topic) || guide.steps.length === 0,
		).map((guide) => guide.id);

		expect(problems).toEqual([]);
	});

	it('links only to guides and glossary entries that exist', () => {
		const problems = GUIDES.flatMap((guide) => [
			...guide.related
				.filter((id) => findGuide(id) === undefined || id === guide.id)
				.map((id) => `${guide.id} -> ${id}`),
			...guide.glossary
				.filter((id) => !GLOSSARY_IDS.includes(id))
				.map((id) => `${guide.id} -> ${id}`),
		]);

		expect(problems).toEqual([]);
	});

	it('keeps public guides to the sign-in topic and to public targets', () => {
		const publicGuides = GUIDES.filter((guide) => guide.public);

		expect(publicGuides.length).toBeGreaterThan(0);

		const problems = publicGuides.flatMap((guide) => [
			...(guide.topic === 'signIn' ? [] : [`${guide.id}: topic`]),
			...(guide.permission === undefined ? [] : [`${guide.id}: permission`]),
			...guide.related
				.filter((id) => findGuide(id)?.public !== true)
				.map((id) => `${guide.id} -> ${id}`),
			...guide.glossary.filter((id) => !isPublicGlossary(id)).map((id) => `${guide.id} -> ${id}`),
		]);

		expect(problems).toEqual([]);
	});

	it('names only permissions that exist', () => {
		const problems = GUIDES.filter(
			(guide) => guide.permission !== undefined && !APP_PERMISSIONS.includes(guide.permission),
		).map((guide) => guide.id);

		expect(problems).toEqual([]);
	});

	it.each(LOCALES_UNDER_TEST)('has every derived key in %s', async (locale) => {
		const catalog = await loadMessages(locale);

		expect([...derivedKeys()].filter((key) => !(key in catalog))).toEqual([]);
	});

	it.each(LOCALES_UNDER_TEST)(
		'has no unused guide, glossary or topic key in %s',
		async (locale) => {
			const catalog = await loadMessages(locale);
			const derived = derivedKeys();
			const registered = Object.keys(catalog).filter((key) =>
				/^help\.(?:guide|glossary|topic)\./u.test(key),
			);

			expect(registered.filter((key) => !derived.has(key))).toEqual([]);
		},
	);
});
