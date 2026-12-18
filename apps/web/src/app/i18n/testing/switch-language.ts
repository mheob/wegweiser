/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { getTranslator, LOCALE_NAMES, type Locale, type MessageKey } from '@wegweiser/shared';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { storyLanguage } from '#storybook/translate';

/** @returns The language the running story does not run in. */
export function otherLanguage(): Locale {
	return storyLanguage() === 'de' ? 'en' : 'de';
}

/**
 * Picks the other language than the story runs in, on the page's language switch, and checks that
 * the page follows without a reload: `<html lang>`, the heading in the new language, the radio.
 *
 * @param canvasElement - The story's root element.
 * @param headingKey - The message key of the level-1 heading of the page.
 */
export async function expectSwitchToTheOtherLanguage(
	canvasElement: HTMLElement,
	headingKey: MessageKey,
): Promise<void> {
	const canvas = within(canvasElement);
	const other = otherLanguage();
	const translate = await getTranslator(other);
	const radio = canvas.getByRole('radio', { name: LOCALE_NAMES[other] });

	await expect(radio).not.toBeChecked();

	await userEvent.click(radio);

	await waitFor(async () => expect(document.documentElement.lang).toBe(other));
	await expect(
		canvas.getByRole('heading', { level: 1, name: translate(headingKey, { form: 'Sie' }) }),
	).toBeVisible();
	await expect(canvas.getByRole('radio', { name: LOCALE_NAMES[other] })).toBeChecked();
}
