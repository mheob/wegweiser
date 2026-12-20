import type { AppPermission } from '#/access';
import type { GuideId } from '#/help/registry';
import { isMessageKey, type MessageKey } from '#/i18n/translator';

function asKey(key: string): MessageKey {
	if (!isMessageKey(key)) throw new Error(`Unknown welcome message key: ${key}`);
	return key;
}

/** The ids of the steps of the welcome dialog, in the order they are shown. */
export const INTRODUCTION_STEP_IDS = [
	'purpose',
	'navigation',
	'help',
	'settings',
	'invite',
] as const;
export type IntroStepId = (typeof INTRODUCTION_STEP_IDS)[number];

/**
 * The structure of a step. Its texts are message keys derived from the id (`introStepKeys`): a title
 * and a sentence, and an alt text when the step has a screenshot.
 */
export interface IntroStep {
	readonly id: IntroStepId;
	/** The icon tile shown until the step has a screenshot (#123); a name of the design system's icons. */
	readonly icon: string;
	/** The app permission a person needs to see the step. */
	readonly permission?: AppPermission;
	/** The guide the step links to. */
	readonly guide?: GuideId;
	/** The file name of its image once screenshots exist (#123). */
	readonly screenshot?: string;
}

export const INTRODUCTION_STEPS: readonly IntroStep[] = [
	{ icon: 'building', id: 'purpose' },
	{ icon: 'menu', id: 'navigation' },
	{ icon: 'question', id: 'help' },
	{ guide: 'settings-appearance', icon: 'user', id: 'settings' },
	{ guide: 'admin-invite', icon: 'users', id: 'invite', permission: 'users.manage' },
];

/**
 * @param permissions - What the person may do.
 * @returns The steps they see, in order.
 */
export function introductionSteps(permissions: readonly AppPermission[]): readonly IntroStep[] {
	return INTRODUCTION_STEPS.filter(
		(step) => step.permission === undefined || permissions.includes(step.permission),
	);
}

export const introStepTitleKey = (id: IntroStepId): MessageKey => asKey(`welcome.step.${id}.title`);
export const introStepTextKey = (id: IntroStepId): MessageKey => asKey(`welcome.step.${id}.text`);
export const introStepAltKey = (id: IntroStepId): MessageKey => asKey(`welcome.step.${id}.alt`);

/** The texts of the dialog itself, next to the steps. */
export const WELCOME_KEYS: readonly MessageKey[] = [
	asKey('welcome.title'),
	asKey('welcome.progress'),
	asKey('welcome.next'),
	asKey('welcome.back'),
	asKey('welcome.skip'),
	asKey('welcome.done'),
	asKey('welcome.guideLink'),
	asKey('welcome.reopen.action'),
	asKey('welcome.reopen.heading'),
	asKey('welcome.reopen.text'),
];

/**
 * @param step - A step.
 * @returns Every message key the step uses.
 */
export function introStepKeys(step: IntroStep): MessageKey[] {
	return [
		introStepTitleKey(step.id),
		introStepTextKey(step.id),
		...(step.screenshot === undefined ? [] : [introStepAltKey(step.id)]),
	];
}
