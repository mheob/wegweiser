import type { AppPermission } from '#/access';
import type { GuideId } from '#/help/registry';
import { isMessageKey, type MessageKey } from '#/i18n/translator';
import type { Role } from '#/roles';

function asKey(key: string): MessageKey {
	if (!isMessageKey(key)) throw new Error(`Unknown tour message key: ${key}`);
	return key;
}

/** The ids of the tour steps, in registry order. */
export const TOUR_STEP_IDS = [
	'purpose',
	'navigation',
	'help',
	'settings',
	'projects',
	'providers',
	'maintenance',
	'people',
] as const;
export type TourStepId = (typeof TOUR_STEP_IDS)[number];

/**
 * The structure of a step. Its texts are message keys derived from the id (`tourStepKeys`): a title
 * and a sentence.
 */
export interface TourStep {
	readonly id: TourStepId;
	/**
	 * The name of the element it points at: the value of `data-tour` in a template. `null` is a
	 * centered step without an element.
	 */
	readonly anchor: string | null;
	/**
	 * The page to open when the element is not on the current one, as a router path without the leading
	 * slash (`''` is the overview). Elements of the app frame are on every page and need no navigation.
	 */
	readonly route: string;
	/** The app permission a person needs to see the step. */
	readonly permission?: AppPermission;
	/** Roles for which the step comes before the others (the property management starts with tasks). */
	readonly firstFor?: readonly Role[];
	/** The guide the step links to. */
	readonly guide?: GuideId;
}

export const TOUR_STEPS: readonly TourStep[] = [
	// The welcome stays first for the property management too, before their projects.
	{ anchor: null, firstFor: ['property_management'], id: 'purpose', route: '' },
	{ anchor: 'navigation', id: 'navigation', route: '' },
	{ anchor: 'help', id: 'help', route: '' },
	{ anchor: 'settings', guide: 'settings-appearance', id: 'settings', route: '' },
	{
		anchor: 'projects',
		firstFor: ['property_management'],
		guide: 'projects-tasks',
		id: 'projects',
		route: '',
	},
	{
		anchor: 'providers',
		guide: 'projects-providers',
		id: 'providers',
		permission: 'providers.manage',
		// The sidebar has the entry on every page; the tab bar of a phone does not, this page links to it.
		route: 'projekte',
	},
	{
		anchor: 'maintenance',
		guide: 'maintenance-entries',
		id: 'maintenance',
		permission: 'maintenance.manage',
		// As the service providers: on a phone the projects page links to it.
		route: 'projekte',
	},
	{
		anchor: 'people',
		guide: 'admin-invite',
		id: 'people',
		permission: 'users.manage',
		route: '',
	},
];

/**
 * @param permissions - What the person may do.
 * @param roles - The roles the person holds.
 * @param steps - The registry, replaceable in tests.
 * @returns The steps they see: those they may see, with the steps that come first for one of their
 *   roles in front; each group keeps the registry order.
 */
export function tourSteps(
	permissions: readonly AppPermission[],
	roles: readonly Role[],
	steps: readonly TourStep[] = TOUR_STEPS,
): readonly TourStep[] {
	const allowed = steps.filter(
		(step) => step.permission === undefined || permissions.includes(step.permission),
	);
	const isFirst = (step: TourStep): boolean =>
		step.firstFor?.some((role) => roles.includes(role)) ?? false;
	return [...allowed.filter((step) => isFirst(step)), ...allowed.filter((step) => !isFirst(step))];
}

export const tourStepTitleKey = (id: TourStepId): MessageKey => asKey(`tour.step.${id}.title`);
export const tourStepTextKey = (id: TourStepId): MessageKey => asKey(`tour.step.${id}.text`);

/** The texts of the tour itself, next to the steps. */
export const TOUR_KEYS: readonly MessageKey[] = [
	asKey('tour.title'),
	asKey('tour.progress'),
	asKey('tour.next'),
	asKey('tour.back'),
	asKey('tour.skip'),
	asKey('tour.done'),
	asKey('tour.guideLink'),
	asKey('tour.reopen.action'),
	asKey('tour.reopen.heading'),
	asKey('tour.reopen.text'),
];

/**
 * @param step - A step.
 * @returns Every message key the step uses.
 */
export function tourStepKeys(step: TourStep): MessageKey[] {
	return [tourStepTitleKey(step.id), tourStepTextKey(step.id)];
}
