import type { Guide, GlossaryEntry, GlossaryId, GuideId, TopicId } from '#/help/registry';
import { isMessageKey, type MessageKey } from '#/i18n/translator';

// `sign-in-passkey` becomes `signInPasskey`: key segments are camelCase.
const camel = (id: string): string =>
	id.replaceAll(/-(?<letter>[a-z])/gu, (_, letter: string) => letter.toUpperCase());

// The registry test checks every derived key against both catalogs; a key that is missing anyway
// is a programming error and fails loudly.
function asKey(key: string): MessageKey {
	if (!isMessageKey(key)) throw new Error(`Unknown help message key: ${key}`);
	return key;
}

export const topicKey = (topic: TopicId): MessageKey => asKey(`help.topic.${topic}`);

export const guideTitleKey = (id: GuideId): MessageKey => asKey(`help.guide.${camel(id)}.title`);
export const guideLeadKey = (id: GuideId): MessageKey => asKey(`help.guide.${camel(id)}.lead`);
export const stepTextKey = (id: GuideId, index: number): MessageKey =>
	asKey(`help.guide.${camel(id)}.step${index + 1}.text`);
export const stepAltKey = (id: GuideId, index: number): MessageKey =>
	asKey(`help.guide.${camel(id)}.step${index + 1}.alt`);

export const glossaryTermKey = (id: GlossaryId): MessageKey => asKey(`help.glossary.${id}.term`);
export const glossaryTextKey = (id: GlossaryId): MessageKey => asKey(`help.glossary.${id}.text`);

/**
 * @param guide - A guide.
 * @returns Every message key the guide uses.
 */
export function guideKeys(guide: Guide): MessageKey[] {
	return [
		guideTitleKey(guide.id),
		guideLeadKey(guide.id),
		...guide.steps.flatMap((step, index) => [
			stepTextKey(guide.id, index),
			...(step.screenshot === undefined ? [] : [stepAltKey(guide.id, index)]),
		]),
	];
}

/**
 * @param entry - A glossary entry.
 * @returns Its term and its explanation.
 */
export const glossaryKeys = (entry: GlossaryEntry): MessageKey[] => [
	glossaryTermKey(entry.id),
	glossaryTextKey(entry.id),
];
