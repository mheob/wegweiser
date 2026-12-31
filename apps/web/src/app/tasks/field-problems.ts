import {
	type FieldType,
	formatCents,
	isTooLarge,
	type Locale,
	MAX_CENTS,
	MAX_WHOLE_DIGITS,
	type MessageKey,
	type Translator,
} from '@wegweiser/shared';

import type { FieldProblem } from '#/tasks/field-draft';
import { exampleOf } from '#/tasks/field-input';

/**
 * @param type - The type of the field.
 * @param code - Why its save was refused.
 * @returns The words for this field, where the general ones do not fit.
 */
function reasonKey(type: FieldType, code: FieldProblem): MessageKey | undefined {
	if (code === 'not_found') {
		return type === 'choice' ? 'tasks.fields.optionGone' : 'tasks.fields.gone';
	}
	return code === 'not_assignable' && type === 'provider' ? 'tasks.fields.providerGone' : undefined;
}

/**
 * @param type - The type of the field.
 * @param text - What is in it and cannot be sent.
 * @param t - The translator of the language shown.
 * @param locale - That language.
 * @returns What the field takes instead.
 */
// oxlint-disable-next-line max-params -- the field, what is in it, and the language
function invalidText(type: FieldType, text: string, t: Translator, locale: Locale): string {
	if (type !== 'number' && type !== 'amount') {
		return t(type === 'date' ? 'tasks.panel.dateError' : 'providers.form.characterError');
	}
	if (!isTooLarge(type, text, locale)) {
		return t(`tasks.fields.${type}Error`, { example: exampleOf(type, locale) });
	}
	return type === 'number'
		? t('tasks.fields.numberTooLarge', { digits: MAX_WHOLE_DIGITS })
		: t('tasks.fields.amountTooLarge', {
				max: formatCents(MAX_CENTS, locale),
				min: formatCents(-MAX_CENTS, locale),
			});
}

export { invalidText, reasonKey };
