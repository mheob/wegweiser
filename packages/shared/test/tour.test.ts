import { describe, expect, it } from 'vite-plus/test';

import {
	APP_PERMISSIONS,
	createTranslator,
	GUIDES,
	loadMessages,
	TOUR_KEYS,
	TOUR_STEPS,
	tourStepKeys,
	tourSteps,
	type AppPermission,
	type Locale,
	type TourStep,
} from '#/index';

const LOCALES_UNDER_TEST: readonly Locale[] = ['de', 'en'];

/** Every set of permissions a person could hold: each permission on or off. */
const PERMISSION_SETS: readonly (readonly AppPermission[])[] = Array.from(
	{ length: 2 ** APP_PERMISSIONS.length },
	(_, set) =>
		APP_PERMISSIONS.filter((_permission, index) => Math.floor(set / 2 ** index) % 2 === 1),
);

const derivedKeys = (): Set<string> =>
	new Set<string>([...TOUR_KEYS, ...TOUR_STEPS.flatMap((step) => tourStepKeys(step))]);

const orphansIn = (messages: Readonly<Record<string, string>>): string[] =>
	Object.keys(messages).filter((key) => key.startsWith('tour.') && !derivedKeys().has(key));

const ids = (permissions: readonly AppPermission[]): string[] =>
	tourSteps(permissions, []).map((step) => step.id);

describe('the tour steps', () => {
	it('gives a person without a right of their own five steps', () => {
		const steps = ['purpose', 'navigation', 'help', 'settings', 'projects'];

		expect(ids([])).toStrictEqual(steps);
		expect(ids(['amounts.read'])).toStrictEqual(steps);
	});

	it('shows the service providers after the projects to those who may see them', () => {
		expect(ids(['amounts.read', 'providers.manage'])).toStrictEqual([
			'purpose',
			'navigation',
			'help',
			'settings',
			'projects',
			'providers',
		]);
		expect(ids(['providers.manage', 'users.manage']).slice(-3)).toStrictEqual([
			'projects',
			'providers',
			'people',
		]);
	});

	it('looks for the service providers on the projects page, where a phone has the link', () => {
		const step = TOUR_STEPS.find(({ id }) => id === 'providers');

		expect(step).toMatchObject({ anchor: 'providers', route: 'projekte' });
	});

	it('shows the property management the projects right after the welcome', () => {
		const order = tourSteps([], ['property_management']).map((step) => step.id);

		expect(order).toStrictEqual(['purpose', 'projects', 'navigation', 'help', 'settings']);
	});

	it('gives a person who may manage people the people step last', () => {
		expect(ids(['users.manage'])).toStrictEqual([
			'purpose',
			'navigation',
			'help',
			'settings',
			'projects',
			'people',
		]);
	});

	it('points the maintenance step at the link of the projects page on a phone', () => {
		const step = TOUR_STEPS.find(({ id }) => id === 'maintenance');

		expect(step).toMatchObject({ anchor: 'maintenance', route: 'projekte' });
	});

	it('shows three to eight steps for every set of permissions', () => {
		const counts = PERMISSION_SETS.map((set) => tourSteps(set, []).length);

		expect(Math.min(...counts)).toBeGreaterThanOrEqual(3);
		expect(Math.max(...counts)).toBeLessThanOrEqual(8);
	});

	it('links only to guides that exist', () => {
		const guides = TOUR_STEPS.map((step) => step.guide).filter((id) => id !== undefined);

		expect(guides.length).toBeGreaterThan(0);
		expect(guides.filter((id) => !GUIDES.some((guide) => guide.id === id))).toStrictEqual([]);
	});

	it('names every anchor once, in lowercase kebab case', () => {
		const anchors = TOUR_STEPS.map((step) => step.anchor).filter((anchor) => anchor !== null);

		expect(new Set(anchors).size).toBe(anchors.length);
		expect(anchors.filter((anchor) => !/^[a-z]+(?:-[a-z]+)*$/u.test(anchor))).toStrictEqual([]);
	});

	it('keeps the step of a permission out of the list of everyone else', () => {
		const guarded = TOUR_STEPS.filter((step) => step.permission !== undefined);

		expect(guarded.map((step) => step.id)).toStrictEqual(['providers', 'maintenance', 'people']);
		expect(ids([])).not.toContain('providers');
		expect(ids([])).not.toContain('maintenance');
		expect(ids([])).not.toContain('people');
	});
});

describe('the order by role', () => {
	const steps: readonly TourStep[] = [
		{ anchor: null, id: 'purpose', route: '' },
		{ anchor: 'navigation', id: 'navigation', route: '' },
		{ anchor: 'help', firstFor: ['property_management'], id: 'help', route: '' },
		{ anchor: 'settings', firstFor: ['property_management'], id: 'settings', route: '' },
	];
	const order = (roles: Parameters<typeof tourSteps>[1]): string[] =>
		tourSteps([], roles, steps).map((step) => step.id);

	it('puts the steps that come first for a role first, in registry order', () => {
		expect(order(['property_management'])).toStrictEqual([
			'help',
			'settings',
			'purpose',
			'navigation',
		]);
	});

	it('keeps the registry order for everyone else', () => {
		expect(order(['board'])).toStrictEqual(['purpose', 'navigation', 'help', 'settings']);
		expect(order([])).toStrictEqual(['purpose', 'navigation', 'help', 'settings']);
	});
});

describe.each(LOCALES_UNDER_TEST)('the tour texts in %s', (locale) => {
	it('has every derived key', async () => {
		const messages = await loadMessages(locale);
		const missing = [...derivedKeys()].filter((key) => !Object.hasOwn(messages, key));

		expect(missing).toStrictEqual([]);
	});

	it('has no unused tour key', async () => {
		const messages = await loadMessages(locale);

		expect(orphansIn(messages)).toStrictEqual([]);
	});

	it('formats the progress with both numbers', async () => {
		const translate = createTranslator(locale, await loadMessages(locale));
		const text = translate('tour.progress', { current: 2, total: 4 });

		expect(text).toContain('2');
		expect(text).toContain('4');
	});
});

describe('the German progress text', () => {
	it('reads "Schritt x von y"', async () => {
		const translate = createTranslator('de', await loadMessages('de'));

		expect(translate('tour.progress', { current: 2, total: 4 })).toBe('Schritt 2 von 4');
	});
});
