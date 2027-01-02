import type { GuideId } from '#/help/registry';
import { isMessageKey, type MessageKey } from '#/i18n/translator';

function asKey(key: string): MessageKey {
	if (!isMessageKey(key)) throw new Error(`Unknown hint message key: ${key}`);
	return key;
}

/** The ids of the info-i hints (#125), one per term or consequence that needs a word of explanation. */
export const HINT_IDS = [
	'amountField',
	'authenticatorCode',
	'history',
	'hvDone',
	'notifications',
	'passkey',
	'peopleInvite',
	'projectRights',
	'reportSeen',
	'securityAccess',
] as const;
export type HintId = (typeof HINT_IDS)[number];

/**
 * The structure of a hint. Its texts are message keys derived from the id (`hintKeys`): the accessible
 * name of the button (what it explains) and one to three sentences.
 */
export interface Hint {
	readonly id: HintId;
	/** The guide the popover links to ("Mehr in der Hilfe"). */
	readonly guide?: GuideId;
}

export const HINTS: readonly Hint[] = [
	{ guide: 'projects-fields', id: 'amountField' },
	{ guide: 'sign-in-authenticator', id: 'authenticatorCode' },
	{ guide: 'admin-history', id: 'history' },
	{ guide: 'maintenance-log', id: 'hvDone' },
	{ guide: 'settings-notifications', id: 'notifications' },
	{ guide: 'sign-in-passkey', id: 'passkey' },
	{ guide: 'admin-invite', id: 'peopleInvite' },
	{ guide: 'projects-rights', id: 'projectRights' },
	{ guide: 'maintenance-log', id: 'reportSeen' },
	{ guide: 'settings-security', id: 'securityAccess' },
];

export const hintLabelKey = (id: HintId): MessageKey => asKey(`help.hint.${id}.label`);
export const hintTextKey = (id: HintId): MessageKey => asKey(`help.hint.${id}.text`);

/** The texts every popover shares: the link to the guide and the close button. */
export const HINT_SHARED_KEYS: readonly MessageKey[] = [
	asKey('help.hint.close'),
	asKey('help.hint.guideLink'),
];

/**
 * @param id - A hint id.
 * @returns The hint, or `undefined` for an id that names none.
 */
export function findHint(id: string): Hint | undefined {
	return HINTS.find((hint) => hint.id === id);
}

/**
 * @param hint - A hint.
 * @returns Every message key the hint uses.
 */
export const hintKeys = (hint: Hint): MessageKey[] => [hintLabelKey(hint.id), hintTextKey(hint.id)];
